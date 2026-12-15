import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limitaPorHost } from '../../scripts/rate-limit.mjs';

test('limite por host: 2ª chamada ao mesmo host espera; outro host não', async () => {
  let t = 0;
  const esperas: number[] = [];
  const f = limitaPorHost(async () => 'ok', 250, () => t, async (ms: number) => { esperas.push(ms); });
  await f('https://api.themoviedb.org/3/a');
  await f('https://api.themoviedb.org/3/b');
  await f('https://store.steampowered.com/x');
  t = 1000;
  await f('https://api.themoviedb.org/3/c');
  assert.deepEqual(esperas, [250]);
});
