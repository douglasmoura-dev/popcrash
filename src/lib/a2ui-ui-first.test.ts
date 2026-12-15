import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validBlocks } from '../../scripts/a2ui.mjs';
import { premiacaoCandidates, tempoCandidates, numerosCandidates, rankingComAssunto, mesclaPremiacao } from '../../scripts/ui-first.mjs';
import { valorRanking } from './ranking-valor.ts';

const texto = 'GTA 6 atinge 60 milhões de cópias em 21 dias. Para efeito de comparação, GTA 5 precisou de 869 dias para chegar à mesma marca de 60 milhões. '
  + 'Na quinta-feira (11), GTA 6 levou o prêmio de Jogo do Ano no The Game Awards 2026 e fechou a noite com oito estatuetas, incluindo Melhor Direção, Melhor Narrativa, Melhor Trilha Sonora e Melhor Jogo de Ação e Aventura. '
  + 'A única categoria que não venceu foi Melhor Direção de Arte, que ficou com The Legend of Zelda: Ocarina of Time Remake.';

test('prêmios por categoria saem do texto, com o troféu do destaque e a categoria perdida', () => {
  const [p] = validBlocks(premiacaoCandidates(texto), texto) as any[];
  assert.equal(p.component, 'Premiacao');
  assert.equal(p.destaque, 'GTA 6');
  assert.deepEqual(p.categorias.map((k: any) => k.categoria), ['Jogo do Ano', 'Melhor Direção', 'Melhor Narrativa', 'Melhor Trilha Sonora', 'Melhor Jogo de Ação e Aventura', 'Melhor Direção de Arte']);
  assert.equal(p.categorias.at(-1).vencedor, 'The Legend of Zelda: Ocarina of Time Remake');
});

test('tempo até o mesmo marco para 2 títulos vira gráfico de barras', () => {
  const [b] = validBlocks(tempoCandidates(texto), texto) as any[];
  assert.equal(b.component, 'Barras');
  assert.equal(b.unidade, 'dias');
  assert.deepEqual(b.itens, [{ rotulo: 'GTA 6', valor: 21 }, { rotulo: 'GTA 5', valor: 869 }]);
});

test('ranking: título não promete mais itens do que tem e diz a unidade', () => {
  const fonte = 'Minecraft 300 milhões, GTA 5 210 milhões, Tetris 100 milhões';
  const [r] = validBlocks([{ component: 'Ranking', titulo: 'Jogos mais vendidos da história (top 12)', itens: [{ nome: 'Minecraft', valor: '300 milhões' }, { nome: 'GTA 5', valor: '210 milhões' }, { nome: 'Tetris', valor: '100 milhões' }] }], fonte) as any[];
  assert.equal(r.titulo, 'Jogos mais vendidos da história (top 3)');
  assert.equal(r.unidade, 'cópias vendidas');
  assert.equal(valorRanking('82,9 milhões'), 82_900_000);
});

test('citação em inglês só entra traduzida, com o original', () => {
  const fonte = 'Segundo a Alinea Analytics, "The pace of sales is remarkable, and a powerful testament to how much demand there is at the very top of the market."';
  const original = 'The pace of sales is remarkable, and a powerful testament to how much demand there is at the very top of the market.';
  assert.equal(validBlocks([{ component: 'Citacao', texto: original, autor: 'Alinea Analytics' }], fonte).length, 0);
  const [c] = validBlocks([{ component: 'Citacao', texto: 'O ritmo de vendas é notável e mostra quanta demanda existe no topo do mercado.', original, autor: 'Alinea Analytics' }], fonte) as any[];
  assert.equal(c.original, original);
});

