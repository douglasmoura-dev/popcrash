import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, surfaceText } from '../../scripts/a2ui.mjs';

const gamepass = 'A Microsoft anunciou que o Game Pass Ultimate vai custar R$ 119,90 a partir de outubro. Assinantes do PC Game Pass não terão aumento. Jogadores de Xbox Series S vão receber os lançamentos da Activision no dia do lançamento, exceto Call of Duty, que chega só em 2026.';
const imp = (publico: string, muda: string, limitacao?: string) => ({ publico, muda, ...(limitacao ? { limitacao } : {}) });

test('#138 impacto: público citado na frase, dimensão pelo código, limitação só com frase de restrição', () => {
  const [b] = validBlocks([{ component: 'Destaques', itens: [], impactos: [
    imp('Assinantes do Game Pass Ultimate', 'O Game Pass Ultimate passa a custar R$ 119,90 em outubro'),
    imp('Assinantes do PC Game Pass', 'O PC Game Pass fica sem aumento'),
    imp('Jogadores de Xbox Series S', 'Recebem os lançamentos da Activision no dia do lançamento', 'Call of Duty fica de fora e só chega em 2026'),
  ] }], gamepass);
  assert.equal(b.titulo, 'O que muda');
  assert.deepEqual(b.impactos.map((i: any) => i.dimensao), ['preco', 'preco', 'data']);
  assert.match(b.impactos[2].limitacao, /Call of Duty/);
  assert.ok(b.evidencias.length >= 3);
});

test('#138 impacto inventado ou de público fora da frase cai; repetido do resumo cai', () => {
  const out = validBlocks([{ component: 'Destaques', itens: ['O Game Pass Ultimate passa a custar R$ 119,90 em outubro', 'PC sem aumento'], impactos: [
    imp('Jogadores de PlayStation', 'Recebem os lançamentos da Activision no dia do lançamento'),
    imp('Assinantes do Game Pass Ultimate', 'O Game Pass Ultimate passa a custar R$ 119,90 em outubro'),
    imp('Assinantes do Game Pass Ultimate', 'Vão ganhar acesso ao EA Play de graça'),
  ] }], gamepass);
  assert.equal(out[0].impactos, undefined);
  assert.equal(out[0].itens.length, 2);
  // Só 1 impacto válido e sem resumo: não vira bloco.
  assert.equal(validBlocks([{ component: 'Destaques', impactos: [imp('Assinantes do PC Game Pass', 'O PC Game Pass fica sem aumento')] }], gamepass).length, 0);
});

test('#138 limitação sem palavra de restrição cai; ida e volta e anti-cópia', () => {
  const blocos = [{ component: 'Destaques', itens: ['Preço sobe', 'PC sem aumento'], impactos: [
    imp('Assinantes do PC Game Pass', 'O PC Game Pass fica sem aumento', 'A Microsoft anunciou o Game Pass Ultimate'),
    imp('Jogadores de Xbox Series S', 'Recebem os lançamentos da Activision no dia do lançamento'),
  ] }];
  const [b] = validBlocks(blocos, gamepass);
  assert.equal(b.impactos[0].limitacao, undefined);
  const s = buildSurface(blocos, gamepass);
  const [back] = surfaceBlocks(s);
  assert.deepEqual(back.impactos, b.impactos);
  assert.match(surfaceText(s), /lançamentos da Activision/);
});
