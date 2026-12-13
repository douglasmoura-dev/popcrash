// Visual Validator (#146): dá o veredito de um candidato (contracts.candidate) para um pedido (contracts.visualRequest).
// Ordem Free First, do mais barato ao mais caro, parando no primeiro bloqueio:
//   1. regra (grátis, sem download): direitos, proveniência (host da fonte), URL excluída, nome fraco (ícone/logo)
//   2. bytes (já baixados pelo agente com scripts/visual/fetch-image.mjs, ou fetchImage injetado) + Sharp: resolução, nitidez/entropia, enquadramento, ponto focal, dHash/pHash (duplicata)
//   3. identidade por texto (nome/versão no título da fonte)
//   4. CLIP/SigLIP via ONNX (opcional, injetado) só se a identidade ficou em dúvida
//   5. modelo de visão (injetado, ex.: askVision da NVIDIA) só se ainda em dúvida e dentro do orçamento
// Sem CLIP e sem visão, dúvida = recusa (nunca publicar imagem errada). Nada aqui roda na visita do leitor.
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { canPublish, verdict, SOURCES, RATIOS } from './contracts.mjs';
import { isPublicHttps } from '../safe-url.mjs';
import { weakCoverName } from '../cover-filter.mjs';
import { norm } from '../official-art.mjs';

export const DUP_DISTANCE = Number(process.env.VISUAL_DUP_DISTANCE || 10); // bits de 64 (pHash)
const MIN_SHARPNESS = Number(process.env.VISUAL_MIN_SHARPNESS || 3); // desvio do Laplaciano em 512px
const MIN_ENTROPY = Number(process.env.VISUAL_MIN_ENTROPY || 3); // bits; logo em fundo chapado fica abaixo
const MIN_KEEP = 0.5; // recorte para a proporção pedida não pode jogar fora mais da metade da imagem

// Hosts de onde cada fonte serve imagem. A URL precisa vir da API da fonte: host fora da lista = recusa
// (é o que impede URL inventada por LLM). Openverse agrega vários hosts: exige página de origem.
// VISUAL_EXTRA_HOSTS="fonte:host,fonte:host" amplia sem deploy de código.
const HOSTS = {
  steam: ['steamstatic.com', 'steampowered.com', 'akamaihd.net', 'steamcommunity.com'],
  xbox: ['s-microsoft.com', 'xboxlive.com', 'microsoft.com', 'xbox.com'],
  nintendo: ['nintendo.com', 'nintendo.net', 'nintendo-europe.com', 'nintendo.de', 'nintendo.co.uk'],
  playstation: ['playstation.com', 'playstation.net', 'sonyentertainmentnetwork.com'],
  tmdb: ['tmdb.org', 'themoviedb.org'],
  anilist: ['anilist.co'],
  youtube: ['ytimg.com', 'youtube.com'],
  commons: ['wikimedia.org'],
  pexels: ['pexels.com'],
  unsplash: ['unsplash.com'],
  r2_fallback: ['popcrash.com.br'],
  composed: ['popcrash.com.br'],
  ai: ['popcrash.com.br'],
  library: ['popcrash.com.br'],
};
for (const pair of (process.env.VISUAL_EXTRA_HOSTS || '').split(',')) {
  const [src, host] = pair.split(':').map((s) => s?.trim());
  if (src && host && HOSTS[src]) HOSTS[src].push(host);
}
const hostOk = (url, source) => {
  if (source === 'openverse') return true;
  const h = new URL(url).hostname.toLowerCase();
  return (HOSTS[source] || []).some((d) => h === d || h.endsWith(`.${d}`));
};

// ---------- hashes ----------
const gray = (bytes, w, h) => sharp(bytes, { limitInputPixels: 100_000_000 }).rotate().flatten({ background: '#fff' })
  .grayscale().resize(w, h, { fit: 'fill' }).raw().toBuffer();
const toHex = (bits) => {
  let hex = '';
  for (let i = 0; i < 64; i += 4) hex += ((bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3]).toString(16);
  return hex;
};

