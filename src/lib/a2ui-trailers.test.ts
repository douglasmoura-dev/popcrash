import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks, validBlocks } from '../../scripts/a2ui.mjs';
import { outrosTrailers, imagensDosTrailers, rotuloDoPrincipal, surfaceComOutrosTrailers } from '../../scripts/trailer.mjs';
import { comImagensDosTrailers } from '../../scripts/gallery.mjs';

// Post 281 (14/12): filme + jogo. Só o trailer do filme entrou; faltava o do Fortnite.
const html = '<p><strong>Vingadores: Doutor Destino</strong> estreia antes de chegar ao <strong>Fortnite</strong>.</p>';
const filme = { videoId: 'AAAAAAAAAAA', titulo: 'Vingadores: Doutor Destino | Trailer Oficial', canal: 'Marvel Brasil' };
const oembed: Record<string, any> = {
  BBBBBBBBBBB: { title: 'Doomsday x Fortnite Reload | Trailer', author_name: 'Fortnite' },
  CCCCCCCCCCC: { title: 'Fortnite gameplay sem cortes', author_name: 'Fã qualquer' },
};
const fetchFake: any = async (url: string) => {
  if (url.includes('/results?')) return { ok: true, text: async () => '"videoId":"CCCCCCCCCCC" "videoId":"BBBBBBBBBBB"' } as any;
  const id = decodeURIComponent(url).match(/v=([\w-]{11})/)?.[1] || '';
  return { ok: !!oembed[id], json: async () => oembed[id] } as any;
};

test('outro título da matéria ganha o trailer oficial (canal com o nome do título conta como oficial)', async () => {
  const outros = await outrosTrailers(html, filme, [], fetchFake);
  assert.deepEqual(outros.map((o: any) => [o.videoId, o.rotulo, o.canal]), [['BBBBBBBBBBB', 'Fortnite', 'Fortnite']]);
  assert.equal(rotuloDoPrincipal(html, filme), 'Vingadores: Doutor Destino');
});

test('Trailer com outros: um bloco só, sem repetir vídeo, ida e volta na superfície', () => {
  const s = buildSurface([{ component: 'Trailer', ...filme }, { component: 'Destaques', itens: ['a', 'b'] }]);
  const out = surfaceComOutrosTrailers(s, [{ videoId: 'BBBBBBBBBBB', titulo: 'Doomsday x Fortnite Reload | Trailer', rotulo: 'Fortnite' }, { videoId: 'AAAAAAAAAAA', titulo: 'dup', rotulo: 'X' }], 'Vingadores: Doutor Destino');
  const t: any = surfaceBlocks(out).find((b: any) => b.component === 'Trailer');
  assert.equal(t.rotulo, 'Vingadores: Doutor Destino');
  assert.deepEqual(t.outros.map((o: any) => o.videoId), ['BBBBBBBBBBB']);
  assert.equal(validBlocks([{ component: 'Trailer', videoId: 'AAAAAAAAAAA', outros: [{ videoId: 'x', rotulo: 'Y' }] }])[0].outros, undefined);
});

test('capa oficial dos trailers vai para a galeria, na frente das cenas de um título só', async () => {
  const head: any = async (url: string) => ({ ok: url.includes('AAAAAAAAAAA') || url.includes('BBBBBBBBBBB') }) as any;
  const imgs = await imagensDosTrailers([{ ...filme, rotulo: 'Vingadores: Doutor Destino' }, { videoId: 'BBBBBBBBBBB', titulo: 't', rotulo: 'Fortnite', canal: 'Fortnite' }, { videoId: 'DDDDDDDDDDD', titulo: 't' }], head);
  assert.deepEqual(imgs.map((i: any) => i.credito), ['Divulgação / Marvel Brasil', 'Divulgação / Fortnite']);
  const cena = (n: number) => ({ url: `https://image.tmdb.org/t/p/w780/c${n}.jpg`, alt: `Cena ${n}`, credito: 'Vingadores / TMDB', licenca: 'Divulgação' });
  const s = buildSurface([{ component: 'Trailer', ...filme }, { component: 'Galeria', titulo: 'Imagens de Vingadores', imagens: [cena(1), cena(2), cena(3)] }]);
  const g: any = surfaceBlocks(comImagensDosTrailers(s, imgs)).find((b: any) => b.component === 'Galeria');
  assert.equal(g.titulo, 'Imagens dos trailers');
  assert.equal(g.imagens.length, 5);
  assert.equal(g.imagens[0].pagina, 'https://youtu.be/AAAAAAAAAAA');
  assert.equal(g.imagens[1].legenda, 'Fortnite');
});

test('2º assunto do título da matéria (sem negrito no texto) também procura trailer', async () => {
  const { assuntosDoTitulo } = await import('../../scripts/trailer.mjs');
  const html = '<p>O filme Vingadores: Doutor Destino chega ao Brasil antes. Depois, o vilão entra no Fortnite.</p>';
  assert.deepEqual(assuntosDoTitulo('Vingadores: Doutor Destino estreia no Brasil antes de chegar ao Fortnite', html), ['Vingadores: Doutor Destino', 'Fortnite']);
});
