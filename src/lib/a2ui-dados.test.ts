// #198 (visualizações de dados) e #207 (quantitativo e comércio): cálculos, validação contra a fonte, composição
// em Secao/Abas, leitura da superfície e seleção automática pelo motor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks, buildSurface, surfaceBlocks, leaves } from '../../scripts/a2ui.mjs';
import { planBlocks } from '../../scripts/visual-plan.mjs';
import { promocoes } from '../../scripts/chart-plan.mjs';
import { comFallback } from '../../scripts/quant-extract.mjs';
import { selectComponents } from '../../scripts/prompts.mjs';
import { escala, treemap, correlacao, cascata, faixaNum, histograma, niveisCalor, escalaRadar } from '../../scripts/quant-charts.mjs';

const one = (b: any, src: string) => validBlocks([b], src)[0];

test('quant-charts: escala redonda, treemap proporcional, correlação, cascata e faixas', () => {
  assert.deepEqual(escala([0, 37]).marcas, [0, 10, 20, 30, 40]);
  assert.deepEqual(escala([-12, 30]).marcas, [-20, 0, 20, 40]);
  const r = treemap([{ valor: 6 }, { valor: 3 }, { valor: 1 }], 100, 50);
  const area = (i: number) => r.filter((q) => q.i === i).reduce((n, q) => n + q.w * q.h, 0);
  assert.ok(Math.abs(area(0) / 5000 - 0.6) < 0.01 && Math.abs(area(2) / 5000 - 0.1) < 0.01);
  assert.equal(correlacao([1, 2, 3, 4, 5], [2, 4, 6, 8, 10])!.r, 1);
  assert.equal(correlacao([1, 2, 3, 4], [1, 2, 3, 4]), null, 'menos de 5 pontos: sem correlação');
  assert.equal(cascata(450, [-210, -90, -40, 30], 140)!.confere, true);
  assert.equal(cascata(450, [-210, -90], 140), null, 'final citado que não bate = falta passo');
  assert.deepEqual(faixaNum('até 10 horas'), { de: -Infinity, ate: 10 });
  assert.deepEqual(faixaNum('de 10 a 50 horas'), { de: 10, ate: 50 });
  assert.deepEqual(faixaNum('mais de 100'), { de: 100, ate: Infinity });
  assert.deepEqual(faixaNum('5 estrelas'), { de: 5, ate: 5 });
  assert.equal(histograma([{ rotulo: '0 a 20', valor: 5 }, { rotulo: '10 a 30', valor: 5 }, { rotulo: '30 a 40', valor: 1 }]), null, 'faixas sobrepostas');
  assert.equal(histograma([{ rotulo: '1', valor: 60 }, { rotulo: '2', valor: 30 }, { rotulo: '3', valor: 20 }], true), null, '% acima de 100');
  const h = histograma([{ rotulo: '50 a 100', valor: 18 }, { rotulo: 'até 10', valor: 35 }, { rotulo: '10 a 50', valor: 40 }])!;
  assert.deepEqual(h.faixas.map((f: any) => f.rotulo), ['até 10', '10 a 50', '50 a 100'], 'ordem decidida pelo código');
  assert.equal(h.moda, 1);
  assert.deepEqual(niveisCalor([[1, 5], [null, 3]]).niveis, [[0, 4], [null, 2]]);
  assert.deepEqual(escalaRadar([7, 9]), { max: 10, inferida: true });
});

const vendas = 'Em 2023, o PS5 vendeu 21 milhões de unidades e o Switch 15 milhões. Em 2024, o PS5 vendeu 19 milhões e o Switch 12 milhões. Em 2025, o PS5 vendeu 17 milhões e o Switch 9 milhões.';
test('Linhas: ponto inventado vira lacuna; série sem 2/3 dos pontos cai; tendência pelo código', () => {
  const b = one({ component: 'Linhas', unidade: 'milhões', rotulos: ['2023', '2024', '2025'], series: [{ nome: 'PS5', valores: [21, 19, 99] }, { nome: 'Switch', valores: [15, 12, 9] }, { nome: 'Xbox', valores: [7, 5, 4] }] }, vendas);
  assert.deepEqual(b.series.map((s: any) => s.nome), ['PS5', 'Switch']);
  assert.deepEqual(b.series[0].valores, [21, 19, null]);
  assert.equal(b.series[1].tendencia.direcao, 'queda');
  assert.equal(one({ component: 'Linhas', rotulos: ['2023', '2024', '2025'], series: [{ nome: 'PS5', valores: [21, 19, 17] }] }, vendas), undefined, 'linha única só em área');
  assert.equal(one({ component: 'Linhas', forma: 'area', rotulos: ['2023', '2024', '2025'], series: [{ nome: 'PS5', valores: [21, 19, 17] }] }, vendas).forma, 'area');
});

