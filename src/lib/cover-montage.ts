// Capa montada no /admin: 2 ou 3 fotos lado a lado (mesmo layout de scripts/multi-cover.mjs; mudou lá, mude aqui).
// A Vercel não tem o R2, então a capa é gerada sob demanda em /capa-montada e fica no cache da CDN.
// Só gera a montagem que está salva em alguma matéria (cover_url), para a rota não virar proxy de imagem aberto.
import sharp from 'sharp';
import { db } from './db.ts';
import { SITE_URL } from './seo.ts';
import { isPublicHttps, safeFetch } from './safe-url.ts';

const W = 1200, H = 630, GAP = 8, ORANGE = '#FF6A00';
const MAX_BYTES = 15 * 1024 * 1024;
export const MONTAGE_PATH = '/capa-montada';

export function slices(n: number) {
  const w = Math.floor((W - GAP * (n - 1)) / n);
  return Array.from({ length: n }, (_, i) => ({ left: i * (w + GAP), width: i === n - 1 ? W - i * (w + GAP) : w }));
}

// URL canônica da montagem: a mesma lista de fotos sempre gera a mesma string (é ela que fica no banco).
export function montageUrl(urls: string[]): string {
  if (urls.length < 2 || urls.length > 3) throw new Error('escolha 2 ou 3 imagens');
  if (!urls.every(isPublicHttps)) throw new Error('imagem com link não permitido');
  const q = new URLSearchParams();
  for (const u of urls) q.append('u', u);
  return `${SITE_URL}${MONTAGE_PATH}?${q.toString()}`;
}

// Lê as fotos de uma URL de montagem (null se não for uma montagem válida).
export function montageParts(search: URLSearchParams): string[] | null {
  const urls = search.getAll('u');
  if (urls.length < 2 || urls.length > 3 || [...search.keys()].some((k) => k !== 'u')) return null;
  return urls.every(isPublicHttps) ? urls : null;
}

async function download(url: string): Promise<Buffer> {
  const res = await safeFetch(url, { headers: { 'user-agent': 'PopCrashBot/1.0' }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`imagem ${res.status}`);
  if (!(res.headers.get('content-type') ?? '').startsWith('image/')) throw new Error('não é imagem');
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error('imagem grande demais');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('imagem grande demais');
  return buf;
}

export async function composeMontage(urls: string[]): Promise<Buffer> {
  const parts = slices(urls.length);
  const pics = await Promise.all(urls.map(async (u, i) =>
    sharp(await download(u)).resize(parts[i].width, H, { fit: 'cover', position: sharp.strategy.attention }).jpeg().toBuffer()));
  return sharp({ create: { width: W, height: H, channels: 3, background: ORANGE } })
    .composite(pics.map((input, i) => ({ input, left: parts[i].left, top: 0 })))
    .jpeg({ quality: 84, mozjpeg: true })
    .toBuffer();
}

type Credit = { cover_credit: string; cover_license: string; cover_source_url: string | null };
export function montageCredit(covers: Credit[]) {
  const join = (k: 'cover_credit' | 'cover_license') => {
    const vals = [...new Set(covers.map((c) => c[k]).filter(Boolean))];
    return vals.length <= 1 ? (vals[0] ?? '') : `${vals.slice(0, -1).join(', ')} e ${vals.at(-1)}`;
  };
  return {
    cover_credit: join('cover_credit'),
    cover_license: join('cover_license'),
    cover_source_url: covers.find((c) => c.cover_source_url)?.cover_source_url ?? null,
  };
}

// A montagem só existe se estiver salva no cover_url de alguma matéria (consulta parametrizada).
export async function isSavedMontage(url: string): Promise<boolean> {
  const [row] = await db.unsafe('SELECT 1 FROM posts WHERE cover_url = $1 LIMIT 1', [url]);
  return Boolean(row);
}

// Capa recortada à mão no /admin: 1 a 3 imagens lado a lado, cada uma com foco (fx, fy em %) e zoom (1 a 3).
// Mesmo cálculo da prévia do navegador (object-fit: cover + object-position), para sair igual ao que se viu.
export type Crop = { buf: Buffer; fx: number; fy: number; z: number };
const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
export async function composeCropped(parts: Crop[]): Promise<Buffer> {
  if (parts.length < 1 || parts.length > 3) throw new Error('use de 1 a 3 imagens');
  const areas = slices(parts.length);
  const pics = await Promise.all(parts.map(async (p, i) => {
    const sw = areas[i].width;
    // Aplica a orientação EXIF antes de medir (o navegador já mostra girada; sem isso o recorte sai trocado).
    const upright = await sharp(p.buf).rotate().toBuffer();
    const img = sharp(upright);
    const { width: iw = 0, height: ih = 0 } = await img.metadata();
    if (!iw || !ih) throw new Error('imagem ilegível');
    const s = Math.max(sw / iw, H / ih) * clamp(p.z, 1, 3);
    const rw = Math.max(sw, Math.round(iw * s)), rh = Math.max(H, Math.round(ih * s));
    const left = Math.round((rw - sw) * clamp(p.fx, 0, 100) / 100), top = Math.round((rh - H) * clamp(p.fy, 0, 100) / 100);
    return img.resize(rw, rh, { fit: 'fill' }).extract({ left, top, width: sw, height: H }).jpeg().toBuffer();
  }));
  return sharp({ create: { width: W, height: H, channels: 3, background: ORANGE } })
    .composite(pics.map((input, i) => ({ input, left: areas[i].left, top: 0 })))
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
}

export async function downloadImage(url: string): Promise<Buffer> {
  return download(url);
}
