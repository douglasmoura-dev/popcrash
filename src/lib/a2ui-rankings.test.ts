import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks } from '../../scripts/a2ui.mjs';

const src = 'A IGN deu 9 e o Metacritic marca 87. O jogo custa R$ 349,90 no PS5 e US$ 69,99 nos EUA. "Fizemos o jogo que sempre quisemos", disse Nate Fox, diretor. O ranking: Ghost of Yotei, Mario Kart World e Silksong.';

test('#78 Notas: só veículo citado e nota dele', () => {
  const [b] = validBlocks([{ component: 'Notas', itens: [{ veiculo: 'IGN', nota: '9' }, { veiculo: 'IGN', nota: '87' }, { veiculo: 'Metacritic', nota: '9' }, { veiculo: 'PopCrash', nota: '10' }] }], src);
  assert.deepEqual(b.itens, [{ veiculo: 'IGN', nota: '9', escala: 10, pct: 90, tipo: 'veiculo' }]);
});

test('#78 Preços: moeda obrigatória e valor do item certo', () => {
  const [b] = validBlocks([{ component: 'Precos', itens: [{ rotulo: 'PS5', valor: 'R$ 349,90' }, { rotulo: 'EUA', valor: '69,99' }, { rotulo: 'EUA', valor: 'US$ 69,99' }] }], src);
  assert.deepEqual(b.itens.map((i: any) => i.valor), ['R$ 349,90', 'US$ 69,99']);
});

test('#78 Ranking: 3+ itens citados, na ordem dada', () => {
  const [b] = validBlocks([{ component: 'Ranking', itens: [{ nome: 'Ghost of Yotei' }, { nome: 'Mario Kart World' }, { nome: 'Silksong' }, { nome: 'Zelda' }] }], src);
  assert.deepEqual(b.itens.map((i: any) => i.nome), ['Ghost of Yotei', 'Mario Kart World', 'Silksong']);
  assert.equal(validBlocks([{ component: 'Ranking', itens: [{ nome: 'Ghost of Yotei' }, { nome: 'Zelda' }, { nome: 'Halo' }] }], src).length, 0);
});

test('Citação: texto exato da fonte, com autor citado', () => {
  const [b] = validBlocks([{ component: 'Citacao', texto: '“Fizemos o jogo que sempre quisemos”', autor: 'Nate Fox', cargo: 'diretor' }], src);
  assert.deepEqual(b, { component: 'Citacao', texto: 'Fizemos o jogo que sempre quisemos', autor: 'Nate Fox', cargo: 'diretor' });
  assert.equal(validBlocks([{ component: 'Citacao', texto: 'Fizemos o melhor jogo da história', autor: 'Nate Fox' }], src).length, 0);
});
