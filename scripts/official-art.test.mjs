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