/** dHash 64 bits (gradiente horizontal em 9x8). Rápido, bom para cópia redimensionada/recomprimida. */
export async function dhash(bytes) {
  const px = await gray(bytes, 9, 8);
  const bits = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits.push(px[y * 9 + x] < px[y * 9 + x + 1] ? 1 : 0);
  return toHex(bits);
}

// DCT-II 1D em 32 pontos (tabela de cossenos calculada uma vez).
const N = 32;
const COS = Array.from({ length: 8 }, (_, u) => Array.from({ length: N }, (_, x) => Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N))));
/** pHash 64 bits (DCT 32x32, 8x8 de baixa frequência sem o DC, limiar na mediana). Resiste a brilho/contraste. */
export async function phash(bytes) {
  const px = await gray(bytes, N, N);
  const rows = Array.from({ length: N }, (_, y) => COS.map((c) => c.reduce((s, k, x) => s + k * px[y * N + x], 0)));
  const coef = [];
  for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) coef.push(COS[u].reduce((s, k, y) => s + k * rows[y][v], 0));
  const ac = coef.slice(1);
  const median = [...ac].sort((a, b) => a - b)[Math.floor(ac.length / 2)];
  return toHex(coef.map((c, i) => (i === 0 ? 0 : c > median ? 1 : 0)));
}

/** Distância de Hamming entre dois hashes hex de mesmo tamanho (Infinity se inválidos). */
export function hamming(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || !/^[0-9a-f]+$/i.test(a + b)) return Infinity;
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

// ---------- análise da imagem (Sharp, CPU) ----------
/** Medidas determinísticas: tamanho, nitidez (Laplaciano), entropia e ponto focal (atenção do Sharp). */
export async function analyze(bytes) {
  const img = sharp(bytes, { limitInputPixels: 100_000_000 }).rotate();
  const meta = await img.metadata();
  const swap = (meta.orientation || 1) >= 5;
  const width = (swap ? meta.height : meta.width) || 0;
  const height = (swap ? meta.width : meta.height) || 0;
  const small = await img.clone().flatten({ background: '#fff' }).grayscale()
    .resize(512, 512, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  // stats() lê a entrada, não o pipeline: o Laplaciano precisa ser materializado antes.
  const edges = await sharp(small).convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0], offset: 128 }).png().toBuffer();
  const lap = await sharp(edges).stats();
  const { entropy } = await sharp(small).stats();
  // Ponto focal: janela quadrada escolhida pela estratégia "attention" (pele, saturação, contraste).
  let focal = { x: 0.5, y: 0.5 };
  if (width && height && width !== height) {
    const side = 256;
    const sw = width > height ? Math.round((side * width) / height) : side;
    const sh = width > height ? side : Math.round((side * height) / width);
    const { info } = await img.clone().resize(sw, sh, { fit: 'fill' }).resize(side, side, { fit: 'cover', position: sharp.strategy.attention })
      .toBuffer({ resolveWithObject: true });
    const left = -(info.cropOffsetLeft || 0);
    const top = -(info.cropOffsetTop || 0);
    focal = { x: round((left + side / 2) / sw), y: round((top + side / 2) / sh) };
  }
  return { width, height, mime: meta.format ? `image/${meta.format}` : '', sharpness: round(lap.channels[0].stdev), entropy: round(entropy), focal };
}
const round = (n) => Math.round(n * 1000) / 1000;

// ---------- identidade por texto ----------
const NUM = /^\d{1,2}$/; // número de sequência (2, 6); anos (2026) não contam
/**
 * Compara a entidade com o texto que a fonte deu ao candidato (título, descrição, nome do arquivo).
 * match: todas as palavras do nome (ou de um apelido) estão no texto e nenhum número de sequência diverge.
 * conflict: nome bate mas a sequência é outra (GTA V numa notícia de GTA 6).
 * unknown: nada conclusivo.
 */
