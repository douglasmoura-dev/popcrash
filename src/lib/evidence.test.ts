import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evidenceSource, supports, numberWithUnit, roleOf } from '../../scripts/evidence.mjs';

const src = evidenceSource('Em 2026 a Embracer demitiu 1.400 pessoas e fechou 9 estúdios, a EA cortou 670 vagas. Foram 1.400 demissões na Ubisoft no ano anterior.');
const names = ['Embracer', 'EA', 'Ubisoft'];

test('supports liga o número à entidade mais perto antes dele na mesma frase', () => {
  assert.match(supports(src, 'Embracer', '1.400', names)!, /Embracer demitiu 1\.400/);
  assert.ok(supports(src, 'Embracer', '9', names));
  assert.ok(supports(src, 'EA', '670', names));
  assert.equal(supports(src, 'EA', '9', names), null);
  assert.equal(supports(src, 'Embracer', '670', names), null);
});

test('supports aceita entidade depois do número quando não há nenhuma antes', () => {
  assert.ok(supports(src, 'Ubisoft', '1400', names));
});

test('número que é pedaço de outro não conta', () => {
  assert.equal(supports(src, 'Embracer', '40', names), null);
});

test('unidade e papel', () => {
  assert.ok(numberWithUnit(src, '670 vagas'));
  assert.equal(numberWithUnit(src, '670 milhões'), null);
  const e = evidenceSource('Com Timothée Chalamet como Paul e Zendaya como Chani.');
  assert.ok(roleOf(e, 'Zendaya', 'Chani'));
  assert.equal(roleOf(e, 'Zendaya', 'Paul'), null);
});
