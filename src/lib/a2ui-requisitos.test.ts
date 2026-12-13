import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';

const src = 'A Capcom divulgou os requisitos de Resident Evil Requiem para PC. Mínimos: Windows 10, Intel Core i5-8400, GeForce GTX 1660, 8 GB de RAM e 50 GB de armazenamento, para 1080p a 30 FPS. Recomendados: Windows 11, Intel Core i7-12700, GeForce RTX 3070, 16 GB de RAM e 8 GB de VRAM.';

const nivel = (nome: string, extra = {}) => ({ nome, ...extra });

test('#86 Requisitos: cada valor no trecho do nível certo', () => {
  const [b] = validBlocks([{ component: 'Requisitos', jogo: 'Resident Evil Requiem', niveis: [
    nivel('Mínimos', { so: 'Windows 10', cpu: 'Intel Core i5-8400', gpu: 'GeForce RTX 3070', ram: '8 GB', fps: '30 FPS', resolucao: '1080p' }),
    nivel('Recomendados', { so: 'Windows 11', cpu: 'Intel Core i7-12700', gpu: 'GeForce RTX 3070', ram: '16 GB', vram: '8 GB', fps: '60 FPS' }),
  ] }], src);
  assert.equal(b.jogo, 'Resident Evil Requiem');
  // GPU do recomendado não vale no mínimo; FPS que a fonte não diz cai.
  assert.deepEqual(b.niveis[0], { nome: 'Mínimos', so: 'Windows 10', cpu: 'Intel Core i5-8400', ram: '8 GB', resolucao: '1080p', fps: '30 FPS' });
  assert.deepEqual(b.niveis[1], { nome: 'Recomendados', so: 'Windows 11', cpu: 'Intel Core i7-12700', gpu: 'GeForce RTX 3070', ram: '16 GB', vram: '8 GB' });
});

test('#86 Requisitos: nível inventado, sem CPU/GPU ou fonte sem requisitos cai', () => {
  assert.equal(validBlocks([{ component: 'Requisitos', niveis: [nivel('Ultra', { cpu: 'Intel Core i7-12700', gpu: 'GeForce RTX 3070' })] }], src).length, 0);
  assert.equal(validBlocks([{ component: 'Requisitos', niveis: [nivel('Mínimos', { so: 'Windows 10', ram: '8 GB' })] }], src).length, 0);
  assert.equal(validBlocks([{ component: 'Requisitos', niveis: [nivel('Mínimos', { cpu: 'Intel Core i5-8400', gpu: 'GeForce GTX 1660' })] }], 'Mínimos: Intel Core i5-8400 e GeForce GTX 1660 no PC do streamer.').length, 0);
  assert.equal(validBlocks([{ component: 'Requisitos', niveis: [nivel('Opinião', { cpu: 'Intel Core i5-8400', gpu: 'GeForce GTX 1660' })] }], src).length, 0);
});

test('#86 Requisitos: ida e volta na superfície', () => {
  const surface = buildSurface([{ component: 'Requisitos', niveis: [nivel('Mínimos', { cpu: 'Intel Core i5-8400', gpu: 'GeForce GTX 1660' })] }], src);
  const [b] = surfaceBlocks(surface);
  assert.deepEqual(b.niveis, [{ nome: 'Mínimos', cpu: 'Intel Core i5-8400', gpu: 'GeForce GTX 1660' }]);
});
