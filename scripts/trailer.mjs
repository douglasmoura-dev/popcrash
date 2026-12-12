// Trailer do YouTube nas matérias de trailer/teaser (games, filmes, séries...).
// O vídeo vem da própria fonte (RSS ou página da matéria original); se a fonte não tiver, busca no YouTube
// e aceita só vídeo com "oficial/official" no título. Sempre confere pelo oEmbed (sem chave) que o título é
// trailer/teaser/prévia do assunto da matéria. Nunca usa id sugerido pela IA.
import { buildSurface, splitContent, surfaceBlocks, withSurface, youtubeIds } from './a2ui.mjs';

const TRAILER = /\b(trailers?|teasers?)\b/i;
export const isTrailerNews = (text = '') => TRAILER.test(String(text));
// No título do vídeo também vale prévia: estúdios chamam o teaser de "Sneak Peek", "First Look" etc.
const VIDEO_KIND = /\b(trailers?|teasers?|sneak peek|first look|pr[eé]via|primeiro olhar)\b/i;
const OFFICIAL = /\b(official|oficial)\b/i;

// Normaliza para comparar nomes: sem acento, minúsculo, só letras/números; romanos I-X viram número.
const ROMAN = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };
const STOP = new Set(['the', 'of', 'a', 'an', 'and', 'de', 'do', 'da', 'dos', 'das', 'e', 'o', 'os', 'as']);
const words = (s = '') =>
  String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean).map((w) => ROMAN[w] ?? w);

// Sigla no vídeo conta como o nome por extenso (GTA = Grand Theft Auto, COD = Call of Duty...).
function coveredByAcronym(need, have) {
  const covered = new Set();
  for (let i = 0; i < need.length; i++) {
    for (let j = i + 2; j <= need.length; j++) {
      if (have.has(need.slice(i, j).map((w) => w[0]).join(''))) for (let k = i; k < j; k++) covered.add(k);
    }
  }
  return covered;
}

// O título do vídeo precisa trazer o assunto da matéria (todas as palavras de algum dos nomes dados,
// aceitando sigla). Ex.: matéria de GTA 6 não aceita "The Witcher 4 ... Trailer" só porque a fonte citou o vídeo.
// Vários nomes = basta um bater; nome a mais nunca faz recusar.
export function matchesSubject(videoTitle, subjects) {
  const have = new Set(words(videoTitle));
  return (subjects || []).some((name) => {
    const all = words(name);
    const acronym = coveredByAcronym(all, have);
    const need = all.map((w, i) => [w, i]).filter(([w]) => !STOP.has(w));
    return need.length > 0 && need.every(([w, i]) => have.has(w) || acronym.has(i));
  });
}

// Primeiro vídeo cujo título no YouTube diz trailer/teaser e traz o assunto. fetchFn injetável para teste.
export async function pickTrailer(ids, subjects, fetchFn = fetch, max = 8, { official = false } = {}) {
  for (const id of (ids || []).slice(0, max)) {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
    try {
      const res = await fetchFn(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) continue;
      const { title } = await res.json();
      const ok = typeof title === 'string' && VIDEO_KIND.test(title) && matchesSubject(title, subjects) && (!official || OFFICIAL.test(title));
      if (ok) return { videoId: id, titulo: title };
      console.log(`  [trailer] recusado ${id}: "${title}"`);
    } catch (e) {
      console.error(`  [trailer] oEmbed ${id}: ${e.message}`);
    }
  }
  return null;
}

// Busca no YouTube (página de resultados, sem chave) quando a fonte não traz o vídeo. Só vídeo "oficial".
export async function searchTrailer(subject, fetchFn = fetch) {
  if (!subject) return null;
  const url = `https://www.youtube.com/results?hl=pt-BR&gl=BR&search_query=${encodeURIComponent(`${subject} trailer oficial`)}`;
  try {
    const res = await fetchFn(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'pt-BR,pt;q=0.9' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      console.log(`  [trailer] busca no YouTube HTTP ${res.status}`);
      return null;
    }
    const ids = [...new Set([...(await res.text()).matchAll(/"videoId":"([A-Za-z0-9_-]{11})"/g)].map((m) => m[1]))];
    return pickTrailer(ids, [subject], fetchFn, 8, { official: true });
  } catch (e) {
    console.log(`  [trailer] busca no YouTube falhou: ${e.message}`);
    return null;
  }
}

// Vídeo da fonte primeiro; sem ele, busca no YouTube pelo assunto (subjects[0], nome limpo do tema).
export async function findTrailer(ids, subjects, fetchFn = fetch) {
  return (await pickTrailer(ids, subjects, fetchFn)) ?? searchTrailer(subjects?.find(Boolean), fetchFn);
}

// IDs do YouTube na página da matéria original. pageFetch deve conferir host público (SSRF).
export async function pageVideos(link, pageFetch) {
  try {
    const res = await pageFetch(link);
    if (!res.ok) {
      console.log(`  [trailer] fonte HTTP ${res.status}: ${link}`);
      return [];
    }
    return youtubeIds((await res.text()).slice(0, 3_000_000));
  } catch (e) {
    console.log(`  [trailer] fonte falhou (${e.message}): ${link}`);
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

// Trailer gravado que não traz o assunto da matéria sai (correção de backfill antigo). null se nada muda.
export function dropWrongTrailer(content, subjects) {
  const { blocks } = splitContent(content);
  const t = blocks.find((b) => b.component === 'Trailer');
  if (!t || matchesSubject(t.titulo, subjects)) return null;
  return withSurface(content, buildSurface(blocks.filter((b) => b !== t)));
}
