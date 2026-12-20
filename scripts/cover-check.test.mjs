import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';

process.env.NVIDIA_RETRIES = '1';
process.env.VISION_RETRIES = '1';
const { initVision, coverMatches, resetChecks, visionFailed, visionDown } = await import('./cover-check.mjs');

const img = await sharp({ create: { width: 1300, height: 700, channels: 3, background: '#888' } }).jpeg().toBuffer();
const imgFetch = async () => new Response(img, { headers: { 'content-type': 'image/jpeg', 'content-length': String(img.length) } });
const reply = (status, text) => new Response(status === 200 ? JSON.stringify({ choices: [{ message: { content: text } }] }) : '{"error":"down"}', { status });
const ctx = { title: 'GTA 6 vende muito', subject: 'GTA 6', niche: 'games' };

test('modelo fora do ar passa a vez para o próximo modelo de visão', async () => {
  const calls = [];
  globalThis.fetch = async (_url, init) => {
    const { model } = JSON.parse(init.body);
    calls.push(model);
    return model === 'nvidia/nemotron-nano-12b-v2-vl' ? reply(503) : reply(200, 'SIM');
  };
  await initVision(new Set(['nvidia/nemotron-nano-12b-v2-vl', 'google/gemma-4-31b-it']), imgFetch);
  resetChecks();
  assert.equal(await coverMatches({ cover_url: 'https://a.example/x.jpg' }, ctx), true);
  assert.deepEqual(calls, ['nvidia/nemotron-nano-12b-v2-vl', 'google/gemma-4-31b-it']);
  calls.length = 0;
  assert.equal(await coverMatches({ cover_url: 'https://a.example/y.jpg' }, ctx), true);
  assert.deepEqual(calls, ['google/gemma-4-31b-it'], 'o modelo fora do ar fica de fora');
});

test('toda a visão fora do ar: só arte oficial e genérica passam, sem conferência', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return reply(429); };
  await initVision(new Set(['nvidia/nemotron-nano-12b-v2-vl']), imgFetch);
  resetChecks();
  assert.equal(await coverMatches({ cover_url: 'https://a.example/foto.jpg' }, ctx), false);
  assert.equal(visionDown(), true);
  assert.equal(visionFailed(), true, 'recusa por falta de visão não é recusa de verdade');
  assert.equal(await coverMatches({ cover_url: 'https://a.example/loja.jpg' }, { ...ctx, official: true }), true);
  assert.equal(await coverMatches({ cover_url: 'https://a.example/gen.jpg' }, { ...ctx, generic: true }), true);
  assert.equal(await coverMatches({ cover_url: 'https://a.example/amp.jpg' }, { ...ctx, official: true, upscaled: true }), false);
  assert.equal(calls, 1, 'com a visão fora do ar não pergunta de novo');
});

test('NAO do modelo continua recusando', async () => {
  globalThis.fetch = async () => reply(200, 'NAO');
  await initVision(new Set(['nvidia/nemotron-nano-12b-v2-vl']), imgFetch);
  resetChecks();
  assert.equal(await coverMatches({ cover_url: 'https://a.example/z.jpg' }, { ...ctx, official: true }), false);
  assert.equal(visionFailed(), false);
});
