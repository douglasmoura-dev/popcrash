// Trailer do YouTube nas matérias de trailer/teaser (games, filmes, séries...).
// O vídeo vem da própria fonte (RSS ou página da matéria original) e só entra se o título no YouTube
// confirmar que é trailer/teaser (oEmbed, sem chave). Nunca usa id sugerido pela IA.
import { buildSurface, splitContent, surfaceBlocks, withSurface, youtubeIds } from './a2ui.mjs';

const TRAILER = /\b(trailers?|teasers?)\b/i;
export const isTrailerNews = (text = '') => TRAILER.test(String(text));

// Primeiro vídeo da lista cujo título no YouTube diz trailer/teaser. fetchFn injetável para teste.
export async function pickTrailer(ids, fetchFn = fetch, max = 6) {
  for (const id of (ids || []).slice(0, max)) {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
    try {
      const res = await fetchFn(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) continue;
      const { title } = await res.json();
      if (typeof title === 'string' && isTrailerNews(title)) return { videoId: id, titulo: title };
    } catch (e) {
      console.error(`  [trailer] oEmbed ${id}: ${e.message}`);
    }
  }
  return null;
}

// IDs do YouTube na página da matéria original. pageFetch deve conferir host público (SSRF).
export async function pageVideos(link, pageFetch) {
  try {
    const res = await pageFetch(link);
    if (!res.ok) return [];
    return youtubeIds((await res.text()).slice(0, 3_000_000));
  } catch {
    return [];
  }
}

const withTrailer = (video, blocks) =>
  buildSurface([{ component: 'Trailer', ...video }, ...blocks.filter((b) => b.component !== 'Trailer')]);

// Content já gravado ganha o Trailer no topo dos blocos (mantém os outros). null se já tem trailer.
export const hasTrailer = (content) => splitContent(content).blocks.some((b) => b.component === 'Trailer');

export function addTrailer(content, video) {
  if (hasTrailer(content)) return null;
  const { blocks } = splitContent(content);
  const surface = withTrailer(video, blocks);
  return surface ? withSurface(content, surface) : null;
}

// Superfície nova (da reescrita) com o Trailer no começo; sem vídeo, devolve a mesma.
export function surfaceWithTrailer(surface, video) {
  if (!video) return surface;
  return withTrailer(video, surfaceBlocks(surface)) ?? surface;
}
