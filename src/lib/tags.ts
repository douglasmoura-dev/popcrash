// Tags das matérias (nomes de pessoas, empresas, obras) viram páginas /tema/<slug> que juntam todas as matérias.
// O slug é calculado igual no JS e no SQL (TAG_FROM/TAG_TO + lower + não-alfanumérico vira hífen).
export const TAG_FROM = 'áàâãäåéèêëíìîïóòôõöúùûüçñýÿÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ';
export const TAG_TO = 'aaaaaaeeeeiiiiooooouuuucnyyAAAAAAEEEEIIIIOOOOOUUUUCNY';

export function tagSlug(tag: string): string {
  let s = '';
  for (const ch of String(tag ?? '')) {
    const i = TAG_FROM.indexOf(ch);
    s += i >= 0 ? TAG_TO[i] : ch;
  }
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export const tagPath = (tag: string) => `/tema/${tagSlug(tag)}`;

// Tags válidas e sem repetição (pelo slug), na ordem original.
export function uniqueTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    const name = String(t ?? '').trim();
    const slug = tagSlug(name);
    if (!name || slug.length < 2 || seen.has(slug)) continue;
    seen.add(slug);
    out.push(name);
  }
  return out;
}

export type TermLink = { term: string; href: string };
export type Piece = string | { text: string; href: string };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const WORD = 'A-Za-z0-9À-ÖØ-öø-ÿ';

// Marca a primeira ocorrência de cada termo (palavra inteira, sem diferenciar maiúsculas).
// `used` guarda os termos já ligados, para não repetir o link no resto da matéria.
export function linkTerms(text: string, links: TermLink[], used: Set<string>): Piece[] {
  const pending = links.filter((l) => !used.has(l.href) && l.term.trim().length >= 2);
  if (!pending.length) return [text];
  // Termos maiores primeiro, para "Warner Bros. Discovery" ganhar de "Warner".
  pending.sort((a, b) => b.term.length - a.term.length);
  const re = new RegExp(`(?<![${WORD}])(${pending.map((l) => escapeRe(l.term.trim())).join('|')})(?![${WORD}])`, 'gi');
  const out: Piece[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const hit = pending.find((l) => l.term.trim().toLowerCase() === m[1].toLowerCase());
    if (!hit || used.has(hit.href)) continue;
    used.add(hit.href);
    if (m.index! > last) out.push(text.slice(last, m.index));
    out.push({ text: m[1], href: hit.href });
    last = m.index! + m[1].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
