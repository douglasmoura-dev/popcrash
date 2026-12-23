// Reels do dia (Douglas, 23/12): vídeos verticais de até 1 minuto para o @popcrashbr, cada um feito de uma matéria publicada.
// Escolhe a matéria, escreve e confere o roteiro, narra, monta com trailer/imagens oficiais, sobe no R2 e deixa marcado na
// aba Instagram da matéria. Quem publica é o site (cron das 12h, 18h e 21h de Brasília): até lá dá para ver, trocar ou desmarcar.
// REEL_HORAS (ex.: "16" ou "10,16,19") diz em que horas o worker faz um vídeo; vazio = desligado.
//   node scripts/reel.mjs            -> faz o deste horário, se está na hora e ainda não existe
//   node scripts/reel.mjs --id <id>  -> faz e marca um desta matéria, em qualquer hora
//   node scripts/reel.mjs --teste [id] -> só gera e sobe em reels/teste-...; não marca nada
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import postgres from 'postgres';
import { alertConfig, enviar } from './alerta.mjs';
import { uploadStored } from './fallback-covers.mjs';
import { duracao, rodaPython } from './reel/ffmpeg.mjs';
import { baixaImagem, baixaTrailer, imagensDaMateria, trailerSteam } from './reel/midia.mjs';
import { monta } from './reel/montagem.mjs';
import { escreveRoteiro, legendaDoReel } from './reel/roteiro.mjs';

const PUBLICO = 'https://img.popcrash.com.br/reels/';
const MIN_IMAGENS = 4;
const VOZ = fileURLToPath(new URL('./reel/voz.py', import.meta.url));
export const diaBrasilia = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