export function identityByText(entity, cand) {
  const text = [cand.title, cand.about, fileName(cand.url), fileName(cand.sourcePage)].join(' ');
  const have = norm(text);
  const haveSet = new Set(have);
  const names = [entity.name, ...(entity.aliases || [])].map((n) => norm(n)).filter((w) => w.length);
  let best = 'unknown';
  for (const words of names) {
    const base = words.filter((w) => !NUM.test(w));
    if (!base.length || !base.every((w) => haveSet.has(w))) continue;
    const want = words.filter((w) => NUM.test(w));
    const seq = sequelAfter(base, have);
    if (want.length && seq && !want.includes(seq)) { best = best === 'match' ? best : 'conflict'; continue; }
    if (want.length && !want.every((w) => haveSet.has(w))) continue;
    if (!want.length && seq) { best = best === 'match' ? best : 'conflict'; continue; }
    best = 'match';
  }
  if (best === 'match' && entity.version) {
    const v = norm(entity.version);
    if (v.every((w) => haveSet.has(w))) return 'match';
    // versão pedida "S26" e texto com "S24" (mesmo prefixo, outro número) = outra versão
    const prefix = (w) => w.replace(/\d+/g, '#');
    const clash = v.some((w) => /\d/.test(w) && /[a-z]/.test(w) && !haveSet.has(w) && have.some((h) => h !== w && prefix(h) === prefix(w)));
    return clash ? 'conflict' : 'unknown';
  }
  return best;
}
function fileName(url = '') {
  try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || '').replace(/\.[a-z0-9]{2,4}$/i, ' '); } catch { return ''; }
}
// Número logo depois do nome ("grand theft auto 5 ..." -> "5").
function sequelAfter(base, have) {
  const last = base[base.length - 1];
  for (let i = 0; i < have.length - 1; i++) if (have[i] === last && NUM.test(have[i + 1])) return have[i + 1];
  return null;
}

function relevanceByText(context, cand) {
  const words = norm(`${context.title || ''} ${context.angle || ''}`);
  if (!words.length) return 0.5;
  const have = new Set(norm([cand.title, cand.about, fileName(cand.url)].join(' ')));
  return round(words.filter((w) => have.has(w)).length / words.length);
}

// ---------- enquadramento ----------
/** Quanto da imagem sobra ao recortar para a proporção pedida (1 = nada perdido). */
export const keptArea = (w, h, ratio) => {
  const a = w / h;
  const t = RATIOS[ratio] || 16 / 9;
  return round(Math.min(a, t) / Math.max(a, t));
};
function framingCheck(req, { width, height }) {
  const kept = keptArea(width, height, req.ratio);
  const a = width / height;
  if (req.framing === 'portrait' && a > 1.05) return { pass: false, score: kept, method: 'rule', reason: 'pedido retrato, imagem horizontal' };
  if (req.framing === 'wide' && a < 0.95) return { pass: false, score: kept, method: 'rule', reason: 'pedido horizontal, imagem em pé' };
  if (kept < MIN_KEEP) return { pass: false, score: kept, method: 'rule', reason: `recorte para ${req.ratio} perderia ${Math.round((1 - kept) * 100)}%` };
  return { pass: true, score: kept, method: 'rule' };
}

// ---------- pergunta para CLIP/visão ----------
const subjectOf = (req) => [req.entity.name, req.entity.version].filter(Boolean).join(' ');
export function visionQuestion(req) {
  return `Notícia: "${req.context.title}". Tema: "${subjectOf(req)}" (${req.entity.kind}). ` +
    'Esta imagem mostra exatamente esse tema (o próprio jogo, filme, série, pessoa, produto ou empresa, na versão certa; ' +
    'não outro parecido, não outra edição/sequência, não um ícone, logo sozinho, gráfico, mapa ou objeto avulso da marca) ' +
    'e serve para ilustrar a notícia? Termine a resposta com SIM ou NAO.';
}
const CLIP_NEGATIVES = ['a logo or app icon', 'a chart, diagram or map', 'a screenshot of text', 'an unrelated photo'];

/**
 * Valida um candidato.
 * @param {import('./contracts.mjs').Candidate} cand
 * @param {import('./contracts.mjs').VisualRequest} req
 * @param {{ bytes?: Buffer, fetchImage?: (url:string)=>Promise<Buffer>, known?: string[] | { phashes?: string[] },
 *   clip?: { score(bytes: Buffer, labels: string[]): Promise<number[]> } | null,
 *   vision?: ((url: string, question: string) => Promise<boolean>) | null,
 *   ledger?: ReturnType<typeof import('./contracts.mjs').ledger> }} [opts]
 * @returns {Promise<import('./contracts.mjs').Verdict>} veredito; `bytes` (não enumerável) traz a imagem baixada.
 */
