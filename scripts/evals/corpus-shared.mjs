// Corpus único de avaliação (100+ matérias reais), compartilhado pelas evals visuais (#150) e pelas evals entre
// modelos (motor free-first). O repositório guarda só o MANIFESTO (corpus-100.json: ids, nicho, estrato), não o texto:
// as matérias são lidas do banco na hora e o texto da fonte (terceiros) fica só em cache local fora do git.
//   selectCorpus(rows)        -> manifesto estratificado e determinístico (puro, testável)
//   loadCorpus(db, manifest)  -> itens { id, niche, title, excerpt, html, blocks, cover_*, source_url, intencao, needs }
//   withSourceText(items)     -> acrescenta source_text (até 6000 caracteres, como o fill-news manda para a IA)
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { NICHES } from '../a2ui-catalog.mjs';
import { splitContent } from '../a2ui.mjs';
import { readDoc } from '../article-doc.mjs';
import { detectNeeds } from './a2ui-score.mjs';

export const MANIFEST_PATH = fileURLToPath(new URL('./corpus-100.json', import.meta.url));
// EVAL_CACHE_DIR: no Coolify /app não é gravável pelo usuário do container (EACCES); use /tmp lá.
export const SOURCE_CACHE = process.env.EVAL_CACHE_DIR
  ? `${process.env.EVAL_CACHE_DIR.replace(/\/$/, '')}/sources.json`
  : fileURLToPath(new URL('./.cache/sources.json', import.meta.url));
export const CORPUS_VERSION = 1;

// Mesmo filtro do fill-news: oferta, cupom e loteria não são notícia e ficam fora do corpus.
const PROMO = /desconto|promo[çc][ãa]o|oferta|cupom|cashback|black friday|cyber monday|abaixo de r\$|menor pre[çc]o|achadinho|loteria|mega-sena/i;
export const isPromo = (r) => PROMO.test(`${r.title || ''} ${r.source_url || ''}`);

// Ordem estável sem depender da ordem do banco: hash do id com a semente.
const rank = (id, seed) => createHash('sha256').update(`${seed}:${id}`).digest('hex');

/**
 * Escolhe as matérias do corpus: `perNiche` por nicho (até `semVisual` sem dados visuais, para medir que o fallback
 * não força bloco; o resto com necessidade visual), completando até `target` com as restantes.
 * rows: { id, niche, title, excerpt, content|html, source_url, status }
 */
export function selectCorpus(rows, { target = 110, perNiche = 18, semVisual = 4, seed = 'popcrash-150' } = {}) {
  const pool = rows.filter((r) => r.id != null && NICHES.includes(r.niche) && !isPromo(r))
    .map((r) => {
      const html = r.html ?? splitContent(r.content || '').html;
      return { id: String(r.id), niche: r.niche, needs: detectNeeds({ title: r.title, excerpt: r.excerpt, html }) };
    })
    .sort((a, b) => rank(a.id, seed).localeCompare(rank(b.id, seed)));
  const chosen = new Map();
  const take = (it, estrato) => { if (!chosen.has(it.id)) chosen.set(it.id, { id: it.id, niche: it.niche, estrato }); };
  for (const niche of NICHES) {
    const mine = pool.filter((p) => p.niche === niche);
    const sem = mine.filter((p) => !p.needs.length);
    [...sem.slice(0, semVisual), ...mine.filter((p) => p.needs.length), ...sem.slice(semVisual)]
      .slice(0, perNiche).forEach((p) => take(p, p.needs.length ? 'visual' : 'sem_visual'));
  }
  for (const p of pool) {
    if (chosen.size >= target) break;
    take(p, p.needs.length ? 'visual' : 'sem_visual');
  }
  const items = [...chosen.values()];
  const porNicho = Object.fromEntries(NICHES.map((n) => [n, items.filter((i) => i.niche === n).length]));
  return { version: CORPUS_VERSION, seed, criterio: { target, perNiche, semVisual }, total: items.length, por_nicho: porNicho, items };
}

export async function readManifest(path = MANIFEST_PATH) {
  const raw = await readFile(path, 'utf8').catch((e) => {
    if (e.code === 'ENOENT') throw new Error(`sem manifesto em ${path}: rode antes "node scripts/evals/visual-pipeline-eval.mjs corpus"`);
    throw e;
  });
  const m = JSON.parse(raw);
  if (!Array.isArray(m.items) || !m.items.length) throw new Error(`manifesto vazio: ${path}`);
  return m;
}

/** Lê as matérias do manifesto no banco. Matéria apagada some do resultado e é listada em `faltando`. */
export async function loadCorpus(db, manifest) {
  const ids = manifest.items.map((i) => Number(i.id)).filter(Number.isInteger);
  const rows = await db.unsafe('select * from posts where id = any($1::int[])', [ids]);
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const items = [];
  const faltando = [];
  for (const m of manifest.items) {
    const r = byId.get(String(m.id));
    if (!r) { faltando.push(m.id); continue; }
    const { html, blocks } = splitContent(r.content || '');
    const { doc, origem } = readDoc(r.content || '', { title: r.title });
    items.push({
      id: String(r.id), niche: r.niche, estrato: m.estrato, status: String(r.status), title: r.title, excerpt: r.excerpt || '',
      html, blocks, cover_url: r.cover_url || '', cover_credit: r.cover_credit || '', cover_license: r.cover_license || '',
      cover_source_url: r.cover_source_url || '', cover_alt: r.cover_alt || '', source_url: r.source_url || '',
      intencao: origem === 'documento' ? doc.intencao : null, needs: detectNeeds({ title: r.title, excerpt: r.excerpt, html }),
    });
  }
  return { items, faltando };
}

const stripHtml = (s = '') => s.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** Texto da fonte (até 6000 caracteres). Cache em scripts/evals/.cache (fora do git: texto de terceiros). */
export async function withSourceText(items, { fetcher, cachePath = SOURCE_CACHE } = {}) {
  const cache = await readFile(cachePath, 'utf8').then(JSON.parse).catch(() => ({}));
  for (const it of items) {
    if (!it.source_url) continue;
    if (cache[it.source_url] == null && fetcher) {
      const res = await fetcher(it.source_url).catch(() => null);
      const html = res?.ok ? await res.text().catch(() => '') : '';
      const article = html.match(/<article\b[\s\S]*<\/article>/i)?.[0];
      cache[it.source_url] = html ? stripHtml(article || html).slice(0, 6000) : '';
    }
    it.source_text = cache[it.source_url] || '';
  }
  // Cache é só otimização: sem permissão de escrita, segue sem gravar.
  await mkdir(dirname(cachePath), { recursive: true })
    .then(() => writeFile(cachePath, JSON.stringify(cache)))
    .catch((e) => console.warn(`[corpus] cache não gravado (${e.code || e.message})`));
  return items;
}
