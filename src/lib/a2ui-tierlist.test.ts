import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';
import { encodeTiers, decodeTiers } from './interactive.ts';

const src = 'Os indicados a Jogo do Ano são Ghost of Yotei, Death Stranding 2, Silksong e Clair Obscur.';

test('#90 TierList: só itens citados, 3 ou mais', () => {
  const [b] = validBlocks([{ component: 'TierList', itens: ['Ghost of Yotei', 'Silksong', 'Zelda', 'Clair Obscur', 'Silksong'] }], src);
  assert.deepEqual(b.itens, ['Ghost of Yotei', 'Silksong', 'Clair Obscur']);
  assert.equal(validBlocks([{ component: 'TierList', itens: ['Ghost of Yotei', 'Zelda', 'Halo'] }], src).length, 0);
  assert.deepEqual(surfaceBlocks(buildSurface([b], src))[0].itens, b.itens);
});

test('#90 tier no link: ida e volta, lixo ignorado, tamanho fixo', () => {
  assert.equal(encodeTiers(['S', '', 'B', 'X']), 'S-B-');
  assert.deepEqual(decodeTiers('#tl=S-B-', 4), ['S', '', 'B', '']);
  assert.deepEqual(decodeTiers('#tl=SA', 3), ['S', 'A', '']);
  assert.deepEqual(decodeTiers('#tl=<script>', 2), ['', '']);
  assert.deepEqual(decodeTiers('', 2), ['', '']);
});
