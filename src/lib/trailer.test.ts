import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTrailerNews, pickTrailer, addTrailer, hasTrailer, surfaceWithTrailer } from '../../scripts/trailer.mjs';
import { buildSurface, splitContent, withSurface } from '../../scripts/a2ui.mjs';

const oembed = (titles: Record<string, string>) => async (url: string) => {
  const id = decodeURIComponent(url).match(/v=([\w-]{11})/)![1];
  return titles[id] ? { ok: true, json: async () => ({ title: titles[id] }) } : { ok: false, json: async () => ({}) };
};

test('detecta notícia de trailer/teaser', () => {
  assert.ok(isTrailerNews('Artificial ganha novo trailer com Andrew Garfield'));
  assert.ok(isTrailerNews('Teaser de The Batman 2'));
  assert.ok(!isTrailerNews('Bilheteria do fim de semana'));
});

test('pickTrailer só aceita vídeo cujo título no YouTube é trailer', async () => {
  const fetchFn = oembed({ aaaaaaaaaaa: 'Podcast do site', bbbbbbbbbbb: 'ARTIFICIAL | Official Trailer' }) as any;
  assert.deepEqual(await pickTrailer(['ccccccccccc', 'aaaaaaaaaaa', 'bbbbbbbbbbb'], fetchFn), { videoId: 'bbbbbbbbbbb', titulo: 'ARTIFICIAL | Official Trailer' });
  assert.equal(await pickTrailer(['aaaaaaaaaaa'], fetchFn), null);
});

test('addTrailer põe o trailer no topo, mantém os blocos e não duplica', () => {
  const video = { videoId: 'bbbbbbbbbbb', titulo: 'Trailer' };
  const base = withSurface('<p>x</p>', buildSurface([{ component: 'Destaques', itens: ['a', 'b'] }]));
  const out = addTrailer(base, video)!;
  assert.deepEqual(splitContent(out).blocks.map((b: any) => b.component), ['Trailer', 'Destaques']);
  assert.equal(splitContent(out).html, '<p>x</p>');
  assert.ok(hasTrailer(out));
  assert.equal(addTrailer(out, video), null);
  assert.ok(hasTrailer(addTrailer('<p>sem blocos</p>', video)!));
});

test('surfaceWithTrailer sem vídeo devolve a mesma superfície', () => {
  assert.equal(surfaceWithTrailer(null, null), null);
  assert.ok(surfaceWithTrailer(null, { videoId: 'bbbbbbbbbbb', titulo: 'T' }));
});
