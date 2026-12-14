import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPicks, currentPhoto, mergePicks, searchPicks } from './fuse-picks.ts';

const tail = { credit: '', license: '' };
test('cleanPicks: só https com crédito, sem IA', () => {
  assert.deepEqual(cleanPicks([{ u: 'https://a/x.jpg', c: 'TMDB' }, { u: 'http://b', c: 'x' }, { u: 'https://c', c: '' }, { u: 'https://d', c: 'Ilustração gerada por IA / PopCrash' }]),
    [{ u: 'https://a/x.jpg', c: 'TMDB', l: '', s: '' }]);
  assert.deepEqual(cleanPicks('x'), []);
});
test('currentPhoto: ignora IA e montagem', () => {
  assert.equal(currentPhoto({ cover_url: 'https://img.popcrash.com.br/ai/309-1.jpg', cover_credit: 'Ilustração PopCrash (gerada por IA)' }, tail).length, 0);
  assert.equal(currentPhoto({ cover_url: 'https://img.popcrash.com.br/capas/1-collage.jpg', cover_credit: 'A' }, tail).length, 0);
  assert.equal(currentPhoto({ cover_url: 'https://image.tmdb.org/t/p/w1280/x.jpg', cover_credit: 'A e B' }, tail).length, 0);
  assert.equal(currentPhoto({ cover_url: 'https://image.tmdb.org/t/p/w1280/x.jpg', cover_credit: 'divulgação / TMDB' }, tail).length, 1);
});
test('searchPicks: oficiais antes de banco genérico', () => {
  const g = [
    { source: 'Pexels', items: [{ cover_url: 'https://p/1', cover_credit: 'Pexels', cover_license: '', cover_source_url: null }] },
    { source: 'TMDB (filmes e séries)', items: [{ cover_url: 'https://t/1', cover_credit: 'TMDB', cover_license: '', cover_source_url: null }] },
  ];
  assert.deepEqual(searchPicks(g).map((p) => p.u), ['https://t/1', 'https://p/1']);
});
test('mergePicks: sem repetir, até 3', () => {
  const a = { u: 'https://a', c: 'A', l: '', s: '' };
  const b = { u: 'https://b', c: 'B', l: '', s: '' };
  assert.deepEqual(mergePicks([a], [a, b], [{ ...a, u: 'https://c' }, { ...a, u: 'https://d' }]).map((p) => p.u), ['https://a', 'https://b', 'https://c']);
});

test('aiImageProblem: borrão laranja em fundo liso é recusado; cena com detalhe passa', async () => {
  const { default: sharp } = await import('sharp');
  const { aiImageProblem } = await import('./ai-cover.ts');
  const W = 1344, H = 768;
  const blob = await sharp({ create: { width: W, height: H, channels: 3, background: '#121212' } })
    .composite([{ input: Buffer.from(`<svg width="${W}" height="${H}"><path d="M200 120 Q 450 300 700 60 L 640 140 Q 450 360 240 140 Z" fill="#FF8A1E"/></svg>`) }]).jpeg().toBuffer();
  assert.ok(await aiImageProblem(blob));
  const raw = Buffer.alloc(W * H * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 7919) % 251;
  const busy = await sharp(raw, { raw: { width: W, height: H, channels: 3 } }).jpeg().toBuffer();
  assert.equal(await aiImageProblem(busy), null);
});
