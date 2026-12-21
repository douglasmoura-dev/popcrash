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

// Votação em pódio (PlayStation Blog): sem "venceu" na fonte, a platina diz quem ganhou.
const cat = (categoria: string, indicados: string[]) => ({ component: 'Premiacao', categorias: [{ categoria, indicados }] });
const jogos = ['Control Resonant', 'Grand Theft Auto VI', 'Pragmata'];
const vencedor = (bloco: object, fonte: string) => validBlocks([bloco], fonte)[0]?.categorias[0].vencedor;

test('Premiação em pódio: rótulo de platina antes ou depois do nome marca o vencedor', () => {
  const bloco = cat('Melhor Direção de Arte', jogos);
  assert.equal(vencedor(bloco, 'Melhor Direção de Arte Platina: Grand Theft Auto VI Ouro: Control Resonant Prata: Pragmata'), 'Grand Theft Auto VI');
  assert.equal(vencedor(bloco, 'Melhor Direção de Arte: Grand Theft Auto VI (platina), Control Resonant (ouro) e Pragmata (prata).'), 'Grand Theft Auto VI');
  assert.equal(vencedor(bloco, 'Melhor Direção de Arte. Ouro: Control Resonant, Platina: Grand Theft Auto VI, Prata: Pragmata.'), 'Grand Theft Auto VI');
});

test('Premiação em pódio: lista sem rótulo só vale quando a fonte explica a ordem', () => {
  const bloco = cat('Melhor Direção de Arte', jogos);
  const lista = 'Melhor Direção de Arte: Grand Theft Auto VI, Control Resonant, Pragmata.';
  assert.equal(vencedor(bloco, `O mais votado leva o troféu de platina, e os seguintes ficam com ouro, prata e bronze. ${lista}`), 'Grand Theft Auto VI');
  assert.equal(vencedor(bloco, `Conheça os indicados. ${lista}`), undefined);
  assert.equal(vencedor(bloco, `GTA VI levou nove troféus de platina. ${lista}`), undefined);
});
