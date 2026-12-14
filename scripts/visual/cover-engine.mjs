// Motor de capas editoriais (#149): um "diretor de arte" determinístico. Recebe fotos reais já autorizadas
// (bytes + direito de uso), escolhe uma direção editorial e compõe a capa com Sharp + SVG: recorte pelo ponto
// focal, remoção de fundo liso (produto em estúdio), gradientes, luz, tratamento de cor, grão e a marca PopCrash.
// Sem rede e sem IA: o mesmo pedido (fotos + direção + semente) gera sempre a mesma capa. Roda na geração
// (fill-news, /admin), nunca na visita do leitor. Ilustração por IA só entra como direção ai_concept e sai
// sempre com o selo "ILUSTRAÇÃO GERADA POR IA" gravado na imagem.
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { canPublish, COVER_DIRECTIONS } from './contracts.mjs';
import { SYMBOL_PNG, LOGO_MONO_PNG, AI_LABEL_PNG } from './brand-mark.mjs';

export const ENGINE_VERSION = 1;
export { COVER_DIRECTIONS };
export const SIZES = { main: [1200, 630], og: [1200, 630], mobile: [1080, 1350], preview: [600, 315] };
const INK = '#0E0E0E', ORANGE = '#FF6A00', AMBER = '#FFB000';

/** Nome em português de cada direção (admin e logs). */
export const DIRECTION_LABEL = {
  cinematic: 'Cinematográfica', tech: 'Tecnológica', comparison: 'Comparativa', collage: 'Colagem',
  minimal: 'Minimalista', character: 'Foco no personagem', product: 'Foco no produto', ai_concept: 'Ilustração conceitual (IA)',
};

// ---------- escolha da direção (regras, sem IA) ----------

const VERSUS = /\b(vs\.?|versus|x|contra|ou|compar\w*|duelo|briga|rival\w*)\b/i;
const TECH_NICHES = new Set(['tech_ai', 'tecnologia', 'tech', 'ciencia']);
const SCREEN_KINDS = new Set(['game', 'film', 'series', 'anime', 'event']);

/**
 * Direções que servem para a matéria, da mais adequada para a menos. Só regras: quantidade de imagens/entidades,
 * tipo da entidade, nicho, título e se a imagem é de produto em fundo liso.
 * @param {{ title?: string, niche?: string }} post
 * @param {{ kind?: string }[]} entities
 * @param {{ rights?: string, plainBg?: boolean }[]} assets
 */
export function rankDirections(post = {}, entities = [], assets = []) {
  if (assets.length && assets.every((a) => a.rights === 'ai_illustration')) return ['ai_concept'];
  const kinds = entities.map((e) => e?.kind).filter(Boolean);
  if (assets.length >= 3) return ['collage', 'comparison', 'cinematic', 'minimal'];
  if (assets.length === 2) return pairRank(String(post.title || ''), kinds);
  return singleRank(kinds[0] || '', TECH_NICHES.has(post.niche), Boolean(assets[0]?.plainBg));
}

// Duas imagens: comparativa quando o título opõe as duas ou são do mesmo tipo; senão colagem.
function pairRank(title, kinds) {
  const versus = VERSUS.test(title) || (kinds.length >= 2 && kinds[0] === kinds[1]);
  return versus ? ['comparison', 'collage', 'cinematic'] : ['collage', 'comparison', 'cinematic'];
}

// Uma imagem: pelo tipo da entidade, nicho e fundo liso.
function singleRank(kind, tech, plain) {
  if (kind === 'product' || plain) return tech ? ['product', 'tech', 'minimal'] : ['product', 'minimal', 'cinematic'];
  if (kind === 'person' || kind === 'character') return ['character', 'cinematic', 'minimal'];
  if (tech || kind === 'company' || kind === 'concept') return ['tech', 'minimal', 'cinematic'];
  if (SCREEN_KINDS.has(kind)) return ['cinematic', 'character', 'minimal'];
  return ['cinematic', 'minimal', 'character'];
}

/**
 * Direção da capa. Evita repetir as duas últimas direções usadas (recent) quando há outra adequada,
 * para a home não virar uma fileira de capas iguais.
 */
export function directionFor(post = {}, entities = [], { recent = [], assets = [] } = {}) {
  const ranked = rankDirections(post, entities, assets);
  const avoid = new Set(recent.slice(0, 2));
  return ranked.find((d) => !avoid.has(d)) || ranked[0];
}

// ---------- análise da imagem ----------

const hashOf = (buf) => createHash('sha256').update(buf).digest('hex');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Ponto focal pela estratégia "attention" do libvips (pele, saturação, brilho), em dois recortes finos
// (um vertical dá o x, um horizontal dá o y), puxado 30% para o centro para não cortar demais.
async function focalOf(buf, w, h) {
  const a = await sharp(buf).resize(40, 160, { fit: 'cover', position: sharp.strategy.attention }).toBuffer({ resolveWithObject: true });
  const b = await sharp(buf).resize(160, 40, { fit: 'cover', position: sharp.strategy.attention }).toBuffer({ resolveWithObject: true });
  const fx = w / h > 0.25 ? (-(a.info.cropOffsetLeft || 0) + 20) / (w * (160 / h)) : 0.5;
  const fy = h / w > 0.25 ? (-(b.info.cropOffsetTop || 0) + 20) / (h * (160 / w)) : 0.5;
  return { x: clamp(0.7 * fx + 0.15, 0, 1), y: clamp(0.7 * fy + 0.15, 0, 1) };
}

