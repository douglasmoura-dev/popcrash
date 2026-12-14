import { test } from 'node:test';
import assert from 'node:assert/strict';
import { porAssunto, paragraphs } from '../../scripts/visual-plan.mjs';
import { planSurface } from '../../scripts/engine.mjs';
import { splitContent, withSurface } from '../../scripts/a2ui.mjs';

// Matéria com dois assuntos (Stardust e Commandos, 14/12): cada número é de um parágrafo.
const html = '<p>A Nintendo anunciou dois jogos para o Switch 2.</p>'
  + '<p>Stardust: Wish of Witch custa R$ 74,99 em pré-venda e coloca o jogador no papel da guerreira Star.</p>'
  + '<p>Já Commandos: Origins Deluxe Edition chega no dia 15 de dezembro e ainda não tem preço.</p>';
const numeros = { component: 'Numeros', itens: [
  { valor: 'R$ 74,99', rotulo: 'preço de pré-venda de Stardust: Wish of Witch' },
  { valor: '15 de dezembro', rotulo: 'data de lançamento de Commandos: Origins' },
] };

test('números de assuntos diferentes: fica o do primeiro assunto, logo abaixo do parágrafo dele', () => {
  const b: any = porAssunto(numeros, paragraphs(html));
  assert.deepEqual(b.itens.map((i: any) => i.valor), ['R$ 74,99']);
  assert.equal(b.apos, 2);
  assert.equal(b.porAssunto, true);
});

test("números do mesmo parágrafo ficam juntos; sem posição, vão depois desse parágrafo", () => {
  const h = '<p>Intro.</p><p>O jogo custa R$ 74,99 e vendeu 2 milhões de cópias.</p><p>Outro assunto.</p>';
  const b: any = porAssunto({ component: 'Numeros', itens: [{ valor: 'R$ 74,99', rotulo: 'preço' }, { valor: '2 milhões', rotulo: 'cópias' }] }, paragraphs(h));
  assert.equal(b.itens.length, 2);
  assert.equal(b.apos, 2);
  assert.equal(b.porAssunto, undefined);
});

test('o bloco de 1 número passa na superfície (ida e volta)', () => {
  const source = 'Stardust: Wish of Witch custa R$ 74,99 em pré-venda. Commandos: Origins Deluxe Edition chega em 15 de dezembro.';
  const { surface } = planSurface([numeros], source, 'games', html);
  const b: any = splitContent(withSurface(html, surface)).blocks.find((x: any) => x.component === 'Numeros');
  assert.ok(b, 'tem Numeros');
  assert.deepEqual(b.itens.map((i: any) => i.valor), ['R$ 74,99']);
  assert.equal(b.apos, 2);
});

test('ajuste das matérias gravadas: Numeros misturado vira o do primeiro assunto, abaixo do parágrafo dele', async () => {
  const { ajusta } = await import('../../scripts/numeros-assunto.mjs');
  const { buildSurface } = await import('../../scripts/a2ui.mjs');
  const gravado = withSurface(html, buildSurface([{ ...numeros, apos: 3 }]));
  const novo = ajusta(gravado);
  const [b]: any = splitContent(novo).blocks;
  assert.deepEqual(b.itens.map((i: any) => i.valor), ['R$ 74,99']);
  assert.equal(b.apos, 2);
  assert.equal(ajusta(novo), novo, 'idempotente');
});
