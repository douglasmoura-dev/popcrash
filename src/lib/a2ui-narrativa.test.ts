import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { validBlocks, buildSurface, surfaceBlocks, surfaceText, splitContent, withSurface } from '../../scripts/a2ui.mjs';
import { planBlocks, NARRATIVA_MIN } from '../../scripts/visual-plan.mjs';
import { carimbarAoVivo, mesclarAoVivo, regravarAoVivo, aoVivoDe, atualizarAoVivo } from '../../scripts/ao-vivo.mjs';
import { instanteUtc, icsEvento, tempoRelativo } from '../../scripts/datas.mjs';
import { selectComponents } from '../../scripts/prompts.mjs';
import { liveBlogLd, articleLd } from './article-seo.ts';

// #206: narrativa editorial e cobertura ao vivo. Fonte fictícia (fixture), sem rede e sem IA.
const src = 'Acompanhe ao vivo o The Game Awards 2026, que acontece nesta quinta-feira em Los Angeles. Às 22h05, a cerimônia começou com Geoff Keighley anunciando a primeira categoria da noite. Às 22h18, a Capcom mostrou o primeiro trailer de Resident Evil 10, previsto para 2027. Às 22h40, Clair Obscur: Expedition 33 venceu o prêmio de melhor direção de arte. Às 23h02, a Nintendo revelou um novo Zelda para o Switch 2 durante a apresentação. O Ray tracing, técnica que simula o caminho da luz para gerar reflexos realistas, apareceu em quase todos os trailers. O DLSS, recurso da Nvidia que usa IA para aumentar a resolução da imagem, foi citado pela Capcom. Nos bastidores, a organização cortou o tempo dos discursos para caber mais anúncios. A premiação teve repercussão negativa entre os fãs, que reclamaram dos discursos interrompidos. O próximo evento da indústria é a Summer Game Fest, em junho de 2027. "Este foi o ano mais disputado da história do prêmio", disse Geoff Keighley durante a abertura da cerimônia, em 11 de dezembro de 2026.';
const aoVivo = { component: 'AoVivo', evento: 'The Game Awards 2026', status: 'encerrado', inicio: '2020-01-01T00:00:00Z', entradas: [
  { hora: '23h02', texto: 'A Nintendo surpreendeu ao revelar um novo Zelda para o Switch 2 na apresentação.', em: '2020-01-01T00:00:00Z' },
  { hora: '22h40', texto: 'Clair Obscur: Expedition 33 venceu em melhor direção de arte.' },
  { hora: '22h30', texto: 'A Sony anunciou God of War 2 para PS6 com estreia em março.' },
  { hora: '23h59', texto: 'Geoff Keighley abriu a cerimônia anunciando a primeira categoria da noite.' },
] };
const glossario = { component: 'Glossario', termos: [
  { termo: 'Ray tracing', definicao: 'Técnica que simula o caminho da luz para criar reflexos realistas.' },
  { termo: 'DLSS', definicao: 'Recurso da Nvidia que usa IA para aumentar a resolução da imagem.' },
  { termo: 'HDR', definicao: 'Tecnologia que amplia o contraste das cores na tela.' },
] };
const perspectivas = { component: 'Perspectivas', angulos: [
  { angulo: 'bastidores', texto: 'A organização reduziu o tempo dos discursos para encaixar mais anúncios.' },
  { angulo: 'repercussao', texto: 'Os fãs reclamaram dos discursos interrompidos, e a premiação teve repercussão negativa.' },
  { angulo: 'opiniao', texto: 'A premiação foi a melhor da década, sem dúvida nenhuma.' },
] };
const citacao = { component: 'Citacao', texto: 'Este foi o ano mais disputado da história do prêmio', autor: 'Geoff Keighley', contexto: 'durante a abertura da cerimônia', data: '11 de dezembro de 2026' };

