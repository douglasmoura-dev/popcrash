import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudflareImage, cloudflareReady } from './fallback-covers.mjs';

test('cloudflareImage: chama o FLUX schnell do Workers AI e devolve a imagem', async () => {
  process.env.CF_AI_TOKEN = 'c'.repeat(40);
  process.env.CF_ACCOUNT_ID = 'b'.repeat(32);
  assert.equal(cloudflareReady(), true);
  let url;
  const img = await cloudflareImage('cena', async (u) => {
    url = u;
    return new Response(JSON.stringify({ result: { image: 'iVBORw0KGgo=' } }), { status: 200 });
  });
  assert.match(url, /accounts\/b{32}\/ai\/run\/@cf\/black-forest-labs\/flux-1-schnell$/);
  assert.equal(img.type, 'image/png');
  await assert.rejects(cloudflareImage('cena', async () => new Response('', { status: 429 })), /Cloudflare imagem 429/);
  process.env.CF_ACCOUNT_ID = 'nao-e-conta';
  assert.equal(cloudflareReady(), false);
  delete process.env.CF_AI_TOKEN;
  delete process.env.CF_ACCOUNT_ID;
});

test('cloudflareImage: token com formato inválido não chama a API', async () => {
  process.env.CF_AI_TOKEN = 'x y';
  process.env.CF_ACCOUNT_ID = 'b'.repeat(32);
  let called = false;
  await assert.rejects(cloudflareImage('cena', async () => { called = true; return new Response('{}'); }), /não configurada/);
  assert.equal(called, false);
  delete process.env.CF_AI_TOKEN;
  delete process.env.CF_ACCOUNT_ID;
});
