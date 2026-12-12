// Capa dupla: quando a matéria fala de duas pessoas ou duas coisas, junta as duas fotos lado a lado
// (1200x630, padrão de capa/OG) com uma faixa laranja do PopCrash no meio. Cada foto já passou pela checagem de visão.
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { isPublicHttps, assertPublicHost } from './safe-url.mjs';

const W = 1200, H = 630, GAP = 8, ORANGE = '#FF6A00';
const HALF = (W - GAP) / 2;
const MAX_BYTES = 15 * 1024 * 1024;

// Baixa a foto seguindo até 3 redirecionamentos, conferindo a cada salto que o destino é https e público.
async function download(url, hops = 3) {
  if (!isPublicHttps(url)) throw new Error('URL de imagem não permitida');
  await assertPublicHost(url);
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'PopCrashBot/1.0' } });
  const next = res.headers.get('location');
  if (res.status >= 300 && res.status < 400 && next) {
    if (hops <= 0) throw new Error('redirecionamentos demais');
    return download(new URL(next, url).toString(), hops - 1);
  }
  if (!res.ok) throw new Error(`imagem ${res.status}`);
  if (!/^image\//.test(res.headers.get('content-type') || '')) throw new Error('não é imagem');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('imagem grande demais');
  return buf;
}

// Recorta cada foto no centro (attention: foca rosto/assunto) e monta a capa em JPEG.
export async function composeDual(urlA, urlB) {
  const halves = await Promise.all([urlA, urlB].map(async (u) =>
    sharp(await download(u)).resize(HALF, H, { fit: 'cover', position: sharp.strategy.attention }).jpeg().toBuffer()));
  const body = await sharp({ create: { width: W, height: H, channels: 3, background: ORANGE } })
    .composite([{ input: halves[0], left: 0, top: 0 }, { input: halves[1], left: HALF + GAP, top: 0 }])
    .jpeg({ quality: 84, mozjpeg: true })
    .toBuffer();
  const key = `duplas/${createHash('sha1').update(`${urlA}|${urlB}`).digest('hex').slice(0, 16)}.jpg`;
  return { key, body, type: 'image/jpeg' };
}

// Crédito e licença das duas fotos numa só linha.
export function dualCredit(a, b) {
  const join = (x, y) => (x && y && x !== y ? `${x} e ${y}` : x || y || null);
  return {
    cover_credit: join(a.cover_credit, b.cover_credit),
    cover_license: join(a.cover_license, b.cover_license),
    cover_source_url: a.cover_source_url || b.cover_source_url || null,
  };
}
