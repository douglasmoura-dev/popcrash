// Links da Maratona (#80): cada item aponta para uma matéria publicada do PopCrash sobre ele, se houver.
// Só o código põe o link (busca no banco pelo título); a IA não manda slug.
import { buildSurface, surfaceBlocks, leaves } from './a2ui.mjs';
import { mapLeaves } from './a2ui-catalog.mjs';

// Recursivo: slug mandado pela IA dentro de Secao ou Abas também sai.
export const stripSlugs = (blocks) => mapLeaves(blocks, (b) => (b?.component === 'Maratona' && Array.isArray(b.itens)
  ? { ...b, itens: b.itens.map((i) => (i && typeof i === 'object' ? { nome: i.nome, ano: i.ano, onde: i.onde } : i)) }
  : b));

// Padrão do ILIKE com % e _ do nome escapados.
export const likePattern = (nome) => `%${String(nome).replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

export async function withWatchLinks(surface, findSlug) {
  const blocks = surfaceBlocks(surface);
  const m = leaves(blocks).find((b) => b.component === 'Maratona');
  if (!m || !findSlug) return surface;
  for (const i of m.itens) {
    if (i.slug || i.nome.length < 4) continue;
    const slug = await findSlug(i.nome).catch(() => null);
    if (slug) i.slug = slug;
  }
  return buildSurface(blocks) ?? surface;
}
