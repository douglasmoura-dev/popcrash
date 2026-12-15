import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withSurface, CATALOG_ID } from '../../scripts/a2ui.mjs';
import { interpretar, responder, tsQueries } from './busca-inteligente.ts';

const surface = (components: Record<string, unknown>[]) => ({
  version: '1.0',
  createSurface: { surfaceId: 'materia', catalogId: CATALOG_ID, components: [{ id: 'root', component: 'Column', children: components.map((_, i) => `b${i}`) }, ...components.map((c, i) => ({ id: `b${i}`, ...c }))] },
});
const post = (id: number, title: string, texto: string, blocks: Record<string, unknown>[] = [], created_at = '2026-12-01', niche = 'games') =>
  ({ id, title, slug: `post-${id}`, excerpt: '', created_at, niche, content: withSurface(`<p>${texto}</p>`, blocks.length ? surface(blocks) : null) });

test('interpretar: intenção, ano e entidades', () => {
  assert.deepEqual(interpretar('Quais filmes da Marvel estreiam em 2027?'), { intencao: 'estreias', termos: ['filmes', 'marvel', 'estreiam'], entidades: ['marvel'], ano: '2027' });
  assert.equal(interpretar('Compare os últimos jogos de Resident Evil').intencao, 'comparar');
  assert.deepEqual(interpretar('Compare os últimos jogos de Resident Evil').entidades, ['resident', 'evil']);
  assert.equal(interpretar('Quais jogos gratuitos estão disponíveis?').intencao, 'gratis');
  assert.deepEqual(interpretar('O que preciso assistir antes de Vingadores: Doomsday?'), { intencao: 'maratona', termos: ['assistir', 'vingadores', 'doomsday'], entidades: ['vingadores', 'doomsday'] });
  assert.equal(interpretar('gta 6').intencao, 'lista');
});

