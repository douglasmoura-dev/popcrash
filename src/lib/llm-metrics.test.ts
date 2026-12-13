import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregate } from './llm-metrics.ts';

test('agrega custo, modelos, componentes e rejeitados', () => {
  const m = aggregate([
    { provider: 'nvidia', model: 'a', tier: 'free', usd: 0, tokens_in: 1000, tokens_out: 500, ms_total: 20000, nicho: 'games', componentes: ['Barras', 'FichaJogo'], rejeitados: ['Tabela'], failures: 1 },
    { provider: 'deepseek', model: 'b', tier: 'cheap', usd: 0.002, tokens_in: 2000, tokens_out: 1000, ms_total: 10000, nicho: 'games', componentes: [], fallbacks: ['Variacao'], cached: 1 },
  ]);
  assert.equal(m.materias, 2);
  assert.equal(m.custoTotal, 0.002);
  assert.equal(m.custoMedio, 0.001);
  assert.equal(m.tokensMedio, 2250);
  assert.equal(m.tempoMedioS, 15);
  assert.equal(m.semBlocos, 1);
  assert.equal(m.comFallback, 1);
  assert.equal(m.falhasPorMateria, 0.5);
  assert.equal(m.cacheHits, 1);
  assert.deepEqual(m.niveis, [['free', 1], ['cheap', 1]]);
  assert.deepEqual(m.rejeitados, [['Tabela', 1]]);
  assert.deepEqual(m.nichos, [['games', { n: 2, usd: 0.002 }]]);
});

test('lista vazia e dados ruins não quebram', () => {
  const m = aggregate([{ usd: Number.NaN, componentes: 'x' as unknown as string[] }]);
  assert.equal(m.custoTotal, 0);
  assert.equal(m.semBlocos, 1);
  assert.equal(aggregate([]).custoMedio, 0);
});

test('valores negativos, linhas inválidas e textos longos são saneados', () => {
  const m = aggregate([null, 3, { usd: -5, model: 'x'.repeat(500), provider: 'p', nicho: '  ' }]);
  assert.equal(m.materias, 1);
  assert.equal(m.custoTotal, 0);
  assert.equal(m.modelos[0][0].length, 'p:'.length + 80);
  assert.deepEqual(m.nichos, [['sem nicho', { n: 1, usd: 0 }]]);
  assert.equal(aggregate('lixo').materias, 0);
});