// Fundo liso (produto em estúdio, recorte oficial): borda com cor quase constante.
const SMALL = 96;
async function borderOf(buf) {
  const { data, info } = await sharp(buf).resize(SMALL, SMALL, { fit: 'fill' }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = [];
  for (let i = 0; i < SMALL; i++) for (const [x, y] of [[i, 0], [i, SMALL - 1], [0, i], [SMALL - 1, i]]) {
    const o = (y * SMALL + x) * info.channels;
    px.push([data[o], data[o + 1], data[o + 2]]);
  }
  const mean = [0, 1, 2].map((c) => px.reduce((s, p) => s + p[c], 0) / px.length);
  const std = Math.sqrt(px.reduce((s, p) => s + (p[0] - mean[0]) ** 2 + (p[1] - mean[1]) ** 2 + (p[2] - mean[2]) ** 2, 0) / px.length);
  return { color: mean.map(Math.round), std, data, channels: info.channels };
}

/**
 * Prepara uma imagem para compor: orientação EXIF aplicada, dimensões, ponto focal, cor dominante e fundo liso.
 * @param {Buffer} input
 * @param {{ focal?: {x:number,y:number} }} [hint] ponto focal já conhecido (validador/biblioteca)
 */
export async function analyze(input, hint = {}) {
  // Até 50 MP (protege a memória); cinza/CMYK viram sRGB para as contas por pixel terem sempre 3 canais.
  const buf = await sharp(input, { failOn: 'none', limitInputPixels: 50_000_000 }).rotate().toColourspace('srgb').toBuffer();
  const { width = 0, height = 0 } = await sharp(buf).metadata();
  if (!width || !height) throw new Error('imagem ilegível');
  const stats = await sharp(buf).stats();
  const border = await borderOf(buf);
  const focal = hint.focal && Number.isFinite(hint.focal.x) && Number.isFinite(hint.focal.y)
    ? { x: clamp(hint.focal.x, 0, 1), y: clamp(hint.focal.y, 0, 1) }
    : await focalOf(buf, width, height).catch(() => ({ x: 0.5, y: 0.5 })); // sem attention no libvips: centro
  const d = stats.dominant || { r: 40, g: 40, b: 40 };
  return {
    buf, width, height, focal, sha256: hashOf(input),
    dominant: [d.r, d.g, d.b],
    luma: (0.2126 * stats.channels[0].mean + 0.7152 * (stats.channels[1] || stats.channels[0]).mean + 0.0722 * (stats.channels[2] || stats.channels[0]).mean) / 255,
    plainBg: border.std < 14 ? border.color : null,
    _border: border,
  };
}

// ---------- utilidades de composição ----------

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const seedFor = (s) => parseInt(createHash('sha1').update(String(s)).digest('hex').slice(0, 8), 16);
const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
const hex = ([r, g, b]) => `#${[r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;
const darken = (c, k) => c.map((v) => v * k);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Recorte "cover" de w x h centrado no ponto focal, com zoom (1 = só o necessário para cobrir). */
async function crop(asset, w, h, zoom = 1, at = null) {
  const s = Math.max(w / asset.width, h / asset.height) * zoom;
  const rw = Math.max(w, Math.round(asset.width * s)), rh = Math.max(h, Math.round(asset.height * s));
  const fx = at ? at.x : asset.focal.x, fy = at ? at.y : asset.focal.y;
  const left = clamp(Math.round(fx * rw - w / 2), 0, rw - w), top = clamp(Math.round(fy * rh - h / 2), 0, rh - h);
  return sharp(asset.buf).resize(rw, rh, { fit: 'fill', kernel: 'lanczos3' }).extract({ left, top, width: w, height: h });
}

// Tratamento de cor por direção: contraste, saturação e um leve tom (multiplica canais).
const GRADES = {
  cinematic: { sat: 1.12, bri: 0.98, a: 1.08, b: -10, tint: [1.03, 1.0, 0.95] },
  tech: { sat: 0.55, bri: 0.95, a: 1.12, b: -12, tint: [0.92, 0.98, 1.06] },
  character: { sat: 1.08, bri: 1.0, a: 1.06, b: -6, tint: [1.04, 1.0, 0.96] },
  product: { sat: 1.05, bri: 1.02, a: 1.04, b: -2, tint: [1, 1, 1] },
  minimal: { sat: 1.0, bri: 1.0, a: 1.03, b: -3, tint: [1, 1, 1] },
  comparison: { sat: 1.08, bri: 0.98, a: 1.07, b: -8, tint: [1.02, 1.0, 0.97] },
  collage: { sat: 1.06, bri: 0.99, a: 1.05, b: -6, tint: [1.02, 1.0, 0.98] },
  ai_concept: { sat: 1.0, bri: 1.0, a: 1.0, b: 0, tint: [1, 1, 1] },
};
const grade = (pipe, dir) => {
  const g = GRADES[dir] || GRADES.minimal;
  return pipe.modulate({ saturation: g.sat, brightness: g.bri }).linear(g.tint.map((t) => t * g.a), g.tint.map(() => g.b));
};

// Grão de filme (ruído determinístico, mistura soft-light): tira o aspecto "liso demais" de render.
async function grain(w, h, r, amount) {
  const raw = Buffer.alloc(w * h);
  for (let i = 0; i < raw.length; i++) raw[i] = 128 + Math.round((r() + r() + r() - 1.5) * amount);
  return sharp(raw, { raw: { width: w, height: h, channels: 1 } }).toColourspace('srgb').png().toBuffer();
}

// Remoção de fundo determinística: pixels parecidos com a cor da borda e ligados à borda viram transparentes
// (flood fill numa grade pequena, máscara ampliada e suavizada). Só para fundo liso; foto comum não passa aqui.
async function cutout(asset, w, h) {
  const { color } = { color: asset.plainBg };
  const N = 192;
  const { data } = await sharp(asset.buf).resize(N, N, { fit: 'fill' }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const bg = new Uint8Array(N * N);
  const near = (i) => Math.abs(data[i * 3] - color[0]) + Math.abs(data[i * 3 + 1] - color[1]) + Math.abs(data[i * 3 + 2] - color[2]) < 54;
  const stack = [];
  for (let i = 0; i < N; i++) stack.push(i, (N - 1) * N + i, i * N, i * N + N - 1);
  while (stack.length) {
    const i = stack.pop();
    if (bg[i] || !near(i)) continue;
    bg[i] = 1;
    const x = i % N, y = (i / N) | 0;
    if (x > 0) stack.push(i - 1);
    if (x < N - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - N);
    if (y < N - 1) stack.push(i + N);
  }
  const alpha = Buffer.from(bg.map((v) => (v ? 0 : 255)));
  const mask = await sharp(alpha, { raw: { width: N, height: N, channels: 1 } })
    .resize(w, h, { fit: 'fill', kernel: 'cubic' }).blur(1.2).linear(2, -300).toColourspace('b-w').raw().toBuffer();
  const rgb = await sharp(asset.buf).resize(w, h, { fit: 'fill' }).toColourspace('srgb').removeAlpha().raw().toBuffer();
  return sharp(rgb, { raw: { width: w, height: h, channels: 3 } }).joinChannel(mask, { raw: { width: w, height: h, channels: 1 } }).png().toBuffer();
}

// Caixa que cabe (contain) dentro de bw x bh mantendo a proporção.
const fit = (a, bw, bh) => {
  const s = Math.min(bw / a.width, bh / a.height);
  return { w: Math.max(1, Math.round(a.width * s)), h: Math.max(1, Math.round(a.height * s)) };
};

// ---------- direções ----------
// Cada direção devolve as camadas (composite do Sharp) sobre um fundo INK de W x H.
// ctx: { W, H, r (aleatório determinístico), assets (analisados), variant (0/1), side ('left'|'right') }

const DIRS = {
  // Foto inteira, cor de cinema, vinheta, degradê no lado do respiro e um vazamento de luz laranja.
  async cinematic({ W, H, assets, r, side }) {
    const a = assets[0];
    const img = await grade(await crop(a, W, H, 1.04 + r() * 0.06), 'cinematic').toBuffer();
    const gx = side === 'left' ? '0' : '1', gx2 = side === 'left' ? '0.6' : '0.4';
    const leakX = side === 'left' ? W * 0.95 : W * 0.05;
    return [
      { input: img },
      { input: svg(W, H, `<defs>
        <linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0.45" stop-color="${INK}" stop-opacity="0"/><stop offset="1" stop-color="${INK}" stop-opacity="0.88"/></linearGradient>
        <linearGradient id="s" x1="${gx}" y1="0" x2="${gx2}" y2="0"><stop offset="0" stop-color="${INK}" stop-opacity="0.62"/><stop offset="1" stop-color="${INK}" stop-opacity="0"/></linearGradient>
        <radialGradient id="v" cx="0.5" cy="0.5" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></radialGradient>
        <radialGradient id="l" cx="${leakX}" cy="0" r="${W * 0.45}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${ORANGE}" stop-opacity="0.32"/><stop offset="1" stop-color="${ORANGE}" stop-opacity="0"/></radialGradient>
      </defs><rect width="100%" height="100%" fill="url(#b)"/><rect width="100%" height="100%" fill="url(#s)"/><rect width="100%" height="100%" fill="url(#v)"/><rect width="100%" height="100%" fill="url(#l)"/>`) },
    ];
  },

  // Fundo escuro com grade técnica e brilho; foto dessaturada num painel com corte diagonal e fio laranja.
  async tech({ W, H, assets, r, side }) {
    const a = assets[0];
    const portrait = H > W;
    const pw = portrait ? W : Math.round(W * (0.6 + r() * 0.06)), ph = portrait ? Math.round(H * 0.62) : H;
    const cut = Math.round((portrait ? ph : pw) * 0.16);
    const shape = portrait
      ? `0,${cut} ${pw},0 ${pw},${ph} 0,${ph}`
      : side === 'right' ? `${cut},0 ${pw},0 ${pw},${ph} 0,${ph}` : `0,0 ${pw},0 ${pw - cut},${ph} 0,${ph}`;
    const photo = await grade(await crop(a, pw, ph, 1.02), 'tech').toBuffer();
    const panel = await sharp(photo).composite([{ input: svg(pw, ph, `<polygon points="${shape}" fill="#fff"/>`), blend: 'dest-in' }]).png().toBuffer();
    const left = portrait ? 0 : side === 'right' ? W - pw : 0, top = portrait ? H - ph : 0;
    const step = Math.round(W / 24);
    const lines = [];
    for (let x = step; x < W; x += step) lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${H}"/>`);
    for (let y = step; y < H; y += step) lines.push(`<line x1="0" y1="${y}" x2="${W}" y2="${y}"/>`);
    const glowX = side === 'right' ? W * 0.18 : W * 0.82;
    const edge = portrait ? `M0,${top + cut} L${W},${top}` : side === 'right' ? `M${left + cut},0 L${left},${H}` : `M${pw},0 L${pw - cut},${H}`;
    return [
      { input: svg(W, H, `<defs><radialGradient id="g" cx="${glowX}" cy="${H * 0.45}" r="${W * 0.5}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${ORANGE}" stop-opacity="0.28"/><stop offset="1" stop-color="${ORANGE}" stop-opacity="0"/></radialGradient></defs>
        <rect width="100%" height="100%" fill="#101418"/><g stroke="#ffffff" stroke-opacity="0.06" stroke-width="1">${lines.join('')}</g><rect width="100%" height="100%" fill="url(#g)"/>`) },
      { input: panel, left, top },
      { input: svg(W, H, `<path d="${edge}" stroke="${ORANGE}" stroke-width="${Math.max(4, Math.round(W / 220))}" fill="none"/>
        <rect width="100%" height="100%" fill="url(#sc)"/><defs><pattern id="sc" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1" fill="#000" fill-opacity="0.12"/></pattern></defs>`) },
    ];
  },

  // Duas (ou três) fotos separadas por cortes diagonais, com a "explosão" laranja do PopCrash no encontro.
  async comparison({ W, H, assets, r }) {
    const list = assets.slice(0, 3);
    const n = list.length;
    if (n < 2) return DIRS.cinematic(arguments[0]);
    const portrait = H > W;
    const L = portrait ? H : W, skew = Math.round(L * 0.05);
    const cuts = Array.from({ length: n - 1 }, (_, i) => Math.round(L * (i + 1) / n));
    const layers = [];
    for (let i = 0; i < n; i++) {
      const a0 = i === 0 ? 0 : cuts[i - 1], a1 = i === n - 1 ? L : cuts[i];
      const from = Math.max(0, a0 - skew), to = Math.min(L, a1 + skew);
      const span = to - from;
      const bw = portrait ? W : span, bh = portrait ? span : H;
      const img = await grade(await crop(list[i], bw, bh, 1.05), 'comparison').toBuffer();
      // Polígono local: borda inicial e final inclinadas (exceto nas pontas).
      const s0 = i === 0 ? 0 : skew, s1 = i === n - 1 ? 0 : skew;
      const pts = portrait
        ? `0,${a0 - from + s0} ${W},${a0 - from - s0} ${W},${a1 - from - s1} 0,${a1 - from + s1}`
        : `${a0 - from + s0},0 ${a1 - from + s1},0 ${a1 - from - s1},${H} ${a0 - from - s0},${H}`;
      const piece = await sharp(img).composite([{ input: svg(bw, bh, `<polygon points="${pts}" fill="#fff"/>`), blend: 'dest-in' }]).png().toBuffer();
      layers.push(portrait ? { input: piece, left: 0, top: from } : { input: piece, left: from, top: 0 });
    }
    const stroke = Math.max(8, Math.round(L / 120));
    const seams = cuts.map((c) => (portrait ? `<line x1="0" y1="${c + skew}" x2="${W}" y2="${c - skew}"/>` : `<line x1="${c + skew}" y1="0" x2="${c - skew}" y2="${H}"/>`)).join('');
    const bursts = cuts.map((c) => burst(portrait ? W / 2 : c, portrait ? c : H / 2, Math.round(Math.min(W, H) * 0.09), r)).join('');
    layers.push({ input: svg(W, H, `<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0.6" stop-color="${INK}" stop-opacity="0"/><stop offset="1" stop-color="${INK}" stop-opacity="0.7"/></linearGradient></defs>
      <rect width="100%" height="100%" fill="url(#b)"/><g stroke="${INK}" stroke-width="${stroke + 6}">${seams}</g><g stroke="${ORANGE}" stroke-width="${stroke}">${seams}</g>${bursts}`) });
    return layers;
  },

  // Uma foto grande e as outras empilhadas ao lado (ou foto dentro de foto, com 2), com respiro escuro.
  async collage(ctx) {
    const list = ctx.assets.slice(0, 4);
    if (list.length < 2) return DIRS.minimal(ctx);
    // Paisagem com 2-3 fotos: fusão numa arte só (pedido do Douglas, 14/12). Retrato e 4 fotos: moldura/grade.
    if (ctx.W >= ctx.H && list.length <= 3) return collageBlend(ctx, list);
    return list.length === 2 ? collagePair(ctx, list) : collageGrid(ctx, list);
  },

  // Muito respiro: fundo desfocado e escurecido da própria foto, imagem inteira emoldurada fora do centro.
  async minimal({ W, H, assets, r, side, variant }) {
    const a = assets[0];
    const bg = await sharp(await (await crop(a, Math.round(W / 4), Math.round(H / 4), 1.2)).toBuffer())
      .blur(10).modulate({ brightness: 0.42, saturation: 0.8 }).resize(W, H).toBuffer();
    const portrait = H > W;
    const box = fit(a, portrait ? W * 0.84 : W * 0.56, portrait ? H * 0.6 : H * 0.74);
    const x = portrait ? Math.round((W - box.w) / 2) : side === 'left' ? Math.round(W * 0.07) : Math.round(W * 0.93 - box.w);
    const y = portrait ? Math.round(H * 0.12) : Math.round((H - box.h) / 2 - H * 0.03);
    const img = await grade(sharp(a.buf).resize(box.w, box.h), 'minimal').toBuffer();
    const pad = Math.round(Math.min(W, H) * 0.03);
    const lineX = side === 'left' ? x + box.w + pad * 2 : x - pad * 2 - Math.round(W * 0.12);
    const tone = hex(mix(darken(a.dominant, 0.35), [14, 14, 14], 0.5));
    return [
      { input: bg },
      { input: svg(W, H, `<rect width="100%" height="100%" fill="${tone}" fill-opacity="${variant ? 0.55 : 0.35}"/>`) },
      { input: await shadow(box.w, box.h, pad), left: Math.max(0, x - pad), top: Math.max(0, y - pad + Math.round(pad / 2)) },
      { input: img, left: x, top: y },
      { input: svg(W, H, portrait
        ? `<rect x="${Math.round(W / 2 - W * 0.08)}" y="${y + box.h + pad * 2}" width="${Math.round(W * 0.16)}" height="${Math.max(4, Math.round(H / 200))}" fill="${ORANGE}"/>`
        : `<rect x="${lineX}" y="${Math.round(H * 0.5)}" width="${Math.round(W * 0.12)}" height="${Math.max(4, Math.round(H / 150))}" fill="${ORANGE}"/>`) },
    ];
  },

  // Personagem/pessoa: zoom no ponto focal, sujeito no terço, luz de recorte âmbar e degradê na cor da foto.
  // Com fundo liso, recorta a figura e põe sobre fundo da marca com halo.
  async character({ W, H, assets, r, side }) {
    const a = assets[0];
    const tone = darken(a.dominant, 0.25);
    if (a.plainBg) return figure({ W, H, a, side, tone, dir: 'character' });
    const z = 1.18 + r() * 0.12;
    // Põe o sujeito no terço oposto ao respiro: desloca o foco do recorte.
    const shift = side === 'left' ? -0.17 : 0.17;
    const at = { x: clamp(a.focal.x - shift * (W / (a.width * Math.max(W / a.width, H / a.height) * z)), 0, 1), y: a.focal.y * 0.9 };
    const img = await grade(await crop(a, W, H, z, at), 'character').toBuffer();
    const gx = side === 'left' ? '0' : '1', gx2 = side === 'left' ? '0.55' : '0.45';
    const rimX = side === 'left' ? W * 0.72 : W * 0.28;
    return [
      { input: img },
      { input: svg(W, H, `<defs>
        <linearGradient id="s" x1="${gx}" y1="0" x2="${gx2}" y2="0"><stop offset="0" stop-color="${hex(tone)}" stop-opacity="0.92"/><stop offset="1" stop-color="${hex(tone)}" stop-opacity="0"/></linearGradient>
        <radialGradient id="rim" cx="${rimX}" cy="${H * 0.35}" r="${W * 0.35}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${AMBER}" stop-opacity="0.22"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></radialGradient>
        <linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0.6" stop-color="${INK}" stop-opacity="0"/><stop offset="1" stop-color="${INK}" stop-opacity="0.75"/></linearGradient>
      </defs><rect width="100%" height="100%" fill="url(#s)"/><rect width="100%" height="100%" fill="url(#rim)" style="mix-blend-mode:screen"/><rect width="100%" height="100%" fill="url(#b)"/>`) },
    ];
  },

  // Produto: recorte do fundo liso sobre degradê radial, sombra no chão e reflexo. Sem fundo liso: moldura com spot.
  async product({ W, H, assets, side }) {
    const a = assets[0];
    const tone = mix(darken(a.dominant, 0.3), [14, 14, 14], 0.4);
    if (a.plainBg) return figure({ W, H, a, side, tone, dir: 'product', reflect: true });
    return DIRS.minimal({ W, H, assets, r: () => 0.5, side, variant: 1 });
  },

  // Ilustração conceitual (IA): tratamento leve; o selo de IA é aplicado em composeCover, sempre.
  async ai_concept({ W, H, assets }) {
    const img = await grade(await crop(assets[0], W, H, 1), 'ai_concept').toBuffer();
    return [{ input: img }, { input: svg(W, H, `<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0.55" stop-color="${INK}" stop-opacity="0"/><stop offset="1" stop-color="${INK}" stop-opacity="0.6"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#b)"/>`) }];
  },
};

