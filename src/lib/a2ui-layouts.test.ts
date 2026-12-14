import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, splitContent, withSurface } from '../../scripts/a2ui.mjs';
import { escolherLayout, ajustaLayout, LAYOUTS, pesoDe, catalogDocument } from '../../scripts/a2ui-catalog.mjs';
import { planBlocks } from '../../scripts/visual-plan.mjs';

const barras = { component: 'Barras', titulo: 'Vendas', unidade: 'milhões', itens: [{ rotulo: 'A', valor: 1 }, { rotulo: 'B', valor: 2 }] };
const numeros = { component: 'Numeros', itens: [{ valor: '1 milhão', rotulo: 'cópias' }, { valor: '300 mil', rotulo: 'jogadores' }] };
const citacao = { component: 'Citacao', texto: 'É o maior lançamento da história do estúdio.', autor: 'Fulano', cargo: 'diretor' };
const ficha = { component: 'FichaJogo', nome: 'Hades II', plataformas: ['PC'], lancamento: '2025' };
const tabela = { component: 'Tabela', colunas: ['Jogo', 'Nota'], linhas: [['A', '9'], ['B', '8']] };
const img = { url: 'https://upload.wikimedia.org/x.jpg', alt: 'Arte do jogo', credito: 'Estúdio', licenca: 'Divulgação', width: 1600, height: 900 };
const secao = (filhos: any[], extra = {}) => ({ component: 'Secao', titulo: '', filhos, ...extra });
const comps = (b: any) => b.filhos.map((f: any) => f.component);
const ida = (blocks: any[]) => splitContent(withSurface('<p>x</p>', buildSurface(blocks)!)).blocks;

test('#196 registro: layouts, peso e documento público', () => {
  assert.deepEqual(Object.keys(LAYOUTS), ['grid', 'stack', 'row', 'split', 'bento', 'overlay']);
  assert.equal(pesoDe('Barras'), 'largo');
  assert.equal(pesoDe('Secao'), 'largo');
  assert.equal(pesoDe('Numeros'), 'compacto');
  assert.ok(catalogDocument().layouts.bento);
});

test('#196 escolherLayout: o código decide pelo peso dos filhos e põe o largo no slot principal', () => {
  const split = escolherLayout(secao([numeros, barras]));
  assert.equal(split.layout, 'split');
  assert.equal(split.proporcao, '2:1');
  assert.deepEqual(comps(split), ['Barras', 'Numeros']);
  const bento = escolherLayout(secao([citacao, barras, numeros, ficha]));
  assert.equal(bento.layout, 'bento');
  assert.deepEqual(comps(bento), ['Barras', 'Citacao', 'Numeros', 'FichaJogo']);
  assert.equal(escolherLayout(secao([numeros, citacao])).layout, 'row');
  assert.equal(escolherLayout(secao([barras, tabela])).layout, 'stack');
  assert.equal(escolherLayout(secao([numeros, citacao], { imagem: img })).layout, 'overlay');
  // Determinístico.
  assert.deepEqual(escolherLayout(secao([numeros, barras])), escolherLayout(secao([numeros, barras])));
});

test('#196 validador: legado "lista" vira stack, desconhecido vira grid, layout que não comporta é trocado', () => {
  assert.equal(validBlocks([secao([numeros, ficha], { layout: 'lista' })])[0].layout, 'stack');
  assert.equal(validBlocks([secao([numeros, ficha], { layout: 'carrossel' })])[0].layout, 'grid');
  assert.equal(validBlocks([secao([numeros, ficha])])[0].layout, 'grid');
  // bento pede 3 ou 4; com 2 (1 largo + 1 compacto) vira split.
  assert.equal(validBlocks([secao([numeros, barras], { layout: 'bento' })])[0].layout, 'split');
  // split só com 2; 3 filhos viram bento.
  assert.equal(validBlocks([secao([barras, numeros, citacao], { layout: 'split' })])[0].layout, 'bento');
  // proporção só no split e só da lista; quebra e alinhamento só da lista.
  const [s] = validBlocks([secao([barras, numeros], { layout: 'split', proporcao: '3:2', quebra: 'larga', alinhar: 'meio' })]);
  assert.equal(s.proporcao, '3:2');
  assert.equal(s.quebra, 'larga');
  assert.equal(s.alinhar, undefined);
  for (const alinhar of ['inicio', 'centro', 'esticar']) assert.equal(validBlocks([secao([numeros, citacao], { layout: 'row', alinhar })])[0].alinhar, alinhar);
  assert.equal(validBlocks([secao([numeros, citacao], { layout: 'row', proporcao: '2:1' })])[0].proporcao, undefined);
});

