import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planBlocks, visualNiches, paragraphs } from '../../scripts/visual-plan.mjs';

test('flag de nichos: padrão todos, env restringe e ignora nicho desconhecido', () => {
  assert.deepEqual(visualNiches(undefined), ['games', 'filmes', 'animes', 'cultura_pop', 'tech_ai']);
  assert.deepEqual(visualNiches('games,tech_ai,xyz'), ['games', 'tech_ai']);
});

test('plano limita a 5 blocos, um de cada, por valor informativo', () => {
  const d = { component: 'Destaques', itens: ['a', 'b'] };
  const blocks = [d, d, { component: 'Cronologia', eventos: [] }, { component: 'Calendario', itens: [] }, { component: 'Elenco', pessoas: [] }, { component: 'Tabela', linhas: [] }, { component: 'Numeros', itens: [] }];
  const out = planBlocks(blocks, { niche: 'games' });
  assert.deepEqual(out.map((b) => b.component), ['Tabela', 'Calendario', 'Cronologia', 'Elenco', 'Numeros']);
});

test('apos da IA é respeitado; subtítulo não conta como parágrafo', () => {
  assert.equal(paragraphs('<p>a</p><h2>t</h2><ul><li>x</li></ul>').length, 2);
  const out = planBlocks([{ component: 'Tabela', apos: 1, linhas: [['A', '1']] }, { component: 'Destaques', itens: ['x', 'y'] }], { niche: 'tech_ai', content: '<p>a</p><p>b</p>' });
  assert.deepEqual(out.map((b) => b.apos), [1, 2]);
});

test('#53: Quiz sozinho não justifica visual; com dado estruturado vai no fim', () => {
  const q = { component: 'Quiz', perguntas: [{ pergunta: 'p', opcoes: ['a', 'b'], correta: 0 }] };
  assert.deepEqual(planBlocks([q, { component: 'Destaques', itens: ['x', 'y'] }], { niche: 'games' }), []);
  const out = planBlocks([q, { component: 'Tabela', linhas: [['A', '1']] }], { niche: 'games', content: '<p>a</p><p>b</p>' });
  assert.deepEqual(out.map((b: any) => [b.component, b.apos]), [['Tabela', 1], ['Quiz', 2]]);
});