// Fusão: a foto principal (pessoa/personagem, se houver; senão a 1ª) no centro e as outras nas laterais, com as
// bordas dissolvidas em degradê, como um cartaz só. Com 2 fotos: uma de fundo e a principal fundida de um lado.
async function collageBlend({ W, H, side }, list) {
  const ci = Math.max(0, list.findIndex((a) => a.kind === 'person' || a.kind === 'character'));
  const main = list[ci];
  const others = list.filter((_, i) => i !== ci);
  const layers = [];
  if (others.length >= 2) {
    const hw = Math.ceil(W / 2);
    layers.push({ input: await grade(await crop(others[0], hw, H, 1.05), 'collage').toBuffer(), left: 0, top: 0 });
    layers.push({ input: await grade(await crop(others[1], W - hw, H, 1.05), 'collage').toBuffer(), left: hw, top: 0 });
    const cw = Math.round(W * 0.56);
    layers.push({ input: await feather(await grade(await crop(main, cw, H, 1.04), 'collage').toBuffer(), cw, H, 'both'), left: Math.round((W - cw) / 2), top: 0 });
  } else {
    // Fundo: a 2ª foto desfocada e escura; por cima, cada foto ocupa um lado e se dissolve no meio.
    const bg = await sharp(await (await crop(others[0], Math.round(W / 4), Math.round(H / 4), 1.2)).toBuffer())
      .blur(8).modulate({ brightness: 0.5 }).resize(W, H).toBuffer();
    layers.push({ input: bg });
    const cw = Math.round(W * 0.6), ow = Math.round(W * 0.55);
    const mainLeft = side === 'left' ? W - cw : 0; // a principal fica do lado do sujeito
    const otherLeft = mainLeft === 0 ? W - ow : 0;
    layers.push({ input: await feather(await grade(await crop(others[0], ow, H, 1.04), 'collage').toBuffer(), ow, H, otherLeft === 0 ? 'right' : 'left'), left: otherLeft, top: 0 });
    layers.push({ input: await feather(await grade(await crop(main, cw, H, 1.04), 'collage').toBuffer(), cw, H, mainLeft === 0 ? 'right' : 'left'), left: mainLeft, top: 0 });
  }
  layers.push({ input: svg(W, H, `<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0.6" stop-color="${INK}" stop-opacity="0"/><stop offset="1" stop-color="${INK}" stop-opacity="0.7"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#b)"/>`) });
  return layers;
}

