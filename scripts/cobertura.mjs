// #265: cobertura A2UI do acervo (só leitura). Mede o que está GRAVADO e é renderizado nas matérias, não o que
// existe no catálogo: componentes por matéria, matérias sem bloco, gráficos, abas, imagens no corpo e componentes do
// catálogo que nenhuma matéria usa. Puro (recebe as linhas do banco); posts-admin `cobertura` chama.
import { surfaceBlocks, readSurface, readBackup } from './a2ui.mjs';
import { COMPONENTS, CONTAINERS, leaves, isNav } from './a2ui-catalog.mjs';

export const GRAFICOS = new Set(['Barras', 'Serie', 'Variacao', 'Proporcao', 'Linhas', 'Radar', 'MapaCalor', 'Treemap', 'Dispersao', 'Cascata', 'Histograma', 'CustoDetalhado', 'Fluxos', 'Ranking', 'HistoricoPrecos', 'DueloTempo', 'Medidor', 'BarrasEmpilhadas']);
const IMAGENS = new Set(['Galeria', 'Ilustracao', 'Elenco', 'Personagens', 'ImagemAnotada', 'ComparacaoImagens', 'Camadas', 'Storyboard', 'Panorama', 'Quadrinhos']);

const temNav = (blocks) => blocks.some((b) => b && (isNav(b.component) || (Array.isArray(b.filhos) && temNav(b.filhos))));
const temImagem = (b) => IMAGENS.has(b.component) || Boolean(b.imagem?.url || b.imagem?.src);

/** Uma matéria: componentes (folhas), containers, gráfico, navegação (abas), imagem no corpo. */
export function coberturaPost(row) {
  const blocks = surfaceBlocks(readSurface(row.content));
  const folhas = leaves(blocks).map((b) => b.component);
  const containers = [];
  const walk = (l) => l.forEach((b) => { if (b && CONTAINERS.has(b.component)) { containers.push(b.component); walk(b.filhos || []); } });
  walk(blocks);
  return {
    id: row.id,
    niche: row.niche,
    status: row.status,
    blocos: blocks.length,
    folhas,
    containers,
    grafico: folhas.some((c) => GRAFICOS.has(c)),
    abas: temNav(blocks),
    imagemNoCorpo: leaves(blocks).some(temImagem),
    versaoMotor: readBackup(row.content)?.v ?? null,
    paragrafos: (String(row.content || '').match(/<p[\s>]/g) || []).length,
  };
}

/** Resumo do acervo: totais, por nicho, uso por componente e componentes do catálogo nunca usados. */
export function cobertura(rows) {
  const posts = rows.map(coberturaPost);
  const uso = {};
  for (const p of posts) for (const c of [...p.folhas, ...p.containers]) uso[c] = (uso[c] || 0) + 1;
  const porNicho = {};
  for (const p of posts) {
    const n = (porNicho[p.niche || '?'] ??= { materias: 0, comBloco: 0, comGrafico: 0, comAbas: 0, comImagem: 0 });
    n.materias++;
    if (p.blocos) n.comBloco++;
    if (p.grafico) n.comGrafico++;
    if (p.abas) n.comAbas++;
    if (p.imagemNoCorpo) n.comImagem++;
  }
  const pct = (k) => (posts.length ? Math.round((posts.filter(k).length / posts.length) * 1000) / 10 : 0);
  return {
    materias: posts.length,
    comBlocoPct: pct((p) => p.blocos > 0),
    comGraficoPct: pct((p) => p.grafico),
    comAbasPct: pct((p) => p.abas),
    comImagemNoCorpoPct: pct((p) => p.imagemNoCorpo),
    mediaFolhas: posts.length ? Math.round((posts.reduce((s, p) => s + p.folhas.length, 0) / posts.length) * 10) / 10 : 0,
    porNicho,
    uso: Object.fromEntries(Object.entries(uso).sort((a, b) => b[1] - a[1])),
    nuncaUsados: Object.keys(COMPONENTS).filter((c) => !uso[c]).sort(),
    porVersaoMotor: posts.reduce((m, p) => ({ ...m, [p.versaoMotor ?? 'nunca refeita']: (m[p.versaoMotor ?? 'nunca refeita'] || 0) + 1 }), {}),
    semBloco: posts.filter((p) => !p.blocos).map((p) => p.id),
    posts,
  };
}
