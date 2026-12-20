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
  // Foto de verdade tem detalhe: imagem lisa agora é recusada (quaseVazia), então o teste usa ruído.
  const foto = (seed) => sharp(Buffer.from(Array.from({ length: 1000 * 600 * 3 }, (_, i) => (i * 2654435761 + seed * 97) % 251)), { raw: { width: 1000, height: 600, channels: 3 } }).jpeg().toBuffer();
  const jpg = await foto(1);
  const jpg2 = await foto(2);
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

test('fonte com player próprio (.mp4, sem YouTube): busca o trailer oficial do assunto no YouTube', async () => {
  const html = `<article><p>Winterfest</p><div class="adsninja-video-player"><video poster="x.jpg"><source src="https://video.polygonimages.com/2026/12/fortnite-trailer.mp4" type="video/mp4"></video></div></article>`;
  const buscas = [];
  const buscaFn = async (url) => {
    if (url.includes('/results?')) { buscas.push(decodeURIComponent(url)); return { ok: true, text: async () => '"videoId":"OfiCiAlTrl1"' }; }
    return { ok: true, json: async () => ({ title: 'Fortnite Winterfest 2026 Official Trailer', author_name: 'Fortnite' }) };
  };
  const s = await withFonteMidia(null, html, { link: LINK, subjects: ['Fortnite Winterfest 2026'], buscaFn, fetchFn: oembed({}) });
  const [t] = surfaceBlocks(s);
  assert.equal(t.component, 'Trailer');
  assert.equal(t.videoId, 'OfiCiAlTrl1');
  assert.match(buscas[0], /Fortnite Winterfest 2026 trailer oficial/);
  // Sem player próprio na fonte, não busca nada.
  assert.equal(await withFonteMidia(null, '<article><p>x</p></article>', { link: LINK, subjects: ['Fortnite'], buscaFn: () => assert.fail('não devia buscar'), fetchFn: oembed({}) }), null);
});

test('imagem lisa, borrada ou faixa de banner não é copiada da fonte', async () => {
  const { quaseVazia } = await import('./fonte-midia.mjs');
  const lisa = sharp(await sharp({ create: { width: 1000, height: 600, channels: 3, background: '#222' } }).jpeg().toBuffer());
  assert.equal(await quaseVazia(lisa, 1000, 600), true);
  const ruido = sharp(Buffer.from(Array.from({ length: 900 * 600 * 3 }, (_, i) => (i * 2654435761) % 251)), { raw: { width: 900, height: 600, channels: 3 } });
  assert.equal(await quaseVazia(ruido, 900, 600), false);
  assert.equal(await quaseVazia(ruido, 1800, 400), true); // proporção de banner
});
