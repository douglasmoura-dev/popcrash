// Uso real dos componentes A2UI nas matérias publicadas (#264: "não confunda componente implementado com componente
// efetivamente utilizado"). Conta folhas e containers gravados e lista as matérias elegíveis a reprocessar: o texto
// já dá o bloco (pelos mesmos fallbacks do motor, sem IA) mas a matéria ainda não tem.
import { surfaceBlocks, readSurface, leaves } from './a2ui.mjs';
import { simuladorCandidates } from './quant-extract.mjs';
import { tempoCandidates } from './ui-first.mjs';
import { anunciosDoTexto } from './trailer.mjs';
import { COMPONENTS } from './a2ui-catalog.mjs';

const todos = (blocks) => blocks.flatMap((b) => [b, ...todos(Array.isArray(b?.filhos) ? b.filhos : [])]);

export function usoA2ui(rows = []) {
  const uso = {};
  const elegiveis = { Simulador: [], ComparacaoTempo: [], Anuncios: [] };
  let comBlocos = 0;
  for (const r of rows) {
    const blocks = surfaceBlocks(readSurface(r.content || ''));
    if (blocks.length) comBlocos++;
    const comps = new Set(todos(blocks).map((b) => b?.component).filter(Boolean));
    for (const c of comps) uso[c] = (uso[c] || 0) + 1;
    const texto = String(r.content || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ');
    const folhas = leaves(blocks);
    if (!comps.has('Simulador') && simuladorCandidates(texto).length) elegiveis.Simulador.push(r.id);
    if (!folhas.some((b) => b.component === 'Barras' && ['dias', 'semanas', 'meses', 'anos', 'horas'].includes(b.unidade)) && tempoCandidates(texto).length) elegiveis.ComparacaoTempo.push(r.id);
    const trailer = folhas.find((b) => b.component === 'Trailer');
    if (anunciosDoTexto(texto).length >= 2 && !(trailer?.outros || []).some((o) => o.quem)) elegiveis.Anuncios.push(r.id);
  }
  const catalogo = Object.keys(COMPONENTS);
  return {
    publicadas: rows.length,
    comBlocos,
    uso: Object.fromEntries(Object.entries(uso).sort((a, b) => b[1] - a[1])),
    nuncaUsados: catalogo.filter((c) => !uso[c]),
    elegiveis,
  };
}
