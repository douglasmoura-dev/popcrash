// Reels do dia (Douglas, 23/12): vídeos verticais de até 1 minuto para o @popcrashbr, cada um feito de uma matéria publicada.
// Escolhe a matéria, escreve e confere o roteiro, monta com trailer/imagens oficiais e sobe no R2 SEM voz, junto do texto por
// cena. Avisa por e-mail: o Douglas narra no Muse com a Aria e posta. O vídeo sem voz fica na aba Instagram da matéria,
// desmarcado, e o site se recusa a publicá-lo.
// REEL_HORAS (ex.: "16" ou "10,16,19") diz em que horas o worker faz um vídeo; vazio = desligado.
//   node scripts/reel.mjs            -> faz o deste horário, se está na hora e ainda não existe
//   node scripts/reel.mjs --id <id>  -> faz um desta matéria, em qualquer hora
//   node scripts/reel.mjs --teste [id] -> só gera e sobe em reels/teste-...; não grava nada
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import postgres from 'postgres';
import { alertConfig, enviar } from './alerta.mjs';
import { uploadStored } from './fallback-covers.mjs';
import { duracao } from './reel/ffmpeg.mjs';
import { diaBrasilia, horarioAtual } from './reel/horario.mjs';
import { baixaImagem, baixaTrailer, imagensDaMateria, trailerSteam } from './reel/midia.mjs';
import { monta } from './reel/montagem.mjs';
import { FINAL, janelas, SEM_VOZ, textoNarracao } from './reel/narracao.mjs';
import { escreveRoteiro, legendaDoReel } from './reel/roteiro.mjs';
import { trilhaWav } from './reel/trilha.mjs';

const PUBLICO = 'https://img.popcrash.com.br/reels/';
const MIN_IMAGENS = 4;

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

const CAMPOS = 'SELECT p.id, p.title, p.excerpt, p.content, p.niche, p.source_url ';
const DO_REEL = `${PUBLICO}%`;

