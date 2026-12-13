import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';

const src = 'O PS5 Pro foi lançado por R$ 6.999,90 em novembro de 2024. Na Black Friday de 2025, a Amazon vendeu o console por R$ 5.499,00. Em março de 2026 o preço oficial caiu para R$ 5.999,90. Nos EUA custa US$ 699.';
const p = (data: string, valor: string, loja?: string) => ({ data, valor, ...(loja ? { loja } : {}) });

test('#92 Histórico: data e valor na mesma frase, loja conferida, menor preço pelo código', () => {
  const [b] = validBlocks([{ component: 'HistoricoPrecos', produto: 'PS5 Pro', pontos: [
    p('novembro de 2024', 'R$ 6.999,90'),
    p('Black Friday de 2025', 'R$ 5.499,00', 'Amazon'),
    p('março de 2026', 'R$ 5.999,90', 'Kabum'),
    p('março de 2026', 'R$ 5.499,00'),
  ] }], src);
  assert.equal(b.produto, 'PS5 Pro');
  assert.deepEqual(b.pontos, [p('novembro de 2024', 'R$ 6.999,90'), p('Black Friday de 2025', 'R$ 5.499,00', 'Amazon'), p('março de 2026', 'R$ 5.999,90')]);
  assert.equal(b.menor, 'R$ 5.499,00');
});

test('#92 Histórico: moedas misturadas, 1 ponto ou sem moeda cai', () => {
  assert.equal(validBlocks([{ component: 'HistoricoPrecos', pontos: [p('novembro de 2024', 'R$ 6.999,90'), p('EUA', 'US$ 699')] }], src).length, 0);
  assert.equal(validBlocks([{ component: 'HistoricoPrecos', pontos: [p('novembro de 2024', 'R$ 6.999,90')] }], src).length, 0);
  assert.equal(validBlocks([{ component: 'HistoricoPrecos', pontos: [p('novembro de 2024', '6.999,90'), p('março de 2026', '5.999,90')] }], src).length, 0);
});

test('#92 Histórico: ida e volta', () => {
  const surface = buildSurface([{ component: 'HistoricoPrecos', pontos: [p('novembro de 2024', 'R$ 6.999,90'), p('março de 2026', 'R$ 5.999,90')] }], src);
  const [b] = surfaceBlocks(surface);
  assert.equal(b.menor, 'R$ 5.999,90');
  assert.equal(b.pontos.length, 2);
});
