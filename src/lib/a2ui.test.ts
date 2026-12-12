import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, withSurface, splitContent, stripSurface, youtubeIds, CATALOG_ID } from '../../scripts/a2ui.mjs';

const source = 'Hollow Knight Silksong chega em 4 de setembro para PS5, Switch e PC. Team Cherry confirmou 40 chefes e preço de R$ 99,90.';

test('monta superfície A2UI v1.0 e descarta fatos fora da fonte', () => {
  const s: any = buildSurface([
    { component: 'FichaJogo', nome: 'Hollow Knight Silksong', plataformas: ['PS5', 'Xbox'], desenvolvedora: 'Team Cherry', publicadora: 'Inventada' },
    { component: 'Numeros', itens: [{ valor: '40', rotulo: 'chefes' }, { valor: 'R$ 99,90', rotulo: 'preço' }, { valor: '12', rotulo: 'inventado' }] },
    { component: 'Script', x: 1 },
  ], source);
  assert.equal(s.version, '1.0');
  assert.equal(s.createSurface.catalogId, CATALOG_ID);
  const [root, ficha, nums] = s.createSurface.components;
  assert.deepEqual(root, { id: 'root', component: 'Column', children: ['b1', 'b2'] });
  assert.deepEqual(ficha.plataformas, ['PS5']);
  assert.equal(ficha.publicadora, undefined);
  assert.equal(nums.itens.length, 2);
});

test('ficha de jogo que não está na fonte é descartada', () => {
  assert.equal(buildSurface([{ component: 'FichaJogo', nome: 'Jogo Inventado', desenvolvedora: 'Team Cherry' }], source), null);
});

test('content guarda a superfície no começo e o site lê de volta', () => {
  const s = buildSurface([{ component: 'Destaques', itens: ['<b>um</b>', 'dois'] }]);
  const content = withSurface('<p>texto</p><p><em>Imagem: x</em></p>', s);
  assert.match(content, /^<!--a2ui:[A-Za-z0-9_-]+--><p>texto/);
  const { html, blocks } = splitContent(content);
  assert.equal(html, '<p>texto</p><p><em>Imagem: x</em></p>');
  assert.deepEqual(blocks, [{ component: 'Destaques', titulo: 'Em resumo', itens: ['um', 'dois'] }]);
  assert.equal(stripSurface(withSurface(content, s)), html);
});

test('marcador corrompido ou de outro catálogo não renderiza nada', () => {
  assert.deepEqual(splitContent('<!--a2ui:@@@--><p>x</p>').blocks, []);
  const other = Buffer.from(JSON.stringify({ version: '1.0', createSurface: { catalogId: 'x', components: [] } })).toString('base64url');
  assert.deepEqual(splitContent(`<!--a2ui:${other}--><p>x</p>`), { html: '<p>x</p>', blocks: [] });
});

test('trailer exige id válido e youtubeIds acha vídeos da fonte', () => {
  assert.equal(buildSurface([{ component: 'Trailer', videoId: 'javascript:x' }]), null);
  assert.deepEqual(youtubeIds('<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe> https://youtu.be/abcdefghijk'), ['dQw4w9WgXcQ', 'abcdefghijk']);
});

test('youtubeIds acha vídeo em JSON escapado, miniatura e player lite', () => {
  assert.deepEqual(
    youtubeIds('{"u":"https:\\/\\/www.youtube.com\\/embed\\/AAAAAAAAAAA"} <img src="https://i.ytimg.com/vi/BBBBBBBBBBB/hq.jpg"> <lite-youtube videoid="CCCCCCCCCCC">'),
    ['AAAAAAAAAAA', 'BBBBBBBBBBB', 'CCCCCCCCCCC'],
  );
});
