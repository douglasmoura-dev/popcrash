// Resolução da imagem: capa pequena fica borrada e esticada no site, então abaixo do mínimo é recusada.
import sharp from 'sharp';

export const MIN_COVER_WIDTH = Number(process.env.MIN_COVER_WIDTH || 1200);
const MAX_BYTES = 15 * 1024 * 1024;

// Baixa a imagem (com o fetch seguro de quem chama) e devolve { width, height }.
export async function imageSize(url, fetcher = fetch) {
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`imagem ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('imagem grande demais');
  const { width = 0, height = 0 } = await sharp(buf).metadata();
  return { width, height };
}

export async function bigEnough(url, fetcher = fetch) {
  try {
    const { width, height } = await imageSize(url, fetcher);
    if (width >= MIN_COVER_WIDTH) return true;
    console.log(`  capa recusada (pequena, ${width}x${height}, mínimo ${MIN_COVER_WIDTH}px): ${url}`);
  } catch (e) {
    console.log(`  capa recusada (não abriu: ${e.message}): ${url}`);
  }
  return false;
}
