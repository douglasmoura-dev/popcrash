import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDataBr, daysUntil, fusoOk } from '../../scripts/datas.mjs';
import { validBlocks, buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';

test('#76 data completa da fonte vira ISO; incompleta ou inválida não', () => {
  assert.equal(parseDataBr('17 de dezembro de 2026'), '2026-12-17');
  assert.equal(parseDataBr('1º de março de 2027'), '2027-03-01');
  assert.equal(parseDataBr('05/02/2027'), '2027-02-05');
  assert.equal(parseDataBr('dezembro de 2026'), null);
  assert.equal(parseDataBr('31 de fevereiro de 2027'), null);
  assert.equal(daysUntil('2026-12-20', new Date('2026-12-13T23:00:00Z')), 7);
  assert.ok(fusoOk('horário de Brasília') && !fusoOk('horário local'));
});

const src = 'GTA 6 foi adiado para 19 de novembro de 2026. Hades II chega em 25 de setembro de 2026, às 14h, horário de Brasília. Mario Kart World sai em 5 de junho de 2026.';

test('#76 Calendario marca adiado pela fonte e horário só com fuso na mesma frase', () => {
  const [b] = validBlocks([{ component: 'Calendario', itens: [
    { nome: 'GTA 6', data: '19 de novembro de 2026' },
    { nome: 'Hades II', data: '25 de setembro de 2026', horario: '14h', fuso: 'horário de Brasília' },
    { nome: 'Mario Kart World', data: '5 de junho de 2026', horario: '14h', fuso: 'horário de Brasília', status: 'adiado' },
  ] }], src);
  assert.equal(b.itens[0].status, 'adiado');
  assert.equal(b.itens[1].horario, '14h');
  assert.ok(!b.itens[2].status && !b.itens[2].horario);
  const back = surfaceBlocks(buildSurface([b]));
  assert.equal(back[0].itens[0].status, 'adiado');
});

test('#76 Contagem: data completa ligada ao título; ISO pelo código', () => {
  const [b] = validBlocks([{ component: 'Contagem', nome: 'Hades II', data: '25 de setembro de 2026', iso: '2030-01-01' }], src);
  assert.equal(b.iso, '2026-09-25');
  assert.equal(validBlocks([{ component: 'Contagem', nome: 'Hades II', data: '5 de junho de 2026' }], src).length, 0);
  assert.equal(validBlocks([{ component: 'Contagem', nome: 'Hades II', data: 'setembro' }], src).length, 0);
});
