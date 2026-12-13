import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';
import * as quant from '../../scripts/quant.mjs';

const tendencia = quant.tendencia as (...a: any[]) => any;

test('#139 tendência: direção, variação do primeiro ao último, pico, vale e lacunas', () => {
  const t = tendencia([120, 80, 45], 'milhões');
  assert.equal(t.direcao, 'queda');
  assert.equal(t.variacao.percentual, -62.5);
  assert.deepEqual([t.pico, t.vale, t.lacunas], [0, 2, 0]);
  const o = tendencia([10, null, 30, 20]);
  assert.equal(o.direcao, 'oscila');
  assert.deepEqual([o.pico, o.lacunas], [2, 1]);
  assert.equal(tendencia([5, 5, 5]).direcao, 'estavel');
  assert.equal(tendencia([0, 10, 20]).variacao.tipo, 'absoluta');
  assert.equal(tendencia([3]), null);
});

const audiencia = 'A audiência de The Last of Us foi de 4,7 milhões no episódio 1, 5,7 milhões no episódio 2 e 8,2 milhões no episódio 4. A HBO não divulgou o número do episódio 3.';
const p = (rotulo: string, valor: number | null) => ({ rotulo, valor });

test('#139 Série com lacuna no meio: período citado sem dado vira "sem dado"; tendência calculada', () => {
  const [b] = validBlocks([{ component: 'Serie', titulo: 'Audiência por episódio', unidade: 'milhões', pontos: [
    p('episódio 1', 4.7), p('episódio 2', 5.7), p('episódio 3', null), p('episódio 4', 8.2),
  ] }], audiencia);
  assert.deepEqual(b.pontos.map((x: any) => x.valor), [4.7, 5.7, null, 8.2]);
  assert.equal(b.tendencia.direcao, 'alta');
  assert.equal(b.tendencia.lacunas, 1);
  assert.equal(b.tendencia.variacao.percentual, 74.5);
  const [back] = surfaceBlocks(buildSurface([b], ''));
  assert.deepEqual(back.pontos, b.pontos);
  assert.deepEqual(back.tendencia, b.tendencia);
});

test('#139 Série: lacuna nas pontas sai; lacunas demais ou período inventado derrubam', () => {
  const [b] = validBlocks([{ component: 'Serie', pontos: [p('episódio 3', null), p('episódio 1', 4.7), p('episódio 2', 5.7), p('episódio 4', 8.2)] }], audiencia);
  assert.equal(b.pontos[0].rotulo, 'episódio 1');
  assert.equal(validBlocks([{ component: 'Serie', pontos: [p('episódio 1', 4.7), p('episódio 9', null), p('episódio 3', null), p('episódio 2', 5.7), p('episódio 4', 8.2)] }], audiencia)[0].pontos.length, 4);
  assert.equal(validBlocks([{ component: 'Serie', pontos: [p('episódio 1', 4.7), p('episódio 3', null), p('episódio 2', null), p('episódio 4', 8.2)] }], audiencia).length, 0);
});

test('#139 HistoricoPrecos: variação do primeiro ao último preço calculada', () => {
  const src = 'O PS5 Pro foi lançado por R$ 6.999,90 em novembro de 2024. Em março de 2026 o preço oficial caiu para R$ 5.999,90.';
  const [b] = validBlocks([{ component: 'HistoricoPrecos', pontos: [{ data: 'novembro de 2024', valor: 'R$ 6.999,90' }, { data: 'março de 2026', valor: 'R$ 5.999,90' }] }], src);
  assert.equal(b.variacao.sentido, 'queda');
  assert.equal(b.variacao.percentual, -14.3);
});

test('#139 fallback: série "X no período 1, Y no período 2 e Z no período 3" vira Serie validada, sem IA', async () => {
  const { fromText } = await import('../../scripts/quant-extract.mjs');
  const series = fromText({ source: audiencia }).filter((b: any) => b.component === 'Serie');
  const [b] = validBlocks(series, audiencia);
  assert.deepEqual(b.pontos.map((x: any) => x.rotulo), ['episódio 1', 'episódio 2', 'episódio 4']);
  assert.equal(b.tendencia.direcao, 'alta');
  // Unidades misturadas ou só 2 pontos: nada.
  assert.equal(fromText({ source: 'Vendeu 800 mil em janeiro, 1,2 milhão em fevereiro e 900 mil em março.' }).filter((x: any) => x.component === 'Serie').length, 0);
  assert.equal(fromText({ source: 'Vendeu 800 mil em janeiro e 900 mil em fevereiro.' }).length, 0);
});
