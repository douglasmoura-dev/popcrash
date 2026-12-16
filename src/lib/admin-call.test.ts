import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chamar, MSG_VERSAO } from './admin-call.ts';

test('chamada do /admin: prazo vira erro claro e versão velha recarrega', async () => {
  assert.deepEqual(await chamar(() => new Promise(() => {}), 20, 'demorou'), { error: 'demorou' });
  assert.equal(await chamar(async () => 7, 1000, 'x'), 7);
  let recarregou = false;
  (globalThis as any).window = { location: { reload: () => { recarregou = true; } } };
  const r = await chamar(async () => { throw new Error('Failed to find Server Action "abc"'); }, 1000, 'x');
  assert.deepEqual(r, { error: MSG_VERSAO });
  await new Promise((ok) => setTimeout(ok, 1600));
  assert.ok(recarregou);
  assert.match(String((await chamar(async () => { throw new Error('boom'); }, 0) as any).error), /Tente de novo/);
});
