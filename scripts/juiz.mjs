// Juiz das matérias em rascunho (Douglas 24/12: "3x ao dia... avalia as matérias... e então aprova, sozinho").
// Quem julga é o Claude: lê o texto e abre a capa. Aqui ficam só a leitura da fila e a gravação da decisão.
//   node scripts/juiz.mjs fila [n]                      -> só leitura: rascunhos, mais novos primeiro (padrão 30, máx 100)
//   node scripts/juiz.mjs ler <id> ...                  -> só leitura: texto, quadros, linha fina, meta, fonte, capa, pendências e versão (máx 6)
//   node scripts/juiz.mjs capas <id> ...                -> só leitura: miniaturas das capas numa folha JPEG em base64 (máx 6)
//   WRITE=1 node scripts/juiz.mjs aprovar <id>:<versao> ...  -> publica; a versão é a do `ler`
//   WRITE=1 node scripts/juiz.mjs reprovar <id>:<versao> ... -> vai para Reprovadas (desfaz no /admin)
// A versão muda se título, meta, texto ou capa mudarem: só entra no ar o que foi lido e a capa que foi vista.
// Acesso: é linha de comando dentro do container do popcrash-news, sem rota HTTP nem entrada de usuário do site. Quem roda
// já passou pelo login do Coolify e tem a DATABASE_URL do container (mesmo limite do posts-admin.mjs).
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import postgres from 'postgres';
import { pendenciasEditoriais, checklistClique, linksInternos, temAngulo } from './padrao-editorial.mjs';
import { consistencyChecks, materiasRelacionadas } from './consistencia.mjs';
import { falhasA2ui, filaSocial, isGenericCover, slugFinal, suspicious } from './approve-agent.mjs';
import { fetchPublic } from './fonte.mjs';
import { FALLBACK_PREFIX } from './fallback-covers.mjs';
import { lerQuadros } from './quadros.mjs';
import { creditFromText } from './evals/visual-pipeline-score.mjs';

export const versao = (p) => createHash('sha256')
  .update(JSON.stringify([p.title, p.meta_description ?? null, p.excerpt ?? null, p.content, p.cover_url]))
  .digest('hex').slice(0, 12);