test('o assunto da matéria entra no ranking na posição do valor, marcado como destaque', () => {
  const ranking = { component: 'Ranking', titulo: 'Mais vendidos (top 3)', itens: [{ nome: 'Tetris', valor: '520 milhões' }, { nome: 'GTA 5', valor: '235 milhões' }, { nome: 'Skyrim', valor: '65 milhões' }] };
  const [r] = rankingComAssunto([ranking], texto) as any[];
  assert.deepEqual(r.itens.map((i: any) => i.nome), ['Tetris', 'GTA 5', 'Skyrim', 'GTA 6']);
  assert.equal(r.destaque, 'GTA 6');
  const fonte = 'Tetris vendeu 520 milhões. GTA 5 tem 235 milhões. Skyrim tem 65 milhões. GTA 6 atinge 60 milhões de cópias.';
  const [v] = validBlocks([r], fonte) as any[];
  assert.equal(v.destaque, 'GTA 6');
  // Abaixo do último: fica no fim, fora do top (o título não conta ele).
  assert.equal(v.foraDoTop, true);
  assert.equal(v.titulo, 'Mais vendidos (top 3)');
  // Sem valor comparável, o ranking fica como veio.
  const sem = { ...ranking, itens: ranking.itens.map((i) => ({ nome: i.nome })) };
  assert.equal(rankingComAssunto([sem], texto)[0], sem);
});

test('Premiacao da IA e do motor viram um bloco só, com todas as categorias', () => {
  const ia = { component: 'Premiacao', titulo: 'The Game Awards 2026', apos: 4, categorias: [{ categoria: 'Melhor Direção de Arte', indicados: ['GTA 6'], vencedor: 'Zelda' }] };
  const motor = premiacaoCandidates(texto)[0];
  const out = mesclaPremiacao([ia, { component: 'Destaques' }, motor]) as any[];
  assert.equal(out.filter((b) => b.component === 'Premiacao').length, 1);
  assert.equal(out[0].apos, 4);
  assert.ok(out[0].categorias.length >= 6);
  assert.ok(out[0].categorias.some((k: any) => k.categoria === 'Melhor Narrativa' && k.vencedor === 'GTA 6'));
});

test('2+ quantidades na mesma frase viram cards de números', () => {
  const t = 'A Take-Two divulgou dados oficiais: 32,5 milhões de cópias em pré-venda antes do lançamento e US$ 3,79 bilhões de receita no primeiro dia, recorde da indústria. GTA 5 levou três dias.';
  const [n] = validBlocks(numerosCandidates(t), t) as any[];
  assert.deepEqual(n.itens, [{ valor: '32,5 milhões', rotulo: 'cópias em pré-venda' }, { valor: 'US$ 3,79 bilhões', rotulo: 'receita no primeiro dia' }]);
  assert.deepEqual(numerosCandidates('GTA 6 vendeu 60 milhões de cópias.'), []);
});

test('prêmios em lista na frase seguinte à do vencedor contam para ele; a categoria dada a outro, não', () => {
  const fonte = 'GTA 6 foi o grande vencedor do The Game Awards 2026 e levou oito prêmios. Entre eles estão Jogo do Ano, Melhor Direção, Melhor Narrativa e Melhor Trilha Sonora. '
    + 'Melhor Direção de Arte ficou com The Legend of Zelda: Ocarina of Time Remake.';
  const [p] = validBlocks(premiacaoCandidates(texto), fonte) as any[];
  const de = (c: string) => p.categorias.find((k: any) => k.categoria === c)?.vencedor;
  assert.equal(de('Melhor Narrativa'), 'GTA 6');
  assert.equal(de('Melhor Direção'), 'GTA 6');
  assert.equal(de('Melhor Direção de Arte'), 'The Legend of Zelda: Ocarina of Time Remake');
});

test('o sujeito depois de "estima que" e de "já" entra no ranking', () => {
  const t = 'A agência Alinea Analytics estima que GTA 6 já vendeu 60 milhões de cópias em todo o mundo.';
  const ranking = { component: 'Ranking', titulo: 'Top 3', itens: [{ nome: 'Tetris', valor: '520 milhões' }, { nome: 'Skyrim', valor: '65 milhões' }, { nome: 'Mario', valor: '58 milhões' }] };
  const [r] = rankingComAssunto([ranking], t) as any[];
  assert.deepEqual(r.itens.map((i: any) => i.nome), ['Tetris', 'Skyrim', 'GTA 6', 'Mario']);
});

