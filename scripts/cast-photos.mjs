// Fotos do elenco (#75): só o código põe foto (a IA nunca escolhe imagem). Fonte: TMDB, perfil da pessoa
// com nome idêntico ao citado na matéria, com crédito e link para a página da pessoa no TMDB.
import { tmdbSearch } from './official-art.mjs';
import { buildSurface, surfaceBlocks, leaves } from './a2ui.mjs';
import { mapLeaves } from './a2ui-catalog.mjs';

const norm = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const MAX_FOTOS = 8;

// Foto de uma pessoa: primeiro resultado com o mesmo nome e foto de perfil; ambíguo (2+ com o nome) não vale.
export async function personPhoto(name, search = (q) => tmdbSearch('person', q)) {
  const data = await search(name);
  const same = (data?.results || []).filter((r) => norm(r.name) === norm(name) && r.profile_path);
  if (same.length !== 1 || !/^\/[\w-]+\.(jpg|png)$/.test(same[0].profile_path)) return null;
  const p = same[0];
  return { url: `https://image.tmdb.org/t/p/w185${p.profile_path}`, credito: 'TMDB', pagina: `https://www.themoviedb.org/person/${p.id}` };
}

// IA não manda foto: tira qualquer "foto" que vier dela antes da validação.
// Recursivo: foto mandada pela IA dentro de Secao ou Abas também sai.
export const stripPhotos = (blocks) => mapLeaves(blocks, (b) => (b?.component === 'Elenco' && Array.isArray(b.pessoas)
  ? { ...b, pessoas: b.pessoas.map((p) => (p && typeof p === 'object' ? { nome: p.nome, papel: p.papel } : p)) }
  : b));

// Põe as fotos no Elenco já validado. Sem TMDB ou sem foto certa, a pessoa fica só com nome (fallback seguro).
export async function withCastPhotos(surface, search) {
  const blocks = surfaceBlocks(surface);
  const elenco = leaves(blocks).find((b) => b.component === 'Elenco');
  if (!elenco) return surface;
  for (const p of elenco.pessoas.slice(0, MAX_FOTOS)) {
    if (p.foto) continue;
    const foto = await personPhoto(p.nome, search).catch(() => null);
    if (foto) p.foto = foto;
  }
  return buildSurface(blocks) ?? surface;
}
