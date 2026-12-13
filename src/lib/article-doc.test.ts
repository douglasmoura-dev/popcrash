import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, withSurface } from '../../scripts/a2ui.mjs';
import { composeDoc, docText, docToHtml, fromLegacy, inline, readDoc, stripDoc, validateDoc, withDoc, DOC_KIND, DOC_VERSION } from '../../scripts/article-doc.mjs';

// Fixture rotulada (não é matéria real): legado com 5 parágrafos, subtítulo, lista, crédito e 2 blocos A2UI.
const LEGADO_HTML =
  '<p>Hollow Knight Silksong chega em 4 de setembro.</p><p>A Team Cherry confirmou 40 chefes.</p>' +
  '<h2>O que muda</h2><p>O jogo tem <strong>novas</strong> habilidades.</p><ul><li>Hornet</li><li>Pharloom</li></ul>' +
  '<p>O preço é R$ 99,90.</p><p><em>Imagem: Team Cherry (divulgação)</em></p>';
const surface = buildSurface([
  { component: 'Numeros', itens: [{ valor: '40', rotulo: 'chefes' }, { valor: 'R$ 99,90', rotulo: 'preço' }], apos: 2 },
  { component: 'Destaques', itens: ['Sai em 4 de setembro', '40 chefes'] },
]);
const LEGADO = withSurface(LEGADO_HTML, surface);
const textOf = (h: string) => h.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('migra o legado sem perder texto nem blocos', () => {
  const doc: any = fromLegacy(LEGADO, { title: 'Silksong chega em setembro' });
  assert.equal(doc.kind, DOC_KIND);
  assert.equal(doc.version, DOC_VERSION);
  assert.equal(docText(doc), textOf(LEGADO_HTML));
  const comps = doc.secoes.flatMap((s: any) => s.blocos.filter((b: any) => b.tipo === 'a2ui').map((b: any) => b.bloco.component));
  assert.deepEqual(comps.sort(), ['Destaques', 'Numeros']);
  assert.equal(doc.secoes[0].papel, 'abertura');
  assert.ok(doc.secoes.some((s: any) => s.titulo === 'O que muda'));
  // Numeros com apos=2 entra logo depois do 2º parágrafo.
  const flat = doc.secoes.flatMap((s: any) => s.blocos);
  assert.equal(flat[2].tipo, 'a2ui');
  assert.equal(flat[2].bloco.component, 'Numeros');
  // Crédito vira nota no fim.
  assert.equal(flat.at(-1).tipo, 'nota');
});

test('grava no fim do content e mantém o legado intacto para o site atual', () => {
  const doc = fromLegacy(LEGADO);
  const content = withDoc(LEGADO, doc);
  assert.match(content, /^<!--a2ui:/);
  assert.match(content, /<!--pcdoc:[A-Za-z0-9_-]+-->$/);
  assert.equal(stripDoc(content), LEGADO);
  const lido = readDoc(content);
  assert.equal(lido.origem, 'documento');
  assert.deepEqual(lido.doc, doc);
  // Regravar troca o documento, não duplica.
  assert.equal((withDoc(content, doc).match(/pcdoc:/g) || []).length, 1);
});

test('documento corrompido ou de versão desconhecida cai no legado', () => {
  assert.equal(readDoc(`${LEGADO}<!--pcdoc:xxxx-->`).origem, 'legado');
  assert.equal(validateDoc({ kind: DOC_KIND, version: 99, secoes: [] }), null);
  assert.equal(readDoc('<p>só texto</p>').doc?.secoes[0].blocos[0].html, 'só texto');
});

test('valida blocos: tipo desconhecido, HTML perigoso e A2UI fora do catálogo caem', () => {
  const doc: any = validateDoc({
    kind: DOC_KIND, version: DOC_VERSION, intencao: 'inventada',
    secoes: [{ papel: 'abertura', blocos: [
      { tipo: 'texto', html: 'Oi <script>alert(1)</script><a href="javascript:x">link</a> <em onclick="x">ok</em>' },
      { tipo: 'script', code: 'x' },
      { tipo: 'a2ui', bloco: { component: 'Iframe', src: 'x' } },
      { tipo: 'a2ui', bloco: { component: 'Destaques', itens: ['a', 'b'] } },
      { tipo: 'a2ui', bloco: { component: 'Destaques', itens: ['c', 'd'] } },
    ] }],
  });
  assert.equal(doc.intencao, 'noticia');
  const [t, d, ...resto] = doc.secoes[0].blocos;
  assert.doesNotMatch(t.html, /script|href|onclick/);
  assert.match(t.html, /<em>ok<\/em>/);
  assert.equal(d.bloco.component, 'Destaques');
  assert.equal(resto.length, 0, 'componente repetido cai');
});

test('documento sem nenhum texto é inválido (fallback garante conteúdo)', () => {
  assert.equal(validateDoc({ kind: DOC_KIND, version: DOC_VERSION, secoes: [{ papel: 'abertura', blocos: [{ tipo: 'a2ui', bloco: { component: 'Destaques', itens: ['a', 'b'] } }] }] }), null);
});

test('planejador: gramática por intenção e bloco sem posição vai para o papel natural', () => {
  const blocos = Array.from({ length: 6 }, (_, i) => ({ tipo: 'texto', html: `Parágrafo ${i + 1}.` }));
  const doc: any = composeDoc({ intencao: 'comparacao', blocos, a2ui: [{ component: 'Comparacao', titulo: 'A x B', esquerda: { rotulo: 'A', itens: ['x'] }, direita: { rotulo: 'B', itens: ['y'] } }] });
  assert.equal(doc.secoes[0].papel, 'abertura');
  assert.equal(doc.secoes.at(-1).papel, 'conclusao');
  const sec = doc.secoes.find((s: any) => s.blocos.some((b: any) => b.tipo === 'a2ui'));
  assert.equal(sec.papel, 'comparacao');
  assert.equal(docText(doc), blocos.map((b) => b.html).join(' '));
});

test('inline só deixa strong/em/b/i/br sem atributos', () => {
  assert.equal(inline('<p>a <strong class="x">b</strong> <img src=x> c < d</p>'), 'a <strong>b</strong> c &lt; d');
  assert.equal(docToHtml(null), '');
});

test('rollout: generativo grava o documento, sombra e legado não mudam o content', async () => {
  const { applyFormat } = await import('../../scripts/article-doc.mjs');
  const g = applyFormat(LEGADO, 'generativo', { title: 'Trailer de Silksong' });
  assert.match(g.content, /<!--pcdoc:[A-Za-z0-9_-]+-->$/);
  assert.equal(readDoc(g.content).doc?.intencao, 'trailer');
  const s = applyFormat(LEGADO, 'sombra');
  assert.equal(s.content, LEGADO);
  assert.ok(s.doc);
  assert.deepEqual(applyFormat(LEGADO, 'legado'), { content: LEGADO, doc: null });
  assert.equal(applyFormat('', 'generativo').content, '');
});
