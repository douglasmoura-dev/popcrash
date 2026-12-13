// Busca do site: normaliza o termo e monta o padrão do ILIKE com curingas escapados.
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 80;

export function normalizeQuery(raw: unknown): string {
  const s = Array.isArray(raw) ? raw[0] : raw;
  if (typeof s !== 'string') return '';
  return s.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SEARCH_MAX);
}

// Escapa \ % _ para o termo valer literalmente no ILIKE (ESCAPE '\').
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
