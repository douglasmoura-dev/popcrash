import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planSurface } from './engine.mjs';

const fonte = 'A audiência de The Last of Us foi de 4,7 milhões no episódio 1, 5,7 milhões no episódio 2 e 8,2 milhões no episódio 4. A HBO não divulgou o número do episódio 3.';
const html = `<p>${fonte}</p><p>A emissora comemorou o resultado e confirmou a segunda temporada.</p><p>O próximo episódio sai na semana que vem.</p><p>A série tem oito episódios.</p>`;

test('IA falhou (sem blocos): o motor monta o visual pelo fallback determinístico', () => {
  const plan = planSurface([], fonte, 'filmes', html);
  assert.ok(plan.surface, 'tem superfície');
  assert.ok(plan.componentes.includes('Serie'));
  assert.deepEqual(plan.fallbacks, plan.componentes);
  assert.deepEqual(plan.rejeitados, []);
});

test('sem dados suficientes, o fallback não força visual', () => {
  const pobre = 'O estúdio confirmou que o jogo está em desenvolvimento e terá novidades em breve.';
  const plan = planSurface([], pobre, 'games', `<p>${pobre}</p>`);
  assert.equal(plan.surface, null);
  assert.deepEqual(plan.componentes, []);
});

test('bloco da IA com número que não está na fonte é rejeitado e registrado', () => {
  const plan = planSurface([{ component: 'Barras', titulo: 'x', itens: [{ rotulo: 'A', valor: 999 }, { rotulo: 'B', valor: 888 }] }], fonte, 'filmes', html);
  assert.ok(plan.rejeitados.includes('Barras'));
  assert.ok(!plan.componentes.includes('Barras'));
});
