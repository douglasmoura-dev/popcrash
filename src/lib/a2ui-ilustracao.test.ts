import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';
import { comIlustracoes } from '../../scripts/gallery.mjs';

const img = (n: string, legenda: string) => ({ url: `https://image.tmdb.org/t/p/w780/${n}.jpg`, alt: `Imagem de ${legenda}`, credito: `${legenda} / TMDB`, licenca: 'Divulgação', legenda });
const content = '<p>Abertura sobre a lista.</p><p>A série <strong>Ray Gunn</strong> estreia em março.</p><p>Já <strong>Invencível</strong> volta em maio.</p><p>E <strong>Arcane</strong> ganha derivado.</p><p>Fim.</p>';

test('cada imagem com título vai para depois do parágrafo que cita o título', () => {
  const s = buildSurface([{ component: 'Galeria', titulo: 'Os títulos', imagens: [img('a', 'Ray Gunn'), img('b', 'Invencível'), img('c', 'Arcane')] }]);
  const blocks = surfaceBlocks(comIlustracoes(s, content));
  const ilus = blocks.filter((b: any) => b.component === 'Ilustracao');
  assert.deepEqual(ilus.map((b: any) => [b.legenda, b.apos]), [['Ray Gunn', 2], ['Invencível', 3], ['Arcane', 4]]);
  assert.equal(blocks.some((b: any) => b.component === 'Galeria'), false, 'galeria vazia some');
});

test('imagem sem título no texto fica na galeria; galeria com 1 imagem some', () => {
  const s = buildSurface([{ component: 'Galeria', titulo: 'Imagens', imagens: [img('a', 'Ray Gunn'), img('d', 'Outra Coisa'), img('e', 'Mais Uma')] }]);
  const blocks = surfaceBlocks(comIlustracoes(s, content));
  assert.equal(blocks.filter((b: any) => b.component === 'Ilustracao').length, 1);
  assert.equal(blocks.find((b: any) => b.component === 'Galeria')?.imagens.length, 2);
});

test('ilustração com host desconhecido ou sem crédito não passa', () => {
  const ruim = { component: 'Ilustracao', imagem: { url: 'https://exemplo.com/x.jpg', alt: 'x', credito: 'x', licenca: 'x' }, apos: 1 };
  const semCredito = { component: 'Ilustracao', imagem: { ...img('a', 'Ray Gunn'), credito: '' }, apos: 1 };
  assert.equal(buildSurface([ruim, semCredito]), null);
});

test('até 4 ilustrações, fora do limite de um por componente', () => {
  const muitas = [1, 2, 3, 4, 5].map((n) => ({ component: 'Ilustracao', imagem: img(String(n), `T${n}`), apos: n }));
  assert.equal(surfaceBlocks(buildSurface(muitas)).length, 4);
});
