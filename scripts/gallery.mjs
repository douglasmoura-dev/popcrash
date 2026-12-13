// Galeria das matérias (#77): montada pelo código a partir da ficha já validada (a IA nunca escolhe imagem).
// Jogo (FichaJogo): capturas da Steam. Filme/série/anime (FichaTitulo): cenas do TMDB. Sem 3+ imagens, sem galeria.
import { steamScreenshots, tmdbStills } from './official-art.mjs';
import { buildSurface, surfaceBlocks, leaves } from './a2ui.mjs';

const MIN = 3;

export async function withGallery(surface, fetchers = { steam: steamScreenshots, tmdb: tmdbStills }) {
  const blocks = surfaceBlocks(surface);
  const all = leaves(blocks);
  if (!blocks.length || all.some((b) => b.component === 'Galeria')) return surface;
  const jogo = all.find((b) => b.component === 'FichaJogo');
  const titulo = all.find((b) => b.component === 'FichaTitulo');
  const imagens = jogo ? await fetchers.steam(jogo.nome).catch(() => [])
    : titulo ? await fetchers.tmdb(titulo.nome).catch(() => []) : [];
  if (imagens.length < MIN) return surface;
  const nome = (jogo || titulo).nome;
  return buildSurface([...blocks, { component: 'Galeria', titulo: `Imagens de ${nome}`, imagens }]) ?? surface;
}
