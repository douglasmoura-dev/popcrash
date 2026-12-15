import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks } from '../../scripts/a2ui.mjs';
import { planBlocks, paragrafoDosNumeros } from '../../scripts/visual-plan.mjs';
import { medidorCandidates, comFallback } from '../../scripts/quant-extract.mjs';
import { promocoes } from '../../scripts/chart-plan.mjs';
import { tempoCandidates } from '../../scripts/ui-first.mjs';

// Texto da matéria 308 (GTA 6), resumido: a comparação de tempo e a nota estão na seção "Números oficiais".
const P = [
  'GTA 6 vendeu 60 milhões de cópias em 21 dias e entrou na lista dos mais vendidos.',
  'A Rockstar comemorou o resultado nas redes.',
  'A publicadora Take-Two divulgou dados oficiais: 32,5 milhões de cópias em pré-venda e US$ 3,79 bilhões de receita no primeiro dia. GTA 5 levou três dias para atingir US$ 1 bilhão em 2013, enquanto Vingadores: Ultimato precisou de cinco dias nas bilheteiras. No Metacritic, o jogo estreou com 99 pontos e está temporariamente em 98.',
  'O jogo venceu o The Game Awards 2026.',
  'A versão de PC ainda não tem data.',
];
const html = P.map((p) => `<p>${p}</p>`).join('');
const texto = P.join(' ');

test('gráfico vai para o parágrafo que cita os números dele, não para o 1º que cita o nome', () => {
  const [barras] = validBlocks(tempoCandidates(texto), texto) as any[];
  assert.equal(barras.component, 'Barras');
  assert.equal(paragrafoDosNumeros(barras, P.map((p) => p.toLowerCase())), 2);
  const plano = planBlocks([barras], { niche: 'games', content: html }) as any[];
  assert.equal(plano[0].apos, 3);
});

test('medidor: nota atual e de estreia do Metacritic, escala do agregador', () => {
  const cand = medidorCandidates(texto);
  const [m] = validBlocks(cand, texto) as any[];
  assert.equal(m.component, 'Medidor');
  assert.deepEqual(m.itens[0], { fonte: 'Metacritic', nota: 98, escala: 100, pct: 98, estreia: 99 });
});

test('medidor recusa nota fora da escala ou que não está na frase do agregador', () => {
  const fonte = 'No IMDb, o filme tem 85 pontos. A bilheteria chegou a 7.';
  assert.equal(validBlocks([{ component: 'Medidor', itens: [{ fonte: 'IMDb', nota: 85 }] }], fonte).length, 0);
  assert.equal(validBlocks([{ component: 'Medidor', itens: [{ fonte: 'IMDb', nota: 7 }] }], fonte).length, 0);
});

test('Take-Two: gráfico de tempo, números e medidor ficam no mesmo parágrafo (composição), nada cai por orçamento', () => {
  const ia = [{ component: 'Numeros', itens: [{ valor: '32,5 milhões', rotulo: 'cópias em pré-venda' }, { valor: 'US$ 3,79 bilhões', rotulo: 'receita no primeiro dia' }] }];
  const blocos = validBlocks(comFallback(ia, { html, source: texto }), texto) as any[];
  const plano = planBlocks(blocos, { niche: 'games', content: html }) as any[];
  const folhas = plano.flatMap((b) => (b.filhos ? b.filhos : [b]));
  for (const c of ['Barras', 'Numeros', 'Medidor']) assert.ok(folhas.some((b) => b.component === c), c);
  const doParagrafo = plano.filter((b) => b.apos === 3).flatMap((b) => (b.filhos ? b.filhos : [b])).map((b) => b.component);
  for (const c of ['Barras', 'Numeros', 'Medidor']) assert.ok(doParagrafo.includes(c), `${c}: ${JSON.stringify(plano.map((b) => [b.component, b.apos]))}`);
});

test('barras empilhadas: tabela com coluna Total que confere vira empilhada; total calculado pelo código', () => {
  const fonte = 'Jogo A vendeu 10 milhões no PS5 e 5 milhões no Xbox, 15 milhões no total. Jogo B vendeu 8 milhões no PS5 e 4 milhões no Xbox, 12 milhões no total.';
  const tabela = { component: 'Tabela', titulo: 'Vendas por plataforma', unidade: 'milhões', colunas: ['Jogo', 'PS5', 'Xbox', 'Total'], linhas: [['Jogo A', '10', '5', '15'], ['Jogo B', '8', '4', '12']] };
  const [e] = promocoes([tabela], fonte) as any[];
  assert.equal(e.component, 'BarrasEmpilhadas');
  assert.deepEqual(e.partes, ['PS5', 'Xbox']);
  assert.equal(e.unidade, 'milhões');
  assert.deepEqual(e.itens.map((i: any) => i.rotulo), ['Jogo A', 'Jogo B']);
  const [v] = validBlocks([e], fonte) as any[];
  assert.deepEqual(v.itens.map((i: any) => i.total), [15, 12]);
});