test('tsQueries só tem lexemas seguros', () => {
  const t = tsQueries(interpretar("marvel' | x & !(drop) 2027"));
  assert.ok(t && !/['!()]/.test(t.e.replace(/:\*/g, '')));
  assert.equal(tsQueries(interpretar('o que é')), null);
});

test('estreias: calendário só com datas das matérias do assunto e do ano', () => {
  const posts = [
    post(1, 'Marvel divulga calendário', 'A Marvel confirmou as datas.', [{ component: 'Calendario', titulo: 'Estreias', itens: [{ nome: 'Vingadores: Doomsday', data: '18 de dezembro de 2026', iso: '2026-12-18' }, { nome: 'Vingadores: Guerras Secretas', data: '17 de dezembro de 2027', iso: '2027-12-17' }] }]),
    post(2, 'DC anuncia filme', 'Superman 2 chega em 2027.', [{ component: 'FichaTitulo', nome: 'Superman 2', tipo: 'filme', estreia: '2027' }]),
  ];
  const r = responder(interpretar('Quais filmes da Marvel estreiam em 2027?'), posts);
  assert.equal(r?.block.component, 'Calendario');
  assert.deepEqual((r?.block.itens as { nome: string }[]).map((i) => i.nome), ['Vingadores: Guerras Secretas']);
  assert.deepEqual(r?.fontes, [{ slug: 'post-1', title: 'Marvel divulga calendário' }]);
});

test('comparar: tabela com as fichas dos jogos, mais novo primeiro, sem inventar célula', () => {
  const posts = [
    post(1, 'Resident Evil Requiem', 'Resident Evil Requiem sai em 2026.', [{ component: 'FichaJogo', nome: 'Resident Evil Requiem', plataformas: ['PS5', 'PC'], lancamento: '27 de fevereiro de 2026', desenvolvedora: 'Capcom' }]),
    post(2, 'Resident Evil 4 Remake vende', 'Resident Evil 4 de 2023.', [{ component: 'FichaJogo', nome: 'Resident Evil 4', plataformas: ['PS5'], lancamento: '2023', genero: 'Terror' }]),
  ];
  const r = responder(interpretar('Compare os últimos jogos de Resident Evil'), posts);
  assert.equal(r?.block.component, 'Tabela');
  assert.deepEqual(r?.block.linhas, [['Resident Evil Requiem', '27 de fevereiro de 2026', 'PS5, PC', 'Capcom'], ['Resident Evil 4', '2023', 'PS5', '—']]);
  assert.equal(r?.fontes.length, 2);
});

test('grátis: só posts que dizem grátis, mais recentes primeiro', () => {
  const posts = [
    post(1, 'Epic libera jogo grátis', 'Control de graça.', [], '2026-12-01T12:00:00Z'),
    post(2, 'GTA 6 adiado', 'Sem data.', [], '2026-12-10T12:00:00Z'),
    post(3, 'Jogo gratuito na Steam', 'Gratuito.', [{ component: 'FichaJogo', nome: 'Hades', plataformas: ['PC'], lancamento: '2020', desenvolvedora: 'Supergiant' }], '2026-12-12T12:00:00Z'),
  ];
  const r = responder(interpretar('Quais jogos gratuitos estão disponíveis?'), posts);
  assert.deepEqual(r?.block.linhas, [['Hades', 'PC', '12/12/2026'], ['Epic libera jogo grátis', '—', '01/12/2026']]);
});

test('maratona: reaproveita a ordem publicada na matéria do assunto; sem dado, sem resposta', () => {
  const m = { component: 'Maratona', titulo: 'Antes de Doomsday', ordem: 'lancamento', itens: [{ nome: 'Homem de Ferro', ano: '2008' }, { nome: 'Vingadores', ano: '2012' }, { nome: 'Ultimato', ano: '2019' }] };
  const posts = [post(1, 'O que ver antes de Vingadores: Doomsday', 'Vingadores: Doomsday estreia em 2026.', [m])];
  const r = responder(interpretar('O que preciso assistir antes de Vingadores: Doomsday?'), posts);
  assert.equal(r?.block.component, 'Maratona');
  assert.equal((r?.block.itens as unknown[]).length, 3);
  assert.equal(responder(interpretar('O que preciso assistir antes de Duna 3?'), posts), null);
  assert.equal(responder(interpretar('gta 6'), posts), null);
});

test('cronologia: reaproveita a linha do tempo publicada; sem bloco, sem resposta', () => {
  const c = { component: 'Cronologia', titulo: 'Resident Evil em datas', eventos: [{ data: '22 de março de 1996', texto: 'Resident Evil chega ao PlayStation' }, { data: '27 de fevereiro de 2026', texto: 'Resident Evil Requiem é lançado' }] };
  const posts = [post(1, 'Resident Evil faz 30 anos', 'Resident Evil completa 30 anos em 2026.', [c]), post(2, 'Resident Evil Requiem vende bem', 'Resident Evil Requiem.')];
  assert.equal(interpretar('História de Resident Evil').intencao, 'cronologia');
  const r = responder(interpretar('História de Resident Evil'), posts);
  assert.equal(r?.block.component, 'Cronologia');
  assert.deepEqual(r?.fontes, [{ slug: 'post-1', title: 'Resident Evil faz 30 anos' }]);
  assert.equal(responder(interpretar('História de Resident Evil'), posts.slice(1)), null);
});

test('jogos na pergunta: só matérias de games; Doomsday casa com Doutor Destino', () => {
  const posts = [
    post(1, 'App de IA ganha versão gratuita', 'Gratuito no WhatsApp.', [], '2026-12-12T12:00:00Z', 'tech_ai'),
    post(2, 'Epic libera Horn de graça', 'Horn grátis.', [], '2026-12-10T12:00:00Z'),
  ];
  assert.equal(interpretar('Quais jogos gratuitos estão disponíveis?').nicho, 'games');
  assert.deepEqual(responder(interpretar('Quais jogos gratuitos estão disponíveis?'), posts)?.fontes.map((f) => f.slug), ['post-2']);
  const m = { component: 'Maratona', titulo: 'Antes do filme', ordem: 'lancamento', itens: [{ nome: 'Homem de Ferro', ano: '2008' }, { nome: 'Vingadores', ano: '2012' }, { nome: 'Ultimato', ano: '2019' }] };
  const br = [post(3, 'Vingadores: Doutor Destino estreia em dezembro', 'Vingadores: Doutor Destino.', [m], '2026-12-01', 'filmes')];
  assert.equal(responder(interpretar('O que preciso assistir antes de Vingadores: Doomsday?'), br)?.block.component, 'Maratona');
  assert.match(tsQueries(interpretar('Vingadores: Doomsday'))!.e, /\(doomsday:\* \| doutor:\* & destino:\*\)/);
});
