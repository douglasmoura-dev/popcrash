import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, surfaceText } from '../../scripts/a2ui.mjs';

const src = 'O guia de Elden Ring Nightreign na versão 1.03 para PS5 passa por Margit, Godrick e Rennala. A versão 1.03 saiu em 4 de dezembro e reduz o dano dos chefes noturnos. A DLC The Forsaken Hollows chega em 18 de dezembro com dois novos personagens jogáveis.';

test('#87 Guia: passos citados, dica com spoiler, versão e plataforma da fonte', () => {
  const [b] = validBlocks([{ component: 'Guia', jogo: 'Elden Ring Nightreign', versao: '1.03', plataforma: 'Xbox', passos: [
    { nome: 'Margit', dica: 'use a cinza de espírito', spoiler: false }, { nome: 'Godrick' }, { nome: 'Malenia' }, { nome: 'Rennala', dica: 'ela troca de fase', spoiler: true },
  ] }], src);
  assert.equal(b.versao, '1.03');
  assert.equal(b.plataforma, undefined);
  assert.deepEqual(b.passos.map((p: any) => p.nome), ['Margit', 'Godrick', 'Rennala']);
  assert.equal(b.passos[2].spoiler, true);
  assert.equal(validBlocks([{ component: 'Guia', passos: [{ nome: 'Margit' }, { nome: 'Malenia' }, { nome: 'Radahn' }] }], src).length, 0);
});

test('#87 Patches: data da versão certa e mudança que a frase da versão sustenta', () => {
  const [b] = validBlocks([{ component: 'Patches', itens: [
    { versao: '1.03', data: '4 de dezembro', mudancas: ['dano dos chefes noturnos menor', 'novo modo cooperativo'] },
    { versao: 'The Forsaken Hollows', data: '18 de dezembro', mudancas: ['dois novos personagens jogáveis'] },
    { versao: '1.04', data: '20 de dezembro' },
  ] }], src);
  assert.deepEqual(b.itens, [
    { versao: '1.03', data: '4 de dezembro', mudancas: ['dano dos chefes noturnos menor'] },
    { versao: 'The Forsaken Hollows', data: '18 de dezembro', mudancas: ['dois novos personagens jogáveis'] },
  ]);
});

test('#87 ida e volta e textos da IA no anti-cópia', () => {
  const surface = buildSurface([
    { component: 'Guia', passos: [{ nome: 'Margit', dica: 'ataque pelas costas' }, { nome: 'Godrick' }, { nome: 'Rennala' }] },
    { component: 'Patches', itens: [{ versao: '1.03', mudancas: ['dano dos chefes noturnos menor'] }] },
  ], src);
  const blocks = surfaceBlocks(surface);
  assert.equal(blocks.length, 2);
  assert.match(surfaceText(surface), /ataque pelas costas/);
  assert.match(surfaceText(surface), /chefes noturnos menor/);
});
