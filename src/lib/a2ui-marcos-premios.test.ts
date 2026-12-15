import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, surfaceBlocks, leaves } from '../../scripts/a2ui.mjs';
import { withLinhaDoTempo, copiasEmDias } from '../../scripts/linha-do-tempo.mjs';
import { withPremios, vencedoresDaPagina } from '../../scripts/premios.mjs';

// Post 308 (Douglas, 15/12, card "Linha do tempo do GTA 6").
const content = '<p>A agência Alinea Analytics estima que GTA 6 já vendeu 60 milhões de cópias em todo o mundo apenas 21 dias após o lançamento em 19 de novembro.</p>'
  + '<p>Para efeito de comparação, GTA 5 precisou de 869 dias para chegar à mesma marca de 60 milhões.</p>'
  + '<p>A Take-Two divulgou 32,5 milhões de cópias em pré-venda e US$ 3,79 bilhões de receita no primeiro dia.</p>';
const numeros = { component: 'Numeros', itens: [{ valor: '32,5 milhões', rotulo: 'cópias em pré-venda' }, { valor: 'US$ 3,79 bilhões', rotulo: 'receita no primeiro dia' }] };
const folhas = (s: unknown) => leaves(surfaceBlocks(s)) as any[];

test('cópias em N dias: só a frase do assunto, com uma quantia e um prazo', () => {
  assert.deepEqual(copiasEmDias(content, 'GTA 6'), { v: 60e6, dias: 21 });
  assert.equal(copiasEmDias(content, 'GTA 7'), null);
});

test('308: cards de pré-venda e receita viram linhas pré-venda -> 1º dia -> 21 dias, dois eixos', () => {
  const out = withLinhaDoTempo(buildSurface([numeros]), { content });
  const g = folhas(out).find((b) => b.component === 'Linhas');
  assert.ok(g, 'gráfico de linhas');
  assert.equal(folhas(out).some((b) => b.component === 'Numeros'), false);
  assert.deepEqual(g.rotulos, ['Pré-venda', '1º dia', '21 dias']);
  assert.equal(g.eixos, 'duplo');
  assert.deepEqual(g.series[0].valores, [32.5e6, null, 60e6]);
  assert.deepEqual(g.series[1].valores, [null, 3.79e9, null]);
  assert.equal(g.series[1].textos[1], 'US$ 3,79 bilhões');
  // Na leitura (revalidação sem fonte) continua igual.
  assert.deepEqual(folhas(buildSurface(surfaceBlocks(out)))[0], g);
});

test('sem a frase de cópias em N dias, os cards ficam', () => {
  const out = withLinhaDoTempo(buildSurface([numeros]), { content: '<p>A Take-Two divulgou que GTA 6 vendeu 32,5 milhões de cópias em pré-venda.</p>' });
  assert.equal(folhas(out).some((b) => b.component === 'Linhas'), false);
});

test('Linhas de marcos vinda da IA (com fonte) cai', () => {
  const ia = { component: 'Linhas', marcos: true, titulo: 'x', rotulos: ['A', 'B'], series: [{ nome: 'Cópias', valores: [1, 2] }] };
  assert.equal(folhas(buildSurface([ia], 'texto A B 1 2 Cópias')).length, 0);
});

// Tabela de vencedores no formato da Wikipedia (célula: categoria + lista; vencedor em negrito).
const cel = (cat: string, venc: string, outro = 'Outro Jogo') => `<td><div><b><a href="/wiki/x">${cat}</a></b></div><ul><li><b><i><a href="/wiki/y">${venc}</a></i></b> – Rockstar ‡<ul><li><i>${outro}</i></li></ul></li></ul></td>`;
const TGA = '<table class="wikitable"><tbody><tr>' + [
  cel('Game of the Year', 'Grand Theft Auto VI'), cel('Best Game Direction', 'Grand Theft Auto VI'), cel('Best Narrative', 'Grand Theft Auto VI'),
  cel('Best Art Direction', 'The Legend of Zelda: Ocarina of Time Remake'), cel('Best Score and Music', 'Grand Theft Auto VI'),
  cel('Best Audio Design', 'Grand Theft Auto VI'), cel('Best Performance', 'Ator Fulano – Grand Theft Auto VI'),
  cel('Best Action/Adventure Game', 'Grand Theft Auto VI'), cel('Best Multiplayer Game', 'Grand Theft Auto VI'), cel('Best Fighting Game', 'Outro'),
].join('</tr><tr>') + '</tr></tbody></table>';

test('vencedores da tabela da Wikipedia com nome da categoria em PT', () => {
  const v = vencedoresDaPagina(TGA, 'en');
  assert.equal(v.length, 10);
  assert.deepEqual(v[0], { categoria: 'Jogo do Ano', vencedor: 'Grand Theft Auto VI – Rockstar' });
  assert.equal(v[3].vencedor.startsWith('The Legend of Zelda'), true);
});

