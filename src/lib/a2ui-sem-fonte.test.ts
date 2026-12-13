import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, citaFonte } from '../../scripts/a2ui.mjs';

// Fixtures rotuladas (baseadas no caso real da Cronologia de Muse e Dots).
const crono = { component: 'Cronologia', titulo: 'Lançamentos', eventos: [
  { data: 'Setembro de 2026', texto: 'Meta apresenta o chaveiro Charm' },
  { data: '2 de dezembro de 2026', texto: 'OpenAI libera os Dots no Brasil' },
  { data: '11 de dezembro de 2026', texto: 'Publicação da matéria no Estadão/TecMundo analisando os tamagotchis de IA' },
] };

test('item que cita o veículo de origem ou a publicação da matéria cai (gravação e leitura)', () => {
  const [b] = validBlocks([crono]);
  assert.deepEqual(b.eventos.map((e: any) => e.data), ['Setembro de 2026', '2 de dezembro de 2026']);
  // Leitura de superfície antiga já gravada com o item: some também.
  const surface = { version: '1.0', createSurface: { surfaceId: 'materia', catalogId: buildSurface([crono])!.createSurface.catalogId,
    components: [{ id: 'root', component: 'Column', children: ['b1'] }, { id: 'b1', ...crono }] } };
  assert.equal(surfaceBlocks(surface)[0].eventos.length, 2);
});

test('sem itens suficientes depois do corte, o bloco cai', () => {
  assert.deepEqual(validBlocks([{ ...crono, eventos: [crono.eventos[0], crono.eventos[2]] }]), []);
});

test('citaFonte: veículos e meta-publicação; Notas pode citar o veículo avaliador', () => {
  assert.ok(citaFonte('Segundo o TecMundo, o preço cai'));
  assert.ok(citaFonte('Matéria publicada pelo site'));
  assert.ok(!citaFonte('Meta lança o Muse no Brasil'));
  assert.ok(!citaFonte('Nota do IGN: 8', true));
  assert.ok(citaFonte('Publicação da reportagem no G1', true));
});

test('limpa-fonte: reconstrói só a superfície afetada', async () => {
  const { limpa } = await import('../../scripts/limpa-fonte.mjs');
  const { withSurface, splitContent } = await import('../../scripts/a2ui.mjs');
  const surface = { version: '1.0', createSurface: { surfaceId: 'materia', catalogId: buildSurface([crono])!.createSurface.catalogId,
    components: [{ id: 'root', component: 'Column', children: ['b1'] }, { id: 'b1', ...crono, eventos: [...crono.eventos, { data: '3 de dezembro de 2026', texto: 'Meta lança o Muse' }] }] } };
  const sujo = withSurface('<p>texto</p>', surface);
  const limpo = limpa(sujo);
  assert.notEqual(limpo, sujo);
  assert.ok(!Buffer.from(/a2ui:([\w-]+)/.exec(limpo)![1], 'base64url').toString().includes('Estadão'));
  assert.equal(splitContent(limpo).blocks[0].eventos.length, 3);
  assert.equal(limpa(limpo), limpo);
});
