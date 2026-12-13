import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutSecao, layoutClasse } from './article-layout.ts';

// Fixtures rotuladas (não são matérias reais).
const t = (html: string) => ({ tipo: 'texto', html });
const v = (component: string) => ({ tipo: 'a2ui', bloco: { component } });

test('abertura: primeiro parágrafo vira lede e mídia larga vem logo depois', () => {
  const items = layoutSecao({ papel: 'abertura', blocos: [t('a'), v('Trailer'), t('b')] }, true);
  assert.deepEqual(items.map((i) => i.tipo), ['texto', 'visual', 'texto']);
  assert.equal((items[0] as any).lede, true);
  assert.equal((items[1] as any).largura, 'largo');
});

test('compactos seguidos viram grupo lado a lado; largo fica sozinho', () => {
  const items = layoutSecao({ papel: 'evidencia', blocos: [t('a'), v('FichaJogo'), v('Numeros'), t('b'), v('Tabela')] });
  assert.deepEqual(items.map((i) => i.tipo), ['texto', 'grupo', 'texto', 'visual']);
  assert.deepEqual((items[1] as any).blocos.map((b: any) => b.component), ['FichaJogo', 'Numeros']);
});

test('excesso de visuais sem texto entre eles cai, o texto nunca cai', () => {
  const items = layoutSecao({ papel: 'evidencia', blocos: [t('a'), v('Tabela'), v('Barras'), v('Cronologia'), t('b')] });
  assert.equal(items.filter((i) => i.tipo === 'visual').length, 2);
  assert.equal(items.filter((i) => i.tipo === 'texto').length, 2);
});

test('Destaques na conclusão vira fechamento', () => {
  const items = layoutSecao({ papel: 'conclusao', blocos: [t('a'), v('Destaques')] });
  assert.equal((items[1] as any).largura, 'fechamento');
  assert.equal((layoutSecao({ papel: 'evidencia', blocos: [t('a'), v('Destaques')] })[1] as any).largura, 'compacto');
});

test('ritmo pela intenção, não pelo nicho', () => {
  assert.equal(layoutClasse('comparacao'), 'materia-layout-denso');
  assert.equal(layoutClasse('noticia'), 'materia-layout-narrativo');
});
