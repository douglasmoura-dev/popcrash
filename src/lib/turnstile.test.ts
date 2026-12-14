import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyTurnstile } from './turnstile.ts';

const reply = (data: object) => (async () => new Response(JSON.stringify(data))) as unknown as typeof fetch;

test('sem segredo configurado, passa (dev)', async () => {
  delete process.env.TURNSTILE_SECRET_KEY;
  assert.equal(await verifyTurnstile(undefined), true);
});

test('com segredo: exige token válido e host nosso', async () => {
  process.env.TURNSTILE_SECRET_KEY = 's';
  assert.equal(await verifyTurnstile('', '1.1.1.1', reply({ success: true })), false);
  assert.equal(await verifyTurnstile('t', '1.1.1.1', reply({ success: false })), false);
  assert.equal(await verifyTurnstile('t', '1.1.1.1', reply({ success: true, hostname: 'evil.com' })), false);
  assert.equal(await verifyTurnstile('t', '1.1.1.1', reply({ success: true, hostname: 'backoffice.popcrash.com.br' })), true);
  const boom = (async () => { throw new Error('rede'); }) as unknown as typeof fetch;
  assert.equal(await verifyTurnstile('t', '1.1.1.1', boom), false);
  delete process.env.TURNSTILE_SECRET_KEY;
});
