import test from 'node:test';
import assert from 'node:assert/strict';
import { epicPick } from './official-art.mjs';

const data = (els) => ({ data: { Catalog: { searchStore: { elements: els } } } });

test('Epic: pega a arte larga da oferta com o mesmo título, num host da Epic', () => {
  const hit = epicPick(data([
    { title: 'Fortnite Battle Pass', keyImages: [{ type: 'OfferImageWide', url: 'https://cdn1.epicgames.com/x/fbp.jpg' }] },
    { title: 'Alan Wake 2', catalogNs: { mappings: [{ pageSlug: 'alan-wake-2' }] },
      keyImages: [{ type: 'Thumbnail', url: 'https://cdn1.epicgames.com/t.jpg' }, { type: 'OfferImageWide', url: 'https://cdn1.epicgames.com/offer/aw2/wide.jpg' }] },
  ]), 'Alan Wake 2');
  assert.deepEqual(hit, { url: 'https://cdn1.epicgames.com/offer/aw2/wide.jpg', title: 'Alan Wake 2', page: 'https://store.epicgames.com/pt-BR/p/alan-wake-2' });
});

test('Epic: recusa host de fora, título diferente e resposta vazia', () => {
  assert.equal(epicPick(data([{ title: 'Alan Wake 2', keyImages: [{ type: 'OfferImageWide', url: 'https://evil.example.com/a.jpg' }] }]), 'Alan Wake 2'), null);
  assert.equal(epicPick(data([{ title: 'Hades', keyImages: [{ type: 'OfferImageWide', url: 'https://cdn1.epicgames.com/h.jpg' }] }]), 'Alan Wake 2'), null);
  assert.equal(epicPick({}, 'Alan Wake 2'), null);
});

test('Epic: endpoint fora do ar (404) é pulado e não é chamado de novo na rodada', async () => {
  const { epicSearch } = await import('./official-art.mjs');
  const calls = [];
  const ok = data([{ title: 'Alan Wake 2', keyImages: [] }]);
  const fetchJson = async (url) => {
    calls.push(url);
    if (url.includes('velho')) throw new Error('velho.epicgames.com 404');
    return ok;
  };
  const eps = ['https://velho.epicgames.com/graphql', 'https://novo.epicgames.com/graphql'];
  const dead = new Set();
  assert.equal(await epicSearch('Alan Wake 2', fetchJson, eps, dead), ok);
  assert.equal(await epicSearch('Hades', fetchJson, eps, dead), ok);
  assert.deepEqual(calls, [eps[0], eps[1], eps[1]]);
});

test('Epic: todos fora do ar = null (fonte pulada), sem exceção', async () => {
  const { epicSearch } = await import('./official-art.mjs');
  const fetchJson = async (url) => { throw new Error(`${new URL(url).host} 404`); };
  const dead = new Set();
  assert.equal(await epicSearch('X', fetchJson, ['https://a.epicgames.com/graphql'], dead), null);
  assert.equal(dead.size, 1);
});

test('freeStock specific: não busca a foto genérica da categoria (plateia de cinema na capa tripla)', async () => {
  const { freeStock } = await import('./official-art.mjs');
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => { asked.push(decodeURIComponent(String(url))); return new Response(JSON.stringify({ results: [], photos: [] }), { status: 200, headers: { 'content-type': 'application/json' } }); };
  try {
    assert.equal(await freeStock('Marcus Buaiz', 'filmes', async () => true, new Set(), { specific: true }), null);
    assert.ok(asked.length > 0);
    assert.ok(asked.every((u) => !/movie theater/.test(u)));
    asked.length = 0;
    await freeStock('Marcus Buaiz', 'filmes', async () => true, new Set());
    assert.ok(asked.some((u) => /movie theater/.test(u)));
  } finally { globalThis.fetch = real; }
});
