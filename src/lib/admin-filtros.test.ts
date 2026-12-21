import { test } from 'node:test';
import assert from 'node:assert/strict';
import { condicao, lerFiltros, temFiltro, urlDaLista } from './admin-filtros.ts';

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

test('condicao parametriza tudo e escapa curingas', () => {
  const f = lerFiltros({ q: '100%_', n: 'games', d: '7', f: 'livre', ig: 'fora' }, NICHOS);
  const { where, params } = condicao(f, 'draft', NICHOS, { ...VAZIO, seguradas: [5], instagram: [9] });
  assert.deepEqual(params, ['draft', '%100\\%\\_%', 'games', 7, [5], [9]]);
  assert.equal(where, 'status::text = $1 AND title ILIKE $2 AND niche::text = $3 AND created_at >= now() - make_interval(days => $4::int)'
    + ' AND NOT (id = ANY($5::bigint[])) AND NOT (id = ANY($6::bigint[]))');
});

test('condicao sem nada = TRUE; sem categoria pega nulo e desconhecido', () => {
  assert.deepEqual(condicao(lerFiltros({ s: 'todas' }, NICHOS), null, NICHOS, VAZIO), { where: 'TRUE', params: [] });
  const c = condicao(lerFiltros({ s: 'todas', n: 'sem' }, NICHOS), null, NICHOS, VAZIO);
  assert.match(c.where, /niche IS NULL OR NOT/);
  assert.deepEqual(c.params, [NICHOS]);
});
