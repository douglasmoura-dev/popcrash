import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks, splitContent, withSurface, rotuloNoContainer } from '../../scripts/a2ui.mjs';
import { containerOf, visibleLeaves, leaves, painelVisivel } from '../../scripts/a2ui-catalog.mjs';
import { planBlocks } from '../../scripts/visual-plan.mjs';

const src = 'Duna: Parte Três estreia nos cinemas em 18 de dezembro de 2026 e chega depois à HBO Max. Dirigido por Denis Villeneuve, o filme tem Timothée Chalamet como Paul Atreides e Zendaya como Chani. A bilheteria do primeiro filme foi de 400 milhões de dólares e o segundo fez 700 milhões de dólares.';
const elenco = { component: 'Elenco', titulo: 'Quem está no filme', pessoas: [{ nome: 'Timothée Chalamet', papel: 'Paul Atreides' }, { nome: 'Zendaya', papel: 'Chani' }] };
const ficha = { component: 'FichaTitulo', nome: 'Duna: Parte Três', tipo: 'filme', estreia: '18 de dezembro de 2026', direcao: 'Denis Villeneuve' };
const numeros = { component: 'Numeros', itens: [{ valor: '400 milhões de dólares', rotulo: 'primeiro filme' }, { valor: '700 milhões de dólares', rotulo: 'segundo filme' }] };

test('#197 Acordeao, Carrossel e Passos: navegação com limites do registro, ida e volta pela superfície', () => {
  for (const c of ['Acordeao', 'Carrossel', 'Passos']) {
    assert.equal(containerOf(c).kind, 'navegacao');
    const surface = buildSurface([{ component: c, titulo: 'Sobre Duna', filhos: [elenco, ficha, numeros], apos: 1 }], src)!;
    const [b] = splitContent(withSurface('<p>x</p>', surface)).blocks;
    assert.equal(b.component, c);
    assert.deepEqual(b.filhos.map((f: { component: string }) => f.component), ['Elenco', 'FichaTitulo', 'Numeros']);
    assert.deepEqual(surfaceBlocks(surface), splitContent(withSurface('<p>x</p>', surface)).blocks);
  }
});

test('#197 navegação não aninha; Carrossel só aceita folhas; 1 filho vira o próprio bloco', () => {
  const sec = { component: 'Secao', filhos: [ficha, numeros] };
  const [c] = surfaceBlocks(buildSurface([{ component: 'Carrossel', filhos: [sec, elenco] }], src)!);
  assert.equal(c.component, 'Elenco');
  const [p] = surfaceBlocks(buildSurface([{ component: 'Passos', filhos: [sec, elenco] }], src)!);
  assert.deepEqual(p.filhos.map((f: { component: string }) => f.component), ['Secao', 'Elenco']);
  const [a] = surfaceBlocks(buildSurface([{ component: 'Acordeao', filhos: [{ component: 'Abas', filhos: [elenco, ficha] }, elenco, numeros] }], src)!);
  assert.deepEqual(a.filhos.map((f: { component: string }) => f.component), ['Elenco', 'Numeros']);
});

test('#197 visibilidade: acordeão fechado não gasta folha visível; carrossel e passos mostram só o 1º painel', () => {
  const acc = { component: 'Acordeao', filhos: [elenco, ficha, numeros] };
  assert.equal(visibleLeaves([acc]).length, 0);
  assert.equal(leaves([acc]).length, 3);
  for (const c of ['Carrossel', 'Passos']) assert.equal(visibleLeaves([{ component: c, filhos: [elenco, ficha, numeros] }]).length, 1);
  assert.equal(painelVisivel('Secao', 2), true);
});

test('#197 rótulo do painel: título do filho no acordeão/passos/carrossel, código nas abas; repetido cai', () => {
  for (const c of ['Acordeao', 'Carrossel', 'Passos']) assert.equal(rotuloNoContainer(c, elenco), 'Quem está no filme');
  assert.equal(rotuloNoContainer('Abas', elenco), 'Elenco');
  assert.equal(rotuloNoContainer('Acordeao', numeros), 'Números');
  const fichaJogo = { component: 'FichaJogo', nome: 'Duna: Parte Três', lancamento: '18 de dezembro de 2026' };
  const [a] = surfaceBlocks(buildSurface([{ component: 'Passos', filhos: [ficha, fichaJogo, numeros] }], src)!);
  assert.deepEqual(a.filhos.map((f: { component: string }) => f.component), ['FichaTitulo', 'Numeros']);
});

test('#197 plano: o que só estourou o orçamento vai para "Mais detalhes" (até 4, mínimo 2)', () => {
  const content = '<p>Duna estreia.</p><p>Elenco.</p><p>Bilheteria.</p>';
  const plan = planBlocks([ficha, elenco, numeros], { niche: 'filmes', content });
  const det = plan.find((b) => b.component === 'Acordeao');
  if (det) {
    assert.equal(det.titulo, 'Mais detalhes');
    assert.ok(det.filhos.length >= 2 && det.filhos.length <= 4);
    assert.equal(det.apos, 3);
  }
  // Uma sobra só não vira acordeão.
  const um = planBlocks([ficha, numeros], { niche: 'filmes', content: '<p>a</p>' });
  assert.ok(!um.some((b) => b.component === 'Acordeao'));
});
