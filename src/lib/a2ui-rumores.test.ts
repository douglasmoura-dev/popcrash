import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, surfaceText } from '../../scripts/a2ui.mjs';

const src = 'Segundo fontes próximas da Rockstar, GTA 6 teria um modo online separado. A Take-Two confirmou que GTA 6 chega em 26 de maio de 2026. A Rockstar negou que o mapa vazado seja do jogo final. Fãs acreditam que Vice City terá personagens do GTA original.';

const item = (afirmacao: string, status = 'confirmado', extra = {}) => ({ afirmacao, status, ...extra });

test('#85 Rumores: status vem da frase da fonte, não da IA', () => {
  const [b] = validBlocks([{ component: 'Rumores', itens: [
    item('GTA 6 terá um modo online separado'),
    item('GTA 6 chega em 26 de maio de 2026', 'rumor', { fonte: 'Take-Two', data: '26 de maio de 2026' }),
    item('O mapa vazado é do jogo final', 'confirmado', { fonte: 'Rockstar' }),
    item('Vice City terá personagens do GTA original', 'confirmado'),
  ] }], src);
  assert.deepEqual(b.itens.map((i: any) => i.status), ['rumor', 'confirmado', 'desmentido', 'especulacao']);
  assert.equal(b.itens[1].fonte, 'Take-Two');
  assert.equal(b.itens[1].data, '26 de maio de 2026');
  assert.ok(b.evidencias.length >= 4);
});

test('#85 Rumores: afirmação fora da fonte, número trocado e percentual caem', () => {
  const out = validBlocks([{ component: 'Rumores', itens: [
    item('Half-Life 3 será anunciado em dezembro'),
    item('GTA 6 chega em 27 de maio de 2026'),
    item('GTA 6 tem 90% de chance de modo online separado'),
  ] }], src);
  assert.equal(out.length, 0);
});

test('#85 Rumores: fonte e data só se estão na frase', () => {
  const [b] = validBlocks([{ component: 'Rumores', itens: [item('GTA 6 terá um modo online separado', 'rumor', { fonte: 'Take-Two', data: '2025' })] }], src);
  assert.deepEqual(b.itens[0], { afirmacao: 'GTA 6 terá um modo online separado', status: 'rumor' });
});

test('#85 Rumores: frase sem palavra de status não vira item', () => {
  const out = validBlocks([{ component: 'Rumores', itens: [item('Vice City volta no GTA 6')] }], 'O GTA 6 se passa em Vice City.');
  assert.equal(out.length, 0);
});

test('#85 Rumores: ida e volta na superfície, texto anti-cópia e releitura', () => {
  const surface = buildSurface([{ component: 'Rumores', itens: [item('GTA 6 terá um modo online separado')] }], src);
  const [b] = surfaceBlocks(surface);
  assert.equal(b.itens[0].status, 'rumor');
  assert.match(surfaceText(surface), /modo online separado/);
  // Releitura sem fonte: status inválido gravado cai.
  assert.equal(validBlocks([{ component: 'Rumores', itens: [item('x y', '87%')] }]).length, 0);
});

test('#85 Rumores: "não confirmado" é rumor e "desmentiu" é desmentido', () => {
  const s = 'A Nintendo não confirmou o novo Zelda para 2027. A Sony desmentiu o fim do PS Plus Extra.';
  const [b] = validBlocks([{ component: 'Rumores', itens: [item('Novo Zelda sai em 2027'), item('Fim do PS Plus Extra', 'confirmado')] }], s);
  assert.deepEqual(b.itens.map((i: any) => i.status), ['rumor', 'desmentido']);
});
