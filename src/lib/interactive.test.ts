import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellNumber, sortRows, filterRows, step, quizScore } from './interactive.ts';

test('lê número no padrão brasileiro', () => {
  assert.equal(cellNumber('1.400'), 1400);
  assert.equal(cellNumber('12,5'), 12.5);
  assert.equal(cellNumber('R$ 249,90'), 249.9);
  assert.equal(cellNumber('1.234.567'), 1234567);
  assert.equal(cellNumber('PS5'), null);
  assert.equal(cellNumber('Xbox Series X'), null);
});

test('ordena número como número e texto em pt-BR, estável', () => {
  const rows = [['B', '1.400'], ['A', '90'], ['C', '12,5']];
  assert.deepEqual(sortRows(rows, 1, 'asc').map((r) => r[0]), ['C', 'A', 'B']);
  assert.deepEqual(sortRows(rows, 1, 'desc').map((r) => r[0]), ['B', 'A', 'C']);
  assert.deepEqual(sortRows([['Ébano'], ['abacaxi'], ['Zelda']], 0, 'asc').map((r) => r[0]), ['abacaxi', 'Ébano', 'Zelda']);
  const tie = [['x', '1'], ['y', '1']];
  assert.deepEqual(sortRows(tie, 1, 'desc'), tie);
});

test('filtro ignora acento e caixa e não muda a ordem', () => {
  const rows = [['Pokémon'], ['Zelda'], ['pokemon go']];
  assert.deepEqual(filterRows(rows, 'POKEMON'), [['Pokémon'], ['pokemon go']]);
  assert.equal(filterRows(rows, '  ').length, 3);
});

test('navegação da cronologia para nas pontas', () => {
  assert.equal(step(0, -1, 5), 0);
  assert.equal(step(4, 1, 5), 4);
  assert.equal(step(2, 1, 5), 3);
  assert.equal(step(0, 1, 0), 0);
});

test('quizScore conta só as respondidas', () => {
  assert.deepEqual(quizScore([0, 2, 1], [0, undefined, 0]), { acertos: 1, respondidas: 2 });
  assert.deepEqual(quizScore([1], []), { acertos: 0, respondidas: 0 });
});
