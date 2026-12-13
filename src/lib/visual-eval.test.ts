import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMultiSubject, subjectCount, montageCount, numberInText, blockNumbers, goodRatio, hasCredit, visualChecks, homeDiversity } from '../../scripts/evals/visual.mjs';

const R2 = 'https://img.popcrash.com.br';

test('título com 2 ou 3 nomes pede capa múltipla com o número certo de fotos', () => {
  const t = 'Embracer, EA e Ubisoft lideram lista de publishers que sumiram em 2026';
  assert.equal(isMultiSubject(t), true);
  assert.equal(subjectCount(t), 3);
  assert.equal(subjectCount('Batman x Superman ganha novo trailer'), 2);
  assert.equal(isMultiSubject('GTA 6 ganha data de lançamento no Brasil'), false);
  assert.equal(montageCount(`${R2}/triplas/a.jpg`), 3);
  assert.equal(montageCount('https://popcrash.com.br/capa-montada?u=https%3A%2F%2Fa.com%2F1.jpg&u=https%3A%2F%2Fb.com%2F2.jpg'), 2);
  assert.equal(montageCount('https://a.com/x.jpg'), 0);
});

test('números dos blocos precisam estar no texto', () => {
  assert.equal(numberInText('1.400', '<p>foram 1400 jogos</p>'), true);
  assert.equal(numberInText('12,5%', '<p>alta de 12.5 por cento</p>'), true);
  assert.equal(numberInText('999', '<p>foram 1400 jogos</p>'), false);
  assert.deepEqual(blockNumbers([{ component: 'Numeros', itens: [{ valor: '1.400', rotulo: 'jogos' }] }, { component: 'Trailer', videoId: '12345678901' }]), ['1.400']);
});

test('proporção e crédito da capa', () => {
  assert.equal(goodRatio(1200, 630), true);
  assert.equal(goodRatio(1200, 1200), false);
  assert.equal(hasCredit({ cover_credit: 'Fulano' }), true);
  assert.equal(hasCredit({ content: '<p>x</p><p><em>Imagem: Fulano, CC BY</em></p>' }), true);
  assert.equal(hasCredit({ content: '<p>x</p>' }), false);
});

test('checagens visuais', () => {
  const base = { niche: 'games', content: '<p>x</p>', cover_credit: 'X' };
  const generic = visualChecks({ ...base, title: 'Embracer, EA e Ubisoft somem', cover_url: `${R2}/fallback/games-1.jpg` }, { width: 1600, height: 840 });
  assert.equal(generic.capa_real, false);
  assert.equal(generic.capa_multipla, false);
  assert.equal(generic.blocos_a2ui, false);
  const dupla = visualChecks({ ...base, title: 'Embracer, EA e Ubisoft somem', cover_url: `${R2}/duplas/a.jpg` }, { width: 1200, height: 630 });
  assert.equal(dupla.capa_multipla, true);
  assert.equal(dupla.capa_multipla_qtd, false);
  const small = visualChecks({ ...base, title: 'GTA 6 sai em maio', cover_url: 'https://x.com/a.jpg' }, { width: 800, height: 800, usedBy: 1 });
  assert.deepEqual(small, { capa: true, capa_real: true, capa_credito: true, capa_unica: false, capa_1200px: false, capa_proporcao: false });
  const trailer = visualChecks({ ...base, niche: 'filmes', title: 'Duna 3 ganha primeiro trailer', cover_url: 'https://x.com/a.jpg' });
  assert.equal(trailer.trailer, false);
});

test('diversidade da home', () => {
  const d = homeDiversity([{ cover_url: 'a', niche: 'Games' }, { cover_url: 'a', niche: 'Filmes' }, { cover_url: `${R2}/fallback/x.jpg`, niche: 'Games' }]);
  assert.deepEqual(d, { home_capas_distintas: false, home_sem_generica: false, home_categorias: false });
});

import { parseNum } from '../../scripts/evals/visual.mjs';
test('números em qualquer escrita', () => {
  assert.equal(parseNum('1.400'), 1400);
  assert.equal(parseNum('12,5'), 12.5);
  assert.equal(parseNum('R$ 9.499'), 9499);
  assert.equal(parseNum('1.400.000'), 1400000);
  assert.equal(numberInText(1400, '<p>foram 1.400 jogos.</p>'), true);
  assert.equal(numberInText('12.5', '<p>alta de 12,5%</p>'), true);
});
