import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, surfaceText, splitContent, withSurface } from '../../scripts/a2ui.mjs';
import { planBlocks } from '../../scripts/visual-plan.mjs';

const src = 'Duna: Parte Três estreia nos cinemas em 18 de dezembro de 2026 e chega depois à HBO Max. Dirigido por Denis Villeneuve, o filme tem Timothée Chalamet como Paul Atreides e Zendaya como Chani. A trama acompanha Paul Atreides anos depois da guerra santa, agora imperador do universo conhecido. O longa adapta o livro O Messias de Duna, de Frank Herbert.';
const sinopse = { component: 'Sinopse', obra: 'Duna: Parte Três', texto: 'Anos depois da guerra santa, Paul Atreides governa o universo conhecido como imperador. A história adapta O Messias de Duna, livro de Frank Herbert.' };
const elenco = { component: 'Elenco', pessoas: [{ nome: 'Timothée Chalamet', papel: 'Paul Atreides' }, { nome: 'Zendaya', papel: 'Chani' }] };
const onde = { component: 'OndeAssistir', obra: 'Duna: Parte Três', itens: [{ servico: 'cinemas', data: '18 de dezembro de 2026' }, { servico: 'HBO Max' }, { servico: 'Netflix' }] };
const ficha = { component: 'FichaTitulo', nome: 'Duna: Parte Três', tipo: 'filme', estreia: '18 de dezembro de 2026', direcao: 'Denis Villeneuve' };

test('Sinopse: frase sem apoio na fonte cai; sem nenhuma, o bloco some', () => {
  const [b] = validBlocks([{ ...sinopse, texto: `${sinopse.texto} Paul morre no fim e Chani assume o trono.` }], src);
  assert.equal(b.component, 'Sinopse');
  assert.doesNotMatch(b.texto, /morre/);
  assert.match(b.texto, /imperador/);
  assert.equal(b.obra, 'Duna: Parte Três');
  assert.ok(b.evidencias.length >= 1);
  assert.equal(validBlocks([{ component: 'Sinopse', texto: 'Um vilão novo aparece numa galáxia distante.' }], src).length, 0);
});

test('OndeAssistir: só serviço citado; data só na frase do serviço', () => {
  const [b] = validBlocks([onde], src);
  assert.deepEqual(b.itens, [{ servico: 'cinemas', data: '18 de dezembro de 2026' }, { servico: 'HBO Max' }]);
  assert.equal(validBlocks([{ component: 'OndeAssistir', itens: [{ servico: 'Netflix' }] }], src).length, 0);
});

test('Abas: 2 a 4 filhos com rótulo do código, ida e volta pela superfície', () => {
  const surface = buildSurface([{ component: 'Abas', titulo: 'Sobre Duna', filhos: [sinopse, elenco, onde, ficha], apos: 1 }], src)!;
  const [b] = splitContent(withSurface('<p>x</p>', surface)).blocks;
  assert.equal(b.component, 'Abas');
  assert.deepEqual(b.filhos.map((f: { component: string }) => f.component), ['Sinopse', 'Elenco', 'OndeAssistir', 'FichaTitulo']);
  assert.equal(b.apos, 1);
  assert.deepEqual(surfaceBlocks(surface), splitContent(withSurface('<p>x</p>', surface)).blocks);
  assert.match(surfaceText(surface), /imperador/);
});

test('Abas: filho sem rótulo de aba ou inventado cai; 1 filho vira o próprio bloco', () => {
  const numeros = { component: 'Numeros', itens: [{ valor: '18', rotulo: 'dia' }] };
  const enquete = { component: 'Enquete', pergunta: 'Vai ver?', opcoes: ['Sim', 'Não'] };
  const s = buildSurface([{ component: 'Abas', filhos: [enquete, { component: 'Sinopse', texto: 'Inventado por completo aqui agora.' }, elenco] }], src)!;
  const [b] = surfaceBlocks(s);
  assert.equal(b.component, 'Elenco');
  const cinco = buildSurface([{ component: 'Abas', filhos: [sinopse, elenco, onde, ficha, numeros] }], src)!;
  assert.equal(surfaceBlocks(cinco)[0].filhos.length, 4);
});

