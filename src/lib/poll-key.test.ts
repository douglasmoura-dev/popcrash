import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pollKey, percentages } from './poll-key.ts';

test('pollKey é estável e curta', () => {
  assert.equal(pollKey('Vai ver no cinema?'), pollKey('Vai ver no cinema?'));
  assert.notEqual(pollKey('a'), pollKey('b'));
  assert.match(pollKey('Vai ver no cinema?'), /^[a-z0-9]{1,8}$/);
});

test('percentages', () => {
  assert.deepEqual(percentages([1, 3]), [25, 75]);
  assert.deepEqual(percentages([0, 0]), [0, 0]);
});