test('Radar: eixo sem prova cai, escala inferida; menos de 3 eixos some', () => {
  const src = 'Hades II recebeu nota 9 em jogabilidade, 8 em história e 10 em arte, enquanto Silksong recebeu nota 10 em jogabilidade, 7 em história e 9 em arte.';
  const b = one({ component: 'Radar', eixos: ['jogabilidade', 'história', 'arte', 'trilha'], series: [{ nome: 'Hades II', valores: [9, 8, 10, 9] }, { nome: 'Silksong', valores: [10, 7, 9, 8] }] }, src);
  assert.deepEqual(b.eixos, ['jogabilidade', 'história', 'arte']);
  assert.equal(b.escala, 10);
  assert.equal(b.escalaInferida, true);
  assert.equal(one({ component: 'Radar', eixos: ['jogabilidade', 'história'], series: [{ nome: 'Hades II', valores: [9, 8] }] }, src), undefined);
});

test('Cascata: sinal decidido pelo código; passo sem verbo ou conta errada derruba', () => {
  const src = 'A receita foi de 450 milhões. Os custos de produção tiraram 210 milhões e a venda de um estúdio somou 30 milhões. O lucro final foi de 270 milhões.';
  const b = one({ component: 'Cascata', inicio: { rotulo: 'receita', valor: 450 }, passos: [{ rotulo: 'custos de produção', valor: 210 }, { rotulo: 'venda de um estúdio', valor: -30 }], fim: { rotulo: 'lucro', valor: 270 } }, src);
  assert.deepEqual(b.passos.map((p: any) => p.valor), [-210, 30]);
  assert.equal(b.fim.citado, true);
  const errado = src.replace('270', '300');
  assert.equal(one({ component: 'Cascata', inicio: { rotulo: 'receita', valor: 450 }, passos: [{ rotulo: 'custos de produção', valor: -210 }, { rotulo: 'venda de um estúdio', valor: 30 }], fim: { rotulo: 'lucro', valor: 300 } }, errado), undefined, 'final citado não bate: falta passo');
  assert.equal(one({ component: 'Cascata', inicio: { rotulo: 'receita', valor: 450 }, passos: [{ rotulo: 'custos de produção', valor: -210 }, { rotulo: 'estúdio Ivory', valor: 30 }] }, src.replace('a venda de um estúdio somou', 'o estúdio Ivory teve')), undefined, 'sem verbo, sem sinal');
});

test('Treemap e CustoDetalhado: total maior que as partes ganha "Outros" calculado; total menor cai', () => {
  const src = 'No total, um jogo de R$ 350 se divide assim: os impostos ficam com R$ 120, a loja digital com R$ 105 e a publicadora com R$ 90.';
  const c = one({ component: 'CustoDetalhado', moeda: 'R$', total: 350, itens: [{ rotulo: 'impostos', valor: 120 }, { rotulo: 'loja digital', valor: 105 }, { rotulo: 'publicadora', valor: 90 }] }, src);
  assert.equal(c.itens.at(-1).valor, 35);
  assert.equal(c.itens.at(-1).calculado, true);
  const t = one({ component: 'Treemap', total: 120, itens: [{ rotulo: 'impostos', valor: 120 }, { rotulo: 'loja digital', valor: 105 }, { rotulo: 'publicadora', valor: 90 }] }, src);
  assert.equal(t.total, undefined, 'total menor que a soma = recortes diferentes: o total cai, as partes ficam');
  assert.equal(t.itens.length, 3, 'sem total não há "Outros" calculado');
  assert.equal(one({ component: 'CustoDetalhado', moeda: 'US$', itens: c.itens }, src), undefined, 'moeda diferente da fonte');
});