const texto = (html = '') => String(html).replace(/<!--[\s\S]*?-->/g, '').replace(/<\/(p|h\d|li|blockquote)>/gi, '\n')
  .replace(/<[^>]+>/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

const SEM_CONSERTO = /^(relato pessoal|texto em primeira pessoa|promoção fora do Brasil)/;

// bloqueia: nem o juiz passa por cima. avisos: checklist de clique, o juiz decide.
export function avaliar(post, { outras = [], fallbackPrefix = FALLBACK_PREFIX } = {}) {
  const incons = consistencyChecks(post, { outras });
  const clique = [...checklistClique(post, { links: linksInternos(post.content), angulo: temAngulo(post.content) }), ...falhasA2ui(post)];
  const bloqueia = pendenciasEditoriais(post, { genericCover: isGenericCover(post.cover_url, fallbackPrefix) });
  if (suspicious(post)) bloqueia.push('texto com instrução para modelo');
  if (!creditFromText(post.content || '').credit && !post.cover_credit) bloqueia.push('capa sem crédito');
  bloqueia.push(...clique.filter((f) => SEM_CONSERTO.test(f)));
  for (const x of incons) if (x.level === 'bloqueia') bloqueia.push(`consistência: ${x.msg}`);
  const avisos = [...clique.filter((f) => !SEM_CONSERTO.test(f)), ...incons.filter((x) => x.level !== 'bloqueia').map((x) => `consistência: ${x.msg}`)];
  return { bloqueia, avisos };
}

// Entrada da linha de comando: só ids inteiros, de 1 a 6; qualquer outra coisa para o comando.
export function lerIds(args) {
  if (!args.length || args.length > 6 || args.some((a) => !/^\d{1,12}$/.test(a))) throw new Error('informe de 1 a 6 ids numéricos');
  return args.map(String);
}

// Folha com as capas (2 por linha, 640x360 cada, na ordem dos ids). Capa que não abre vira um quadro vermelho.
// Fica abaixo de 110 KB para caber no resultado da tarefa do Coolify.
export async function folhaDeCapas(urls, baixar) {
  const { default: sharp } = await import('sharp');
  const W = 640, H = 360;
  const quadros = await Promise.all(urls.map(async (url) => {
    try {
      return await sharp(await baixar(url)).resize(W, H, { fit: 'contain', background: '#222' }).png().toBuffer();
    } catch {
      return sharp({ create: { width: W, height: H, channels: 3, background: '#c00' } }).png().toBuffer();
    }
  }));
  const folha = await sharp({ create: { width: W * 2, height: H * Math.ceil(urls.length / 2), channels: 3, background: '#000' } })
    .composite(quadros.map((input, i) => ({ input, left: (i % 2) * W, top: Math.floor(i / 2) * H }))).png().toBuffer();
  for (const quality of [75, 60, 45, 30]) {
    const jpg = await sharp(folha).jpeg({ quality }).toBuffer();
    if (jpg.length <= 110_000 || quality === 30) return jpg;
  }
}

// O Claude só recebe o resultado da tarefa como arquivo (e consegue abrir a imagem) quando ele é grande. Folha pequena
// é repetida, uma cópia por linha, até passar de MIN_SAIDA caracteres.
export const MIN_SAIDA = 200_000;
export function saidaBase64(jpg) {
  const linha = `BASE64 ${jpg.toString('base64')}`;
  return Array(Math.ceil(MIN_SAIDA / linha.length)).fill(linha).join('\n');
}

const baixarImagem = async (url) => {
  const res = await fetchPublic(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
};

export function lerAlvos(args) {
  const alvos = args.map((a) => String(a).match(/^(\d{1,12}):([0-9a-f]{12})$/));
  if (!alvos.length || alvos.some((m) => !m)) throw new Error('uso: aprovar|reprovar <id>:<versao> ... (versão do `ler`)');
  return alvos.map((m) => ({ id: Number(m[1]), v: m[2] }));
}

// Tudo na mesma transação, com a linha travada: o robô de hora em hora não muda a matéria entre a conferência e a gravação.
export async function decidir(db, { id, v }, acao, { statuses, write = false }) {
  return db.begin(async (tx) => {
    const [post] = await tx.unsafe('select * from posts where id = $1 for update', [id]);
    if (!post) return `${id}: não existe`;
    if (String(post.status) !== statuses.pending) return `${id}: não está pendente (${post.status})`;
    if (versao(post) !== v) return `${id}: mudou depois da leitura, ler de novo`;
    if (acao === 'aprovar') {
      const { bloqueia } = avaliar(post, { outras: await materiasRelacionadas(tx, post) });
      if (bloqueia.length) return `${id}: não aprovei: ${bloqueia.join('; ')}`;
    }
    if (!write) return `${id}: ${acao} (simulação, rode com WRITE=1)`;
    if (acao === 'reprovar') {
      await tx.unsafe('update posts set status = $1 where id = $2', [statuses.rejected, id]);
      return `${id}: reprovada`;
    }
    await slugFinal(tx, post, statuses.pending);
    await tx.unsafe('update posts set status = $1, created_at = now() where id = $2', [statuses.published, id]);
    return { publicada: post };
  });
}

async function statusDoBanco(db) {
  const rows = await db.unsafe(
    "select e.enumlabel as v from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_enum e on e.enumtypid = a.atttypid where c.relname = 'posts' and a.attname = 'status'",
  );
  const aceitos = rows.map((r) => r.v);
  const de = (prefs) => prefs.find((s) => !aceitos.length || aceitos.includes(s));
  const statuses = { pending: de(['draft', 'pending']), published: 'published', rejected: de(['archived', 'rejected']) };
  if (!statuses.pending || !statuses.rejected) throw new Error('o banco não tem status de pendente ou de reprovada');
  return statuses;
}

const pendentes = (db, statuses, ids) =>
  db.unsafe('select * from posts where id::text = any($1::text[]) and status::text = $2 order by id', [ids, statuses.pending]);

async function fila(db, statuses, args) {
  const n = Math.min(Math.max(Number(args[0]) || 30, 1), 100);
  const rows = await db.unsafe('select * from posts where status::text = $1 order by created_at desc limit $2', [statuses.pending, n]);
  const [{ total }] = await db.unsafe('select count(*)::int as total from posts where status::text = $1', [statuses.pending]);
  for (const p of rows) {
    const { bloqueia, avisos } = avaliar(p);
    console.log(`${p.id} | ${new Date(p.created_at).toISOString().slice(0, 16)} | ${p.niche} | ${p.title} | bloqueia: ${bloqueia.join('; ') || '-'} | avisos: ${avisos.length}`);
  }
  console.log(`${rows.length} de ${total} rascunho(s)`);
}

async function ler(db, statuses, args) {
  const ids = lerIds(args);
  const rows = await pendentes(db, statuses, ids);
  for (const p of rows) {
    const { bloqueia, avisos } = avaliar(p, { outras: await materiasRelacionadas(db, p) });
    console.log(JSON.stringify({
      alvo: `${p.id}:${versao(p)}`, nicho: p.niche, titulo: p.title, linhaFina: p.excerpt, meta: p.meta_description, fonte: p.source_url,
      capa: p.cover_url, credito: p.cover_credit || creditFromText(p.content || '').credit, bloqueia, avisos, texto: texto(p.content).slice(0, 7000),
      quadros: lerQuadros(p.content),
    }, null, 1));
  }
  console.log(`${rows.length} rascunho(s) de ${ids.length} pedido(s)`);
}

async function capas(db, statuses, args) {
  const rows = await pendentes(db, statuses, lerIds(args));
  if (!rows.length) { console.log('nenhum rascunho com esses ids'); return; }
  const jpg = await folhaDeCapas(rows.map((p) => p.cover_url), baixarImagem);
  console.log(`CAPAS ${rows.map((p) => `${p.id}:${versao(p)}`).join(' ')}\n${saidaBase64(jpg)}`);
}

async function gravar(db, statuses, args, acao) {
  const write = process.env.WRITE === '1';
  for (const alvo of lerAlvos(args)) {
    const r = await decidir(db, alvo, acao, { statuses, write });
    if (typeof r === 'string') { console.log(r); continue; }
    await filaSocial(db, r.publicada).catch((e) => console.error(`[social] post ${alvo.id}: ${e.message}`));
    console.log(`${alvo.id}: publicada /posts/${r.publicada.slug}`);
  }
}

const COMANDOS = { fila, ler, capas, aprovar: (d, s, a) => gravar(d, s, a, 'aprovar'), reprovar: (d, s, a) => gravar(d, s, a, 'reprovar') };

async function main([cmd, ...args]) {
  if (!Object.hasOwn(COMANDOS, cmd ?? '')) {
    console.error('uso: fila [n] | ler <id> ... | capas <id> ... | aprovar <id>:<versao> ... | reprovar <id>:<versao> ...');
    process.exitCode = 1;
    return;
  }
  const db = postgres(process.env.DATABASE_URL);
  try {
    await COMANDOS[cmd](db, await statusDoBanco(db), args);
  } finally {
    await db.end({ timeout: 5 });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
