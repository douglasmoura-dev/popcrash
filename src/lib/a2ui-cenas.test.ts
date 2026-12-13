import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, surfaceText } from '../../scripts/a2ui.mjs';

const src = 'No trailer de GTA 6, aos 0:42 aparece a placa de Vice City. Em 1:15 Lucia dirige um carro esportivo vermelho. Aos 2:03 há um outdoor que lembra o GTA original.';
const cena = (tempo: string, descricao: string, tipo?: string) => ({ tempo, descricao, ...(tipo ? { tipo } : {}) });

test('#84 Cenas: minutagem citada e frase que sustenta a descrição', () => {
  const [b] = validBlocks([{ component: 'Cenas', obra: 'GTA 6', itens: [
    cena('0:42', 'placa de Vice City na estrada'),
    cena('1:15', 'Lucia em carro esportivo', 'detalhe'),
    cena('2:03', 'outdoor que lembra o GTA original', 'easter-egg'),
    cena('1:15', 'Jason segura uma arma'),
    cena('3:10', 'logo da Rockstar no céu'),
    cena('0:42', 'helicóptero da polícia', 'xpto'),
  ] }], src);
  assert.equal(b.obra, 'GTA 6');
  assert.deepEqual(b.itens, [
    { tempo: '0:42', descricao: 'placa de Vice City na estrada', tipo: 'detalhe' },
    { tempo: '1:15', descricao: 'Lucia em carro esportivo', tipo: 'detalhe' },
    { tempo: '2:03', descricao: 'outdoor que lembra o GTA original', tipo: 'easter-egg' },
  ]);
});

test('#84 Cenas: 1 cena só ou formato de tempo inválido cai; ida e volta', () => {
  assert.equal(validBlocks([{ component: 'Cenas', itens: [cena('0:42', 'placa de Vice City'), cena('42s', 'placa de Vice City')] }], src).length, 0);
  const surface = buildSurface([{ component: 'Cenas', itens: [cena('0:42', 'placa de Vice City'), cena('1:15', 'Lucia dirige carro vermelho', 'referencia')] }], src);
  const [b] = surfaceBlocks(surface);
  assert.equal(b.itens[1].tipo, 'referencia');
  assert.match(surfaceText(surface), /Lucia dirige carro vermelho/);
});
