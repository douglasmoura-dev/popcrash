import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { imagensDaFonte, videoDaFonte, withFonteMidia, nomeDoSite } from './fonte-midia.mjs';
import { surfaceBlocks, buildSurface } from './a2ui.mjs';

const LINK = 'https://www.polygon.com/fortnite-winterfest-2026-update-free-skins/';
const HTML = `<html><header><img src="https://www.polygon.com/logo.png" width="1200"></header>
<article>
  <div class="author"><img class="avatar" src="https://img.example.com/a.jpg" width="80"></div>
  <p>Winterfest is back.</p>
  <figure><img src="https://static.polygon.com/w=400/skin.jpg" srcset="https://static.polygon.com/w=400/skin.jpg 400w, https://static.polygon.com/w=1600/skin.jpg 1600w" alt="Fortnite Winterfest lodge">
    <figcaption>The cozy lodge returns. Image: Epic Games</figcaption></figure>
  <figure><img data-src="/w=1600/presents.jpg" alt=""><figcaption>Free presents under the tree Image: Epic Games</figcaption></figure>
  <figure><img src="https://static.polygon.com/icon.svg"></figure>
  <img src="https://static.polygon.com/inline-small.jpg" width="300">
  <iframe src="https://www.youtube.com/embed/AbCdEfGhIjK"></iframe>
</article>
<aside><iframe src="https://www.youtube.com/embed/ZZZZZZZZZZZ"></iframe></aside></html>`;

test('imagensDaFonte: só fotos do corpo, maior srcset, crédito da legenda', () => {
  const ims = imagensDaFonte(HTML, LINK);
  assert.deepEqual(ims.map((i) => i.url), ['https://static.polygon.com/w=1600/skin.jpg', 'https://www.polygon.com/w=1600/presents.jpg']);
  assert.equal(ims[0].credito, 'Epic Games');
  assert.equal(ims[0].legenda, 'The cozy lodge returns.');
  assert.equal(ims[1].alt, 'Free presents under the tree');
});

test('nomeDoSite', () => {
  assert.equal(nomeDoSite(LINK), 'Polygon');
  assert.equal(nomeDoSite('https://news.xbox.com/x'), 'Xbox');
});

const oembed = (titulos) => async (url) => {
  const id = decodeURIComponent(url).match(/v=([\w-]{11})/)[1];
  return { ok: true, json: async () => ({ title: titulos[id] || 'Outro vídeo', author_name: 'Fortnite' }) };
};

test('videoDaFonte: vídeo do corpo com o assunto, mesmo sem "trailer"', async () => {
  const v = await videoDaFonte(HTML, ['Fortnite'], oembed({ AbCdEfGhIjK: 'Fortnite Winterfest 2026 Gameplay' }));
  assert.equal(v.videoId, 'AbCdEfGhIjK');
  assert.equal(await videoDaFonte(HTML, ['Minecraft'], oembed({ AbCdEfGhIjK: 'Fortnite Winterfest 2026 Gameplay' })), null);
});

test('withFonteMidia: Trailer no topo e Galeria com as imagens copiadas para o R2', async () => {
  const jpg = await sharp({ create: { width: 1000, height: 600, channels: 3, background: '#c33' } }).jpeg().toBuffer();
  const jpg2 = await sharp({ create: { width: 1000, height: 600, channels: 3, background: '#33c' } }).jpeg().toBuffer();
  const fetchImg = async (url) => ({ ok: true, headers: new Headers({ 'content-type': 'image/jpeg' }), arrayBuffer: async () => (url.includes('skin') ? jpg : jpg2) });
  const guardadas = [];
  const store = async (key) => { guardadas.push(key); return `https://img.popcrash.com.br/${key}`; };
  const base = buildSurface([{ component: 'Destaques', itens: ['Evento de fim de ano', 'Skins grátis'] }]);
  const s = await withFonteMidia(base, HTML, { link: LINK, subjects: ['Fortnite'], store, fetchImg, fetchFn: oembed({ AbCdEfGhIjK: 'Fortnite Winterfest 2026' }) });
  const blocks = surfaceBlocks(s);
  assert.equal(blocks[0].component, 'Trailer');
  const g = blocks.find((b) => b.component === 'Galeria');
  assert.equal(g.imagens.length, 2);
  assert.match(g.imagens[0].url, /^https:\/\/img\.popcrash\.com\.br\/fonte\/[0-9a-f]{24}\.webp$/);
  assert.equal(g.imagens[0].credito, 'Epic Games via Polygon');
  assert.equal(guardadas.length, 2);
  // Rodar de novo não muda nada (imagens e vídeo já estão lá).
  const de_novo = await withFonteMidia(s, HTML, { link: LINK, subjects: ['Fortnite'], store, fetchImg, fetchFn: oembed({}) });
  assert.equal(de_novo, s);
});
