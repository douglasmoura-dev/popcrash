// Contratos compartilhados da inteligência visual (#145-#150).
// Um pedido visual (VisualRequest) sai do motor editorial, do A2UI ou do gerador de capas; o Visual Research Agent
// (#145) procura candidatos (biblioteca -> fontes oficiais -> busca licenciada), o Visual Validator (#146) dá o
// veredito, a Visual Asset Library (#147) guarda o que foi aprovado e o uso. Tudo roda na geração (fill-news /
// admin), nunca na visita do leitor. Código puro, sem I/O: os módulos de cada issue importam daqui.

export const CONTRACT_VERSION = 1;

/** Tipos de entidade que um recurso pode representar. */
export const ENTITY_KINDS = ['game', 'film', 'series', 'anime', 'person', 'character', 'company', 'product', 'event', 'concept'];
/** Para que a imagem vai ser usada (define tamanho mínimo e enquadramento padrão). */
export const PURPOSES = ['cover', 'inline', 'gallery', 'avatar', 'thumbnail', 'og'];
/** Enquadramento desejado. keyart = arte oficial de divulgação; scene = cena/still; product = objeto isolado. */
export const FRAMINGS = ['any', 'wide', 'portrait', 'closeup', 'product', 'group', 'scene', 'keyart'];
export const RATIOS = { '16:9': 16 / 9, '1.91:1': 1.91, '4:3': 4 / 3, '1:1': 1, '3:4': 3 / 4, '2:3': 2 / 3 };
/** Fontes conhecidas. official = loja/catálogo do dono dos direitos. */
export const SOURCES = {
  library: 'library',
  steam: 'official', epic: 'official', xbox: 'official', nintendo: 'official', playstation: 'official', tmdb: 'official', anilist: 'official', youtube: 'official',
  // Fotos do corpo da reportagem original copiadas para o R2 (fonte-midia, "Divulgação" com crédito "X via Site").
  fonte: 'official',
  commons: 'licensed', openverse: 'licensed', pexels: 'stock', unsplash: 'stock',
  r2_fallback: 'own', composed: 'own', ai: 'ai',
};

// Direitos de uso. Imagem pública NÃO é licenciada por padrão: sem status reconhecido, não publica.
//   licensed: licença livre verificada (CC0, PD, CC BY, CC BY-SA) com autor e página.
//   press_kit: arte oficial de divulgação (loja, catálogo, kit de imprensa), uso editorial com crédito.
//   stock: banco gratuito com licença própria (Pexels/Unsplash), crédito ao autor.
//   own: arte do PopCrash (montagem, arte do R2). ai_illustration: ilustração gerada, sempre rotulada.
export const RIGHTS = ['licensed', 'press_kit', 'stock', 'own', 'ai_illustration', 'unknown', 'revoked'];
const PUBLISHABLE = new Set(['licensed', 'press_kit', 'stock', 'own', 'ai_illustration']);
// CC BY e BY-SA (permitem recorte/montagem); ND e NC ficam de fora (capa é obra derivada e o site é comercial).
const FREE_LICENSE = /^(cc0|pdm?\b|public domain|dom[ií]nio p[uú]blico|(cc[- ]?)?by(-sa)?[- ]?\d)/i;

export const MIN_WIDTH = { cover: 1200, og: 1200, inline: 800, gallery: 640, avatar: 185, thumbnail: 320 };
const DEFAULT_FRAMING = { cover: 'wide', og: 'wide', inline: 'any', gallery: 'scene', avatar: 'portrait', thumbnail: 'any' };
const DEFAULT_RATIO = { cover: '16:9', og: '1.91:1', inline: '16:9', gallery: '16:9', avatar: '2:3', thumbnail: '1:1' };
export const MAX_COUNT = 8;

const str = (v, max = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const oneOf = (v, list, dflt) => (list.includes(v) ? v : dflt);
const int = (v, lo, hi, dflt) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : dflt);

/**
 * @typedef {{ name: string, kind: string, version?: string, aliases?: string[] }} Entity
 * @typedef {{
 *   entity: Entity, context: { title: string, niche: string, angle?: string, postId?: number },
 *   purpose: string, framing: string, ratio: string, count: number, minWidth: number,
 *   constraints: { allowStock: boolean, allowAi: boolean, allowUpscale: boolean, excludeUrls: string[], excludeHashes: string[] },
 *   budget: { maxExternalCalls: number, maxVisionCalls: number, timeoutMs: number },
 * }} VisualRequest
 */