test('AoVivo: entrada sem apoio na fonte cai, hora só da mesma frase, carimbos e status da IA ignorados na geração', () => {
  const [b] = validBlocks([aoVivo], src);
  assert.equal(b.component, 'AoVivo');
  assert.equal(b.status, 'ao-vivo');
  assert.equal(b.inicio, undefined);
  assert.deepEqual(b.entradas.map((e: any) => e.hora ?? null), ['23h02', '22h40', null]);
  assert.ok(b.entradas.every((e: any) => !e.em));
  assert.doesNotMatch(JSON.stringify(b), /God of War|PS6/);
  assert.equal(validBlocks([aoVivo], src.replace('Acompanhe ao vivo o', 'Foi realizado o')).length, 0, 'sem sinal de cobertura ao vivo na fonte, não há AoVivo');
  assert.equal(validBlocks([aoVivo], `${src} A cobertura foi encerrada.`)[0].status, 'encerrado');
});

test('AoVivo: carimbo do código, releitura igual e mescla sem repetir (mais novas primeiro, encerra no prazo)', () => {
  const agora = new Date('2026-12-11T01:10:00Z');
  const surface = carimbarAoVivo(buildSurface([aoVivo], src), agora)!;
  const content = withSurface('<p>x</p>', surface);
  const gravado = aoVivoDe(content);
  assert.equal(gravado.inicio, agora.toISOString());
  assert.ok(gravado.entradas.every((e: any) => e.em === agora.toISOString()));
  const depois = new Date('2026-12-11T01:20:00Z');
  const novo = { ...gravado, entradas: [{ texto: 'A Nintendo revelou um novo Zelda para o Switch 2 na apresentação de hoje.' }, { texto: 'O DLSS foi citado pela Capcom.' }] };
  const { bloco, novas } = mesclarAoVivo(gravado, novo, depois);
  assert.equal(novas, 1, 'a entrada parecida com uma já gravada não entra de novo');
  assert.equal(bloco.entradas[0].texto, 'O DLSS foi citado pela Capcom.');
  assert.equal(bloco.entradas[0].em, depois.toISOString());
  assert.equal(bloco.atualizado, depois.toISOString());
  assert.equal(mesclarAoVivo(gravado, null, new Date('2026-12-12T02:00:00Z')).bloco.status, 'encerrado', '12 h depois do início, encerra');
  const regravado = regravarAoVivo(content, bloco);
  assert.equal(aoVivoDe(regravado).entradas.length, gravado.entradas.length + 1);
  assert.match(regravado, /<p>x<\/p>$/);
});

test('AoVivo: rodada do worker grava só quando há novidade (sem rede, com dublês)', async () => {
  const content = withSurface('<p>x</p>', carimbarAoVivo(buildSurface([aoVivo], src)!, new Date()));
  const writes: any[] = [];
  const db = { unsafe: async (sql: string, args?: any[]) => (sql.startsWith('select') ? [{ id: 1, slug: 'tga', title: 'TGA', niche: 'games', content, source_url: 'https://exemplo.com/tga' }] : (writes.push(args), args?.[2] === createHash('md5').update(content).digest('hex') ? [{ id: 1 }] : [])) };
  const nova = { component: 'AoVivo', entradas: [{ hora: '22h18', texto: 'A Capcom exibiu o primeiro trailer de Resident Evil 10, previsto para 2027.' }, { texto: 'A Sony anunciou God of War 2 para PS6.' }] };
  const r = await atualizarAoVivo({ db, fetchText: async () => src, propor: async () => [nova], log: () => {} });
  assert.deepEqual(r, { materias: 1, novas: 1 });
  assert.equal(writes.length, 1);
  assert.match(aoVivoDe(writes[0][0]).entradas[0].texto, /Resident Evil 10/);
  const r2 = await atualizarAoVivo({ db, fetchText: async () => src, propor: async () => [], log: () => {} });
  assert.deepEqual(r2, { materias: 1, novas: 0 });
  assert.equal(writes.length, 1, 'sem entrada nova, não regrava');
});

test('Glossario: termo sem explicação na fonte cai (nada de definição inventada)', () => {
  const [b] = validBlocks([glossario], src);
  assert.deepEqual(b.termos.map((t: any) => t.termo), ['Ray tracing', 'DLSS']);
  assert.equal(validBlocks([{ component: 'Glossario', termos: [glossario.termos[2], { termo: 'Zelda', definicao: 'Série de aventura da Nintendo com o herói Link.' }] }], src).length, 0);
});

