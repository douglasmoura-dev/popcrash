// Integração do pipeline visual (#145-#147) no fill-news, atrás da flag VISUAL_AGENT:
//   off (padrão): nada muda.
//   shadow: o caminho atual escolhe a capa; o agente roda ao lado, aquece a biblioteca e só registra no log
//           o que teria escolhido ([visual] sombra), para as evals compararem.
//   on: o agente escolhe a capa primeiro; sem resultado, cai no caminho atual (matéria nunca fica sem capa).
// Tudo na geração; nada na visita do leitor.
import { visualRequest, ledger as newLedger } from './contracts.mjs';
import { research, llmPlanner } from './research.mjs';
import { validate as validateImage } from './validate.mjs';
import { recordUse } from './library.mjs';
import { fetchImage } from './fetch-image.mjs';
import { composeCover, directionFor } from './cover-engine.mjs';
import { createHash } from 'node:crypto';

// Motor de capas (#149) no fill-news: VISUAL_COVER_ENGINE=1 compõe a capa editorial com as fotos do agente.
export const engineOn = (env = process.env.VISUAL_COVER_ENGINE) => env === '1';

export const visualMode = (env = process.env.VISUAL_AGENT) => (['shadow', 'on'].includes(env) ? env : 'off');

// Tipo de entidade padrão pelo nicho (o pedido estruturado pode trazer outro).
const KIND_BY_NICHE = { games: 'game', filmes: 'film', animes: 'anime', tech_ai: 'product', cultura_pop: 'concept' };
export const kindFor = (niche) => KIND_BY_NICHE[niche] || 'concept';

/** Biblioteca disponível no banco? Sem as tabelas, o agente roda sem cache (só busca + validação). */
export async function libraryReady(db) {
  try {
    const [r] = await db.unsafe("select to_regclass('visual_assets') is not null as ok");
    return Boolean(r?.ok);
  } catch { return false; }
}

/**
 * Monta as dependências do agente com o que o fill-news já tem.
 * askVision(url, pergunta) -> texto; parseYes(texto) -> boolean (cover-check.mjs). ask = askText (roteador free-first).
 */
export async function buildDeps({ db, ask, askVision, parseYes, store, clip = null, log = (m) => console.log(`[visual] ${m}`) }) {
  const useDb = db && (await libraryReady(db)) ? db : null;
  if (!useDb) log('biblioteca indisponível (tabelas não criadas): rodando sem cache');
  const vision = askVision ? async (url, q) => parseYes(await askVision(url, q)) : null;
  return {
    db: useDb,
    store,
    fetchImage: (url) => fetchImage(url),
    planner: ask ? llmPlanner(ask) : undefined,
    validate: (cand, req, ctx) => validateImage(cand, req, { ...ctx, clip, vision }),
    log,
  };
}

const toOldCover = (a) => ({
  cover_url: a.url,
  cover_credit: a.credit,
  cover_license: a.license || a.rights,
  cover_source_url: a.sourcePage || null,
  assetId: a.id || null,
});

/** Pedido de capa a partir da saída da IA (image_query = nome oficial do assunto). */
export function coverRequest(query, out, niche, extra = {}) {
  return visualRequest({
    entity: { name: query, kind: kindFor(niche) },
    context: { title: out.title || '', niche },
    purpose: 'cover', count: 1, ...extra,
  });
}

/**
 * Capa pelo agente: 1 consulta = capa única; 2-3 consultas = montagem (compose) com crédito de todas.
 * Devolve { cover (formato antigo de posts) | null, results, cost }.
 */