/** Normaliza um pedido visual (entrada de IA ou de código). Lança erro se faltar a entidade. @returns {VisualRequest} */
export function visualRequest(input = {}) {
  const e = input.entity || {};
  const name = str(e.name, 120);
  if (!name) throw new Error('pedido visual sem entidade');
  const purpose = oneOf(input.purpose, PURPOSES, 'inline');
  const c = input.constraints || {};
  const b = input.budget || {};
  const list = (v, max) => (Array.isArray(v) ? v.map((x) => str(x, 500)).filter(Boolean).slice(0, max) : []);
  return {
    entity: {
      name,
      kind: oneOf(e.kind, ENTITY_KINDS, 'concept'),
      ...(str(e.version, 60) ? { version: str(e.version, 60) } : {}),
      aliases: list(e.aliases, 5),
    },
    context: {
      title: str(input.context?.title, 200),
      niche: str(input.context?.niche, 30),
      ...(str(input.context?.angle, 200) ? { angle: str(input.context.angle, 200) } : {}),
      ...(Number.isInteger(input.context?.postId) ? { postId: input.context.postId } : {}),
    },
    purpose,
    framing: oneOf(input.framing, FRAMINGS, DEFAULT_FRAMING[purpose]),
    ratio: Object.hasOwn(RATIOS, input.ratio) ? input.ratio : DEFAULT_RATIO[purpose],
    count: int(input.count, 1, MAX_COUNT, 1),
    minWidth: Math.max(MIN_WIDTH[purpose], int(input.minWidth, 0, 4000, 0)),
    constraints: {
      allowStock: c.allowStock !== false && purpose !== 'avatar',
      allowAi: c.allowAi === true, // ilustração por IA só quando o pedido diz (conceito, não evidência)
      allowUpscale: c.allowUpscale !== false,
      excludeUrls: list(c.excludeUrls, 200),
      excludeHashes: list(c.excludeHashes, 200),
    },
    budget: {
      maxExternalCalls: int(b.maxExternalCalls, 0, 50, 12),
      maxVisionCalls: int(b.maxVisionCalls, 0, 10, 3),
      timeoutMs: int(b.timeoutMs, 1000, 120000, 45000),
    },
  };
}

/** Chave estável do pedido (cache de pesquisa): mesma entidade/versão/finalidade/enquadramento = mesma busca. */
export function requestKey(r) {
  const n = (s = '') => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return [r.entity.kind, n(r.entity.name), n(r.entity.version || ''), r.purpose, r.framing].join('|');
}

/**
 * Candidato devolvido por um adaptador de busca. url vem SEMPRE de uma API/página da fonte, nunca do LLM.
 * @typedef {{ url: string, source: string, sourcePage: string, credit: string, license: string, rights: string,
 *   title?: string, about?: string, evidence?: string, width?: number, height?: number, query: string, rank?: number }} Candidate
 */