test('barras empilhadas recusam item com parte faltando (sem completar)', () => {
  const fonte = 'Jogo A vendeu 10 milhões no PS5 e 5 milhões no Xbox. Jogo B vendeu 8 milhões no PS5.';
  const b = { component: 'BarrasEmpilhadas', partes: ['PS5', 'Xbox'], itens: [{ rotulo: 'Jogo A', valores: [10, 5] }, { rotulo: 'Jogo B', valores: [8, 9] }] };
  assert.equal(validBlocks([b], fonte).length, 0);
});

test('sparkline: cartão ganha a série do mesmo número; valor fora da fonte tira a série', () => {
  const fonte = 'O jogo vendeu 20 milhões na 1ª semana, 40 milhões na 2ª semana e 60 milhões na 3ª semana. Custou US$ 2 bilhões.';
  const ia = [
    { component: 'Numeros', itens: [{ valor: '60 milhões', rotulo: 'cópias' }, { valor: 'US$ 2 bilhões', rotulo: 'custo' }] },
    { component: 'Serie', titulo: 'Vendas', pontos: [{ rotulo: '1ª semana', valor: 20 }, { rotulo: '2ª semana', valor: 40 }, { rotulo: '3ª semana', valor: 60 }] },
  ];
  const [n] = validBlocks(comFallback(ia, { source: fonte }).filter((b: any) => b.component === 'Numeros'), fonte) as any[];
  assert.deepEqual(n.itens[0].serie, [20, 40, 60]);
  const [x] = validBlocks([{ component: 'Numeros', itens: [{ valor: '60 milhões', rotulo: 'cópias', serie: [10, 40, 60] }, { valor: 'US$ 2 bilhões', rotulo: 'custo' }] }], fonte) as any[];
  assert.equal(x.itens[0].serie, undefined);
});

test('sparkline: dois cartões, cada um com a série do seu número', () => {
  const fonte = 'Vendeu 20 milhões, depois 40 milhões e chegou a 60 milhões. A receita foi de 1 bilhão, 2 bilhões e 3 bilhões.';
  const ia = [
    { component: 'Numeros', itens: [{ valor: '60 milhões', rotulo: 'cópias' }, { valor: '3 bilhões', rotulo: 'receita' }] },
    { component: 'Serie', titulo: 'Vendas', pontos: [{ rotulo: 'mês 1', valor: 20 }, { rotulo: 'mês 2', valor: 40 }, { rotulo: 'mês 3', valor: 60 }] },
    { component: 'Serie', titulo: 'Receita', pontos: [{ rotulo: 'mês 1', valor: 1 }, { rotulo: 'mês 2', valor: 2 }, { rotulo: 'mês 3', valor: 3 }] },
  ];
  const [n] = validBlocks(comFallback(ia, { source: fonte }).filter((b: any) => b.component === 'Numeros'), fonte) as any[];
  assert.deepEqual(n.itens.map((i: any) => i.serie), [[20, 40, 60], [1, 2, 3]]);
});

test('meio lugar: números e medidor cabem junto de 5 blocos de um lugar', () => {
  const html = Array.from({ length: 8 }, (_, i) => `<p>Parágrafo ${i + 1} com texto.</p>`).join('');
  const um = ['Barras', 'Ranking', 'FichaJogo', 'Premiacao', 'Cronologia'].map((c) => ({ component: c }));
  // Só o orçamento (5 lugares): 4 blocos de 1 lugar + 2 de meio lugar = 5 (contando 1 cada, seriam 6 e um sairia).
  const plano = planBlocks([...um.slice(0, 4), { component: 'Numeros', itens: [{ valor: '1', rotulo: 'a' }, { valor: '2', rotulo: 'b' }] }, { component: 'Medidor', itens: [{ fonte: 'Metacritic', nota: 90, escala: 100, pct: 90 }] }] as any, { niche: 'games', content: html }) as any[];
  const folhas = plano.flatMap((b) => (b.filhos ? b.filhos : [b])).map((b) => b.component);
  assert.ok(folhas.includes('Numeros') && folhas.includes('Medidor'), JSON.stringify(folhas));
});

