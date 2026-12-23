// Cenas do Reel: trailer oficial da página do jogo na Steam e imagens que a matéria já usa, sempre com crédito.
// Trailer de filme e série só existe no YouTube (os termos proíbem baixar): nesses casos o vídeo usa as imagens oficiais.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { sameTitle } from '../official-art.mjs';
import { articleImages } from '../visual/article-images.mjs';
import { fetchPublic } from '../fonte.mjs';
import { ffmpeg } from './ffmpeg.mjs';

const MAX_BYTES = 25 * 1024 * 1024;
const json = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.json();
};
const daSteam = (u) => {
  try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)steamstatic\.com$/.test(x.hostname); } catch { return false; }
};

// Endereço do trailer: HLS em H.264 (formato atual da Steam) ou o .mp4 antigo.
export function trailerDaFicha(data) {
  for (const m of Array.isArray(data?.movies) ? data.movies : []) {
    const url = [m?.hls_h264, m?.mp4?.max].map((u) => String(u || '').replace(/^http:/, 'https:')).find(daSteam);
    if (url) return url;
  }
  return null;
}

export async function trailerSteam(nome, get = json) {
  const busca = await get(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(nome)}&cc=br&l=portuguese`);
  const item = (busca.items || []).find((i) => Number.isInteger(i.id) && sameTitle(nome, i.name));
  if (!item) return null;
  const d = await get(`https://store.steampowered.com/api/appdetails?appids=${item.id}&cc=br`);
  const url = trailerDaFicha(d?.[item.id]?.data);
  return url && { url, credito: `${item.name} / Steam` };
}

export const imagensDaMateria = (post) => {
  const { entity, candidates } = articleImages(String(post.content || ''), { sourcePage: post.source_url || '' });
  const imagens = candidates.filter((c) => c.credit)
    .map((c) => ({ url: c.url.replace(/^(https:\/\/image\.tmdb\.org\/t\/p\/)w\d+\//, '$1original/'), credito: String(c.credit).slice(0, 80) }));
  return { entity, imagens };
};

export async function baixaTrailer(url, dir) {
  const arq = join(dir, 'trailer.mp4');
  await ffmpeg(['-protocol_whitelist', 'https,tls,tcp,crypto,httpproxy', '-i', url, '-t', '150', '-an', '-sn', '-dn', '-c:v', 'copy', arq], 240_000);
  return arq;
}

// Imagem em pé, 12% maior que a tela (sobra para o movimento), recortada no ponto de interesse. Pequena demais = null.
export async function baixaImagem(url, dir, i) {
  const res = await fetchPublic(url);
  if (!res.ok || Number(res.headers.get('content-length') || 0) > MAX_BYTES) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) return null;
  const img = sharp(buf, { failOn: 'none', limitInputPixels: 80_000_000 }).rotate();
  const { width = 0, height = 0 } = await img.metadata();
  if (Math.min(width, height) < 600) return null;
  const arq = join(dir, `img${i}.jpg`);
  await writeFile(arq, await img.resize(1210, 2150, { fit: 'cover', position: sharp.strategy.attention }).jpeg({ quality: 90 }).toBuffer());
  return arq;
}
