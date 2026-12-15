import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planBlocks, orcamento, paragraphs } from '../../scripts/visual-plan.mjs';

const p = (n: number) => Array.from({ length: n }, (_, i) => `<p>Parágrafo ${i + 1} sobre o jogo.</p>`).join('');
const barras = { component: 'Barras', itens: [{ rotulo: 'A', valor: 1 }, { rotulo: 'B', valor: 2 }] };
const ficha = { component: 'FichaJogo', nome: 'Hades II', plataformas: ['PC'] };
const numeros = { component: 'Numeros', itens: [{ valor: '1 milhão', rotulo: 'cópias' }, { valor: '300 mil', rotulo: 'jogadores' }] };
const crono = { component: 'Cronologia', eventos: [{ data: '2024', texto: 'acesso antecipado' }, { data: '2025', texto: 'lançamento' }] };
const destaques = { component: 'Destaques', itens: ['Sai para PC e Switch', 'Vendas fortes no lançamento'] };

test('#144 orçamento visual pelo tamanho do texto', () => {
  assert.equal(orcamento(paragraphs(p(2))), 2);
  assert.equal(orcamento(paragraphs(p(6))), 5);
  assert.equal(orcamento(paragraphs(p(4))), 3);
  assert.equal(orcamento(paragraphs(p(20))), 5);
  assert.equal(orcamento([]), 5);
  const curto = planBlocks([barras, ficha, numeros, crono, destaques], { niche: 'games', content: p(3) });
  // #197: o que não coube vai fechado num acordeão "Mais detalhes" (1 lugar a mais, nada visível).
  assert.deepEqual(curto.map((b: any) => b.component), ['Barras', 'FichaJogo', 'Acordeao']);
  const det = curto.find((b: any) => b.component === 'Acordeao');
  assert.equal(det.titulo, 'Mais detalhes');
  assert.deepEqual(det.filhos.map((b: any) => b.component), ['Cronologia', 'Numeros']);
});

test('#144 ritmo: dois largos no mesmo parágrafo não compõem; o de mais valor fica, o outro desce', () => {
  const out = planBlocks([{ ...barras, apos: 1 }, { ...crono, apos: 1 }, { ...ficha, apos: 3 }], { niche: 'games', content: p(8) });
  assert.deepEqual(out.map((b: any) => [b.component, b.apos]), [['Barras', 1], ['FichaJogo', 3], ['Cronologia', 2]]);
  // Texto curto demais: fica onde dá.
  const curto = planBlocks([{ ...barras, apos: 1 }, { ...crono, apos: 1 }], { niche: 'games', content: p(1) });
  assert.deepEqual(curto.map((b: any) => b.apos), [1, 1]);
});

test('#196 blocos que se completam no mesmo parágrafo viram Secao (em vez de descer)', () => {
  const out = planBlocks([{ ...barras, apos: 1 }, { ...ficha, apos: 1 }, { ...crono, apos: 1 }], { niche: 'games', content: p(8) });
  assert.deepEqual(out.map((b: any) => [b.component, b.layout, b.apos]), [['Secao', 'split', 1], ['Cronologia', undefined, 2]]);
  assert.deepEqual(out[0].filhos.map((f: any) => f.component), ['Barras', 'FichaJogo']);
  const cit = { component: 'Citacao', texto: 'É o maior lançamento da história do estúdio.', autor: 'Fulano' };
  const lay = (bs: any[]) => planBlocks(bs.map((b) => ({ ...b, apos: 2 })), { niche: 'games', content: p(8) }).map((b: any) => b.layout);
  assert.deepEqual(lay([numeros, cit]), ['row']);
  assert.deepEqual(lay([barras, numeros, cit]), ['bento']);
  const img = { pedido: { entidade: 'Hades II', tipo: 'game', enquadramento: 'keyart', alt: 'Arte' } };
  assert.deepEqual(lay([numeros, { ...cit, imagem: img }]), ['overlay']);
  // 2 imagens: nenhuma é descartada e não vira overlay.
  const duas = planBlocks([{ ...numeros, imagem: img, apos: 2 }, { ...cit, imagem: img, apos: 2 }], { niche: 'games', content: p(8) });
  assert.notEqual(duas[0].layout, 'overlay');
  assert.ok(duas[0].filhos.every((f: any) => f.imagem));
});

test('#144 bloco que só repete o texto sai; Citacao e números ficam', () => {
  const content = '<p>Hades II sai para PC e Switch no dia 25 de setembro.</p><p>As vendas foram fortes no lançamento, com 1 milhão de cópias.</p><p>Mais texto.</p><p>Outro trecho.</p><p>Mais um.</p><p>Fim.</p>';
  const copia = { component: 'Destaques', itens: ['Hades II sai para PC e Switch no dia 25 de setembro', 'As vendas foram fortes no lançamento, com 1 milhão de cópias'] };
  const out = planBlocks([copia, numeros, ficha], { niche: 'games', content });
  assert.deepEqual(out.map((b: any) => b.component).sort(), ['FichaJogo', 'Numeros']);
  const proprio = { component: 'Destaques', itens: ['Chega em setembro ao PC e ao Switch', 'Um milhão de cópias vendidas'] };
  assert.ok(planBlocks([proprio, numeros, ficha], { niche: 'games', content }).some((b: any) => b.component === 'Destaques'));
});
