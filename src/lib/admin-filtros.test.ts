import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerFiltros, temFiltro, urlDaLista, valores } from './admin-filtros.ts';

const NICHOS = ['games', 'animes'];
const VAZIO = { seguradas: [], fixadas: [], instagram: [] };

test('lerFiltros usa o padrão para valor desconhecido', () => {
  const f = lerFiltros({ s: 'x', n: "games' OR 1=1", d: '9999', f: 'nada', ig: 'z', o: 'id; DROP', p: '-3' }, NICHOS);
  assert.deepEqual(f, { s: 'pendentes', q: '', n: '', d: '', f: '', ig: '', o: '', p: 1 });
  assert.equal(temFiltro(f), false);
});

test('situação só vale na fila em que faz sentido', () => {
  assert.equal(lerFiltros({ s: 'pendentes', f: 'segurada' }, NICHOS).f, 'segurada');
  assert.equal(lerFiltros({ s: 'publicadas', f: 'segurada' }, NICHOS).f, '');
});

test('urlDaLista guarda os filtros, volta à página 1 e serve de "back"', () => {
  const f = lerFiltros({ s: 'publicadas', q: 'a//b', n: 'games', p: '3' }, NICHOS);
  assert.equal(urlDaLista(f, { d: '7' }), '/admin?s=publicadas&q=a%2F%2Fb&n=games&d=7');
  assert.equal(urlDaLista(f, { p: 3 }), '/admin?s=publicadas&q=a%2F%2Fb&n=games&p=3');
  const volta = lerFiltros(Object.fromEntries(new URL(urlDaLista(f, { p: 3 }), 'https://x').searchParams), NICHOS);
  assert.deepEqual(volta, f);
});

test('valores escapa curingas e separa quem entra de quem sai', () => {
  const f = lerFiltros({ q: '100%_', n: 'games', d: '7', f: 'livre', ig: 'fora' }, NICHOS);
  assert.deepEqual(valores(f, { ...VAZIO, seguradas: [5], instagram: [9] }), {
    titulo: '%100\\%\\_%', nicho: 'games', hoje: false, dias: 7, situacao: 'livre', dentro: null, fora: [5], igDentro: null, igFora: [9],
  });
});

test('valores sem filtro não restringe; segurada sem ninguém não traz nada', () => {
  assert.deepEqual(valores(lerFiltros({}, NICHOS), { seguradas: [5], fixadas: [6], instagram: [7] }), {
    titulo: null, nicho: null, hoje: false, dias: null, situacao: '', dentro: null, fora: [], igDentro: null, igFora: [],
  });
  assert.deepEqual(valores(lerFiltros({ f: 'segurada' }, NICHOS), VAZIO).dentro, []);
});
