import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, surfaceText } from '../../scripts/a2ui.mjs';
import { recFilters, filterRecs } from './interactive.ts';

const src = 'Quem gostou de Hollow Knight pode testar Dead Cells, roguelike para PC e Switch. Celeste é um plataforma de cerca de 8 horas no PC. Ori and the Blind Forest também saiu no Xbox.';
const rec = (nome: string, extra = {}) => ({ nome, motivo: 'ação precisa e mapa cheio de segredos', ...extra });

test('#89 Recomendações: títulos e atributos citados junto do título', () => {
  const [b] = validBlocks([{ component: 'Recomendacoes', base: 'Hollow Knight', itens: [
    rec('Dead Cells', { genero: 'roguelike', plataformas: ['PC', 'Switch', 'PS5'] }),
    rec('Celeste', { genero: 'plataforma', duracao: '8 horas', plataformas: ['PC', 'Xbox'] }),
    rec('Ori and the Blind Forest', { genero: 'metroidvania', plataformas: ['Xbox'] }),
    rec('Silksong'),
  ] }], src);
  assert.equal(b.base, 'Hollow Knight');
  assert.deepEqual(b.itens.map((i: any) => i.nome), ['Dead Cells', 'Celeste', 'Ori and the Blind Forest']);
  assert.deepEqual(b.itens[0].plataformas, ['PC', 'Switch']);
  assert.deepEqual(b.itens[1], { nome: 'Celeste', motivo: 'ação precisa e mapa cheio de segredos', genero: 'plataforma', duracao: '8 horas', plataformas: ['PC'] });
  assert.equal(b.itens[2].genero, undefined);
  assert.ok(b.evidencias.length >= 3);
});

test('#89 Recomendações: sem motivo ou com 1 título só cai', () => {
  assert.equal(validBlocks([{ component: 'Recomendacoes', itens: [{ nome: 'Dead Cells' }, { nome: 'Celeste' }] }], src).length, 0);
  assert.equal(validBlocks([{ component: 'Recomendacoes', itens: [rec('Dead Cells'), rec('Zelda')] }], src).length, 0);
});

test('#89 Recomendações: ida e volta e motivo na checagem anti-cópia', () => {
  const surface = buildSurface([{ component: 'Recomendacoes', itens: [rec('Dead Cells', { plataformas: ['PC'] }), rec('Celeste')] }], src);
  assert.equal(surfaceBlocks(surface)[0].itens.length, 2);
  assert.match(surfaceText(surface), /mapa cheio de segredos/);
});

test('#89 filtros: gênero e plataforma sem acento/caixa, sem repetir', () => {
  const itens = [{ nome: 'A', motivo: 'x', genero: 'Ação', plataformas: ['PC'] }, { nome: 'B', motivo: 'y', plataformas: ['pc', 'Switch'] }];
  assert.deepEqual(recFilters(itens), ['Ação', 'PC', 'Switch']);
  assert.deepEqual(filterRecs(itens, 'PC').map((i) => i.nome), ['A', 'B']);
  assert.deepEqual(filterRecs(itens, 'acao').map((i) => i.nome), ['A']);
  assert.equal(filterRecs(itens, '').length, 2);
});