test('medidor: a nota tem que estar na MESMA frase do agregador (âncora pelo nome)', () => {
  const fonte = 'No Metacritic, o jogo tem 90 pontos. Na loja, a avaliação dos jogadores é 85.';
  const ok = validBlocks([{ component: 'Medidor', itens: [{ fonte: 'Metacritic', nota: 90 }] }], fonte) as any[];
  assert.equal(ok[0].itens[0].nota, 90);
  assert.equal(validBlocks([{ component: 'Medidor', itens: [{ fonte: 'Metacritic', nota: 85 }] }], fonte).length, 0);
  // Estreia fora da frase do agregador não entra (a nota atual fica).
  const [m] = validBlocks([{ component: 'Medidor', itens: [{ fonte: 'Metacritic', nota: 90, estreia: 85 }] }], fonte) as any[];
  assert.equal(m.itens[0].estreia, undefined);
});

test('medidor só tira a Variacao de 1 métrica (a nota); Variacao com mais métricas fica', () => {
  const html = '<p>No Metacritic, o jogo estreou com 99 pontos e está em 98.</p><p>As vendas foram de 10 para 20 milhões.</p>';
  const med = { component: 'Medidor', itens: [{ fonte: 'Metacritic', nota: 98, escala: 100, pct: 98, estreia: 99 }] };
  const so = { component: 'Variacao', antes: 'estreia', depois: 'hoje', itens: [{ metrica: 'nota', antes: 99, depois: 98, calculo: { sentido: 'queda' } }] };
  const duas = { ...so, itens: [...so.itens, { metrica: 'vendas', antes: 10, depois: 20, calculo: { sentido: 'alta' } }] };
  const tem = (blocos: any[]) => (planBlocks(blocos, { niche: 'games', content: html }) as any[]).flatMap((b) => (b.filhos ? b.filhos : [b])).map((b) => b.component);
  assert.ok(!tem([med, so]).includes('Variacao'));
  assert.ok(tem([med, duas]).includes('Variacao'));
});

test('post 308: medidor da IA ganha a estreia do texto, fica no parágrafo da nota e o 98 sai dos cartões', () => {
  const ia = [
    { component: 'Medidor', titulo: 'Nota no Metacritic', itens: [{ fonte: 'Metacritic', nota: 98 }] },
    { component: 'Numeros', itens: [{ valor: '32,5 milhões', rotulo: 'cópias em pré-venda' }, { valor: 'US$ 3,79 bilhões', rotulo: 'receita no 1º dia' }, { valor: '98', rotulo: 'nota atual no Metacritic' }] },
  ];
  const blocos = validBlocks(comFallback(ia, { html, source: texto }), texto) as any[];
  const plano = planBlocks(blocos, { niche: 'games', content: html }) as any[];
  const folhas = plano.flatMap((b) => (b.filhos ? b.filhos.map((f: any) => ({ ...f, apos: b.apos })) : [b]));
  const med = folhas.find((b) => b.component === 'Medidor');
  assert.equal(med.itens[0].estreia, 99);
  assert.equal(med.apos, 3);
  const num = folhas.find((b) => b.component === 'Numeros');
  assert.deepEqual(num.itens.map((i: any) => i.valor), ['32,5 milhões', 'US$ 3,79 bilhões']);
});

test('post 308: Premiacao (troféus por categoria) vem antes da ficha quando o orçamento aperta', () => {
  const paras = Array.from({ length: 4 }, (_, i) => `<p>Parágrafo ${i + 1} da matéria com algum texto.</p>`).join('');
  const blocos = [
    { component: 'FichaJogo', titulo: 'GTA 6', campos: [{ rotulo: 'Estúdio', valor: 'Rockstar' }] },
    { component: 'Premiacao', titulo: 'The Game Awards 2026', categorias: [{ categoria: 'Jogo do Ano', indicados: ['GTA 6'], vencedor: 'GTA 6' }, { categoria: 'Melhor Narrativa', indicados: ['GTA 6'], vencedor: 'GTA 6' }] },
    { component: 'Ranking', titulo: 'Top 3', itens: [{ nome: 'A', valor: '3' }, { nome: 'B', valor: '2' }, { nome: 'C', valor: '1' }] },
    { component: 'Barras', titulo: 'Tempo', unidade: 'dias', itens: [{ rotulo: 'X', valor: 1 }, { rotulo: 'Y', valor: 3 }] },
  ];
  const nomes = planBlocks(blocos, { niche: 'games', content: paras }).flatMap((b: any) => (b.filhos ? b.filhos.map((f: any) => f.component) : [b.component]));
  assert.ok(nomes.includes('Premiacao'), nomes.join(','));
});
