import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks } from '../../scripts/a2ui.mjs';
import { parseFormula, evalFormula } from '../../scripts/formula.mjs';
import { fromText } from '../../scripts/quant-extract.mjs';

test('#141 fórmula: só + - * / e parênteses sobre ids conhecidos; nada de JS', () => {
  const ast: any = parseFormula('(entrada * pin + saida * pout) / 1000000', ['entrada', 'pin', 'saida', 'pout']);
  assert.equal(evalFormula(ast, { entrada: 2000000, pin: 3, saida: 1000000, pout: 15 }), 21);
  for (const bad of ['alert(1)', 'x; y', 'x ** 2', 'x.constructor', 'this', 'x[0]', '1e309 * x', 'process', '`x`', 'y * 2'])
    assert.equal(parseFormula(bad, ['x']), null, bad);
  assert.equal(evalFormula(parseFormula('x / (x - x)', ['x']) as any, { x: 1 }), null);
  assert.equal(evalFormula(parseFormula('-x + 2', ['x']) as any, { x: 1 }), 1);
});

const api = 'A Anthropic cobra US$ 3 por milhão de tokens de entrada e US$ 15 por milhão de tokens de saída no novo modelo.';
const sim = {
  component: 'Simulador', titulo: 'Quanto custa usar a API',
  constantes: [{ id: 'pin', rotulo: 'tokens de entrada', valor: 3, unidade: 'US$' }, { id: 'pout', rotulo: 'tokens de saída', valor: 15, unidade: 'US$' }],
  entradas: [{ id: 'mi', rotulo: 'Milhões de tokens de entrada por mês', padrao: 10, max: 1000 }, { id: 'mo', rotulo: 'Milhões de tokens de saída por mês', padrao: 2, max: 1000 }],
  formula: 'mi * pin + mo * pout', resultado: { rotulo: 'Custo por mês', unidade: 'US$' }, premissas: ['Sem cache nem desconto em lote.'],
};

test('#141 Simulador de custo de API: constantes citadas, entradas como premissas, ida e volta', () => {
  const [b] = validBlocks([sim], api);
  assert.equal(b.constantes.length, 2);
  assert.equal(b.entradas[0].min, 0);
  assert.ok(b.evidencias.length >= 1);
  const [back] = surfaceBlocks(buildSurface([b], ''));
  assert.deepEqual(back.constantes, b.constantes);
  assert.equal(back.formula, 'mi * pin + mo * pout');
});

test('#141 Simulador: constante inventada, fórmula fora da gramática, constante não usada ou id repetido derrubam', () => {
  assert.equal(validBlocks([{ ...sim, constantes: [sim.constantes[0], { ...sim.constantes[1], valor: 12 }] }], api).length, 0);
  assert.equal(validBlocks([{ ...sim, formula: 'fetch(mi)' }], api).length, 0);
  assert.equal(validBlocks([{ ...sim, formula: 'mi * pin' }], api).length, 0);
  assert.equal(validBlocks([{ ...sim, entradas: [{ ...sim.entradas[0], id: 'pin' }] }], api).length, 0);
  assert.equal(validBlocks([{ ...sim, entradas: [{ ...sim.entradas[0], padrao: 5000 }] }], api).length, 0);
  // Divisão por zero com os valores padrão: sem bloco.
  assert.equal(validBlocks([{ ...sim, formula: 'mi * pin + mo * pout / (mi - mi)' }], api).length, 0);
});

test('#141 fallback: "US$ 3 por milhão de tokens" vira simulador validado, sem IA', () => {
  const sims = fromText({ source: api }).filter((x: any) => x.component === 'Simulador');
  const [b] = validBlocks(sims, api);
  assert.equal(b.constantes[0].valor, 3);
  assert.equal(b.constantes[0].unidade, 'US$');
  const hw = 'A placa consome energia a R$ 0,95 por kWh na conta de luz, segundo a Aneel.';
  assert.equal(validBlocks(fromText({ source: hw }).filter((x: any) => x.component === 'Simulador'), hw)[0].constantes[0].valor, 0.95);
  assert.equal(fromText({ source: 'O jogo custa R$ 349,90.' }).length, 0);
});
