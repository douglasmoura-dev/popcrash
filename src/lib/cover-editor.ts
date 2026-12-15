// Editor de capa do backoffice: modelo das camadas, modelos prontos (foto única, dividir, pôster) e conta de
// posição. Sem DOM aqui (testável); o desenho no canvas fica em CoverEditor.tsx.
export const W = 1200;
export const H = 630;

export type Fade = 'none' | 'left' | 'right' | 'both' | 'round';
export type Fill = { src: string; c: string; l: string; s: string; label: string; url?: string };
// Tela verde achada na foto: cantos (px da foto original), o que vai dentro e o giro (0..3).
export type Screen = { q: [number, number][]; fill?: Fill; rot: number };
export type Layer = {
  id: string;
  src: string; // data URL (mesma origem: o canvas pode exportar)
  iw: number; // tamanho natural da foto
  ih: number;
  x: number; // centro da foto na arte (px de 1200x630)
  y: number;
  scale: number; // 1 = cobre a arte inteira
  fade: Fade;
  opacity: number;
  clip?: { x: number; w: number }; // fatia da tela dividida
  c: string; // crédito
  l: string; // licença
  s: string; // página de origem
  label: string;
  base?: string; // foto original com as telas verdes
  url?: string; // endereço público da foto (para reabrir a edição depois)
  screens?: Screen[];
};
export type Look = { bg: 'blur' | 'dark'; shade: boolean; tone: 'original' | 'quente' | 'frio' | 'pb' | 'dramatico' };
export type Preset = 'single' | 'split' | 'poster';

// Escala que faz a foto cobrir a área (w x h) inteira.
export const coverScale = (l: Pick<Layer, 'iw' | 'ih'>, w = W, h = H) => Math.max(w / l.iw, h / l.ih);

export function drawSize(l: Layer) {
  const k = coverScale(l) * l.scale;
  return { w: l.iw * k, h: l.ih * k };
}

export function box(l: Layer) {
  const { w, h } = drawSize(l);
  return { left: l.x - w / 2, top: l.y - h / 2, w, h };
}

// Camada de cima que está sob o ponteiro (respeita a fatia da tela dividida).
export function hit(layers: Layer[], px: number, py: number): Layer | undefined {
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i];
    const b = box(l);
    const inClip = !l.clip || (px >= l.clip.x && px <= l.clip.x + l.clip.w);
    if (inClip && px >= b.left && px <= b.left + b.w && py >= b.top && py <= b.top + b.h) return l;
  }
  return undefined;
}

const fit = (l: Layer, w: number, h: number) => (Math.max(w / l.iw, h / l.ih) / coverScale(l));

function single(layers: Layer[]): Layer[] {
  return layers.map((l, i) => ({ ...l, x: W / 2, y: H / 2, scale: 1, fade: 'none', opacity: 1, clip: undefined, ...(i ? { opacity: 0 } : {}) }));
}

function split(layers: Layer[]): Layer[] {
  const n = Math.min(3, layers.length);
  const gap = 8;
  const sw = (W - gap * (n - 1)) / n;
  return layers.map((l, i) => {
    if (i >= n) return { ...l, opacity: 0 };
    const x0 = i * (sw + gap);
    return { ...l, clip: { x: x0, w: sw }, x: x0 + sw / 2, y: H / 2, scale: fit(l, sw, H), fade: 'none', opacity: 1 };
  });
}

// Pôster: a principal (1ª) no centro, se dissolvendo nas bordas; as outras dos lados; fundo desfocado.
function poster(layers: Layer[]): Layer[] {
  const [main, ...rest] = layers;
  const sides = rest.slice(0, 2).map((l, i) => {
    const left = i === 0;
    const w = W * 0.55;
    return { ...l, clip: undefined, x: left ? w / 2 : W - w / 2, y: H / 2, scale: fit(l, w, H), fade: (left ? 'right' : 'left') as Fade, opacity: 1 };
  });
  const cw = rest.length ? W * 0.56 : W;
  const center = { ...main, clip: undefined, x: W / 2, y: H / 2, scale: fit(main, cw, H), fade: (rest.length ? 'both' : 'none') as Fade, opacity: 1 };
  const hidden = rest.slice(2).map((l) => ({ ...l, opacity: 0 }));
  return [...sides, ...hidden, center];
}

export function applyPreset(p: Preset, layers: Layer[]): Layer[] {
  if (!layers.length) return layers;
  if (p === 'single') return single(layers);
  if (p === 'split') return split(layers);
  return poster(layers);
}

// Crédito só das camadas que aparecem na arte.
export function visibleCredits(layers: Layer[]) {
  const seen = new Set<string>();
  return layers.filter((l) => l.opacity > 0.05)
    .flatMap((l) => [l, ...(l.screens ?? []).flatMap((sc) => (sc.fill ? [sc.fill] : []))])
    .map((l) => ({ c: l.c.trim(), l: l.l.trim(), s: l.s }))
    .filter((c) => (seen.has(c.c) ? false : (seen.add(c.c), true)));
}