// Máscara em degradê horizontal: a imagem some nas bordas ('both', 'left' ou 'right') para fundir com o fundo.
async function feather(buf, w, h, edges) {
  const a = edges === 'right' ? 0 : 0.28, b = edges === 'left' ? 1 : 0.72;
  const stops = [
    `<stop offset="0" stop-color="#fff" stop-opacity="${edges === 'right' ? 1 : 0}"/>`,
    `<stop offset="${a}" stop-color="#fff" stop-opacity="1"/>`,
    `<stop offset="${b}" stop-color="#fff" stop-opacity="1"/>`,
    `<stop offset="1" stop-color="#fff" stop-opacity="${edges === 'left' ? 1 : 0}"/>`,
  ].join('');
  const mask = svg(w, h, `<defs><linearGradient id="f" x1="0" y1="0" x2="1" y2="0">${stops}</linearGradient></defs><rect width="100%" height="100%" fill="url(#f)"/>`);
  return sharp(buf).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
}

// Colagem com 2: foto grande + foto menor emoldurada em laranja (foto dentro de foto).
async function collagePair({ W, H, r, side }, list) {
  const g = Math.max(8, Math.round(W / 120));
  const portrait = H > W;
  const big = await grade(await crop(list[0], W, H, 1.03), 'collage').toBuffer();
  const iw = Math.round(portrait ? W : W * 0.34), ih = Math.round(iw * (portrait ? 0.62 : 0.72));
  const small = await grade(await crop(list[1], iw, ih, 1.02), 'collage').toBuffer();
  const x = portrait ? 0 : side === 'left' ? Math.round(W * 0.06) : W - iw - Math.round(W * 0.06);
  const y = portrait ? H - ih - Math.round(H * 0.06) : Math.round(H * (0.12 + r() * 0.1));
  return [
    { input: big },
    { input: svg(W, H, `<rect width="100%" height="100%" fill="${INK}" fill-opacity="0.18"/>`) },
    { input: await shadow(iw, ih, g * 2), left: Math.max(0, x - g), top: Math.max(0, y - g) },
    { input: svg(iw + g, ih + g, `<rect width="100%" height="100%" fill="${ORANGE}"/>`), left: Math.max(0, x - Math.round(g / 2)), top: y - Math.round(g / 2) },
    { input: small, left: x, top: y },
  ];
}

