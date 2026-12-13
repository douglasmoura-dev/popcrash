import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, surfaceText } from '../../scripts/a2ui.mjs';

const src = 'Em Homem de Ferro 3, Tony Stark usa a armadura Mark 42. A Mark 85 aparece em Vingadores: Ultimato. A Milano é a nave dos Guardiões da Galáxia.';
const obj = (nome: string, extra = {}) => ({ nome, descricao: 'peça central da história', ...extra });

test('#83 Objetos: nome citado; dono e aparição só na frase do objeto', () => {
  const [b] = validBlocks([{ component: 'Objetos', universo: 'Marvel', itens: [
    obj('Mark 42', { tipo: 'Armadura', dono: 'Tony Stark', aparece: 'Homem de Ferro 3' }),
    obj('Mark 85', { tipo: 'armadura', dono: 'Tony Stark', aparece: 'Vingadores: Ultimato' }),
    obj('Milano', { tipo: 'nave espacial', dono: 'Guardiões da Galáxia' }),
    obj('Mjolnir', { tipo: 'arma' }),
  ] }], src);
  assert.equal(b.universo, undefined);
  assert.deepEqual(b.itens[0], { nome: 'Mark 42', tipo: 'armadura', descricao: 'peça central da história', dono: 'Tony Stark', aparece: 'Homem de Ferro 3' });
  assert.deepEqual(b.itens[1], { nome: 'Mark 85', tipo: 'armadura', descricao: 'peça central da história', aparece: 'Vingadores: Ultimato' });
  assert.deepEqual(b.itens[2], { nome: 'Milano', descricao: 'peça central da história', dono: 'Guardiões da Galáxia' });
  assert.equal(b.itens.length, 3);
});

test('#83 Objetos: sem descrição ou 1 objeto só cai; ida e volta e anti-cópia', () => {
  assert.equal(validBlocks([{ component: 'Objetos', itens: [{ nome: 'Mark 42' }, { nome: 'Milano' }] }], src).length, 0);
  assert.equal(validBlocks([{ component: 'Objetos', itens: [obj('Mark 42'), obj('Mjolnir')] }], src).length, 0);
  const surface = buildSurface([{ component: 'Objetos', itens: [obj('Mark 42'), obj('Milano')] }], src);
  assert.equal(surfaceBlocks(surface)[0].itens.length, 2);
  assert.match(surfaceText(surface), /peça central/);
});