export const TONE_FILTER: Record<Look['tone'], string> = {
  original: 'none',
  quente: 'saturate(1.15) sepia(0.18) contrast(1.05)',
  frio: 'saturate(0.9) hue-rotate(-12deg) contrast(1.05) brightness(0.97)',
  pb: 'grayscale(1) contrast(1.15)',
  dramatico: 'contrast(1.25) saturate(1.1) brightness(0.9)',
};

// IA não desenha logos: um pedido "logos da Amazon, do Google e Netflix" vira busca "Amazon logo + Google logo + Netflix logo".
export function logoQuery(hint: string): string {
  const m = /\b(?:logos?|logotipos?|marcas?)\b\s*(?:d[aoe]s?\s+)?(.+)/i.exec(hint);
  if (!m) return '';
  const names = m[1].split(/\s*(?:,|;|\+|\be\b|\band\b)\s*/i)
    .map((n) => n.replace(/^(?:d[aoe]s?|the)\s+/i, '').replace(/[.!?]+$/, '').trim())
    .filter((n) => n.length > 1);
  return [...new Set(names)].slice(0, 4).map((n) => `${n} logo`).join(' + ');
}

// Marcas reais que a IA de imagem não desenha (o filtro da NVIDIA recusa ou sai logo falso). Pedido com uma delas
// gera a cena com ícones genéricos e oferece buscar os logos oficiais para pôr como camada.
const BRANDS = [
  'iFood', 'Uber', 'Uber Eats', '99', 'Rappi', 'Wellhub', 'Gympass', 'Nubank', 'Itaú', 'Bradesco', 'Santander', 'Caixa',
  'Banco do Brasil', 'PicPay', 'Mercado Livre', 'Mercado Pago', 'Shopee', 'Shein', 'AliExpress', 'Temu', 'Magalu',
  'Americanas', 'Netflix', 'Disney+', 'Disney', 'HBO', 'Max', 'Prime Video', 'Amazon', 'Globoplay', 'Spotify', 'Deezer',
  'YouTube', 'Google', 'Gmail', 'Android', 'Apple', 'iPhone', 'iOS', 'Samsung', 'Xiaomi', 'Motorola', 'Microsoft',
  'Windows', 'Xbox', 'PlayStation', 'Sony', 'Nintendo', 'Steam', 'Epic Games', 'Facebook', 'Instagram', 'WhatsApp',
  'Threads', 'Meta', 'TikTok', 'Twitter', 'X', 'Kwai', 'Telegram', 'Discord', 'Twitch', 'LinkedIn', 'Pinterest',
  'Snapchat', 'OpenAI', 'ChatGPT', 'Gemini', 'Claude', 'Copilot', 'Tesla', 'Nike', 'Adidas', 'Coca-Cola', 'Pepsi',
  "McDonald's", 'Burger King', 'Starbucks', 'Airbnb', 'Booking', 'Waze', 'Pix',
];
const BRAND_RE = new RegExp(
  `(^|[^\\p{L}\\p{N}])(${[...BRANDS].sort((a, b) => b.length - a.length).map((b) => b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=$|[^\\p{L}\\p{N}])`,
  'giu',
);
// Só conta "X" e "Max" e "99" e "Meta" e "Claude" e "Pix" quando escritos como marca (maiúscula), para não pegar palavra comum.
const CASE_ONLY = new Set(['X', 'Max', '99', 'Meta', 'Claude', 'Threads', 'Gemini', 'Booking', 'Apple', 'Pix']);

export function brandsIn(text: string): string[] {
  const out = new Map<string, string>();
  for (const m of String(text ?? '').matchAll(BRAND_RE)) {
    const hit = m[2];
    const canon = BRANDS.find((b) => b.toLowerCase() === hit.toLowerCase()) ?? hit;
    if (CASE_ONLY.has(canon) && hit !== canon) continue;
    out.set(canon.toLowerCase(), canon);
  }
  return [...out.values()];
}

// Tira as marcas do pedido e troca por "app icon" genérico, para a IA desenhar a cena sem logo.
export function withoutBrands(text: string): string {
  return String(text ?? '').replace(BRAND_RE, (all, pre: string, hit: string) => {
    const canon = BRANDS.find((b) => b.toLowerCase() === hit.toLowerCase()) ?? hit;
    if (CASE_ONLY.has(canon) && hit !== canon) return all;
    return `${pre}generic app`;
  });
}

// Projeto da capa: o que o editor precisa para reabrir a arte depois (fotos por URL, posições, ajustes).
// Vai para o R2 junto da imagem (mesmo nome, .json); o banco não muda.
export type ProjFill = { url: string; c: string; l: string; s: string; label: string };
export type ProjLayer = Omit<Layer, 'id' | 'src' | 'base' | 'screens' | 'url'> & { url: string; screens?: { q: [number, number][]; rot: number; fill?: ProjFill }[] };
export type Project = { v: 1; look: Look; layers: ProjLayer[] };

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const txt = (v: unknown, max: number) => String(v ?? '').slice(0, max);
const httpsUrl = (v: unknown) => { const u = txt(v, 2000); return /^https:\/\/[^\s]+$/.test(u) ? u : ''; };
const FADES: Fade[] = ['none', 'left', 'right', 'both', 'round'];
const TONES: Look['tone'][] = ['original', 'quente', 'frio', 'pb', 'dramatico'];

