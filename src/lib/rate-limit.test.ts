import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLimiter } from './rate-limit.ts';

test('limita por chave dentro da janela e libera depois', () => {
  const l = createLimiter(2, 1000);
  assert.equal(l.hit('a', 0), true);
  assert.equal(l.hit('a', 10), true);
  assert.equal(l.hit('a', 20), false);
  assert.equal(l.hit('b', 20), true);
  assert.equal(l.hit('a', 1000), true);
});

test('não cresce além de maxKeys', () => {
  const l = createLimiter(1, 1000, 2);
  l.hit('a', 0); l.hit('b', 0); l.hit('c', 0);
  assert.equal(l.hit('c', 1), false);
});
