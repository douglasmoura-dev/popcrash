import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';
import * as quant from '../../scripts/quant.mjs';

const escalaNota = quant.escalaNota as (s: string) => any;

test('#143 escala da nota como a fonte escreve', () => {
  assert.deepEqual(escalaNota('9/10'), { valor: 9, escala: 10, pct: 90 });
  assert.deepEqual(escalaNota('4/5'), { valor: 4, escala: 5, pct: 80 });
  assert.equal(escalaNota('92').escala, 100);
  assert.equal(escalaNota('8,5').pct, 85);
  assert.equal(escalaNota('93%').escala, 100);
  assert.equal(escalaNota('11/10'), null);
  assert.equal(escalaNota('nota alta'), null);
});

const src = 'Hollow Knight Silksong tem 92 no Metacritic e a IGN deu 9/10. Na análise da IGN, os gráficos levaram 9, a jogabilidade 10 e a trilha sonora 8. A IGN dá peso de 40% para a jogabilidade, 30% para os gráficos e 30% para a trilha sonora.';
const dims = [{ nome: 'gráficos', nota: '9', peso: 30 }, { nome: 'jogabilidade', nota: '10', peso: 40 }, { nome: 'trilha sonora', nota: '8', peso: 30 }];

test('#143 Notas: agregador separado do veículo, dimensões do avaliador citado, média ponderada pelo código', () => {
  const [b] = validBlocks([{ component: 'Notas', itens: [{ veiculo: 'Metacritic', nota: '92' }, { veiculo: 'IGN', nota: '9/10' }], avaliador: 'IGN', dimensoes: dims }], src);
  assert.deepEqual(b.itens.map((i: any) => i.tipo), ['agregador', 'veiculo']);
  assert.deepEqual(b.dimensoes.map((d: any) => [d.nome, d.pct, d.peso]), [['gráficos', 90, 30], ['jogabilidade', 100, 40], ['trilha sonora', 80, 30]]);
  assert.equal(b.media, 91);
  const [back] = surfaceBlocks(buildSurface([b], ''));
  assert.deepEqual(back.dimensoes, b.dimensoes);
  assert.equal(back.media, 91);
});

test('#143 Notas: peso faltando em uma dimensão = sem pesos e sem média; nota ou avaliador inventado caem', () => {
  const [b] = validBlocks([{ component: 'Notas', itens: [], avaliador: 'IGN', dimensoes: [dims[0], { ...dims[1], peso: undefined }, dims[2]] }], src);
  assert.ok(b.dimensoes.every((d: any) => d.peso === undefined));
  assert.equal(b.media, undefined);
  const [c] = validBlocks([{ component: 'Notas', itens: [], avaliador: 'IGN', dimensoes: [{ nome: 'gráficos', nota: '7' }, dims[1], { nome: 'história', nota: '10' }] }], src);
  assert.equal(c, undefined);
  assert.equal(validBlocks([{ component: 'Notas', itens: [], avaliador: 'GameSpot', dimensoes: dims }], src).length, 0);
});