async function busca(db, id) {
  if (id) return { posts: (await db.unsafe(CAMPOS + "FROM posts p WHERE p.id = $1 AND p.status = 'published'", [id])).map(prepara), recentes: [] };
  const recentes = await db.unsafe(CAMPOS + `FROM instagram_posts i JOIN posts p ON p.id = i.post_id
    WHERE i.fotos->0->>'url' LIKE $1 ORDER BY i.atualizado_em DESC LIMIT 7`, [DO_REEL]);
  // Matéria que já foi ou está marcada para o Instagram fica de fora: não sai duas vezes (nem o Reel que o Douglas desmarcou).
  const posts = await db.unsafe(CAMPOS + `FROM posts p LEFT JOIN instagram_posts i ON i.post_id = p.id
    WHERE p.status = 'published' AND p.created_at > now() - interval '36 hours'
      AND (i.post_id IS NULL OR (NOT i.ativo AND i.estado = 'rascunho' AND COALESCE(i.fotos->0->>'url', '') NOT LIKE $1))
    ORDER BY p.created_at DESC LIMIT 60`, [DO_REEL]);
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
    const tempos = janelas([...roteiro.frases, roteiro.pergunta, ...FINAL]);
    const [trilha, saida] = ['trilha.wav', 'reel.mp4'].map((f) => join(dir, f));
    await writeFile(trilha, trilhaWav(tempos.total));
    const creditos = await monta({ trilha, tempos, midia, dir, saida });
    const seg = await duracao(saida);
    if (seg > 60) throw new Error(`vídeo com ${seg.toFixed(1)} s (máximo 60)`);
    const narracao = textoNarracao(tempos);
    // O texto vai antes: vídeo na aba sempre tem o texto dele no ar.
    await uploadStored(`reels/${nome}${SEM_VOZ}.txt`, { body: Buffer.from(narracao), type: 'text/plain; charset=utf-8' });
    const url = await uploadStored(`reels/${nome}${SEM_VOZ}.mp4`, { body: await readFile(saida), type: 'video/mp4' });
    if (!url) throw new Error('R2 não configurado');
    return { url, seg, creditos, roteiro, narracao, legenda: legendaDoReel(post, roteiro, creditos) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Põe na aba Instagram, desmarcado (falta a voz). Se o Douglas mexeu na matéria enquanto o vídeo era feito, a escolha dele fica.
async function guarda(db, post, r) {
  const fotos = [{ url: r.url, credito: r.creditos.join(' · ').slice(0, 200) }];
  const linhas = await db`INSERT INTO instagram_posts (post_id, ativo, fotos, legenda, atualizado_em)
    VALUES (${post.id}, false, ${db.json(fotos)}, ${r.legenda}, now())
    ON CONFLICT (post_id) DO UPDATE SET fotos = EXCLUDED.fotos, legenda = EXCLUDED.legenda, erro = NULL, atualizado_em = now()
      WHERE NOT instagram_posts.ativo AND instagram_posts.estado = 'rascunho' RETURNING post_id`;
  return linhas.length > 0;
}

/** `--teste [id]`, `--id <id>` ou nada (o horário atual). */
export function opcoes(args) {
  const [modo, valor] = args;
  const teste = modo === '--teste';
  const id = (teste || modo === '--id') && valor ? Number(valor) : null;
  if (modo === '--id' && id === null) throw new Error('falta o id');
  if (id !== null && !(Number.isInteger(id) && id > 0)) throw new Error('id inválido');
  return { teste, id, automatico: !teste && id === null };
}

async function jaFeito(db, base) {
  const linhas = await db.unsafe("SELECT 1 FROM instagram_posts WHERE fotos->0->>'url' LIKE $1 LIMIT 1", [`${PUBLICO}${base}-%`]);
  return linhas.length > 0;
}

async function avisa(post, r) {
  await enviar({ assunto: `PopCrash: Reel para narrar (${post.title})`.slice(0, 150),
    texto: `Vídeo sem voz: ${r.url}\n\nNARRAÇÃO (Muse)\n${r.narracao}\n\nLEGENDA DO POST\n${r.legenda}` }, alertConfig());
}

// true = feito (e guardado na aba, fora do teste); false = tenta a próxima matéria.
async function tenta(db, post, { teste, base }) {
  let r;
  try {
    r = await faz(post, teste ? `teste-${post.id}-${Date.now()}` : `${base}-${post.id}`);
    console.log(`[reel] ${post.id} "${post.title}": ${r.url} (${r.seg.toFixed(1)} s)\n${r.narracao}`);
    if (teste) return true;
    if (!(await guarda(db, post, r))) {
      console.log('[reel] a matéria foi mexida no backoffice; tento outra');
      return false;
    }
  } catch (e) {
    console.error(`[reel] ${post.id} não deu: ${e.message}`);
    return false;
  }
  await avisa(post, r).catch((e) => console.error(`[reel] aviso não saiu: ${e.message}`));
  return true;
}

async function principal(args) {
  const { teste, id, automatico } = opcoes(args);
  const horario = automatico ? horarioAtual() : null;
  if (automatico && horario === null) return;
  const base = `${diaBrasilia()}-${horario ?? 'm'}`; // o horário no nome do arquivo é o que evita fazer dois
  const db = postgres(process.env.DATABASE_URL, { max: 1 });
  try {
    if (automatico && (await jaFeito(db, base))) return;
    const { posts, recentes } = await busca(db, id);
    const fila = id ? posts : ordena(posts, recentes);
    console.log(`[reel] ${fila.length} matéria(s) com imagem suficiente`);
    for (const post of fila.slice(0, 5)) {
      if (await tenta(db, post, { teste, base })) return;
    }
    throw new Error('nenhuma matéria virou vídeo');
  } finally {
    await db.end({ timeout: 5 });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  principal(process.argv.slice(2)).catch((e) => { console.error(`[reel] ${e.message}`); process.exitCode = 1; });
}
