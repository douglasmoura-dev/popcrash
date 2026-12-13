import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, numerosDaMateria } from '../../scripts/a2ui.mjs';
import * as quant from '../../scripts/quant.mjs';

const { textoVariacao } = quant;
const variacao = quant.variacao as (...a: any[]) => any;
const proporcoes = quant.proporcoes as (...a: any[]) => any;
import { fromText } from '../../scripts/quant-extract.mjs';
import { planBlocks } from '../../scripts/visual-plan.mjs';

// Cálculos (100% determinísticos).
test('#137 variação relativa, queda, base zero e pontos percentuais', () => {
  assert.deepEqual(variacao(80, 120, 'milhões'), { tipo: 'relativa', diferenca: 40, percentual: 50, sentido: 'alta' });
  assert.equal(variacao(200, 150, '').percentual, -25);
  assert.equal(textoVariacao(variacao(200, 150, '')), '-25%');
  assert.deepEqual(variacao(0, 30, 'mil'), { tipo: 'absoluta', diferenca: 30, sentido: 'alta' });
  assert.match(textoVariacao(variacao(0, 30, 'mil'), 'mil'), /sem base para percentual/);
  // 12% -> 15% é +3 pontos percentuais, nunca +25%.
  assert.deepEqual(variacao(12, 15, '%'), { tipo: 'pontos', diferenca: 3, sentido: 'alta' });
  assert.equal(textoVariacao(variacao(12, 15, '%'), '%'), '+3 pontos percentuais');
  assert.equal(variacao(12, 150, '%'), null);
  assert.equal(variacao(NaN, 1), null);
});

test('#137 tempo menor é mais rápido; vazão maior também', () => {
  const t = variacao(10, 4, 'segundos');
  assert.equal(t.tipo, 'tempo');
  assert.equal(t.vezes, 2.5);
  assert.equal(textoVariacao(t, 'segundos'), '60% menos tempo (2,5× mais rápido)');
  const v = variacao(80, 120, 'fps');
  assert.equal(v.tipo, 'vazao');
  assert.equal(textoVariacao(v, 'fps'), '+50% (1,5×)');
  assert.equal(variacao(1, 3, '').percentual, 200);
  assert.equal(variacao(3, 1, '').percentual, -66.7);
});

test('#137 distribuição: soma 100, resto calculado, soma acima de 100 rejeitada', () => {
  assert.equal(proporcoes([{ rotulo: 'A', valor: 60 }, { rotulo: 'B', valor: 40 }]).itens.length, 2);
  assert.deepEqual(proporcoes([{ rotulo: 'A', valor: 50 }, { rotulo: 'B', valor: 30 }]).itens[2], { rotulo: 'Não detalhado', valor: 20, calculado: true });
  assert.equal(proporcoes([{ rotulo: 'A', valor: 70 }, { rotulo: 'B', valor: 50 }]), null);
  assert.equal(proporcoes([{ rotulo: 'A', valor: 120 }]), null);
});

// Fixtures por nicho.
const gpu = 'Nos testes da NVIDIA, a RTX 5090 roda Cyberpunk 2077 a 120 fps, enquanto a RTX 4090 fica em 80 fps. O tempo de geração de imagens caiu de 10 segundos para 4 segundos.';
const bilheteria = 'A bilheteria de Duna passou de US$ 80 milhões em 2021 para US$ 120 milhões em 2024, segundo a Comscore.';
const mercado = 'A participação do Linux na Steam subiu de 2% para 3% em um ano, segundo a pesquisa da Valve.';
const vendas = 'Segundo a Circana, 45% das vendas foram no PS5, 30% no Switch e 15% no Xbox.';
const variacaoGpu = { component: 'Variacao', titulo: 'RTX 5090 x RTX 4090', antes: 'RTX 4090', depois: 'RTX 5090', itens: [{ metrica: 'Cyberpunk 2077', antes: 80, depois: 120, unidade: 'fps' }] };

test('#137 Variacao: valores ligados aos rótulos, cálculo pelo código (benchmark GPU)', () => {
  const [b] = validBlocks([variacaoGpu], gpu);
  assert.equal(b.itens[0].calculo.percentual, 50);
  assert.equal(b.itens[0].unidade, 'fps');
  assert.ok(b.evidencias.length);
  // Valores trocados entre os rótulos (a 4090 com 120) não passam.
  const trocado = { ...variacaoGpu, itens: [{ metrica: 'desempenho', antes: 120, depois: 80, unidade: 'fps' }] };
  assert.equal(validBlocks([trocado], gpu).length, 0);
  // Número inventado cai.
  assert.equal(validBlocks([{ ...variacaoGpu, itens: [{ metrica: 'Cyberpunk 2077', antes: 80, depois: 150 }] }], gpu).length, 0);
});

test('#137 Variacao: percentual vira pontos percentuais mesmo sem unidade; ida e volta', () => {
  const [b] = validBlocks([{ component: 'Variacao', antes: 'Antes', depois: 'Depois', itens: [{ metrica: 'participação do Linux na Steam', antes: 2, depois: 3 }] }], mercado);
  assert.equal(b.itens[0].unidade, '%');
  assert.equal(b.itens[0].calculo.tipo, 'pontos');
  const [back] = surfaceBlocks(buildSurface([b], ''));
  assert.deepEqual(back.itens[0].calculo, b.itens[0].calculo);
});