test('Dispersao, MapaCalor, Histograma e Fluxos: só números da fonte', () => {
  const gpu = 'A relação entre preço e desempenho: a RTX 5090 custa US$ 1999 e faz 120 fps; a RTX 5080 custa US$ 999 e faz 90 fps; a RX 9070 custa US$ 599 e faz 78 fps; a Arc B580 custa US$ 249 e faz 45 fps; a RTX 5070 custa US$ 549 e faz 70 fps.';
  const d = one({ component: 'Dispersao', x: { rotulo: 'preço', unidade: 'US$' }, y: { rotulo: 'desempenho', unidade: 'fps' }, pontos: [['RTX 5090', 1999, 120], ['RTX 5080', 999, 90], ['RX 9070', 599, 78], ['Arc B580', 249, 45], ['RTX 5070', 549, 70], ['RTX 5060', 299, 60]].map(([rotulo, x, y]) => ({ rotulo, x, y })) }, gpu);
  assert.equal(d.pontos.length, 5);
  assert.equal(d.correlacao.sentido, 'positiva');
  const calor = 'Na Europa, foram 300 mil no sábado e 320 mil no domingo. Na Ásia, foram 410 mil no sábado e 380 mil no domingo.';
  const m = one({ component: 'MapaCalor', linhas: ['Europa', 'Ásia'], colunas: ['sábado', 'domingo'], valores: [[300, 320], [410, 999]] }, calor);
  assert.equal(m, undefined, 'só 3 células com prova (mínimo 4)');
  const m2 = one({ component: 'MapaCalor', linhas: ['Europa', 'Ásia'], colunas: ['sábado', 'domingo'], valores: [[300, 320], [410, 380]] }, calor);
  assert.deepEqual(m2.calor, [[0, 0], [4, 3]]);
  const fl = 'Dos 30 milhões que saíram do Fortnite, 12 milhões foram para o Roblox e 8 milhões para o Minecraft. Do Roblox, 2 milhões voltaram ao Fortnite.';
  assert.equal(one({ component: 'Fluxos', fluxos: [{ de: 'Fortnite', para: 'Roblox', valor: 12 }, { de: 'Fortnite', para: 'Minecraft', valor: 8 }] }, fl).niveis.length, 3);
  assert.equal(one({ component: 'Fluxos', fluxos: [{ de: 'Fortnite', para: 'Roblox', valor: 12 }, { de: 'Roblox', para: 'Fortnite', valor: 2 }] }, fl), undefined, 'ciclo');
});

test('Produto e Download: preço só datado; download só de arquivo citado e seguro', () => {
  const src = 'O Galaxy S26 Ultra chega por R$ 10.999 em 3 de março de 2026, com 16 GB de RAM. O manual está em https://www.samsung.com/manual/s26.pdf (8 MB). Também circula https://exemplo.com/app.apk.';
  const p = one({ component: 'Produto', nome: 'Galaxy S26 Ultra', preco: 10999, moeda: 'R$', data: '3 de março de 2026', especificacoes: ['16 GB de RAM', 'bateria de 6000 mAh'] }, src);
  assert.equal(p.preco, 10999);
  assert.deepEqual(p.especificacoes, ['16 GB de RAM']);
  assert.equal(one({ component: 'Produto', nome: 'Galaxy S26 Ultra', preco: 10999, moeda: 'R$', especificacoes: ['16 GB de RAM'] }, src), undefined, 'sem data o preço cai e 1 spec não basta');
  const dl = one({ component: 'Download', url: 'https://www.samsung.com/manual/s26.pdf', tamanho: '8 MB' }, src);
  assert.equal(dl.tipo, 'PDF');
  assert.equal(dl.host, 'www.samsung.com');
  assert.equal(one({ component: 'Download', url: 'https://exemplo.com/app.apk' }, src), undefined, 'executável/instalador');
  assert.equal(one({ component: 'Download', url: 'https://www.samsung.com/manual/outro.pdf' }, src), undefined, 'URL fora da fonte');
  assert.equal(one({ component: 'Download', url: 'https://user:pw@www.samsung.com/manual/s26.pdf' }, src), undefined, 'credencial na URL');
});

