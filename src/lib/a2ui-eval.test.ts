import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runEval, passes, METAS } from '../../scripts/evals/a2ui-eval.mjs';

test('eval A2UI bate as metas da issue #54', async () => {
  const r = await runEval();
  assert.ok(passes(r), `abaixo da meta ${JSON.stringify(METAS)}: ${JSON.stringify({ ...r, porNicho: undefined })}`);
});