// Hora em que o vídeo é feito -> hora em que o site publica (vercel.json). As 2 h entre as duas são a folga para rever.
const PUBLICA = { 10: 12, 16: 18, 19: 21 };
const horaBrasilia = (d) => Number(d.toLocaleString('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }));

/** Horário a fazer agora, ou null. Horário perdido (worker parado) não acumula: o vídeo sairia junto do seguinte. */
export function horarioAtual(horas = process.env.REEL_HORAS, d = new Date()) {
  const h = horaBrasilia(d);
  return String(horas || '').split(',').map((x) => Number(x.trim())).find((x) => PUBLICA[x] && h >= x && h < PUBLICA[x]) ?? null;
}

/** Ordem de tentativa: quem tem trailer, depois quem tem mais imagem; editoria do último Reel e assunto repetido caem. */
export function ordena(posts, recentes = []) {
  const assuntos = new Set(recentes.map((r) => r.assunto).filter(Boolean));
  return posts.filter((p) => (p.jogo || p.imagens.length >= MIN_IMAGENS) && !assuntos.has(p.assunto))
    .map((p, i) => ({ p, nota: (p.jogo ? 3 : 0) + Math.min(p.imagens.length, 8) / 4 - (p.niche === recentes[0]?.niche ? 2.5 : 0) - i / 20 }))
    .sort((a, b) => b.nota - a.nota).map((x) => x.p);
}

const prepara = (post) => {
  const { entity, imagens } = imagensDaMateria(post);
  return { ...post, imagens, assunto: entity?.name?.toLowerCase() ?? null, jogo: entity?.kind === 'game' ? entity.name : null };
};

async function busca(db, id) {
  const cols = db`p.id, p.title, p.excerpt, p.content, p.niche, p.source_url`;
  if (id) return { posts: (await db`SELECT ${cols} FROM posts p WHERE p.id = ${id} AND p.status = 'published'`).map(prepara), recentes: [] };
  const recentes = await db`SELECT ${cols} FROM instagram_posts i JOIN posts p ON p.id = i.post_id
    WHERE i.fotos->0->>'url' LIKE ${`${PUBLICO}%`} ORDER BY i.atualizado_em DESC LIMIT 7`;
  // Matéria que já foi ou está marcada para o Instagram fica de fora: não sai duas vezes (nem o Reel que o Douglas desmarcou).
  const posts = await db`SELECT ${cols} FROM posts p LEFT JOIN instagram_posts i ON i.post_id = p.id
    WHERE p.status = 'published' AND p.created_at > now() - interval '36 hours' AND (i.post_id IS NULL OR (NOT i.ativo AND i.estado = 'rascunho' AND COALESCE(i.fotos->0->>'url', '') NOT LIKE ${`${PUBLICO}%`}))
    ORDER BY p.created_at DESC LIMIT 60`;
  return { posts: posts.map(prepara), recentes: recentes.map(prepara) };
}

async function midiaDe(post, dir) {
  const imagens = [];
  for (const [i, im] of post.imagens.slice(0, 14).entries()) {
    if (imagens.length >= 10) break;
    const arq = await baixaImagem(im.url, dir, i).catch((e) => console.log(`  [reel] imagem fora: ${e.message}`));
    if (arq) imagens.push({ arq, credito: im.credito });
  }
  let video = null;
  if (post.jogo) {
    try {
      const t = await trailerSteam(post.jogo);
      if (t) video = { arq: await baixaTrailer(t.url, dir), credito: t.credito };
    } catch (e) {
      console.log(`  [reel] sem trailer de ${post.jogo}: ${e.message}`);
    }
  }
  if (!video && imagens.length < MIN_IMAGENS) throw new Error(`só ${imagens.length} imagem(ns) e nenhum trailer`);
  return { video, imagens };
}

async function faz(post, nome) {
  const dir = await mkdtemp(join(tmpdir(), 'reel-'));
  try {
    const midia = await midiaDe(post, dir);
    const roteiro = await escreveRoteiro(post);
    const [falas, voz, tempos, saida] = ['falas.json', 'voz.wav', 'tempos.json', 'reel.mp4'].map((f) => join(dir, f));
    await writeFile(falas, JSON.stringify([...roteiro.frases, roteiro.pergunta]));
    await rodaPython([VOZ, falas, voz, tempos], 300_000);
    const creditos = await monta({ voz, tempos: JSON.parse(await readFile(tempos, 'utf8')), midia, dir, saida });
    const seg = await duracao(saida);
    if (seg > 60) throw new Error(`vídeo com ${seg.toFixed(1)} s (máximo 60)`);
    const url = await uploadStored(`reels/${nome}.mp4`, { body: await readFile(saida), type: 'video/mp4' });
    if (!url) throw new Error('R2 não configurado');
    return { url, seg, creditos, roteiro, legenda: legendaDoReel(post, roteiro, creditos) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Marca na aba Instagram. Se o Douglas mexeu na matéria enquanto o vídeo era feito, a escolha dele fica.
async function marca(db, post, r) {
  const fotos = [{ url: r.url, credito: r.creditos.join(' · ').slice(0, 200) }];
  const linhas = await db`INSERT INTO instagram_posts (post_id, ativo, fotos, legenda, atualizado_em)
    VALUES (${post.id}, true, ${db.json(fotos)}, ${r.legenda}, now())
    ON CONFLICT (post_id) DO UPDATE SET ativo = true, fotos = EXCLUDED.fotos, legenda = EXCLUDED.legenda, erro = NULL, atualizado_em = now()
      WHERE NOT instagram_posts.ativo AND instagram_posts.estado = 'rascunho' RETURNING post_id`;
  return linhas.length > 0;
}

async function principal(args) {
  const teste = args[0] === '--teste';
  const id = ['--teste', '--id'].includes(args[0]) && args[1] ? Number(args[1]) : null;
  if (args[0] === '--id' && id === null) throw new Error('falta o id');
  if (id !== null && !(Number.isInteger(id) && id > 0)) throw new Error('id inválido');
  const horario = teste || id ? null : horarioAtual();
  if (!teste && !id && horario === null) return undefined;
  const db = postgres(process.env.DATABASE_URL, { max: 1 });
  try {
    const base = `${diaBrasilia()}-${horario ?? 'm'}`; // o horário no nome do arquivo é o que evita fazer dois
    if (horario !== null) {
      const [ja] = await db`SELECT 1 FROM instagram_posts WHERE fotos->0->>'url' LIKE ${`${PUBLICO}${base}-%`} LIMIT 1`;
      if (ja) return undefined;
    }
    const { posts, recentes } = await busca(db, id);
    const fila = id ? posts : ordena(posts, recentes);
    console.log(`[reel] ${fila.length} matéria(s) com imagem suficiente`);
    for (const post of fila.slice(0, 5)) {
      try {
        const r = await faz(post, teste ? `teste-${post.id}-${Date.now()}` : `${base}-${post.id}`);
        console.log(`[reel] ${post.id} "${post.title}": ${r.url} (${r.seg.toFixed(1)} s)\n${JSON.stringify(r.roteiro)}`);
        if (teste) return undefined;
        if (!(await marca(db, post, r))) { console.log('[reel] a matéria foi mexida no backoffice; tento outra'); continue; }
        await enviar({ assunto: `PopCrash: Reel pronto (${post.title})`.slice(0, 150),
          texto: `${horario === null ? 'Sai no próximo horário (12h, 18h ou 21h)' : `Sai a partir das ${PUBLICA[horario]}h`} no Instagram. Para ver, trocar ou segurar: https://backoffice.popcrash.com.br/posts/${post.id}?aba=instagram` }, alertConfig());
        return undefined;
      } catch (e) {
        console.error(`[reel] ${post.id} não deu: ${e.message}`);
      }
    }
    throw new Error('nenhuma matéria virou vídeo');
  } finally {
    await db.end({ timeout: 5 });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  principal(process.argv.slice(2)).catch((e) => { console.error(`[reel] ${e.message}`); process.exitCode = 1; });
}
