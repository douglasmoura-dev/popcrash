import { test } from 'node:test';
import assert from 'node:assert/strict';
import { epicOptions } from './cover-search.ts';

test('/admin: opções da Epic Games Store com crédito e página da loja', () => {
  const opts = epicOptions({ data: { Catalog: { searchStore: { elements: [
    { title: 'Alan Wake 2', productSlug: 'alan-wake-2', keyImages: [{ type: 'OfferImageWide', url: 'https://cdn1.epicgames.com/offer/aw2/wide.jpg' }] },
    { title: 'Falso', keyImages: [{ type: 'OfferImageWide', url: 'https://evil.example.com/a.jpg' }] },
  ] } } } });
  assert.equal(opts.length, 1);
  assert.equal(opts[0].cover_credit, 'Alan Wake 2 (divulgação / Epic Games Store)');
  assert.equal(opts[0].cover_source_url, 'https://store.epicgames.com/pt-BR/p/alan-wake-2');
});
