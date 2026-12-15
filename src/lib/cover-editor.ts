// Editor de capa do backoffice: modelo das camadas, modelos prontos (foto única, dividir, pôster) e conta de
// posição. Sem DOM aqui (testável); o desenho no canvas fica em CoverEditor.tsx.
export const W = 1200;
export const H = 630;

export type Fade = 'none' | 'left' | 'right' | 'both' | 'round';
export type Fill = { src: string; c: string; l: string; s: string; label: string };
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