test('lista de prêmios com o vencedor citado de outro jeito, até 3 frases depois', () => {
  const fonte = 'GTA 6 venceu o prêmio de Jogo do Ano no The Game Awards 2026. A cerimônia aconteceu em Los Angeles. '
    + 'Além do GOTY, a produção da Rockstar venceu em categorias como Melhor Direção, Melhor Narrativa, Melhor Trilha Sonora e Melhor Jogo de Ação e Aventura. '
    + 'A única categoria em que não levou o troféu foi Melhor Direção de Arte, vencida por The Legend of Zelda: Ocarina of Time Remake.';
  const [p] = validBlocks(premiacaoCandidates(texto), fonte) as any[];
  const de = (c: string) => p.categorias.find((k: any) => k.categoria === c)?.vencedor;
  assert.equal(de('Melhor Narrativa'), 'GTA 6');
  assert.equal(de('Melhor Jogo de Ação e Aventura'), 'GTA 6');
  assert.equal(de('Melhor Direção de Arte'), 'The Legend of Zelda: Ocarina of Time Remake');
});

test('tempo até marco em dinheiro: por extenso, duas orações e o assunto no primeiro dia', () => {
  const fonte = 'GTA 6 atinge 60 milhões de cópias em 21 dias. A Take-Two diz que GTA 6 fez US$ 3,79 bilhões de receita no primeiro dia. '
    + 'GTA 5 levou três dias para atingir US$ 1 bilhão em 2013, enquanto Vingadores: Ultimato precisou de cinco dias nas bilheterias.';
  const [b] = validBlocks(tempoCandidates(fonte), fonte) as any[];
  assert.equal(b.component, 'Barras');
  assert.equal(b.titulo, 'Quanto tempo até US$ 1 bilhão');
  assert.deepEqual(b.itens.map((i: any) => [i.rotulo, i.valor]), [['GTA 6', 1], ['GTA 5', 3], ['Vingadores: Ultimato', 5]]);
});

test('tempo: marcos diferentes não se misturam no mesmo gráfico', () => {
  const t = 'GTA 6 atinge 60 milhões de cópias em 21 dias. GTA 5 levou três dias para atingir US$ 1 bilhão.';
  assert.deepEqual(tempoCandidates(t), []);
});

test('premiação: total da fonte ("oito estatuetas") fica no bloco para o placar dizer quantas faltam', () => {
  const [p] = validBlocks(premiacaoCandidates(texto), texto) as any[];
  assert.equal(p.total, 8);
  const [semTotal] = validBlocks([{ ...p, total: 12 }], texto) as any[];
  assert.equal(semTotal.total, undefined);
});

test('post 308: ranking em milhões implícitos não põe o assunto em 1º (60 milhões vs 520)', () => {
  const ranking = { component: 'Ranking', titulo: 'Jogos mais vendidos da história (top 3)', unidade: 'milhões de cópias', itens: [{ nome: 'Tetris', valor: '520' }, { nome: 'Minecraft', valor: '425' }, { nome: 'Skyrim', valor: '65' }] };
  const [r] = rankingComAssunto([ranking], texto) as any[];
  assert.deepEqual(r.itens.map((i: any) => i.nome), ['Tetris', 'Minecraft', 'Skyrim', 'GTA 6']);
  assert.equal(r.itens[3].valor, '60');
  assert.equal(r.foraDoTop, true);
  const meio = { ...ranking, itens: [{ nome: 'Tetris', valor: '520' }, { nome: 'Skyrim', valor: '65' }, { nome: 'Mario', valor: '58' }] };
  const [m] = rankingComAssunto([meio], texto) as any[];
  assert.deepEqual(m.itens.map((i: any) => i.nome), ['Tetris', 'Skyrim', 'GTA 6', 'Mario']);
  assert.equal(m.foraDoTop, undefined);
  // Escala que não dá para conferir (título sem "milhões"): o assunto não entra.
  const semEscala = { ...ranking, titulo: 'Mais vendidos', unidade: 'cópias' };
  assert.equal(rankingComAssunto([semEscala], texto)[0], semEscala);
});