export async function agentCover(queries, out, niche, deps, { compose, credit } = {}) {
  const cost = newLedger();
  const results = [];
  const picked = [];
  const usedHashes = [];
  for (const q of queries) {
    const req = coverRequest(q, out, niche, { constraints: { excludeHashes: usedHashes } });
    const r = await research(req, { ...deps, ledger: cost });
    results.push({ query: q, from: r.from, abstained: r.abstained, reason: r.reason || null });
    const a = r.assets[0];
    if (!a) { if (picked.length === 0) break; continue; }
    picked.push(a);
    if (a.phash) usedHashes.push(a.phash);
  }
  let cover = null;
  if (picked.length && deps.engine) cover = await editorialCover(picked, out, niche, deps).catch((e) => {
    deps.log?.(`motor de capas falhou (${e.message}); usando foto/montagem`);
    return null;
  });
  if (!cover && picked.length > 1 && compose) {
    try {
      const url = await compose(picked.map((a) => a.url));
      if (url) cover = { cover_url: url, ...credit(picked.map(toOldCover)), assetIds: picked.map((a) => a.id).filter(Boolean) };
    } catch (e) { deps.log?.(`montagem falhou (${e.message}); usando capa única`); }
  }
  if (!cover && picked[0]) cover = { ...toOldCover(picked[0]), assetIds: [picked[0].id].filter(Boolean) };
  return { cover, results, cost: cost.snapshot() };
}

const recentDirections = []; // por rodada: evita a mesma direção em matérias seguidas

/**
 * Capa editorial (#149) com as fotos aprovadas: direção por regra, composição Sharp/SVG, upload no R2.
 * deps.engine = { prefix: 'capas' | 'sombra' }. Crédito = créditos das fotos de origem. Sem R2, devolve null.
 */
export async function editorialCover(picked, out, niche, deps, { credit = joinCredits } = {}) {
  if (!deps.store) return null;
  const assets = [];
  for (const a of picked.slice(0, 3)) {
    assets.push({ buf: await deps.fetchImage(a.url), rights: a.rights, credit: a.credit, sourcePage: a.sourcePage, license: a.license, ...(a.focal ? { focal: a.focal } : {}) });
  }
  const entities = picked.map((a) => ({ kind: a.entities?.[0]?.kind || kindFor(niche) }));
  const direction = directionFor({ title: out.title, niche }, entities, { recent: recentDirections, assets });
  const { main, spec } = await composeCover({ direction, assets, title: out.title, niche, sizes: ['main'] });
  const tag = createHash('sha1').update(`${out.title}|${picked.map((a) => a.url).join('|')}`).digest('hex').slice(0, 12);
  const url = await deps.store(`${deps.engine.prefix || 'capas'}/${tag}-${direction}-${spec.id}.jpg`, main, 'image/jpeg');
  if (!url) return null;
  recentDirections.unshift(direction);
  recentDirections.length = Math.min(recentDirections.length, 4);
  return { cover_url: url, ...credit(picked.map(toOldCover)), assetIds: picked.map((a) => a.id).filter(Boolean), direction };
}

function joinCredits(covers) {
  const uniq = (xs) => [...new Set(xs.filter(Boolean))];
  return {
    cover_credit: uniq(covers.map((c) => c.cover_credit)).join(' | '),
    cover_license: uniq(covers.map((c) => c.cover_license)).join(' | '),
    cover_source_url: covers[0]?.cover_source_url || null,
  };
}

/** Depois de gravar a matéria: histórico de uso na biblioteca. */
export async function recordCoverUse(db, cover, postId) {
  if (!db || !postId) return;
  for (const id of cover?.assetIds || []) await recordUse(db, id, postId, 'cover').catch(() => {});
}

/** Linha de log comparável entre caminho atual e agente (lida pelas evals #150). */
export function shadowLine(title, current, agent) {
  return `[visual] sombra ${JSON.stringify({
    titulo: String(title).slice(0, 120),
    atual: current?.cover_url || null,
    agente: agent.cover?.cover_url || null,
    igual: Boolean(current?.cover_url && current.cover_url === agent.cover?.cover_url),
    direcao: agent.cover?.direction || null,
    consultas: agent.results,
    custo: agent.cost,
  })}`;
}