test('Perspectivas: só ângulos da lista fechada, com texto sustentado pela fonte', () => {
  const [b] = validBlocks([perspectivas], src);
  assert.deepEqual(b.angulos.map((a: any) => a.angulo), ['bastidores', 'repercussao']);
  assert.equal(validBlocks([{ ...perspectivas, angulos: perspectivas.angulos.slice(0, 1) }], src).length, 0);
});

test('Spoiler: aviso por tipo do código, frase inventada cai', () => {
  const fonte = 'No final de The Last of Us Parte 3, Ellie decide abandonar Jackson e parte sozinha para o oeste. A reviravolta revela que Abby sobreviveu ao ataque em Santa Bárbara.';
  const [b] = validBlocks([{ component: 'Spoiler', obra: 'The Last of Us Parte 3', tipo: 'final', texto: 'Ellie abandona Jackson e segue sozinha rumo ao oeste. Joel volta à vida em um sonho.' }], fonte);
  assert.equal(b.tipo, 'final');
  assert.match(b.texto, /Jackson/);
  assert.doesNotMatch(b.texto, /Joel/);
  assert.equal(validBlocks([{ component: 'Spoiler', tipo: 'xss<script>', texto: 'Ellie abandona Jackson e segue sozinha rumo ao oeste.' }], fonte)[0].tipo, 'trama');
});

test('Citacao (popover): ocasião e data só na frase do autor; data ISO do código', () => {
  const [b] = validBlocks([citacao], src);
  assert.equal(b.contexto, 'durante a abertura da cerimônia');
  assert.equal(b.iso, '2026-12-11');
  const [c] = validBlocks([{ ...citacao, contexto: 'em entrevista exclusiva', data: '3 de março de 2025' }], src);
  assert.equal(c.contexto, undefined);
  assert.equal(c.data, undefined);
});

test('Calendario e Cronologia: data ISO calculada pelo código para <time datetime>', () => {
  const fonte = 'Resident Evil 10 chega em 26 de fevereiro de 2027 ao PS5. Zelda chega em 12 de maio de 2027 ao Switch 2.';
  const [cal] = validBlocks([{ component: 'Calendario', itens: [{ nome: 'Resident Evil 10', data: '26 de fevereiro de 2027', onde: ['PS5'] }, { nome: 'Zelda', data: '12 de maio de 2027' }] }], fonte);
  assert.deepEqual(cal.itens.map((i: any) => i.iso), ['2027-02-26', '2027-05-12']);
  const [cro] = validBlocks([{ component: 'Cronologia', modo: 'narrativa', eventos: [{ data: '26 de fevereiro de 2027', texto: 'RE10' }, { data: '12 de maio de 2027', texto: 'Zelda' }] }], fonte);
  assert.equal(cro.modo, undefined, 'narrativa só com 5+ eventos');
  assert.equal(cro.eventos[0].iso, '2027-02-26');
});

const eventos = (n: number) => Array.from({ length: n }, (_, i) => ({ data: `${2015 + i}`, texto: `Capítulo ${i + 1} da franquia` }));
test('Plano: Cronologia longa vira narrativa por rolagem; curta (menos de 5 eventos) ou em matéria curta, não', () => {
  const paras = (n: number) => Array.from({ length: n }, (_, i) => `<p>Parágrafo ${i}</p>`).join('');
  const longa = { component: 'Cronologia', eventos: eventos(NARRATIVA_MIN.eventos) };
  assert.equal(planBlocks([longa], { niche: 'games', content: paras(6) })[0].modo, 'narrativa');
  assert.equal(planBlocks([{ ...longa, modo: 'narrativa' }], { niche: 'games', content: paras(3) })[0].modo, undefined);
  assert.equal(planBlocks([{ component: 'Cronologia', modo: 'narrativa', eventos: eventos(4) }], { niche: 'games', content: paras(6) })[0].modo, undefined);
});

test('Plano: AoVivo vai para o topo (depois do 1º parágrafo) e escolhe os blocos sozinho', () => {
  const v = validBlocks([glossario, perspectivas, citacao, aoVivo], src);
  const content = Array.from({ length: 6 }, (_, i) => `<p>P${i}</p>`).join('');
  const plan = planBlocks(v, { niche: 'games', content });
  assert.equal(plan[0].component, 'AoVivo');
  assert.equal(plan[0].apos, 1);
  // 6 parágrafos = orçamento de 5 blocos (UI First): cabem os 4, AoVivo primeiro e a Citacao (menor valor) por último.
  assert.deepEqual(plan.map((b: any) => b.component), ['AoVivo', 'Perspectivas', 'Glossario', 'Citacao']);
});

