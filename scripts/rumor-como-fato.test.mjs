import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rumorComoFato, baseEmRumor, pendenciasEditoriais, corrigirRodada } from './padrao-editorial.mjs';
import { decide, MOTIVO_CONFIRMACAO, AGUARDA_CONFIRMACAO } from './approve-agent.mjs';

const p798 = {
  title: 'Senhor dos Anéis chega ao Fortnite em evento de Ano Novo',
  excerpt: 'Fortnite terá crossover com Senhor dos Anéis a partir de janeiro de 2027',
  content: '<p>Dataminers descobriram referências à Terra-média nos arquivos do Fortnite.</p><p>Dataminers confirmaram as referências e a IGN testou as descobertas, validando a inclusão.</p>',
};

test('rumor afirmado como fato (798) segura no título, linha fina e corpo', () => {
  assert.equal(rumorComoFato(p798).length, 3);
  const pend = pendenciasEditoriais({ ...p798, cover_url: 'https://x/y.jpg', source_url: 'https://polygon.com/a', content: p798.content.repeat(6) });
  assert.ok(pend.some((p) => /^rumor afirmado como fato no título/.test(p)));
});

test('rumor com o tom certo passa; vazamento de dados não é rumor', () => {
  const ok = { title: 'Senhor dos Anéis deve chegar ao Fortnite, apontam vazamentos', excerpt: 'Dataminers indicam crossover no Winterfest',
    content: '<p>Segundo o vazamento, a Epic ainda não confirmou o evento.</p>' };
  assert.deepEqual(rumorComoFato(ok), []);
  const dados = { title: 'Steam sofre vazamento de dados de usuários', excerpt: 'Valve confirmou o incidente', content: '<p>A Valve confirmou o vazamento de dados.</p>' };
  assert.equal(baseEmRumor(dados), false);
  assert.deepEqual(rumorComoFato(dados), []);
});

test('rodada de correção não transforma rumor em fato', async () => {
  const post = { ...p798, title: 'Senhor dos Anéis deve chegar ao Fortnite, apontam vazamentos' };
  const fato = async () => 'Para quem joga no Brasil, o crossover foi confirmado pelos dataminers e muda o Winterfest, que antes trazia só skins natalinas genéricas no battle royale.';
  const mud = await corrigirRodada(post, ['sem ângulo próprio (reescrita pura)'], fato);
  assert.equal(mud.content, undefined);
});

test('retida antes por falta de confirmação não é aprovada sozinha', () => {
  assert.ok(MOTIVO_CONFIRMACAO.test('Matéria baseada em vazamentos e dataminers sem confirmação oficial da Epic Games'));
  const judge = { decisao: 'aprovar', confianca: 0.9, valido: true };
  assert.equal(decide(judge, { genericCover: false, pendencias: [AGUARDA_CONFIRMACAO] }), 'keep');
});

test('vazamento confirmado pela empresa (KOTOR) não segura', () => {
  const kotor = { title: 'Star Wars KOTOR Remake não será day one no Game Pass',
    excerpt: 'O vazamento revelou também a data de lançamento prevista para o primeiro trimestre de 2027.',
    content: '<p>O remake sofreu um grande vazamento antes da revelação.</p><p>A Saber Interactive confirmou que o título não entrará no Xbox Game Pass no lançamento, contrariando a informação vazada.</p>' };
  assert.deepEqual(rumorComoFato(kotor), []);
});