// Colagem com 3-4: uma grande e as outras em coluna (ou linha, no retrato), com um quadrado laranja de acento.
async function collageGrid({ W, H, side }, list) {
  const g = Math.max(8, Math.round(W / 120));
  const portrait = H > W;
  const bigW = portrait ? W : Math.round(W * 0.58), bigH = portrait ? Math.round(H * 0.56) : H;
  const rest = list.slice(1);
  const bigLeft = portrait || side !== 'left' ? 0 : W - bigW;
  const layers = [{ input: await grade(await crop(list[0], bigW, bigH, 1.03), 'collage').toBuffer(), left: bigLeft, top: 0 }];
  const cw = portrait ? Math.floor((W - g * (rest.length - 1)) / rest.length) : W - bigW - g;
  const ch = portrait ? H - bigH - g : Math.floor((H - g * (rest.length - 1)) / rest.length);
  const cellAt = (i) => (portrait ? { left: i * (cw + g), top: bigH + g } : { left: bigLeft === 0 ? bigW + g : 0, top: i * (ch + g) });
  for (const [i, a] of rest.entries()) layers.push({ input: await grade(await crop(a, cw, ch, 1.03), 'collage').toBuffer(), ...cellAt(i) });
  const acc = Math.round(Math.min(W, H) * 0.05);
  const ax = portrait ? W - acc - g : (bigLeft === 0 ? bigW : bigLeft) - acc / 2;
  const ay = portrait ? bigH - acc / 2 : Math.round(H * 0.5 - acc / 2);
  layers.push({ input: svg(W, H, `<rect x="${ax}" y="${ay}" width="${acc}" height="${acc}" fill="${ORANGE}"/>`) });
  return layers;
}

