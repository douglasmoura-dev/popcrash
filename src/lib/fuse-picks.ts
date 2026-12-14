// "Fundir em uma arte": escolhe 2 a 3 fotos com crédito, nesta ordem, sem mandar ninguém buscar:
// 1) as que o editor marcou na montagem/busca; 2) a capa atual, se for foto (não montagem nem IA);
// 3) as fotos que a matéria já mostra; 4) as primeiras das fontes oficiais (lojas, TMDB, AniList...) pelas palavras-chave.
export type Pick = { u: string; c: string; l: string; s: string };
type Opt = { cover_url: string; cover_credit: string; cover_license: string; cover_source_url: string | null };
type Src = { source: string; items: Opt[] };

const AI = /gerada por ia/i;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function cleanPicks(raw: unknown): Pick[] {
  const list = Array.isArray(raw) ? raw.slice(0, 3) : [];
  return list.map((p) => ({ u: str(p?.u, 2000), c: str(p?.c, 300), l: str(p?.l, 120), s: str(p?.s, 2000) }))
    .filter((p) => /^https:\/\//.test(p.u) && p.c && !AI.test(p.c));
}

export function currentPhoto(post: { cover_url?: unknown; cover_credit?: unknown; cover_license?: unknown; cover_source_url?: unknown }, tail: { credit: string; license: string }): Pick[] {
  const u = String(post.cover_url ?? '');
  const c = String(post.cover_credit ?? '') || tail.credit;
  if (!/^https:\/\//.test(u) || /\/(capa-montada|capas|ai|admin)\//.test(u) || u.includes('/capa-montada') || !c || AI.test(c) || c.includes(' e ')) return [];
  return [{ u, c, l: String(post.cover_license ?? '') || tail.license, s: String(post.cover_source_url ?? '') }];
}

// Fontes de banco de imagem genérico ficam por último: a capa deve mostrar o assunto.
const GENERIC = /pexels|unsplash|openverse/i;
export function searchPicks(groups: Src[]): Pick[] {
  const ordered = [...groups.filter((g) => !GENERIC.test(g.source)), ...groups.filter((g) => GENERIC.test(g.source))];
  return ordered.flatMap((g) => g.items).filter((o) => o.cover_credit && /^https:\/\//.test(o.cover_url))
    .map((o) => ({ u: o.cover_url, c: o.cover_credit, l: o.cover_license, s: o.cover_source_url ?? '' }));
}

export function mergePicks(...lists: Pick[][]): Pick[] {
  const out: Pick[] = [];
  for (const p of lists.flat()) if (out.length < 3 && !out.some((x) => x.u === p.u)) out.push(p);
  return out;
}
