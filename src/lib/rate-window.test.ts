import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rateWindow } from './rate-window.ts';

test('rateWindow: corta acima do limite e libera depois da janela', () => {
  let t = 0;
  const take = rateWindow(2, 1000, () => t);
  assert.equal(take(), true);
  assert.equal(take(), true);
  assert.equal(take(), false);
  t = 1001;
  assert.equal(take(), true);
});
