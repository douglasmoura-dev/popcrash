// Checagens "Visual First" de uma matéria (sem IA): o que o leitor vê antes de ler.
import { MIN_COVER_WIDTH } from '../image-size.mjs';
import { isTrailerNews, hasTrailer } from '../trailer.mjs';
import { splitContent } from '../a2ui.mjs';

const MULTI_PATHS = /\/(duplas|triplas)\/|\/capa-montada\?/;
// Heurística: título que cita 2 ou 3 nomes próprios ligados por vírgula, "e", "x" ou "vs" (ex.: "Embracer, EA e Ubisoft").
const NAME = String.raw`\p{Lu}[\p{L}\p{N}:'&.-]*(?:\s(?:\p{Lu}|\p{N})[\p{L}\p{N}:'&.-]*)*`;
const MULTI_TITLE = new RegExp(`${NAME}\\s*(?:,|\\se\\s|\\sx\\s|\\svs\\.?\\s)\\s*${NAME}`, 'u');
export const isMultiSubject = (title = '') => MULTI_TITLE.test(String(title));

// width: largura real da capa (null = não deu para medir). Devolve só as checagens que se aplicam à matéria.
/** @param {Record<string, any>} post @param {{ width?: number | null, a2uiNiches?: string[] }} [opts] */
export function visualChecks(post, { width = null, a2uiNiches = ['games'] } = {}) {
  const url = String(post.cover_url || '');
  const blocks = splitContent(post.content || '').blocks || [];
  const multi = isMultiSubject(post.title);
  /** @type {Record<string, boolean>} */
  const checks = {
    capa: Boolean(url),
    capa_real: Boolean(url) && !url.includes('/fallback/'),
  };
  if (width != null) checks.capa_1200px = width >= MIN_COVER_WIDTH || MULTI_PATHS.test(url);
  if (multi) checks.capa_multipla = MULTI_PATHS.test(url);
  if (isTrailerNews(`${post.title} ${post.excerpt || ''}`)) checks.trailer = hasTrailer(post.content || '');
  if (multi && a2uiNiches.includes(post.niche)) checks.blocos_a2ui = blocks.some((b) => b.component !== 'Trailer');
  return checks;
}
