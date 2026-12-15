// Fotos do elenco (#75): só o código põe foto (a IA nunca escolhe imagem). Fonte: TMDB, perfil da pessoa
// com nome idêntico ao citado na matéria, com crédito e link para a página da pessoa no TMDB.
import { tmdbSearch } from './official-art.mjs';
import { buildSurface, surfaceBlocks, leaves } from './a2ui.mjs';
import { mapLeaves } from './a2ui-catalog.mjs';

const norm = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const MAX_FOTOS = 8;

// Foto de uma pessoa: resultado com o mesmo nome e foto de perfil. Com 2+ homônimos, vale só quem domina
// (popularidade 3x a do 2º, ex. Brad Pitt ator x homônimos desconhecidos); empate continua ambíguo (null).
const DOMINA = 3;
export function escolhePessoa(name, results = []) {
  const same = results.filter((r) => norm(r.name) === norm(name) && r.profile_path && /^\/[\w-]+\.(jpg|png)$/.test(r.profile_path));
  if (same.length === 1) return same[0];
  const [a, b] = [...same].sort((x, y) => (y.popularity || 0) - (x.popularity || 0));
  return a && b && (a.popularity || 0) > 0 && (a.popularity || 0) >= DOMINA * (b.popularity || 0) ? a : null;
}

// Erro de rede ou 429 do TMDB: tenta de novo uma vez, depois de uma pausa.
async function buscaComRetry(search, name, pausa = 2000) {
  try { return await search(name); } catch {
    await new Promise((r) => setTimeout(r, pausa));
    return search(name);
  }
}

export async function personPhoto(name, search = (q) => tmdbSearch('person', q), pausa) {
  const data = await buscaComRetry(search, name, pausa);
  const p = escolhePessoa(name, data?.results || []);
  if (!p) return null;
  return { url: `https://image.tmdb.org/t/p/w185${p.profile_path}`, credito: 'TMDB', pagina: `https://www.themoviedb.org/person/${p.id}` };
}

// IA não manda foto: tira qualquer "foto" que vier dela antes da validação.
// Recursivo: foto mandada pela IA dentro de Secao ou Abas também sai.
// Também a capa dos itens das Barras (só o código põe, em barras-capas.mjs).
export const stripPhotos = (blocks) => mapLeaves(blocks, (b) => {
  if (b?.component === 'Elenco' && Array.isArray(b.pessoas)) {
    return { ...b, pessoas: b.pessoas.map((p) => (p && typeof p === 'object' ? { nome: p.nome, papel: p.papel } : p)) };
  }
  if (b?.component === 'Barras' && Array.isArray(b.itens)) {
    return { ...b, itens: b.itens.map((i) => (i && typeof i === 'object' ? (({ imagem, ...r }) => r)(i) : i)) };
  }
  return b;
});

// Põe as fotos no Elenco já validado. Sem TMDB ou sem foto certa, a pessoa fica só com nome (fallback seguro).
export async function withCastPhotos(surface, search) {
  const blocks = surfaceBlocks(surface);
  const elenco = leaves(blocks).find((b) => b.component === 'Elenco');
  if (!elenco) return surface;
  for (const p of elenco.pessoas.slice(0, MAX_FOTOS)) {
    if (p.foto) continue;
    const foto = await personPhoto(p.nome, search).catch((e) => {
      if (process.env.A2UI_DEBUG) console.log(`[a2ui] elenco: sem foto de ${p.nome} (${e?.message || e})`);
      return null;
    });
    if (foto) p.foto = foto;
    else if (process.env.A2UI_DEBUG) console.log(`[a2ui] elenco: ${p.nome} sem perfil único no TMDB`);
  }
  return buildSurface(blocks) ?? surface;
}
