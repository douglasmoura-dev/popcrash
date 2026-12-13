import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';
import * as quant from '../../scripts/quant.mjs';

const quantidade = quant.quantidade as (s: string) => any;
const analiseTabela = quant.analiseTabela as (...a: any[]) => any;

test('#140 quantidades com unidade conversível', () => {
  assert.deepEqual(quantidade('16 GB'), { valor: 16, dim: 'bytes', base: 16384 });
  assert.equal(quantidade('8192 MB').base, 8192);
  assert.equal(quantidade('3,2 GHz').base, 3200);
  assert.equal(quantidade('R$ 4.999,90').dim, 'moeda:R$');
  assert.equal(quantidade('PS5 e Xbox'), null);
});

test('#140 análise: colunas iguais, maior/menor com unidades convertidas, variação contra a referência', () => {
  const linhas = [['Switch', '4 GB', 'Nintendo', '—'], ['Switch 2', '12288 MB', 'Nintendo', '120 fps']];
  const a = analiseTabela(linhas, 0);
  assert.deepEqual(a.iguais.slice(1), [false, true, false]);
  assert.deepEqual(a.extremos[1], { max: 1, min: 0 });
  assert.equal(a.deltas[1][1].percentual, 200);
  // Coluna com ausente e um só valor: não há maior/menor.
  assert.equal(a.extremos[3], undefined);
  // Unidades de dimensões diferentes: sem comparação.
  assert.equal(analiseTabela([['A', '8 GB'], ['B', '3 GHz']]).extremos[1], undefined);
  // Percentual contra referência vira pontos percentuais.
  assert.equal(analiseTabela([['A', '12%'], ['B', '15%']], 0).deltas[1][1].tipo, 'pontos');
});

const src = 'O Switch 2 tem 12 GB de RAM e tela de 7,9 polegadas. O Switch tem 4 GB de RAM e tela de 6,2 polegadas. A Nintendo não informou a bateria do Switch 2. Os dois são da Nintendo.';

test('#140 Tabela: dado ausente vira "—", referência conferida, análise gravada e relida', () => {
  const [b] = validBlocks([{ component: 'Tabela', titulo: 'Switch x Switch 2', baseline: 'Switch', colunas: ['Console', 'RAM', 'Tela', 'Bateria'], linhas: [
    ['Switch', '4 GB', '6,2 polegadas', '4,5 horas'], ['Switch 2', '12 GB', '7,9 polegadas', 'n/d'],
  ] }], src.replace('A Nintendo', 'O Switch tem bateria de 4,5 horas. A Nintendo'));
  assert.equal(b.linhas[1][3], '—');
  assert.equal(b.baseline, 'Switch');
  assert.equal(b.analise.deltas[1][1].percentual, 200);
  const [back] = surfaceBlocks(buildSurface([b], ''));
  assert.deepEqual(back.analise, b.analise);
  // Referência que não é linha da tabela é ignorada; número inventado continua derrubando a linha.
  const [c] = validBlocks([{ component: 'Tabela', baseline: 'PS5', colunas: ['Console', 'RAM'], linhas: [['Switch', '4 GB'], ['Switch 2', '12 GB'], ['PS5', '16 GB']] }], src);
  assert.equal(c.baseline, undefined);
  assert.equal(c.linhas.length, 2);
});

test('#140 Comparacao: comum separado das diferenças, nunca um vencedor', () => {
  const [b] = validBlocks([{ component: 'Comparacao', esquerda: { rotulo: 'Switch', itens: ['4 GB de RAM', 'Feito pela Nintendo'] }, direita: { rotulo: 'Switch 2', itens: ['12 GB de RAM', 'Feito pela Nintendo'] } }], src);
  assert.deepEqual(b.comum, ['Feito pela Nintendo']);
  assert.deepEqual(b.esquerda.itens, ['4 GB de RAM']);
  const [back] = surfaceBlocks(buildSurface([b], ''));
  assert.deepEqual(back.comum, b.comum);
  assert.deepEqual(back.direita.itens, ['12 GB de RAM']);
  // Lados iguais: nada a comparar.
  assert.equal(validBlocks([{ component: 'Comparacao', esquerda: { rotulo: 'A', itens: ['x'] }, direita: { rotulo: 'B', itens: ['x'] } }], '').length, 0);
});
