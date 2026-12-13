import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { fetchImage } from './fetch-image.mjs';

const ok = async () => {};
const resp = (body, headers = {}, status = 200) => new Response(body, { status, headers });

test('recusa http, IP e host interno antes de qualquer fetch', async () => {
  let called = 0;
  const fetcher = async () => { called++; return resp(''); };
  for (const u of ['http://a.com/x.jpg', 'https://127.0.0.1/x.jpg', 'https://intranet.local/x.jpg']) {
    await assert.rejects(fetchImage(u, { fetcher, checkHost: ok }), /não permitida/);
  }
  assert.equal(called, 0);
});

test('redirecionamento para destino proibido é barrado', async () => {
  const fetcher = async () => resp(null, { location: 'http://169.254.169.254/latest' }, 302);
  await assert.rejects(fetchImage('https://a.com/x.jpg', { fetcher, checkHost: ok }), /não permitida/);
});

test('aceita imagem real e recusa não-imagem, arquivo corrompido e excesso de tamanho', async () => {
  const jpg = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } }).jpeg().toBuffer();
  const get = (body, type = 'image/jpeg') => async () => resp(body, { 'content-type': type });
  assert.equal((await fetchImage('https://a.com/x.jpg', { fetcher: get(jpg), checkHost: ok })).length, jpg.length);
  await assert.rejects(fetchImage('https://a.com/x', { fetcher: get('<html>', 'text/html'), checkHost: ok }), /não é imagem/);
  await assert.rejects(fetchImage('https://a.com/x.jpg', { fetcher: get(Buffer.from('nao sou jpeg')), checkHost: ok }), /inválido/);
  await assert.rejects(fetchImage('https://a.com/x.jpg', { fetcher: get(Buffer.alloc(2000)), checkHost: ok, maxBytes: 1000 }), /grande demais/);
});