export async function validate(cand, req, opts = {}) {
  const { fetchImage = null, known = [], clip = null, vision = null, ledger = null, visionUsd = 0 } = opts;
  const knownHashes = Array.isArray(known) ? known : known.phashes || [];
  const checks = {};
  const stop = (extra) => verdict(checks, extra);

  // 1. Regras sem download
  if (!cand?.url || !req?.entity) return verdict({ provenance: { pass: false, method: 'rule', reason: 'candidato ou pedido inválido' } });
  let rights = canPublish(cand);
  let rightsWhy = rights ? undefined : `direito "${cand.rights}" sem crédito/página ou não publicável`;
  if (rights && cand.rights === 'stock' && !req.constraints.allowStock) { rights = false; rightsWhy = 'pedido não aceita banco de imagens'; }
  if (rights && cand.rights === 'ai_illustration' && !req.constraints.allowAi) { rights = false; rightsWhy = 'pedido não aceita ilustração de IA'; }
  checks.rights = { pass: rights, method: 'rule', ...(rightsWhy ? { reason: rightsWhy } : {}) };

  let prov = isPublicHttps(cand.url) && Object.hasOwn(SOURCES, cand.source);
  let provWhy = prov ? '' : 'url não pública ou fonte desconhecida';
  if (prov && !hostOk(cand.url, cand.source)) { prov = false; provWhy = `host ${new URL(cand.url).hostname} não é da fonte ${cand.source}`; }
  if (prov && SOURCES[cand.source] !== 'own' && !cand.sourcePage) { prov = false; provWhy = 'sem página de origem'; }
  checks.provenance = { pass: prov, method: 'rule', ...(provWhy ? { reason: provWhy } : {}) };

  if (req.constraints.excludeUrls.includes(cand.url)) checks.duplicate = { pass: false, method: 'rule', reason: 'url já usada' };
  const weak = weakCoverName(cand.url) || weakCoverName(cand.title || '');
  if (weak && req.framing !== 'product') checks.quality = { pass: false, method: 'rule', reason: 'nome indica ícone/logo/gráfico/mapa' };

  let textId = identityByText(req.entity, cand);
  const own = SOURCES[cand.source] === 'own';
  if (textId === 'conflict') checks.identity = { pass: false, score: 0, method: 'rule', reason: 'outra versão/sequência da entidade' };
  if (!checks.rights.pass || !checks.provenance.pass || checks.duplicate || checks.identity) return stop({});

  // 2. Download único + Sharp
  let bytes = opts.bytes;
  if (!bytes) {
    try {
      if (!fetchImage) throw new Error('sem bytes nem fetchImage');
      bytes = await fetchImage(cand.url);
      ledger?.add('externalCalls');
    } catch (e) {
      ledger?.add('failures');
      checks.resolution = { pass: false, method: 'rule', reason: `não abriu: ${e.message}` };
      return stop({});
    }
  }
  let info;
  try { info = await analyze(bytes); } catch (e) {
    checks.resolution = { pass: false, method: 'rule', reason: `imagem inválida: ${e.message}` };
    return stop({});
  }
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const [ph, dh] = await Promise.all([phash(bytes), dhash(bytes)]);
  const a = info.width / (info.height || 1);
  const framing = a >= 1.3 ? 'wide' : a <= 0.85 ? 'portrait' : 'any'; // enquadramento detectado (a biblioteca grava)
  const extra = { phash: ph, dhash: dh, sha256, width: info.width, height: info.height, mime: info.mime, focal: info.focal, framing };
  const out = (v) => Object.defineProperty(v, 'bytes', { value: bytes, enumerable: false });

  const small = info.width < req.minWidth;
  checks.resolution = small
    ? { pass: false, score: round(info.width / req.minWidth), method: 'rule', reason: `${info.width}px < ${req.minWidth}px${req.constraints.allowUpscale ? ' (ampliável)' : ''}` }
    : { pass: true, score: 1, method: 'rule' };

  if (!checks.quality) {
    const sharpOk = info.sharpness >= MIN_SHARPNESS;
    const entOk = info.entropy >= MIN_ENTROPY;
    checks.quality = {
      pass: sharpOk && entOk,
      score: round(Math.min(1, info.sharpness / (MIN_SHARPNESS * 3)) * 0.5 + Math.min(1, info.entropy / 7) * 0.5),
      method: 'rule',
      ...(!sharpOk ? { reason: `borrada (nitidez ${info.sharpness})` } : !entOk ? { reason: `pouca informação (entropia ${info.entropy})` } : {}),
    };
  }
  checks.framing = framingCheck(req, info);

  const hashes = [...knownHashes, ...req.constraints.excludeHashes].filter(Boolean);
  const near = hashes.map((h) => hamming(ph, h)).reduce((m, d) => Math.min(m, d), Infinity);
  checks.duplicate = near <= DUP_DISTANCE
    ? { pass: false, score: 0, method: 'hash', reason: `pHash a ${near} bits de imagem já usada` }
    : { pass: true, score: 1, method: 'hash' };
  if (!checks.resolution.pass || !checks.duplicate.pass) return out(stop(extra));

  // 3-5. Identidade e relevância: texto -> CLIP -> visão
  const rel = relevanceByText(req.context, cand);
  if (own) {
    // arte própria (montagem, genérica do R2) não mostra a entidade: identidade não se aplica, relevância vem do pedido
    checks.identity = { pass: true, method: 'skip', reason: 'arte própria' };
    checks.relevance = { pass: true, score: rel, method: 'rule' };
    return out(stop(extra));
  }
  // Oficial com o nome certo é a própria arte do produto. Banco/Commons com o nome no título ainda é "provável".
  const official = SOURCES[cand.source] === 'official';
  if (textId === 'match' && (official || cand.source === 'library')) {
    checks.identity = { pass: true, score: 1, method: 'rule' };
    checks.relevance = { pass: true, score: Math.max(rel, 0.5), method: 'rule' };
    return out(stop(extra));
  }

  let decided = null; // { pass, score, method, reason }
  if (clip) {
    try {
      const labels = [`a picture of ${subjectOf(req)}`, ...CLIP_NEGATIVES];
      const p = await clip.score(bytes, labels);
      const pos = p[0];
      if (pos >= 0.6) decided = { pass: true, score: round(pos), method: 'clip' };
      else if (pos <= 0.2) decided = { pass: false, score: round(pos), method: 'clip', reason: 'CLIP não reconhece a entidade' };
    } catch (e) {
      ledger?.add('failures');
    }
  }
  let localVision = 0;
  const visionLeft = () => (ledger?.canVision ? ledger.canVision(req.budget)
    : (ledger ? ledger.snapshot().visionCalls : localVision) < req.budget.maxVisionCalls);
  if (!decided && vision && visionLeft()) {
    try {
      localVision++;
      ledger?.add('visionCalls', 1, visionUsd);
      const yes = await vision(cand.url, visionQuestion(req));
      decided = { pass: Boolean(yes), score: yes ? 0.9 : 0, method: 'vision', ...(yes ? {} : { reason: 'visão recusou' }) };
    } catch (e) {
      ledger?.add('failures');
    }
  }
  if (!decided && textId === 'match' && !clip && !vision) {
    // sem CLIP e sem visão configurados (mesmo comportamento de hoje sem modelo de visão): nome no título basta
    decided = { pass: true, score: 0.6, method: 'rule', reason: 'só texto (sem CLIP/visão)' };
  }
  checks.identity = decided || { pass: false, score: 0, method: 'rule', reason: 'identidade não confirmada' };
  checks.relevance = checks.identity.pass
    ? { pass: true, score: Math.max(rel, checks.identity.score ?? 0.5), method: checks.identity.method }
    : { pass: false, score: rel, method: checks.identity.method, reason: 'depende da identidade' };
  return out(stop(extra));
}
