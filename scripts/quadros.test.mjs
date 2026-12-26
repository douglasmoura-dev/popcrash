import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, splitContent, withSurface } from './a2ui.mjs';
import { lerQuadros, semQuadro, trocaNoConteudo } from './quadros.mjs';

const blocos = [
  { component: 'FichaJogo', nome: 'Fable', plataformas: ['PC'], lancamento: '23 de fevereiro de 2027' },
  { component: 'Cronologia', eventos: [{ data: '23 de dezembro de 2026', texto: 'Voo de teste do Starship' }, { data: '2021', texto: 'NASA escolhe o Starship' }] },
];
const HTML = '<p>O voo foi em 23 de dezembro de 2026, no Texas.</p><p><em>Imagem: SpaceX</em></p>';
const content = withSurface(HTML, buildSurface(blocos));

test('os quadros de exemplo são válidos e saem numerados e legíveis', () => {
  const q = lerQuadros(content);
  assert.equal(q.length, 2);
  assert.match(q[0], /^1\. FichaJogo .*Fable.*PC/);
  assert.match(q[1], /^2\. Cronologia .*23 de dezembro de 2026/);
  assert.deepEqual(lerQuadros(HTML), []);
});

test('corrigir alcança o texto e o quadro', () => {
  const r = trocaNoConteudo(content, '23 de dezembro', '22 de dezembro');
  assert.equal(r.n, 2);
  assert.match(lerQuadros(r.content)[1], /22 de dezembro de 2026/);
  assert.match(splitContent(r.content).html, /22 de dezembro de 2026/);
  assert.equal(trocaNoConteudo(content, 'não existe', 'x').content, content);
});

test('matéria sem quadro: só o HTML muda', () => {
  assert.deepEqual(trocaNoConteudo(HTML, 'Texas', 'Texas (EUA)'), { content: HTML.replace('Texas', 'Texas (EUA)'), n: 1 });
});

test('tirar-quadro tira só o pedido e mantém o texto', () => {
  const out = semQuadro(content, 1);
  assert.equal(lerQuadros(out).length, 1);
  assert.match(lerQuadros(out)[0], /Cronologia/);
  assert.equal(splitContent(out).html, HTML);
  assert.equal(semQuadro(out, 1), HTML);
  for (const n of [0, 3, NaN]) assert.throws(() => semQuadro(content, n), /não existe/);
});

test('texto novo com tag ou marcador é recusado', () => {
  for (const ruim of ['<script>x</script>', '<!--a2ui:abc-->', 'a > b']) assert.throws(() => trocaNoConteudo(content, 'Texas', ruim), /não pode ter/);
});
