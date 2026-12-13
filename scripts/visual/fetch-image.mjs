// Download seguro de imagem para o pipeline visual: só https público (checado a cada redirecionamento, contra SSRF),
// tamanho máximo lido em streaming (não confia no Content-Length), tipo image/* e decodificação conferida pelo Sharp
// com limite de pixels (arquivo malicioso ou "bomba" de descompressão é recusado).
import sharp from 'sharp';
import { isPublicHttps, assertPublicHost } from '../safe-url.mjs';

export const MAX_BYTES = 15 * 1024 * 1024;
export const MAX_PIXELS = 40_000_000;
const UA = 'PopCrashBot/1.0 (https://popcrash.com.br)';

async function readLimited(res, max) {
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel().catch(() => {}); throw new Error('imagem grande demais'); }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** @returns {Promise<Buffer>} bytes da imagem já conferidos. */
export async function fetchImage(url, { hops = 3, maxBytes = MAX_BYTES, timeoutMs = 20000, fetcher = fetch, checkHost = assertPublicHost } = {}) {
  if (!isPublicHttps(url)) throw new Error('URL de imagem não permitida');
  await checkHost(url);
  const res = await fetcher(url, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': UA } });
  const next = res.headers.get('location');
  if (res.status >= 300 && res.status < 400 && next) {
    if (hops <= 0) throw new Error('redirecionamentos demais');
    return fetchImage(new URL(next, url).toString(), { hops: hops - 1, maxBytes, timeoutMs, fetcher, checkHost });
  }
  if (!res.ok || !res.body) throw new Error(`imagem ${res.status}`);
  if (!/^image\/(jpeg|png|webp|avif|gif)/i.test(res.headers.get('content-type') || '')) throw new Error('não é imagem');
  if (Number(res.headers.get('content-length') || 0) > maxBytes) throw new Error('imagem grande demais');
  const buf = await readLimited(res, maxBytes);
  const meta = await sharp(buf, { limitInputPixels: MAX_PIXELS }).metadata().catch(() => null);
  if (!meta?.width || !meta?.height || !['jpeg', 'png', 'webp', 'avif', 'gif', 'heif'].includes(meta.format)) throw new Error('arquivo de imagem inválido');
  return buf;
}