export function candidate(input = {}) {
  const url = str(input.url, 1000);
  if (!/^https:\/\//.test(url)) return null;
  const source = Object.hasOwn(SOURCES, input.source) ? input.source : null;
  if (!source) return null;
  return {
    url,
    source,
    sourcePage: /^https:\/\//.test(input.sourcePage || '') ? str(input.sourcePage, 1000) : '',
    credit: str(input.credit, 200),
    license: str(input.license, 120),
    rights: rightsFor(source, input.license, input.rights),
    title: str(input.title, 200),
    about: str(input.about, 400),
    // Descrição + categorias da fonte (Commons), sem o título: segunda prova da identidade de pessoas.
    evidence: str(input.evidence, 600),
    ...(Number.isInteger(input.width) ? { width: input.width } : {}),
    ...(Number.isInteger(input.height) ? { height: input.height } : {}),
    query: str(input.query, 200),
    rank: Number.isFinite(input.rank) ? input.rank : 0,
  };
}

/** Direito de uso deduzido da fonte (e da licença, para Commons/Openverse). Desconhecido = não publica. */
export function rightsFor(source, license = '', declared) {
  if (declared === 'revoked') return 'revoked';
  const kind = SOURCES[source];
  if (kind === 'official') return 'press_kit';
  if (kind === 'licensed') return FREE_LICENSE.test(license) ? 'licensed' : 'unknown';
  if (kind === 'stock') return 'stock';
  if (kind === 'own') return 'own';
  if (kind === 'ai') return 'ai_illustration';
  if (kind === 'library') return RIGHTS.includes(declared) ? declared : 'unknown';
  return 'unknown';
}

/** Pode ir ao ar: direito reconhecido + crédito + página de origem (exceto arte própria). */
export function canPublish(c) {
  if (!PUBLISHABLE.has(c?.rights)) return false;
  if (c.rights === 'own') return true;
  if (c.rights === 'ai_illustration') return /ia|ilustra/i.test(c.credit || '');
  return Boolean(c.credit && c.sourcePage);
}

// Veredito do validador (#146). Cada checagem diz o método (rule/hash/clip/vision) para medir custo e acerto.
export const CHECKS = ['identity', 'relevance', 'resolution', 'quality', 'duplicate', 'framing', 'provenance', 'rights'];
/** Checagens que, se falharem, bloqueiam sempre (nunca publicar imagem errada ou sem direito). */
export const BLOCKING = new Set(['identity', 'rights', 'provenance', 'resolution', 'duplicate']);

/**
 * @typedef {{ pass: boolean, score?: number, method: 'rule'|'hash'|'clip'|'vision'|'skip', reason?: string }} Check
 * @typedef {{ ok: boolean, score: number, checks: Record<string, Check>, phash?: string, width?: number, height?: number, focal?: {x:number,y:number} }} Verdict
 */
export function verdict(checks, extra = {}) {
  const entries = Object.entries(checks);
  const blocked = entries.some(([k, c]) => BLOCKING.has(k) && !c.pass);
  const scored = entries.filter(([, c]) => Number.isFinite(c.score));
  const score = scored.length ? scored.reduce((s, [, c]) => s + c.score, 0) / scored.length : (blocked ? 0 : 1);
  return { ok: !blocked && entries.every(([, c]) => c.pass), score: Math.round(score * 1000) / 1000, checks, ...extra };
}

/**
 * Recurso da biblioteca (#147). url = endereço público servido (R2 quando a licença deixa guardar; senão o original).
 * @typedef {{ id: number, sha256: string, phash: string, url: string, originalUrl: string, source: string, sourcePage: string,
 *   credit: string, license: string, rights: string, width: number, height: number, mime: string,
 *   focal: {x:number,y:number}|null, entities: Entity[], framing: string, variants: Record<string,string>,
 *   status: 'active'|'revoked'|'expired', checkedAt: string, uses: number }} Asset
 */

/** Imagem resolvida que vai para o documento/superfície A2UI (o renderer só vê isto, nunca o pedido). */
export function resolvedImage(asset, alt) {
  if (!asset?.url || !canPublish(asset)) return null;
  return {
    url: asset.url,
    width: asset.width || 0,
    height: asset.height || 0,
    alt: str(alt, 200) || str(asset.entities?.[0]?.name, 200),
    credito: asset.credit,
    licenca: asset.license || asset.rights,
    pagina: asset.sourcePage || '',
    ...(asset.focal ? { focal: asset.focal } : {}),
    ...(asset.rights === 'ai_illustration' ? { ilustracao: true } : {}),
    ...(asset.id ? { assetId: asset.id } : {}),
  };
}

// Custo por matéria (#150): conta chamadas externas, visão, tokens, cache e tempo. Valores em USD estimados.
export function ledger() {
  const t0 = Date.now();
  const n = { externalCalls: 0, visionCalls: 0, llmCalls: 0, tokens: 0, usd: 0, cacheHits: 0, cacheMisses: 0, bytesStored: 0, failures: 0 };
  return {
    add(kind, qty = 1, usd = 0) { if (Object.hasOwn(n, kind)) n[kind] += qty; n.usd += usd; },
    // Busca externa esgotada: a pesquisa para. Visão esgotada só desliga a visão (canVision), não a busca.
    over(budget) { return n.externalCalls >= budget.maxExternalCalls; },
    canVision(budget) { return n.visionCalls < budget.maxVisionCalls; },
    snapshot() { return { ...n, usd: Math.round(n.usd * 1e6) / 1e6, ms: Date.now() - t0 }; },
  };
}

/**
 * Resultado do agente (#145). abstained = nada adequado com direito comprovado (reportado à parte nas evals).
 * @typedef {{ request: VisualRequest, assets: Asset[], abstained: boolean, reason?: string, cost: ReturnType<ReturnType<typeof ledger>['snapshot']> }} VisualResult
 */

// Direções de arte da capa (#149). ai_concept só com pedido explícito e rótulo "ilustração".
export const COVER_DIRECTIONS = ['cinematic', 'tech', 'comparison', 'collage', 'minimal', 'character', 'product', 'ai_concept'];