test('composição: gráfico dentro de Secao e de Abas, ida e volta pela superfície', () => {
  const src = vendas + ' No total, foram 93 milhões: o PS5 com 57 milhões, o Switch com 36 milhões.';
  const linhas = { component: 'Linhas', rotulos: ['2023', '2024', '2025'], series: [{ nome: 'PS5', valores: [21, 19, 17] }, { nome: 'Switch', valores: [15, 12, 9] }] };
  const tree = { component: 'Treemap', total: 93, itens: [{ rotulo: 'PS5', valor: 57 }, { rotulo: 'Switch', valor: 36 }, { rotulo: 'Xbox', valor: 1 }] };
  const radar = { component: 'Radar', eixos: ['a', 'b', 'c'], series: [] };
  const s = buildSurface([{ component: 'Abas', titulo: 'Os números', filhos: [linhas, { component: 'Secao', filhos: [{ ...tree, itens: tree.itens.slice(0, 2) }, radar] }, radar] }], src)!;
  const back = surfaceBlocks(s);
  assert.equal(back[0].component, 'Linhas');
  assert.deepEqual(leaves(back).map((b: any) => b.component), ['Linhas'], 'Treemap com 2 partes e Radar vazio caem; Abas com 1 painel vira o painel');
  const ok = surfaceBlocks(buildSurface([{ component: 'Secao', filhos: [linhas, { component: 'Barras', itens: [{ rotulo: 'PS5', valor: 57 }, { rotulo: 'Switch', valor: 36 }], fonte: 'Circana' }] }], src + ' Segundo a Circana, o PS5 teve 57 milhões e o Switch 36 milhões.')!);
  assert.equal(ok[0].component, 'Secao');
  assert.equal(ok[0].filhos[1].fonte, 'Circana', 'nome da fonte dos dados volta na leitura');
});

test('motor: promoções pela forma dos dados e painel "Os números" em Abas', () => {
  const tabela = { component: 'Tabela', colunas: ['Console', '2023', '2024', '2025'], linhas: [['PS5', '21', '19', '17'], ['Switch', '15', '12', '9']] };
  assert.deepEqual(promocoes([tabela], vendas).map((b: any) => b.component), ['Linhas']);
  const faixas = { component: 'Barras', itens: [{ rotulo: 'até 10 horas', valor: 35 }, { rotulo: '10 a 50 horas', valor: 40 }, { rotulo: 'mais de 50 horas', valor: 25 }] };
  assert.deepEqual(promocoes([faixas], '').map((b: any) => b.component), ['Histograma']);
  assert.deepEqual(promocoes([{ component: 'Barras', unidade: 'US$ milhões', itens: [{ rotulo: 'a', valor: 1 }, { rotulo: 'b', valor: 2 }, { rotulo: 'c', valor: 3 }] }], 'Ao todo, US$ 10 milhões.').map((b: any) => b.component), ['Treemap']);
  // Sem a IA mandar Linhas, a Tabela vira Linhas e a Tabela sai por repetir os números.
  const plan = planBlocks(validBlocks(comFallback([tabela], { source: vendas }), vendas), { niche: 'games' });
  assert.deepEqual(leaves(plan).map((b: any) => b.component), ['Linhas']);
  // Três gráficos sem números repetidos viram um painel com abas (ocupa 1 lugar no orçamento).
  const src = `${vendas} No total, foram 93 milhões: o PS5 com 57 milhões, o Switch com 30 milhões e o Xbox com 6 milhões. Na faixa de até 10 horas ficaram 35% dos jogadores; de 10 a 50 horas, 40%; e mais de 50 horas, 25%.`;
  const tree = { component: 'Treemap', total: 93, itens: [{ rotulo: 'PS5', valor: 57 }, { rotulo: 'Switch', valor: 30 }, { rotulo: 'Xbox', valor: 6 }] };
  const hist = { component: 'Histograma', faixas: [{ rotulo: 'até 10 horas', valor: 35 }, { rotulo: '10 a 50 horas', valor: 40 }, { rotulo: 'mais de 50 horas', valor: 25 }] };
  const p2 = planBlocks(validBlocks(comFallback([tabela, tree, hist], { source: src }), src), { niche: 'games' });
  assert.equal(p2[0].component, 'Abas');
  assert.deepEqual(p2[0].filhos.map((f: any) => f.component), ['Linhas', 'Histograma', 'Treemap']);
  assert.equal(p2.length, 1, 'a Tabela sai: os números dela estão no Linhas');
});

test('prompt dinâmico oferece o gráfico quando o texto tem a forma dos dados', () => {
  const t = 'Dos R$ 350, os impostos ficam com R$ 120 e a loja com R$ 105. Quanto mais cara a placa, mais fps: 1999 e 120, 999 e 90, 599 e 78, 249 e 45.';
  const nomes = selectComponents({ niche: 'tech_ai', text: t, mode: 'dinamico' });
  for (const n of ['CustoDetalhado', 'Dispersao']) assert.ok(nomes.includes(n), n);
  assert.ok(!selectComponents({ niche: 'games', text: 'Trailer novo do jogo.', mode: 'dinamico' }).includes('Histograma'));
});