test('Abas: FichaTitulo e FichaJogo têm o mesmo rótulo, só uma fica', () => {
  const fj = { component: 'FichaJogo', nome: 'Duna: Parte Três', lancamento: '18 de dezembro de 2026' };
  const [b] = validBlocks([{ component: 'Abas', filhos: [ficha, fj, elenco] }], src);
  assert.deepEqual(b.filhos.map((f: { component: string }) => f.component), ['FichaTitulo', 'Elenco']);
});

test('plano: 3+ blocos de referência da mesma obra viram abas e ocupam 1 lugar no orçamento', () => {
  const valid = validBlocks([ficha, elenco, sinopse, onde, { component: 'Destaques', itens: ['Estreia em dezembro', 'Volta de Chalamet'] }], src);
  const content = '<p>a</p><p>b</p><p>c</p>';
  const plan = planBlocks(valid, { niche: 'filmes', content });
  const abas = plan.find((b) => b.component === 'Abas');
  assert.ok(abas);
  assert.deepEqual(abas.filhos.map((f: { component: string }) => f.component), ['Sinopse', 'FichaTitulo', 'Elenco', 'OndeAssistir']);
  assert.equal(abas.titulo, 'Sobre Duna: Parte Três');
  // Orçamento de 2 (3 parágrafos): abas contam 1, então o Destaques também entra.
  assert.ok(plan.some((b) => b.component === 'Destaques'));
});

test('plano: com 2 blocos de referência, nada vira aba', () => {
  const plan = planBlocks(validBlocks([ficha, elenco], src), { niche: 'filmes' });
  assert.ok(!plan.some((b) => b.component === 'Abas'));
});

test('Abas aceitam composição: painel Secao (profundidade 3), sem Abas dentro de Abas', () => {
  const numeros = { component: 'Numeros', itens: [{ valor: '18 de dezembro de 2026', rotulo: 'estreia' }, { valor: '2026', rotulo: 'ano' }] };
  const painel = { component: 'Secao', titulo: 'Ficha', layout: 'grid', filhos: [ficha, numeros] };
  const surface = buildSurface([{ component: 'Abas', filhos: [sinopse, painel, { component: 'Abas', filhos: [elenco, onde] }, elenco] }], src)!;
  const [b] = surfaceBlocks(surface);
  assert.deepEqual(b.filhos.map((f: { component: string }) => f.component), ['Sinopse', 'Secao', 'Elenco']);
  assert.deepEqual(b.filhos[1].filhos.map((f: { component: string }) => f.component), ['FichaTitulo', 'Numeros']);
});

test('orçamento: painel fechado não conta na vista, só no total', () => {
  const extras = [
    { component: 'Destaques', itens: ['Estreia em dezembro', 'Chalamet volta como Paul'] },
    { component: 'Citacao', texto: 'x' },
  ];
  const abas = { component: 'Abas', filhos: [sinopse, elenco, onde, ficha] };
  const [b, ...rest] = surfaceBlocks(buildSurface([abas, ...extras], src));
  assert.equal(b.filhos.length, 4);
  assert.ok(rest.some((x: { component: string }) => x.component === 'Destaques'));
});

test('superfície com ciclo entre containers não trava nem duplica', () => {
  const surface = { version: '1.0', createSurface: { surfaceId: 'materia', catalogId: 'https://popcrash.com.br/a2ui/catalog/v2', components: [
    { id: 'root', component: 'Column', children: ['a'] },
    { id: 'a', component: 'Abas', children: ['s', 'a'] },
    { id: 's', component: 'Secao', children: ['a', 'e', 'e'] },
    { id: 'e', component: 'Elenco', pessoas: [{ nome: 'Zendaya' }, { nome: 'Timothée Chalamet' }] },
  ] } };
  const [b] = surfaceBlocks(surface);
  assert.equal(b.component, 'Elenco');
});

test('plano: agrupamento automático respeita o máximo de abas do registro', () => {
  const extra = [
    { component: 'Personagens', itens: [{ nome: 'Paul Atreides', descricao: 'imperador' }, { nome: 'Chani', descricao: 'fremen' }] },
  ];
  const plan = planBlocks([...validBlocks([ficha, elenco, sinopse, onde], src), ...extra], { niche: 'filmes' });
  const abas = plan.find((b) => b.component === 'Abas');
  assert.equal(abas.filhos.length, 4);
});
