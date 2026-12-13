import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchWithRetry, retryDelay, isRateLimit } from '../../scripts/retry.mjs';

const resp = (status: number, retryAfter?: string) => new Response('x', { status, headers: retryAfter ? { 'retry-after': retryAfter } : {} });

test('repete 429 e devolve a resposta boa', async () => {
  const seq = [resp(429), resp(503), resp(200)];
  const waits: number[] = [];
  const res = await fetchWithRetry(async () => seq.shift()!, { tries: 4, base: 10, wait: async (ms: number) => { waits.push(ms); } });
  assert.equal(res.status, 200);
  assert.deepEqual(waits, [10, 20]);
});

test('para depois das tentativas e devolve o 429', async () => {
  let calls = 0;
  const res = await fetchWithRetry(async () => { calls++; return resp(429); }, { tries: 3, base: 1, wait: async () => {} });
  assert.equal(res.status, 429);
  assert.equal(calls, 3);
});

test('não repete erro do cliente', async () => {
  let calls = 0;
  const res = await fetchWithRetry(async () => { calls++; return resp(400); }, { tries: 3, base: 1, wait: async () => {} });
  assert.equal(res.status, 400);
  assert.equal(calls, 1);
});

test('Retry-After manda na espera, com teto de 60s', () => {
  assert.equal(retryDelay(0, '7', 5000), 7000);
  assert.equal(retryDelay(0, '999', 5000), 60000);
  assert.equal(retryDelay(2, null, 5000), 20000);
  assert.equal(isRateLimit(new Error('visão 429: Too Many Requests')), true);
  assert.equal(isRateLimit(new Error('visão 400')), false);
});
