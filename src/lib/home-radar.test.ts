import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSurface, withSurface } from '../../scripts/a2ui.mjs';
import { agenda, enqueteRecente, hojeBrasilia, modulosHome, modulosVisiveis, radar, radarAssuntos, resumoDoDia, type RadarPost } from './home-radar.ts';

const NOW = Date.parse('2026-12-15T12:00:00Z');
const h = (n: number) => new Date(NOW - n * 36e5).toISOString();
let seq = 0;
const post = (o: Partial<RadarPost> & { hours?: number; blocks?: object[] }): RadarPost => {
  const id = ++seq;
  const content = o.blocks ? withSurface('<p>texto</p>', buildSurface(o.blocks)) : '<p>texto</p>';
  return { id, title: o.title ?? `Matéria ${id}`, slug: o.slug ?? `materia-${id}`, niche: o.niche ?? 'games', tags: o.tags ?? [], excerpt: o.excerpt ?? `Resumo ${id}`, cover_url: null, created_at: h(o.hours ?? 1), content };
};

test('hojeBrasilia: 02h UTC ainda é o dia anterior em Brasília', () => {
  assert.equal(hojeBrasilia(Date.parse('2026-12-15T02:00:00Z')), '2026-12-14');
  assert.equal(hojeBrasilia(NOW), '2026-12-15');
});

test('agenda: só datas futuras completas, ordenadas, com link para a matéria', () => {
  const p = post({ title: 'Lançamentos de dezembro', blocks: [{ component: 'Calendario', titulo: 'Agenda', itens: [
    { nome: 'Jogo Velho', data: '10/12/2026', iso: '2026-12-10' },
    { nome: 'Jogo B', data: '20 de janeiro de 2027', iso: '2027-01-20', onde: ['PS5'] },
    { nome: 'Jogo A', data: '18/12/2026', iso: '2026-12-18', status: 'adiado' },
    { nome: 'Jogo Sem Dia', data: 'março de 2027' },
  ] }] });
  const a = agenda([p], { now: NOW });
  assert.deepEqual(a.map((i) => i.nome), ['Jogo A', 'Jogo B']);
  assert.equal(a[0].href, `/posts/${p.slug}`);
  assert.equal(a[0].materia, 'Lançamentos de dezembro');
  assert.equal(a[0].status, 'adiado');
  assert.deepEqual(a[1].onde, ['PS5']);
});

test('agenda: FichaJogo/FichaTitulo/Contagem viram item; mesma obra em 2 matérias vale a mais recente', () => {
  const velha = post({ hours: 48, blocks: [{ component: 'FichaJogo', nome: 'GTA 6', lancamento: '26/05/2026', plataformas: ['PS5', 'Xbox Series'] }] });
  const nova = post({ hours: 2, blocks: [{ component: 'FichaJogo', nome: 'GTA 6', lancamento: '19/11/2027', plataformas: ['PS5', 'Xbox Series'] }] });
  const filme = post({ niche: 'filmes', blocks: [{ component: 'FichaTitulo', nome: 'Filme X', tipo: 'filme', estreia: '01/01/2027', onde: 'Cinemas', direcao: 'Fulana' }] });
  const conta = post({ blocks: [{ component: 'Contagem', nome: 'The Game Awards', data: '17/12/2026', iso: '2026-12-17' }] });
  const a = agenda([velha, nova, filme, conta], { now: NOW });
  assert.deepEqual(a.map((i) => [i.nome, i.iso]), [['The Game Awards', '2026-12-17'], ['Filme X', '2027-01-01'], ['GTA 6', '2027-11-19']]);
  assert.equal(a.find((i) => i.nome === 'GTA 6')!.href, `/posts/${nova.slug}`);
  assert.deepEqual(agenda([velha, nova, filme, conta], { now: NOW, niche: 'filmes' }).map((i) => i.nome), ['Filme X']);
});

test('agenda: matéria sem blocos não inventa data', () => {
  assert.deepEqual(agenda([post({ title: 'GTA 6 chega em 19 de novembro de 2027' })], { now: NOW }), []);
});

