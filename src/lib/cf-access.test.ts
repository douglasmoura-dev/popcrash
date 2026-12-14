import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyAccess } from './cf-access.ts';

const enc = (o: object | Uint8Array) => Buffer.from(o instanceof Uint8Array ? o : JSON.stringify(o)).toString('base64url');

test('Access: confere assinatura, aud, emissor e validade', async () => {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1' };
  const certs = (async () => new Response(JSON.stringify({ keys: [jwk] }))) as unknown as typeof fetch;
  const sign = async (payload: object) => {
    const h = enc({ alg: 'RS256', kid: 'k1' });
    const p = enc(payload);
    const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(`${h}.${p}`)));
    return `${h}.${p}.${enc(sig)}`;
  };
  const exp = Math.floor(Date.now() / 1000) + 600;
  const iss = 'https://popcrash.cloudflareaccess.com';

  delete process.env.CF_ACCESS_AUD;
  assert.equal(await verifyAccess(undefined, certs), true); // desligado sem CF_ACCESS_AUD
  process.env.CF_ACCESS_AUD = 'aud1';
  assert.equal(await verifyAccess(undefined, certs), false);
  assert.equal(await verifyAccess(await sign({ aud: ['aud1'], iss, exp }), certs), true);
  assert.equal(await verifyAccess(await sign({ aud: ['outra'], iss, exp }), certs), false);
  assert.equal(await verifyAccess(await sign({ aud: ['aud1'], iss: 'https://evil.cloudflareaccess.com', exp }), certs), false);
  assert.equal(await verifyAccess(await sign({ aud: ['aud1'], iss, exp: 1 }), certs), false);
  const good = await sign({ aud: ['aud1'], iss, exp });
  assert.equal(await verifyAccess(good.slice(0, -4) + 'AAAA', certs), false);
  delete process.env.CF_ACCESS_AUD;
});
