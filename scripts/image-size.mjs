// Resolução da imagem: capa pequena fica borrada e esticada no site, então abaixo do mínimo é recusada.
import sharp from 'sharp';

export const MIN_COVER_WIDTH = Number(process.env.MIN_COVER_WIDTH || 1200);
const HEAD_BYTES = 64 * 1024;
const MAX_BYTES = 15 * 1024 * 1024;

// Lê o corpo em pedaços até `limit` bytes e corta o resto do download.
async function readUpTo(reader, chunks, limit) {
  let size = chunks.reduce((n, c) => n + c.length, 0);
  while (size < limit) {
    const { done, value } = await reader.read();
    if (done) return true;
    chunks.push(value);
    size += value.length;
  }
  return false;
}

// Largura e altura lendo só o começo do arquivo (JPEG/PNG trazem o tamanho no cabeçalho).
// Se o cabeçalho não bastar (ex.: WebP), lê o resto até 15 MB.
export async function imageSize(url, fetcher = fetch) {
  const res = await fetcher(url);
  if (!res.ok || !res.body) throw new Error(`imagem ${res.status}`);
  const reader = res.body.getReader();
  const chunks = [];
  try {
    const ended = await readUpTo(reader, chunks, HEAD_BYTES);
    try {
      const { width = 0, height = 0 } = await sharp(Buffer.concat(chunks)).metadata();
      if (width) return { width, height };
    } catch (e) { if (ended) throw e; }
    if (!(await readUpTo(reader, chunks, MAX_BYTES))) throw new Error('imagem grande demais');
    const { width = 0, height = 0 } = await sharp(Buffer.concat(chunks)).metadata();
    return { width, height };
  } finally {
    reader.cancel().catch(() => {});
  }
}

// onSmall(width): chamado quando a imagem abriu mas é pequena (candidata a ampliação no último recurso).
export async function bigEnough(url, fetcher = fetch, onSmall = () => {}) {
  try {
    const { width, height } = await imageSize(url, fetcher);
    if (width >= MIN_COVER_WIDTH) return true;
    console.log(`  capa recusada (pequena, ${width}x${height}, mínimo ${MIN_COVER_WIDTH}px): ${url}`);
    onSmall(width);
  } catch (e) {
    console.log(`  capa recusada (não abriu: ${e.message}): ${url}`);
  }
  return false;
}
