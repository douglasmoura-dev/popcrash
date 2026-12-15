import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCoverJudge, identityByMetadata } from './cover-judge.mjs';
import { judgeAlternatives } from './pipeline.mjs';

test('juiz: nome no crédito dispensa a visão na identidade; relevância sempre pela visão', async () => {
  const asked = [];
  const judge = makeCoverJudge({ ask: async (url, q) => { asked.push(q); return !/serve como capa/.test(q) ? false : true; }, subjectOf: () => 'Deborah Secco' });
  const v = await judge({ title: 'Deborah Secco fala' }, { cover_url: 'https://img/x.jpg', cover_credit: 'Deborah Secco (Commons)' });
  assert.deepEqual(v, { identidade: true, relevancia: true, ok: true });
  assert.equal(asked.length, 1);
  const w = await judge({ title: 'Deborah Secco fala' }, { cover_url: 'https://img/x.jpg', cover_credit: 'Outra pessoa' });
  assert.equal(w.identidade, false);
  assert.equal(w.ok, false);
});

test('juiz: erro do modelo é não medido (não reprova); sem capa reprova', async () => {
  const judge = makeCoverJudge({ ask: async () => { throw new Error('429'); } });
  assert.deepEqual(await judge({ title: 'X Y' }, { cover_url: 'https://img/x.jpg' }), { identidade: null, relevancia: null, ok: true });
  assert.equal((await judge({ title: 'X' }, {})).ok, false);
});

test('identidade pelos metadados: arquivo do Commons conta, nome curto não', () => {
  assert.equal(identityByMetadata('Don McLean', { cover_url: 'https://upload.wikimedia.org/wikipedia/commons/b/b0/Don_McLean_1976.JPG' }), true);
  assert.equal(identityByMetadata('Leo', { cover_credit: 'Leo' }), false);
});

test('alternativas do juiz: outras direções com as mesmas fotos e depois cada foto sozinha, no máximo 3', () => {
  const picked = [{ url: 'a', rights: 'press_kit' }, { url: 'b', rights: 'press_kit' }];
  const alts = judgeAlternatives(picked, 'collage', 'games', 'Mario e Sonic');
  assert.equal(alts.length, 3);
  assert.ok(alts.every((a) => a.direction !== 'collage'));
  assert.equal(alts.at(-1).picked.length, 1);
  assert.deepEqual(judgeAlternatives([picked[0]], 'cinematic', 'games', 'X').map((a) => a.picked.length), [1, 1]);
});

test('segunda passada do juiz: só refaz as notas null e não troca o que já tinha resposta', async () => {
  const { fillMissing } = await import('./cover-judge.mjs');
  const redone = [];
  const out = await fillMissing(
    [{ identidade: true, relevancia: true }, { identidade: null, relevancia: false }, null],
    async (i) => { redone.push(i); return { identidade: false, relevancia: true }; },
    { wait: async () => {} },
  );
  assert.deepEqual(redone, [1]);
  assert.deepEqual(out[1], { identidade: false, relevancia: false });
  assert.equal(out[2], null);
});

test('crédito da capa montada leva o nome da entidade validada (prova de identidade não se perde)', async () => {
  const { creditWithEntity } = await import('./pipeline.mjs');
  assert.equal(creditWithEntity({ credit: 'Foto de Fulano / Wikimedia Commons', entities: [{ name: 'Alanis Morissette' }] }), 'Alanis Morissette: Foto de Fulano / Wikimedia Commons');
  assert.equal(creditWithEntity({ credit: "Racionais MC's (divulgação / Spotify)", entities: [{ name: "Racionais MC's" }] }), "Racionais MC's (divulgação / Spotify)");
  assert.equal(creditWithEntity({ credit: 'X', entities: [] }), 'X');
  assert.equal(identityByMetadata('Alanis Morissette', { cover_credit: 'Alanis Morissette: Foto de Fulano / Wikimedia Commons' }), true);
});