test('308: "oito estatuetas" com 5 citadas -> completa as 3 que faltam e cita a página', async () => {
  const premiacao = { component: 'Premiacao', titulo: 'The Game Awards 2026', evento: 'The Game Awards 2026', destaque: 'GTA 6', total: 8, categorias: [
    { categoria: 'Melhor Direção', indicados: [], vencedor: 'GTA 6' }, { categoria: 'Melhor Narrativa', indicados: [], vencedor: 'GTA 6' },
    { categoria: 'Melhor Trilha Sonora', indicados: [], vencedor: 'GTA 6' }, { categoria: 'Melhor Jogo de Ação e Aventura', indicados: [], vencedor: 'GTA 6' },
    { categoria: 'Melhor Direção de Arte', indicados: ['GTA 6', 'The Legend of Zelda: Ocarina of Time Remake'], vencedor: 'The Legend of Zelda: Ocarina of Time Remake' },
    { categoria: 'Jogo do Ano', indicados: [], vencedor: 'GTA 6' },
  ] };
  const busca = async (t: string, lang?: string) => (t === 'The Game Awards 2026' && lang === 'en' ? { html: TGA, pagina: 'https://en.wikipedia.org/wiki/The_Game_Awards_2026' } : null);
  const out = await withPremios(buildSurface([premiacao]), busca);
  const p = folhas(out)[0];
  const ganhas = p.categorias.filter((k: any) => k.vencedor === 'GTA 6').map((k: any) => k.categoria);
  assert.equal(ganhas.length, 8);
  assert.equal(ganhas[0], 'Jogo do Ano');
  assert.ok(ganhas.includes('Melhor Design de Áudio') && ganhas.includes('Melhor Atuação') && ganhas.includes('Melhor Jogo Multiplayer'));
  assert.equal(p.categorias.at(-1).categoria, 'Melhor Direção de Arte');
  assert.equal(p.total, 8);
  assert.equal(p.referencia.url, 'https://en.wikipedia.org/wiki/The_Game_Awards_2026');
});

test('premiação sem vitórias faltando não busca nada', async () => {
  let chamou = false;
  const p = { component: 'Premiacao', titulo: 'TGA', destaque: 'GTA 6', categorias: [{ categoria: 'Jogo do Ano', indicados: [], vencedor: 'GTA 6' }, { categoria: 'Melhor Narrativa', indicados: [], vencedor: 'GTA 6' }] };
  await withPremios(buildSurface([p]), async () => { chamou = true; return null; });
  assert.equal(chamou, false);
});

// Formato real da página do The Game Awards 2026: 2 categorias por tabela, nomes no cabeçalho (<th>) e as listas
// na linha de baixo, na mesma coluna; vencedor em negrito com ‡.
test('tabela com categoria no cabeçalho: cada lista fica com a categoria da sua coluna', () => {
  const lista = (venc: string) => `<td><ul><li><b><i><a href="/wiki/y">${venc}</a></i> – Rockstar Games</b> ‡</li><li><i>Outro</i> – Estúdio</li></ul></td>`;
  const tab = (a: string, b: string, va: string, vb: string) => `<table class="wikitable"><tbody><tr><th style="width:50%"><a href="/wiki/x">${a}</a></th><th>${b}</th></tr><tr>${lista(va)}${lista(vb)}</tr></tbody></table>`;
  const html = tab('Best Audio Design', 'Best Performance', 'Grand Theft Auto VI', 'Manni L. Perez – Grand Theft Auto VI')
    + tab('Players\' Voice', 'Best Esports Team', 'Grand Theft Auto VI', 'Team Vitality');
  const v = vencedoresDaPagina(html, 'en');
  assert.deepEqual(v.map((x: any) => x.categoria), ['Melhor Design de Áudio', 'Melhor Atuação', 'Voz dos Jogadores']);
  assert.match(v[1].vencedor, /Manni L\. Perez – Grand Theft Auto VI/);
});

// HTML real do parse (15/12): &#160; entre "Auto" e "VI" e <style> dentro do <th> da categoria.
test('nome com &#160; e cabeçalho com <style> da Wikipedia', () => {
  const html = '<table class="wikitable"><tbody><tr><th style="x"><a href="/wiki/a">Game of the Year</a>\n</th><th><style data-mw-deduplicate="T">@media screen{html .x{color:inherit!important}}</style><span class="tmp-color">Best Game Direction</span>\n</th></tr>\n<tr>\n'
    + '<td valign="top">\n<ul><li><b><i><a href="/wiki/G">Grand Theft Auto&#160;VI</a></i> – <a href="/wiki/R">Rockstar Games</a></b>&#160;‡\n<ul><li><i>Outro</i></li></ul></li></ul>\n</td>\n'
    + '<td valign="top">\n<ul><li><b><i><a href="/wiki/G">Grand Theft Auto&#160;VI</a></i> – <a href="/wiki/R">Rockstar Games</a></b>&#160;‡\n<ul><li><i>Outro</i></li></ul></li></ul>\n</td></tr></tbody></table>';
  const v = vencedoresDaPagina(html, 'en');
  assert.deepEqual(v.map((x: any) => x.categoria), ['Jogo do Ano', 'Melhor Direção']);
  assert.equal(v[0].vencedor, 'Grand Theft Auto VI – Rockstar Games');
});
