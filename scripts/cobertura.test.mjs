import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, withSurface } from './a2ui.mjs';
import { cobertura } from './cobertura.mjs';

const comBlocos = (blocos) => withSurface('<p>a</p><p>b</p>', buildSurface(blocos));

test('#265 cobertura mede o que está gravado, não o catálogo', () => {
  const rows = [
    { id: 1, niche: 'games', status: 'published', content: comBlocos([{ component: 'Barras', titulo: 'Vendas', unidade: 'milhões', itens: [{ rotulo: 'A', valor: 2 }, { rotulo: 'B', valor: 3 }] }]) },
    { id: 2, niche: 'games', status: 'published', content: '<p>sem blocos</p>' },
  ];
  const r = cobertura(rows);
  assert.equal(r.materias, 2);
  assert.equal(r.comBlocoPct, 50);
  assert.equal(r.comGraficoPct, 50);
  assert.deepEqual(r.semBloco, [2]);
  assert.equal(r.uso.Barras, 1);
  assert.ok(r.nuncaUsados.includes('Simulador'));
  assert.ok(!r.nuncaUsados.includes('Barras'));
  assert.equal(r.porNicho.games.comBloco, 1);
});