test('radarAssuntos: conta matérias por assunto na janela, ignora tags genéricas e repetidas', () => {
  const posts = [
    post({ tags: ['GTA 6', 'Rockstar', 'Games'], hours: 3 }),
    post({ tags: ['GTA 6', 'gta 6'], hours: 30 }),
    post({ tags: ['GTA 6', 'Rockstar'], hours: 100 }),
    post({ tags: ['Rockstar'], hours: 24 * 9 }), // fora da janela de 7 dias
    post({ tags: ['Solo'], hours: 2 }),
  ];
  assert.deepEqual(radarAssuntos(posts, { now: NOW }).map((a) => [a.nome, a.materias]), [['GTA 6', 3], ['Rockstar', 2]]);
});

test('radar: some com menos de 2 assuntos; aba por editoria só com 2+ assuntos', () => {
  assert.deepEqual(radar([post({ tags: ['Alfa'] }), post({ tags: ['Alfa'] })], ['games'], { now: NOW }), []);
  const posts = [
    post({ tags: ['Alfa', 'Beta'] }), post({ tags: ['Alfa', 'Beta'] }),
    post({ niche: 'filmes', tags: ['Gama'] }), post({ niche: 'filmes', tags: ['Gama'] }),
  ];
  const r = radar(posts, ['games', 'filmes'], { now: NOW });
  assert.deepEqual(r.map((p) => p.niche), [null, 'games']);
  assert.equal(r[0].assuntos.length, 3);
});

test('resumoDoDia: usa o 1º item do Em resumo, varia editorias e some com menos de 3', () => {
  const a = post({ hours: 1, blocks: [{ component: 'Destaques', titulo: 'Em resumo', itens: ['Ponto principal da matéria A', 'outro'] }] });
  const b = post({ hours: 2 });
  const c = post({ hours: 3, niche: 'filmes' });
  const velho = post({ hours: 30 });
  const r = resumoDoDia([a, b, c, velho], { now: NOW });
  assert.equal(r.length, 3);
  assert.equal(r[0].resumo, 'Ponto principal da matéria A');
  assert.ok(!r.some((i) => i.href.endsWith(velho.slug)));
  assert.deepEqual(resumoDoDia([a, b], { now: NOW }), []);
});

test('enqueteRecente: enquete da matéria mais recente dos 7 dias, inclusive dentro de Secao', () => {
  const antiga = post({ hours: 24 * 8, blocks: [{ component: 'Enquete', pergunta: 'Velha?', opcoes: ['Sim', 'Não'] }] });
  assert.equal(enqueteRecente([antiga], { now: NOW }), null);
  const nova = post({ hours: 5, blocks: [{ component: 'Secao', layout: 'split', filhos: [
    { component: 'Enquete', pergunta: 'Vai jogar GTA 6 no lançamento?', opcoes: ['Sim', 'Não', 'Depois'] },
    { component: 'Destaques', titulo: 'Em resumo', itens: ['um', 'dois'] },
  ] }] });
  const e = enqueteRecente([antiga, nova], { now: NOW })!;
  assert.equal(e.slug, nova.slug);
  assert.equal(e.opcoes.length, 3);
});

test('modulosHome: sem dados, nenhum módulo aparece', () => {
  const m = modulosHome([post({}), post({})], ['games'], { now: NOW });
  assert.deepEqual(modulosVisiveis(m), []);
});

test('agenda: ficha sem data usa o evento de estreia da Cronologia da mesma matéria', () => {
  const p = post({ niche: 'filmes', blocks: [
    { component: 'FichaTitulo', nome: 'Vingadores: Doutor Destino', tipo: 'filme', onde: 'cinema', direcao: 'Anthony e Joe Russo' },
    { component: 'Cronologia', titulo: 'Linha', eventos: [
      { data: '13 de dezembro de 2026', texto: 'Teaser com cena inédita', iso: '2026-12-13' },
      { data: '16 de dezembro de 2026', texto: "Estreia oficial de 'Vingadores: Doutor Destino' nos cinemas do Brasil.", iso: '2026-12-16' },
    ] },
  ] });
  const a = agenda([p], { now: NOW });
  assert.deepEqual(a.map((i) => [i.nome, i.iso, i.onde]), [['Vingadores: Doutor Destino', '2026-12-16', ['cinema']]]);
});
