import { test } from 'node:test';
import assert from 'node:assert/strict';
import { likePattern, normalizeQuery, SEARCH_MAX } from './search.ts';

test('normalizeQuery limpa espaços, controle e tamanho', () => {
  assert.equal(normalizeQuery('  gta   6 \n'), 'gta 6');
  assert.equal(normalizeQuery(['zelda', 'x']), 'zelda');
  assert.equal(normalizeQuery(undefined), '');
  assert.equal(normalizeQuery('a'.repeat(200)).length, SEARCH_MAX);
});

test('likePattern escapa curingas', () => {
  assert.equal(likePattern('100%_off\\'), '%100\\%\\_off\\\\%');
});
