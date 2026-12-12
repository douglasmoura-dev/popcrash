import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMultiSubject, visualChecks } from '../../scripts/evals/visual.mjs';

test('título com 2 ou 3 nomes pede capa múltipla', () => {
  assert.equal(isMultiSubject('Embracer, EA e Ubisoft lideram lista de publishers que sumiram em 2026'), true);
  assert.equal(isMultiSubject('Batman x Superman ganha novo trailer'), true);
  assert.equal(isMultiSubject('GTA 6 ganha data de lançamento no Brasil'), false);
});

test('checagens visuais', () => {
  const generic = visualChecks({ title: 'Embracer, EA e Ubisoft somem', niche: 'games', content: '<p>x</p>', cover_url: 'https://img.popcrash.com.br/fallback/games-1.jpg' }, { width: 1600 });
  assert.equal(generic.capa_real, false);
  assert.equal(generic.capa_multipla, false);
  assert.equal(generic.blocos_a2ui, false);
  const tripla = visualChecks({ title: 'Embracer, EA e Ubisoft somem', niche: 'games', content: '<p>x</p>', cover_url: 'https://img.popcrash.com.br/triplas/a.jpg' }, { width: 1200 });
  assert.equal(tripla.capa_multipla, true);
  const small = visualChecks({ title: 'GTA 6 sai em maio', niche: 'games', content: '<p>x</p>', cover_url: 'https://x.com/a.jpg' }, { width: 800 });
  assert.deepEqual(small, { capa: true, capa_real: true, capa_1200px: false });
  const trailer = visualChecks({ title: 'Duna 3 ganha primeiro trailer', niche: 'filmes', content: '<p>x</p>', cover_url: 'https://x.com/a.jpg' });
  assert.equal(trailer.trailer, false);
});
