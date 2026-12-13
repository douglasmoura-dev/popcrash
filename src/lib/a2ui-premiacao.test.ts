import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';

const src = 'O The Game Awards 2026 acontece em 10 de dezembro. Jogo do Ano: Ghost of Yotei, Death Stranding 2 e Silksong. Melhor Direção de Arte: Silksong, Clair Obscur e Hades II. Silksong venceu Melhor Direção de Arte na pré-cerimônia.';

test('#91 Premiação: indicados da categoria certa e vencedor só com "venceu" na fonte', () => {
  const [b] = validBlocks([{ component: 'Premiacao', evento: 'The Game Awards 2026', data: '10 de dezembro', categorias: [
    { categoria: 'Jogo do Ano', indicados: ['Ghost of Yotei', 'Death Stranding 2', 'Clair Obscur'], vencedor: 'Ghost of Yotei' },
    { categoria: 'Melhor Direção de Arte', indicados: ['Silksong', 'Clair Obscur', 'Hades II'], vencedor: 'Silksong' },
  ] }], src);
  assert.equal(b.evento, 'The Game Awards 2026');
  assert.deepEqual(b.categorias[0], { categoria: 'Jogo do Ano', indicados: ['Ghost of Yotei', 'Death Stranding 2'] });
  assert.deepEqual(b.categorias[1], { categoria: 'Melhor Direção de Arte', indicados: ['Silksong', 'Clair Obscur', 'Hades II'], vencedor: 'Silksong' });
});

test('#91 Premiação: categoria inventada ou com 1 indicado e sem vencedor cai', () => {
  assert.equal(validBlocks([{ component: 'Premiacao', categorias: [{ categoria: 'Melhor Trilha', indicados: ['Silksong', 'Hades II'] }] }], src).length, 0);
  assert.equal(validBlocks([{ component: 'Premiacao', categorias: [{ categoria: 'Jogo do Ano', indicados: ['Ghost of Yotei'] }] }], src).length, 0);
});

test('#91 Premiação: ida e volta', () => {
  const surface = buildSurface([{ component: 'Premiacao', categorias: [{ categoria: 'Jogo do Ano', indicados: ['Ghost of Yotei', 'Silksong'] }] }], src);
  assert.deepEqual(surfaceBlocks(surface)[0].categorias[0].indicados, ['Ghost of Yotei', 'Silksong']);
});