test('#137 Variacao: unidade que a fonte não usa cai; rótulo fora da fonte cai', () => {
  const [b] = validBlocks([{ ...variacaoGpu, itens: [{ metrica: 'Cyberpunk 2077', antes: 80, depois: 120, unidade: 'milhões' }] }], gpu);
  assert.equal(b.itens[0].unidade, undefined);
  assert.equal(validBlocks([{ ...variacaoGpu, antes: 'RTX 3080' }], gpu).length, 0);
  // Unidade % declarada sem % na fonte: não calcula pontos inventados.
  assert.equal(validBlocks([{ ...variacaoGpu, itens: [{ metrica: 'Cyberpunk 2077', antes: 80, depois: 120, unidade: '%' }] }], gpu).length, 0);
});

test('#137 Proporcao: distribuição de vendas com resto calculado; base obrigatória; anel', () => {
  const dist = { component: 'Proporcao', titulo: 'Vendas por console', base: 'vendas', fonte: 'Circana', itens: [{ rotulo: 'PS5', valor: 45 }, { rotulo: 'Switch', valor: 30 }, { rotulo: 'Xbox', valor: 15 }] };
  const [b] = validBlocks([dist], vendas);
  assert.deepEqual(b.itens.at(-1), { rotulo: 'Não detalhado', valor: 10, calculado: true });
  assert.equal(b.fonte, 'Circana');
  assert.equal(validBlocks([{ ...dist, base: '' }], vendas).length, 0);
  // Um item trocado derruba a distribuição inteira (não dá para completar o resto).
  assert.equal(validBlocks([{ ...dist, itens: [{ rotulo: 'PS5', valor: 30 }, { rotulo: 'Switch', valor: 45 }] }], vendas).length, 0);
  const [anel] = validBlocks([{ component: 'Proporcao', itens: [{ rotulo: 'vendas no PS5', valor: 45 }] }], vendas);
  assert.equal(anel.itens.length, 1);
});

test('#137 fallback determinístico: "de A para B" vira Variacao validada, sem IA', () => {
  const cands = fromText({ source: bilheteria });
  assert.equal(cands.length, 1);
  const [b] = validBlocks(cands, bilheteria);
  assert.equal(b.antes, '2021');
  assert.equal(b.depois, '2024');
  assert.equal(b.itens[0].unidade, 'US$ milhões');
  assert.equal(b.itens[0].calculo.percentual, 50);
  const [t] = validBlocks(fromText({ source: gpu }), gpu);
  assert.equal(t.itens[0].calculo.tipo, 'tempo');
  // Unidades diferentes nos dois lados não viram comparação.
  assert.equal(fromText({ source: 'O público passou de 800 mil para 1,2 milhão.' }).length, 0);
  // Sem comparação, nada.
  assert.equal(fromText({ source: 'O jogo sai em 2025 para PS5.' }).length, 0);
});

test('#137 plano: Variacao tira o Numeros redundante; número fora do texto da matéria cai', () => {
  const numeros = { component: 'Numeros', itens: [{ valor: '80 fps', rotulo: 'RTX 4090' }, { valor: '120 fps', rotulo: 'RTX 5090' }] };
  const valid = validBlocks([numeros, variacaoGpu], gpu);
  const plan = planBlocks(valid, { niche: 'tech_ai', content: '<p>A RTX 5090 faz 120 fps.</p><p>A RTX 4090 faz 80 fps.</p>' });
  assert.deepEqual(plan.map((b: any) => b.component), ['Variacao']);
  assert.equal(numerosDaMateria(valid, '<p>A RTX 5090 faz 120 fps.</p>').some((b: any) => b.component === 'Variacao'), false);
});

test('#137 review: métrica estável sai do bloco; 0% não entra; "alunos"/"milhares" não viram unidade', () => {
  const src = 'A RTX 5090 roda Cyberpunk 2077 a 120 fps e a RTX 4090 fica em 80 fps. As duas usam 16 pinos.';
  const [b] = validBlocks([{ component: 'Variacao', antes: 'RTX 4090', depois: 'RTX 5090', itens: [
    { metrica: 'Cyberpunk 2077', antes: 80, depois: 120 }, { metrica: 'pinos', antes: 16, depois: 16 },
  ] }], src);
  assert.deepEqual(b.itens.map((i: any) => i.metrica), ['Cyberpunk 2077']);
  assert.equal(proporcoes([{ rotulo: 'A', valor: 0 }, { rotulo: 'B', valor: 60 }]), null);
  const [c]: any[] = fromText({ source: 'A turma passou de 10 para 20 alunos.' });
  assert.equal(c.itens[0].unidade, undefined);
  assert.equal(fromText({ source: 'O público passou de 3 milhares para 5 mil.' }).every((x: any) => x.itens[0].unidade !== 'mil' || x.itens[0].antes !== 3), true);
});
