import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverKeywords, properNounRun } from './cover-keywords.ts';

test('nome próprio do título', () => {
  assert.equal(properNounRun('Resident Evil Requiem ganha trailer novo e data de lançamento confirmada'), 'Resident Evil Requiem');
  assert.equal(properNounRun('Gravações de The Last of Us temporada 3 começam em janeiro'), 'The Last of Us');
  assert.equal(properNounRun('Novo trailer de Mario Kart World mostra pistas'), 'Mario Kart World');
});

test('tag que aparece no título ganha', () => {
  assert.equal(coverKeywords({ title: 'Resident Evil Requiem ganha trailer', tags: ['games', 'Resident Evil', 'Resident Evil Requiem', 'Capcom'] }), 'Resident Evil Requiem');
});

test('sem tag útil usa o nome próprio do título', () => {
  assert.equal(coverKeywords({ title: 'HBO confirma The Last of Us temporada 3', tags: ['séries', 'HBO'] }), 'The Last of Us');
});

test('nunca devolve o título inteiro', () => {
  const t = 'Resident Evil Requiem Ganha Trailer Novo E Data De Lançamento Confirmada';
  assert.ok(coverKeywords({ title: t, tags: [] }).split(' ').length <= 4);
  assert.equal(coverKeywords({ title: t, tags: ['games', 'Capcom'] }), 'Capcom');
  assert.ok(coverKeywords({ title: 'novo trailer mostra o jogo de terror mais esperado do ano', tags: [] }).split(' ').length <= 4);
});
