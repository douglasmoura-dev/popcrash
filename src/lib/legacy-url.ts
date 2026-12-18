// URLs antigas de matéria que o Google ainda conhece: /<slug>, /AAAA/MM/DD/<slug> e o formato
// estilo Blogger /AAAA/MM/<slug>.html (qualquer um deles pode vir com .html no fim).
// O endereço único é /posts/<slug>; estas viram redirect permanente para ele.
// Prefixos de editoria que já foram usados antes de /posts/ (slug atual e apelidos).
const LEGACY_PREFIXES = new Set(['games', 'filmes', 'series', 'cinema', 'animes', 'anime', 'cultura-pop', 'tech', 'tech-ia', 'tecnologia', 'ia', 'noticias', 'post']);

const SLUG = /^[a-z0-9][a-z0-9-]{2,200}$/;

export function legacyPostSlug(segments: string[]): string | null {
  let s: string[];
  try {
    s = segments.map((x) => decodeURIComponent(x).toLowerCase());
  } catch {
    return null; // %xx inválido
  }
  const last = s.length - 1;
  const html = last >= 0 && /\.html?$/.test(s[last]);
  if (html) s[last] = s[last].replace(/\.html?$/, '');
  if (s.length === 1) return SLUG.test(s[0]) ? s[0] : null;
  // /<categoria>/<slug> (ex.: /games/<slug>), só com prefixo de editoria conhecida.
  if (s.length === 2 && LEGACY_PREFIXES.has(s[0])) return SLUG.test(s[1]) ? s[1] : null;
  // /AAAA/MM/<slug> só com .html (formato Blogger); sem ele não é endereço de matéria.
  if (html && s.length === 3 && /^\d{4}$/.test(s[0]) && /^\d{2}$/.test(s[1])) return SLUG.test(s[2]) ? s[2] : null;
  if (s.length === 4 && /^\d{4}$/.test(s[0]) && /^\d{2}$/.test(s[1]) && /^\d{2}$/.test(s[2])) {
    return SLUG.test(s[3]) ? s[3] : null;
  }
  return null;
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
