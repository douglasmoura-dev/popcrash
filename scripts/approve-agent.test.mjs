import test from 'node:test';
import assert from 'node:assert/strict';
import { fixGenericCover, currentCoverOf, decide } from './approve-agent.mjs';

test('troca de capa passa o conteúdo da matéria para a busca (imagens da própria matéria)', async () => {
  let seen = null;
  const post = { id: 1, title: 'Filme X estreia', excerpt: 'resumo', niche: 'filmes', content: '<!--a2ui:abc--><p>texto</p>' };
  const ok = await fixGenericCover(post, {
    db: { unsafe: async () => [] },
    ask: async () => 'Filme X',
    fallbackPrefix: 'https://img.example/fallback/',
    realCover: async (out) => { seen = out; return null; },
    withCredit: (c) => c,
    columns: new Set(),
  });
  assert.equal(ok, false);
  assert.equal(seen.content, post.content);
  assert.equal(seen.image_query, 'Filme X');
});

test('IA sem assuntos (429) na troca por ids: busca pelo assunto do título', async () => {
  let seen = null;
  const post = { id: 2, title: 'Gov.br atinge 300 milhões de documentos assinados', niche: 'tech_ai', content: '<p>x</p>' };
  await fixGenericCover(post, {
    db: { unsafe: async () => [] }, ask: async () => { throw new Error('429'); }, fallbackPrefix: 'https://img.example/fallback/',
    realCover: async (out) => { seen = out; return null; }, withCredit: (c) => c, columns: new Set(), orSemAssunto: true,
  });
  assert.equal(seen.image_query, 'Gov.br');
  // fora da troca por ids, sem assunto continua parando antes da busca
  seen = null;
  const ok = await fixGenericCover(post, {
    db: { unsafe: async () => [] }, ask: async () => '', fallbackPrefix: 'https://img.example/fallback/',
    realCover: async (out) => { seen = out; return null; }, withCredit: (c) => c, columns: new Set(),
  });
  assert.equal(ok, false);
  assert.equal(seen, null);
});

test('capa atual antiga do Commons vira candidata: página pelo endereço e crédito pelo texto', () => {
  const post = {
    cover_url: 'https://upload.wikimedia.org/wikipedia/commons/b/b0/Don_McLean_1976.JPG?utm_source=x',
    content: '<p>texto</p><p><em>Imagem: Fulano, CC BY-SA 4.0</em></p>',
  };
  const c = currentCoverOf(post, 'https://img.example/fallback/');
  assert.equal(c.sourcePage, 'https://commons.wikimedia.org/wiki/File:Don_McLean_1976.JPG');
  assert.equal(c.credit, 'Fulano');
  assert.equal(c.license, 'CC BY-SA 4.0');
  assert.equal(currentCoverOf({ cover_url: 'https://img.example/fallback/x.jpg' }, 'https://img.example/fallback/'), null);
});

test('assunto pelo título: nomes próprios do começo', async () => {
  const { subjectFromTitle } = await import('./approve-agent.mjs');
  assert.equal(subjectFromTitle('Gov.br atinge 300 milhões de documentos assinados'), 'Gov.br');
  assert.equal(subjectFromTitle('The Game Awards 2026: jogar todos os vencedores custa R$ 2,8 mil'), 'The Game Awards 2026');
  assert.equal(subjectFromTitle('Senado aprova taxa de 3% para streaming'), 'Senado');
  assert.equal(subjectFromTitle('Star Wars: Knights of the Old Republic'), 'Star Wars');
  assert.equal(subjectFromTitle('amigo secreto tech'), '');
  assert.equal(subjectFromTitle('Como imprimir peças coloridas em 3D: 4 métodos'), '');
  assert.equal(subjectFromTitle('O Cara Que Estou a Fim Não É um Cara!? estreia na Crunchyroll'), '');
});

test('recusa da IA não vira assunto de capa', async () => {
  const { parseSubjects } = await import('./approve-agent.mjs');
  assert.deepEqual(parseSubjects('Não houver.'), []);
  assert.deepEqual(parseSubjects('NENHUM'), []);
  assert.deepEqual(parseSubjects('Não há'), []);
  assert.deepEqual(parseSubjects('Não Me Perturbe\nAndroid'), ['Não Me Perturbe', 'Android']);
});

test('#267: matéria com inconsistência não é aprovada pelo agente (fica para revisão)', () => {
  const judge = { decisao: 'aprovar', confianca: 0.95, motivo: 'ok' };
  assert.equal(decide(judge, { genericCover: false, inconsistente: true }), 'keep');
  assert.equal(decide(judge, { genericCover: false }), 'approve');
});

test('montagem com foto de banco de imagens é reconhecida pelo crédito', async () => {
  const { stockMontage } = await import('./approve-agent.mjs');
  const credit = (c) => `<p>texto</p><p><em>Imagem: ${c}</em></p>`;
  assert.equal(stockMontage({ cover_url: 'https://img.popcrash.com.br/triplas/a.jpg', content: credit('Steam; Pexels (foto de X), Pexels License') }), true);
  assert.equal(stockMontage({ cover_url: 'https://img.popcrash.com.br/duplas/a.jpg', content: credit('Wikimedia Commons, CC BY-SA 4.0') }), false);
  assert.equal(stockMontage({ cover_url: 'https://img.popcrash.com.br/capas/a.jpg', content: credit('Unsplash, Unsplash License') }), false);
});

test('capa conferida antes de publicar: visão fora do ar ou NAO seguram a matéria', async () => {
  const { capaConferida, CAPA_SEM_CONFERENCIA } = await import('./approve-agent.mjs');
  const post = { id: 1, title: 'x', cover_url: 'https://img/x.jpg' };
  assert.deepEqual(await capaConferida(post, {}), [], 'sem conferência configurada não muda nada');
  assert.deepEqual(await capaConferida(post, { confereCapa: async () => 'ok' }), []);
  assert.deepEqual(await capaConferida(post, { confereCapa: async () => 'nao' }), ['capa recusada pela visão']);
  assert.deepEqual(await capaConferida(post, { confereCapa: async () => 'sem-visao' }), [CAPA_SEM_CONFERENCIA]);
  assert.deepEqual(await capaConferida(post, { confereCapa: async () => { throw new Error('503'); } }), [CAPA_SEM_CONFERENCIA]);
});
