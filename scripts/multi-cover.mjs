// Capa múltipla: quando a matéria fala de 2 ou 3 pessoas/coisas, junta as fotos lado a lado
// (1200x630, padrão de capa/OG) com faixas laranja do PopCrash entre elas. Cada foto já passou pela checagem de visão.
// O mesmo layout é usado no /admin (src/lib/cover-montage.ts); mudou aqui, mude lá.
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { isPublicHttps, assertPublicHost } from './safe-url.mjs';

const W = 1200, H = 630, GAP = 8, ORANGE = '#FF6A00';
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

// Largura e posição de cada fatia (2 ou 3), somando exatamente W com as faixas.
export function slices(n) {
  const w = Math.floor((W - GAP * (n - 1)) / n);
  return Array.from({ length: n }, (_, i) => ({ left: i * (w + GAP), width: i === n - 1 ? W - i * (w + GAP) : w }));
}

// Recorta cada foto (attention: foca rosto/assunto) e monta a capa em JPEG.
export async function composeMulti(urls) {
  if (urls.length < 2 || urls.length > 3) throw new Error('capa múltipla precisa de 2 ou 3 fotos');
  const parts = slices(urls.length);
  const pics = await Promise.all(urls.map(async (u, i) =>
    sharp(await download(u)).resize(parts[i].width, H, { fit: 'cover', position: sharp.strategy.attention }).jpeg().toBuffer()));
  const body = await sharp({ create: { width: W, height: H, channels: 3, background: ORANGE } })
    .composite(pics.map((input, i) => ({ input, left: parts[i].left, top: 0 })))
    .jpeg({ quality: 84, mozjpeg: true })
    .toBuffer();
  const dir = urls.length === 3 ? 'triplas' : 'duplas';
  const key = `${dir}/${createHash('sha1').update(urls.join('|')).digest('hex').slice(0, 16)}.jpg`;
  return { key, body, type: 'image/jpeg' };
}

// Crédito e licença de todas as fotos numa só linha, sem repetir.
export function multiCredit(covers) {
  const join = (k) => {
    const vals = [...new Set(covers.map((c) => c[k]).filter(Boolean))];
    return vals.length === 0 ? null : vals.length === 1 ? vals[0] : `${vals.slice(0, -1).join(', ')} e ${vals.at(-1)}`;
  };
  return {
    cover_credit: join('cover_credit'),
    cover_license: join('cover_license'),
    cover_source_url: covers.find((c) => c.cover_source_url)?.cover_source_url || null,
  };
}
