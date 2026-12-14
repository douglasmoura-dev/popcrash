import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks } from '../../scripts/a2ui.mjs';
import { premiacaoCandidates, tempoCandidates } from '../../scripts/ui-first.mjs';
import { valorRanking } from './ranking-valor.ts';

const texto = 'GTA 6 atinge 60 milhões de cópias em 21 dias. Para efeito de comparação, GTA 5 precisou de 869 dias para chegar à mesma marca de 60 milhões. '
  + 'Na quinta-feira (11), GTA 6 levou o prêmio de Jogo do Ano no The Game Awards 2026 e fechou a noite com oito estatuetas, incluindo Melhor Direção, Melhor Narrativa, Melhor Trilha Sonora e Melhor Jogo de Ação e Aventura. '
  + 'A única categoria que não venceu foi Melhor Direção de Arte, que ficou com The Legend of Zelda: Ocarina of Time Remake.';

test('prêmios por categoria saem do texto, com o troféu do destaque e a categoria perdida', () => {
  const [p] = validBlocks(premiacaoCandidates(texto), texto) as any[];
  assert.equal(p.component, 'Premiacao');
  assert.equal(p.destaque, 'GTA 6');
  assert.deepEqual(p.categorias.map((k: any) => k.categoria), ['Jogo do Ano', 'Melhor Direção', 'Melhor Narrativa', 'Melhor Trilha Sonora', 'Melhor Jogo de Ação e Aventura', 'Melhor Direção de Arte']);
  assert.equal(p.categorias.at(-1).vencedor, 'The Legend of Zelda: Ocarina of Time Remake');
});

test('tempo até o mesmo marco para 2 títulos vira gráfico de barras', () => {
  const [b] = validBlocks(tempoCandidates(texto), texto) as any[];
  assert.equal(b.component, 'Barras');
  assert.equal(b.unidade, 'dias');
  assert.deepEqual(b.itens, [{ rotulo: 'GTA 6', valor: 21 }, { rotulo: 'GTA 5', valor: 869 }]);
});

test('ranking: título não promete mais itens do que tem e diz a unidade', () => {
  const fonte = 'Minecraft 300 milhões, GTA 5 210 milhões, Tetris 100 milhões';
  const [r] = validBlocks([{ component: 'Ranking', titulo: 'Jogos mais vendidos da história (top 12)', itens: [{ nome: 'Minecraft', valor: '300 milhões' }, { nome: 'GTA 5', valor: '210 milhões' }, { nome: 'Tetris', valor: '100 milhões' }] }], fonte) as any[];
  assert.equal(r.titulo, 'Jogos mais vendidos da história (top 3)');
  assert.equal(r.unidade, 'cópias vendidas');
  assert.equal(valorRanking('82,9 milhões'), 82_900_000);
});

test('citação em inglês só entra traduzida, com o original', () => {
  const fonte = 'Segundo a Alinea Analytics, "The pace of sales is remarkable, and a powerful testament to how much demand there is at the very top of the market."';
  const original = 'The pace of sales is remarkable, and a powerful testament to how much demand there is at the very top of the market.';
  assert.equal(validBlocks([{ component: 'Citacao', texto: original, autor: 'Alinea Analytics' }], fonte).length, 0);
  const [c] = validBlocks([{ component: 'Citacao', texto: 'O ritmo de vendas é notável e mostra quanta demanda existe no topo do mercado.', original, autor: 'Alinea Analytics' }], fonte) as any[];
  assert.equal(c.original, original);
});
