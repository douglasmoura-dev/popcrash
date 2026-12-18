// URLs antigas de matéria que o Google ainda conhece: /<slug>, /AAAA/MM/DD/<slug> e o formato
// estilo Blogger /AAAA/MM/<slug>.html (qualquer um deles pode vir com .html no fim).
// O endereço único é /posts/<slug>; estas viram redirect permanente para ele.
// Prefixos de editoria que já foram usados antes de /posts/ (slug atual e apelidos).
const LEGACY_PREFIXES = new Set(['games', 'filmes', 'series', 'cinema', 'animes', 'anime', 'cultura-pop', 'tech', 'tech-ia', 'tecnologia', 'ia', 'noticias', 'post']);

const SLUG = /^[a-z0-9][a-z0-9-]{2,200}$/;

const HTML = /\.html?$/;
const YEAR = /^\d{4}$/;
const TWO = /^\d{2}$/;
const slugOrNull = (x: string) => (SLUG.test(x) ? x : null);

function decode(segments: string[]): string[] | null {
  try {
    return segments.map((x) => decodeURIComponent(x).toLowerCase());
  } catch {
    return null; // %xx inválido
  }
}

// Onde está o slug em cada formato antigo (índice no caminho) ou -1 se não é endereço de matéria.
function slugIndex(s: string[], html: boolean): number {
  if (s.length === 1) return 0;
  // /<categoria>/<slug> (ex.: /games/<slug>), só com prefixo de editoria conhecida.
  if (s.length === 2) return LEGACY_PREFIXES.has(s[0]) ? 1 : -1;
  const dated = YEAR.test(s[0]) && TWO.test(s[1]);
  // /AAAA/MM/<slug> só com .html (formato Blogger); sem ele não é endereço de matéria.
  if (s.length === 3) return dated && html ? 2 : -1;
  if (s.length === 4) return dated && TWO.test(s[2]) ? 3 : -1;
  return -1;
}

export function legacyPostSlug(segments: string[]): string | null {
  const s = decode(segments);
  if (!s?.length) return null;
  const html = HTML.test(s[s.length - 1]);
  s[s.length - 1] = s[s.length - 1].replace(HTML, '');
  const i = slugIndex(s, html);
  return i < 0 ? null : slugOrNull(s[i]);
}

// Categorias que já existiram ou que buscadores/IA chutam: apontam para a editoria atual.
export const NICHE_ALIASES: Record<string, string> = {
  cinema: 'filmes',
  series: 'filmes',
  'filmes-e-series': 'filmes',
  anime: 'animes',
  tech: 'tech-ia',
  tecnologia: 'tech-ia',
  ia: 'tech-ia',
  cultura: 'cultura-pop',
};

// Palavras do slug antigo que valem para achar a matéria parecida (sem artigos/preposições).
const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'o', 'a', 'os', 'as', 'em', 'no', 'na', 'nos', 'nas', 'um', 'uma', 'para', 'por', 'com', 'que', 'se', 'ao', 'the', 'of', 'and', 'html']);
export function slugWords(slug: string): string[] {
  const words = slug.split('-').filter((w) => (w.length >= 3 || /^\d+$/.test(w)) && !STOP.has(w));
  return [...new Set(words)].slice(0, 12);
}

// Quantas palavras precisam bater para aceitar a matéria parecida: no mínimo 2 e 60% das palavras.
export const minHits = (words: string[]) => Math.max(2, Math.ceil(words.length * 0.6));