test('Gatilhos do prompt dinâmico: oferece AoVivo, Glossario, Perspectivas e Spoiler só quando o texto pede', () => {
  const sel = (text: string) => selectComponents({ niche: 'games', text, mode: 'dinamico' });
  assert.ok(sel(src).includes('AoVivo'));
  assert.ok(sel(src).includes('Glossario'));
  assert.ok(sel(src).includes('Perspectivas'));
  const simples = 'A Capcom confirmou o preço de Resident Evil 10.';
  for (const n of ['AoVivo', 'Glossario', 'Perspectivas', 'Spoiler']) assert.ok(!sel(simples).includes(n), n);
  assert.ok(sel('O final de The Last of Us revela uma reviravolta.').includes('Spoiler'));
});

test('Composição: Glossario e Citacao dentro de Secao e de Abas (rótulo do código); Perspectivas não entra em Abas', () => {
  const s = buildSurface([{ component: 'Abas', titulo: 'Entenda', filhos: [glossario, { component: 'Secao', layout: 'lista', filhos: [citacao, perspectivas] }, perspectivas] }], src)!;
  const [abas] = surfaceBlocks(s);
  assert.equal(abas.component, 'Abas');
  assert.deepEqual(abas.filhos.map((f: any) => f.component), ['Glossario', 'Secao']);
  assert.deepEqual(abas.filhos[1].filhos.map((f: any) => f.component), ['Citacao', 'Perspectivas']);
  assert.deepEqual(splitContent(withSurface('<p>x</p>', s)).blocks, surfaceBlocks(s));
  assert.match(surfaceText(s), /caminho da luz/);
});

test('Agenda: horário só com fuso sem ambiguidade; .ics de dia inteiro ou com hora', () => {
  assert.equal(instanteUtc('2026-12-11', '22h', 'horário de Brasília')!.toISOString(), '2026-12-12T01:00:00.000Z');
  assert.equal(instanteUtc('2026-12-11', '22h', 'ET'), null);
  const dia = icsEvento({ nome: 'Zelda; edição', iso: '2027-05-12', onde: ['Switch 2'] });
  assert.match(dia, /DTSTART;VALUE=DATE:20270512\r\nDTEND;VALUE=DATE:20270513/);
  assert.ok(dia.includes('SUMMARY:Zelda\\; edição'));
  assert.match(icsEvento({ nome: 'TGA', iso: '2026-12-11', horario: '22h', fuso: 'BRT' }), /DTSTART:20261212T010000Z/);
  assert.equal(icsEvento({ nome: 'x', iso: '2027' }), '');
  assert.equal(tempoRelativo('2026-12-11T01:00:00Z', new Date('2026-12-11T01:05:00Z')), 'há 5 min');
});

test('SEO: LiveBlogPosting com liveBlogUpdate carimbado, no mesmo grafo do NewsArticle', () => {
  const post = { slug: 'tga-2026', title: 'The Game Awards 2026 ao vivo', created_at: '2026-12-11T01:00:00Z', content: '' };
  const b = aoVivoDe(withSurface('', carimbarAoVivo(buildSurface([aoVivo], src)!, new Date('2026-12-11T01:10:00Z'))));
  const ld: any = liveBlogLd(post, b);
  assert.equal(ld['@type'], 'LiveBlogPosting');
  assert.equal(ld.coverageStartTime, '2026-12-11T01:10:00.000Z');
  assert.equal(ld.coverageEndTime, undefined);
  assert.equal(ld.liveBlogUpdate.length, b.entradas.length);
  assert.equal(liveBlogLd(post, { component: 'AoVivo', entradas: [{ texto: 'sem carimbo' }] }), null);
  const graph: any[] = (articleLd(post, null, b) as any)['@graph'];
  assert.ok(graph.some((n) => n['@type'] === 'NewsArticle') && graph.some((n) => n['@type'] === 'LiveBlogPosting'));
});