function cleanFill(f: unknown): ProjFill | undefined {
  const o = (f ?? {}) as Record<string, unknown>;
  const url = httpsUrl(o.url);
  return url ? { url, c: txt(o.c, 300), l: txt(o.l, 120), s: txt(o.s, 2000), label: txt(o.label, 200) } : undefined;
}

function cleanScreen(sc: unknown) {
  const o = (sc ?? {}) as Record<string, unknown>;
  const q = Array.isArray(o.q) ? o.q.slice(0, 4).map((p) => [num((p as number[])?.[0], -1e5, 1e5, 0), num((p as number[])?.[1], -1e5, 1e5, 0)] as [number, number]) : [];
  return q.length === 4 ? { q, rot: Math.round(num(o.rot, 0, 3, 0)), fill: cleanFill(o.fill) } : null;
}

function cleanLayer(l: unknown): ProjLayer | null {
  const o = (l ?? {}) as Record<string, unknown>;
  const url = httpsUrl(o.url);
  if (!url) return null;
  const clip = o.clip as { x?: unknown; w?: unknown } | undefined;
  const screens = Array.isArray(o.screens) ? o.screens.slice(0, 8).map(cleanScreen).filter((x) => x !== null) : undefined;
  return {
    url, iw: num(o.iw, 1, 20000, 1), ih: num(o.ih, 1, 20000, 1), x: num(o.x, -5 * W, 6 * W, W / 2), y: num(o.y, -5 * H, 6 * H, H / 2),
    scale: num(o.scale, 0.1, 5, 1), fade: FADES.includes(o.fade as Fade) ? (o.fade as Fade) : 'none', opacity: num(o.opacity, 0, 1, 1),
    clip: clip ? { x: num(clip.x, 0, W, 0), w: num(clip.w, 1, W, W) } : undefined,
    c: txt(o.c, 300), l: txt(o.l, 120), s: txt(o.s, 2000), label: txt(o.label, 200), screens,
  };
}

// Aceita só o formato esperado (vem do navegador e volta do R2): números limitados, URLs https, no máximo 6 camadas.
export function cleanProject(raw: unknown): Project | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (o.v !== 1 || !Array.isArray(o.layers)) return null;
  const lk = (o.look ?? {}) as Record<string, unknown>;
  const look: Look = { bg: lk.bg === 'dark' ? 'dark' : 'blur', shade: lk.shade !== false, tone: TONES.includes(lk.tone as Look['tone']) ? (lk.tone as Look['tone']) : 'original' };
  const layers = o.layers.slice(0, 6).map(cleanLayer).filter((x): x is ProjLayer => x !== null);
  return layers.length ? { v: 1, look, layers } : null;
}

// Do estado do editor para o projeto (só camadas com URL pública; as demais o editor sobe antes de salvar).
export function toProject(layers: Layer[], look: Look): Project {
  return cleanProject({
    v: 1, look,
    layers: layers.map(({ id: _id, src: _src, base: _base, screens, ...l }) => ({
      ...l,
      screens: screens?.map((sc) => ({ q: sc.q, rot: sc.rot, fill: sc.fill && { url: sc.fill.url, c: sc.fill.c, l: sc.fill.l, s: sc.fill.s, label: sc.fill.label } })),
    })),
  }) ?? { v: 1, look, layers: [] };
}

// Endereço do projeto salvo ao lado da capa feita no editor (admin/<id>-<tempo>-<hex>.jpg -> .json).
export function projectUrlFor(coverUrl: string, publicBase: string): string | null {
  const base = publicBase.replace(/\/$/, '');
  const m = /^(.+\/admin\/\d+-\d+-[0-9a-f]{8})\.jpg$/.exec(coverUrl);
  return m && m[1].startsWith(`${base}/admin/`) ? `${m[1]}.json` : null;
}

// Capa montada antiga (2-3 fotos lado a lado com faixa de 8px entre elas, scripts/multi-cover.mjs):
// fatias na largura natural da imagem, sem as faixas.
export function stripRects(n: number, iw: number) {
  const gap = Math.round((8 / W) * iw);
  const w = Math.floor((iw - gap * (n - 1)) / n);
  return Array.from({ length: n }, (_, i) => ({ x: i * (w + gap), w: i === n - 1 ? iw - i * (w + gap) : w }));
}

// "A, B e C" -> [A, B, C] quando bate com o número de fotos; senão repete o crédito inteiro.
export function splitCredits(credit: string, n: number) {
  const parts = credit.split(/,\s*|\s+e\s+/).map((s) => s.trim()).filter(Boolean);
  return parts.length === n ? parts : Array(n).fill(credit);
}