test('#196 overlay: só com imagem resolvida e cartões; sem imagem, o código troca o layout', () => {
  const [com] = validBlocks([secao([numeros, citacao], { layout: 'overlay', imagem: img })]);
  assert.equal(com.layout, 'overlay');
  assert.equal(com.imagem.url, img.url);
  assert.equal(validBlocks([secao([numeros, citacao], { layout: 'overlay' })])[0].layout, 'row');
  // Tabela sobre imagem não: vira split com a imagem acima.
  const [tab] = validBlocks([secao([numeros, tabela], { layout: 'overlay', imagem: img })]);
  assert.equal(tab.layout, 'split');
  assert.equal(tab.imagem.url, img.url);
  assert.equal(ajustaLayout({ ...com, imagem: undefined }).layout, 'row');
});

test('#196 ida e volta pela superfície mantém layout, proporção, quebra e ordem dos slots', () => {
  const blocks = [secao([barras, numeros, citacao], { layout: 'bento', quebra: 'media', apos: 2 })];
  const [b] = ida(blocks);
  assert.equal(b.layout, 'bento');
  assert.equal(b.quebra, 'media');
  assert.equal(b.apos, 2);
  assert.deepEqual(comps(b), ['Barras', 'Numeros', 'Citacao']);
  const surface = buildSurface(blocks)!;
  assert.deepEqual(surfaceBlocks(surface), ida(blocks));
});

test('#196 orçamento: Secao que perde filho troca de layout; 4 filhos só no bento', () => {
  // Numeros repetido fora da Secao: o 2º cai no orçamento (um de cada componente) e o bento fica com 2 -> split.
  const todos = ida([numeros, secao([barras, numeros, citacao], { layout: 'bento' })]);
  const [, b] = todos;
  assert.equal(JSON.stringify(todos).match(/"component":"Numeros"/g)!.length, 1);
  assert.equal(b.layout, 'split');
  assert.deepEqual(comps(b), ['Barras', 'Citacao']);
  const [g] = validBlocks([secao([numeros, citacao, ficha, { component: 'Contagem', titulo: 'Faltam', data: '2026-12-31' }], { layout: 'grid' })]);
  assert.ok(g.filhos.length <= 3);
});

test('#196 composição recursiva: Secao (qualquer layout) dentro de Abas; nunca Secao em Secao', () => {
  const sinopse = { component: 'Sinopse', obra: 'Hades II', texto: 'Melinoë enfrenta o titã do tempo.' };
  const [abas] = ida([{ component: 'Abas', titulo: 'Sobre Hades II', filhos: [sinopse, secao([ficha, numeros], { layout: 'split' })] }]);
  assert.equal(abas.component, 'Abas');
  assert.equal(abas.filhos[1].component, 'Secao');
  assert.ok(['split', 'row'].includes(abas.filhos[1].layout));
  const [s] = validBlocks([secao([secao([numeros, citacao]), barras, ficha])]);
  assert.deepEqual(comps(s), ['Barras', 'FichaJogo']);
});

test('#196 motor: decide o layout da Secao da IA e compõe Secao dentro das Abas quando sobra bloco', () => {
  const p = (n: number) => Array.from({ length: n }, (_, i) => `<p>Parágrafo ${i + 1}.</p>`).join('');
  const [s] = planBlocks([secao([numeros, barras], { layout: 'grid', apos: 1 })], { niche: 'games', content: p(6) });
  assert.equal(s.layout, 'split');
  const filme = [
    { component: 'Sinopse', obra: 'Duna', texto: 'Paul governa o universo.' },
    { component: 'FichaTitulo', nome: 'Duna', tipo: 'filme', estreia: '2026' },
    { component: 'Elenco', pessoas: [{ nome: 'Zendaya', papel: 'Chani' }] },
    { component: 'OndeAssistir', obra: 'Duna', itens: [{ servico: 'HBO Max' }] },
    { component: 'Episodios', itens: [] },
    { component: 'Notas', itens: [{ veiculo: 'X', nota: '9' }] },
  ];
  const out = planBlocks(filme, { niche: 'filmes', content: p(12) });
  const abas = out.find((b: any) => b.component === 'Abas');
  assert.ok(abas);
  assert.ok(abas.filhos.length <= 4);
  const painel = abas.filhos.find((f: any) => f.component === 'Secao');
  assert.ok(painel, 'ficha + compacto que sobrou vira uma Secao dentro da aba');
  assert.deepEqual(comps(painel), ['FichaTitulo', 'Notas']);
});