// Estrela de "crash" (explosão da marca) em SVG.
function burst(cx, cy, rad, r) {
  const n = 12, pts = [];
  const rot = r() * Math.PI;
  for (let i = 0; i < n * 2; i++) {
    const ang = rot + (i * Math.PI) / n;
    const rr = i % 2 ? rad * 0.48 : rad * (0.85 + ((i * 7) % 5) * 0.06);
    pts.push(`${(cx + Math.cos(ang) * rr).toFixed(1)},${(cy + Math.sin(ang) * rr).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${ORANGE}" stroke="${INK}" stroke-width="4"/><circle cx="${cx}" cy="${cy}" r="${(rad * 0.3).toFixed(1)}" fill="${AMBER}"/>`;
}

async function shadow(w, h, blur) {
  const pad = blur * 2;
  return sharp({ create: { width: w + pad * 2, height: h + pad * 2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: svg(w + pad * 2, h + pad * 2, `<rect x="${pad}" y="${pad}" width="${w}" height="${h}" fill="#000" fill-opacity="0.65"/>`) }])
    .blur(Math.max(0.3, blur / 2)).png().toBuffer().then((b) => sharp(b).extract({ left: blur, top: blur, width: w + blur * 2, height: h + blur * 2 }).toBuffer());
}

// Figura recortada (fundo liso removido) sobre fundo da marca: halo, sombra no chão e, para produto, reflexo.
async function figure({ W, H, a: full, side, tone, dir, reflect = false }) {
  const portrait = H > W;
  // Corta a sobra de fundo liso antes de medir (o objeto ocupa a caixa, não o estúdio vazio).
  const { data: tb, info: ti } = await sharp(full.buf).trim({ background: hex(full.plainBg), threshold: 30 }).toBuffer({ resolveWithObject: true });
  const a = { ...full, buf: tb, width: ti.width, height: ti.height };
  const box = fit(a, portrait ? W * 0.8 : W * 0.5, portrait ? H * 0.55 : H * 0.72);
  const cut = await grade(sharp(await cutout(a, box.w, box.h)), dir).png().toBuffer();
  const x = portrait ? Math.round((W - box.w) / 2) : side === 'left' ? Math.round(W * 0.94 - box.w) : Math.round(W * 0.06);
  const y = portrait ? Math.round(H * 0.16) : Math.round(H * 0.47 - box.h / 2);
  const cx = x + box.w / 2, floor = y + box.h;
  const layers = [
    { input: svg(W, H, `<defs><radialGradient id="g" cx="${cx}" cy="${y + box.h * 0.45}" r="${Math.max(W, H) * 0.6}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${hex(mix(tone, [255, 106, 0], 0.35))}"/><stop offset="0.55" stop-color="${hex(tone)}"/><stop offset="1" stop-color="${INK}"/></radialGradient>
      <radialGradient id="h" cx="${cx}" cy="${y + box.h * 0.45}" r="${Math.max(box.w, box.h) * 0.62}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${AMBER}" stop-opacity="0.35"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></radialGradient>
      <filter id="fb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${Math.round(box.w * 0.035)}"/></filter></defs>
      <rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#h)"/>
      <ellipse cx="${cx}" cy="${floor - box.h * 0.02}" rx="${box.w * 0.42}" ry="${Math.max(6, box.h * 0.05)}" fill="#000" fill-opacity="0.6" filter="url(#fb)"/>`) },
  ];
  if (reflect && floor < H) {
    const rh = Math.min(Math.round(box.h * 0.35), H - floor);
    if (rh > 4) {
      const flip = await sharp(cut).flip().extract({ left: 0, top: 0, width: box.w, height: rh })
        .composite([{ input: svg(box.w, rh, `<defs><linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#r)"/>`), blend: 'dest-in' }])
        .png().toBuffer();
      layers.push({ input: flip, left: x, top: floor });
    }
  }
  layers.push({ input: cut, left: x, top: y });
  return layers;
}

// ---------- montagem final ----------

/**
 * Compõe a capa. Recusa imagem sem direito de uso comprovado (contrato canPublish). Qualquer imagem de IA
 * (ou a direção ai_concept) leva o selo "ILUSTRAÇÃO GERADA POR IA" gravado na imagem.
 * @param {{ direction: string, assets: Array<{ buf?: Buffer, analyzed?: object, rights: string, credit: string,
 *   sourcePage?: string, license?: string, focal?: {x:number,y:number} }>, title?: string, niche?: string,
 *   seed?: number|string, sizes?: string[], titleFont?: string }} input
 * @returns {Promise<{ main?: Buffer, og?: Buffer, mobile?: Buffer, preview?: Buffer, spec: { id: string, direction: string, label: string|null, warnings: string[] } & Record<string, unknown> }>}
 */
export async function composeCover(input) {
  const direction = COVER_DIRECTIONS.includes(input.direction) ? input.direction : 'cinematic';
  const raw = checkRights((input.assets || []).slice(0, 4), direction);
  const assets = (await Promise.all(raw.map((a) => a.analyzed || analyze(a.buf, a)))).map((a, i) => ({ ...a, kind: raw[i].kind }));
  const seed = typeof input.seed === 'number' ? input.seed >>> 0 : seedFor(input.seed ?? `${input.title || ''}|${direction}`);
  // Respiro (onde ficaria o texto numa chamada) do lado oposto ao sujeito principal.
  const ctx = { direction, assets, seed, variant: seed % 2, side: assets[0].focal.x > 0.5 ? 'left' : 'right', ai: raw.some((a) => a.rights === 'ai_illustration') || direction === 'ai_concept' };
  const out = {};
  for (const size of input.sizes || ['main']) out[size] = await renderSize(size, ctx, input);
  return { ...out, spec: buildSpec(ctx, raw) };
}

// Recusa imagem sem direito comprovado; ai_concept só com ilustração de IA.
function checkRights(raw, direction) {
  if (!raw.length) throw new Error('capa sem imagem');
  for (const a of raw) if (!canPublish(a)) throw new Error(`imagem sem direito de uso comprovado (${a.rights || 'desconhecido'})`);
  if (direction === 'ai_concept' && !raw.every((a) => a.rights === 'ai_illustration')) throw new Error('ai_concept só com ilustração de IA');
  return raw;
}

async function renderSize(size, ctx, input) {
  const [W, H] = SIZES[size] || SIZES.main;
  const r = rng(ctx.seed); // mesma sequência em todos os tamanhos: a prévia e a capa final têm o mesmo desenho
  const layers = await DIRS[ctx.direction]({ W, H, assets: ctx.assets, r, side: ctx.side, variant: ctx.variant });
  const g = await grain(W, H, r, ctx.direction === 'tech' ? 10 : 14);
  const k = Math.max(W / 1200, 0.5);
  const m = Math.round(26 * k);
  const top = ctx.ai ? [await aiLabel(W / 1200, m)] : [];
  if (size === 'og' && input.title) top.push(...(await titleLayers(input.title, W, H, ctx.side, input.titleFont)));
  return sharp({ create: { width: W, height: H, channels: 3, background: INK } })
    .composite([...layers, { input: g, blend: 'soft-light' }, await brandMark(W, H, size === 'mobile' ? 84 : 64, k, m, ctx.side), ...top])
    .jpeg({ quality: size === 'preview' ? 72 : 86, mozjpeg: true, chromaSubsampling: '4:4:4' })
    .toBuffer();
}

// Símbolo PC no canto inferior do lado do respiro.
async function brandMark(W, H, px, k, m, side) {
  const mark = await sharp(SYMBOL_PNG).resize(Math.round(px * k)).toBuffer();
  const { width = 0, height = 0 } = await sharp(mark).metadata();
  return { input: mark, left: side === 'left' ? m : W - width - m, top: H - height - m };
}

// Selo "ILUSTRAÇÃO GERADA POR IA" no canto superior esquerdo, proporcional ao tamanho.
async function aiLabel(k, m) {
  const { width = 0 } = await sharp(AI_LABEL_PNG).metadata();
  return { input: await sharp(AI_LABEL_PNG).resize(Math.round(width * Math.max(k * 1.3, 0.7))).toBuffer(), left: m, top: m };
}

function buildSpec({ direction, assets, seed, variant, side, ai }, raw) {
  const main = assets[0];
  const small = main.width < 1200 && !['collage', 'comparison'].includes(direction);
  const spec = {
    engine: ENGINE_VERSION, direction, seed, variant, side,
    label: ai ? 'ai' : null,
    assets: assets.map((a, i) => ({ sha256: a.sha256, width: a.width, height: a.height, focal: a.focal, cutout: i === 0 && Boolean(a.plainBg) && ['product', 'character'].includes(direction), rights: raw[i].rights, credit: raw[i].credit })),
    warnings: small ? [`imagem principal com ${main.width}px (menos que 1200px)`] : [],
  };
  return { ...spec, id: createHash('sha1').update(JSON.stringify([spec.engine, direction, seed, spec.assets.map((a) => a.sha256)])).digest('hex').slice(0, 16) };
}

// Título só na variante og (compartilhamento): Barlow Condensed da marca, se a fonte estiver disponível.
async function titleLayers(title, W, H, side, fontfile) {
  if (!fontfile) return [];
  const esc = String(title).slice(0, 140).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  try {
    const { data, info } = await sharp({ text: { text: `<span foreground="#F5F5F5">${esc.toUpperCase()}</span>`, font: 'Barlow Condensed ExtraBold, Italic 64', fontfile, rgba: true, width: Math.round(W * 0.56), wrap: 'word', spacing: -6 } })
      .png().toBuffer({ resolveWithObject: true });
    if (info.height > H * 0.6) return [];
    const left = side === 'left' ? Math.round(W * 0.05) : Math.round(W * 0.95 - info.width);
    const top = Math.round(H * 0.9 - info.height);
    const logo = await sharp(LOGO_MONO_PNG).resize(180).toBuffer();
    return [
      { input: svg(W, H, `<rect x="${left - 18}" y="${top - 10}" width="8" height="${info.height + 20}" fill="${ORANGE}"/>`) },
      { input: data, left, top },
      { input: logo, left, top: Math.max(10, top - 84) },
    ];
  } catch {
    return [];
  }
}

/** Converte WOFF (pacote @fontsource) em TTF para o Pango/FreeType do Sharp. */
export async function woffToTtf(woff) {
  const { inflateSync } = await import('node:zlib');
  if (woff.readUInt32BE(0) !== 0x774f4646) throw new Error('não é WOFF');
  const flavor = woff.readUInt32BE(4), n = woff.readUInt16BE(12);
  const tables = [];
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20;
    const off = woff.readUInt32BE(o + 4), comp = woff.readUInt32BE(o + 8), orig = woff.readUInt32BE(o + 12);
    const data = woff.subarray(off, off + comp);
    tables.push({ tag: woff.readUInt32BE(o), sum: woff.readUInt32BE(o + 16), data: comp < orig ? inflateSync(data) : data });
  }
  let pow = 1, lg = 0;
  while (pow * 2 <= n) { pow *= 2; lg++; }
  const head = Buffer.alloc(12 + 16 * n);
  head.writeUInt32BE(flavor, 0); head.writeUInt16BE(n, 4); head.writeUInt16BE(pow * 16, 6); head.writeUInt16BE(lg, 8); head.writeUInt16BE(n * 16 - pow * 16, 10);
  let off = head.length;
  const bodies = [];
  tables.forEach((t, i) => {
    const o = 12 + i * 16;
    head.writeUInt32BE(t.tag, o); head.writeUInt32BE(t.sum, o + 4); head.writeUInt32BE(off, o + 8); head.writeUInt32BE(t.data.length, o + 12);
    const pad = (4 - (t.data.length % 4)) % 4;
    bodies.push(t.data, Buffer.alloc(pad));
    off += t.data.length + pad;
  });
  return Buffer.concat([head, ...bodies]);
}

/**
 * Todas as direções que servem, já compostas em tamanho de prévia (admin: escolher, variar, aprovar).
 * @param {{ post: { title?: string, niche?: string }, entities?: { kind?: string }[], assets: Array<{ buf: Buffer, rights: string, credit: string, sourcePage?: string, license?: string, focal?: {x:number,y:number} }>, recent?: string[],
 *   seeds?: Record<string, number>, only?: string|null }} input
 */
export async function previewAll({ post, entities = [], assets, recent = [], seeds = {}, only = null }) {
  const analyzed = await Promise.all(assets.map(async (a) => ({ ...a, analyzed: a.analyzed || (await analyze(a.buf, a)) })));
  const meta = analyzed.map((a) => ({ rights: a.rights, plainBg: a.analyzed.plainBg }));
  const ranked = rankDirections(post, entities, meta);
  const pick = directionFor(post, entities, { recent, assets: meta });
  const list = only ? [only].filter((d) => COVER_DIRECTIONS.includes(d)) : ranked;
  const out = [];
  for (const direction of list) {
    try {
      const seed = seedFor(`${post.title || ''}|${direction}|${seeds[direction] || 0}`);
      const { preview, spec } = await composeCover({ direction, assets: analyzed, title: post.title, seed, sizes: ['preview'] });
      out.push({ direction, label: DIRECTION_LABEL[direction], recommended: direction === pick, preview, spec, round: seeds[direction] || 0 });
    } catch (e) {
      out.push({ direction, label: DIRECTION_LABEL[direction], error: e.message });
    }
  }
  return out;
}
