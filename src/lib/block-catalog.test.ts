import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRUPOS, INFO } from './block-catalog.ts';
import { CATALOGO_ADMIN } from '../../scripts/editorial.mjs';

test('todo bloco do catálogo da redação tem desenho, grupo e explicação', () => {
  const faltam = CATALOGO_ADMIN.map((c: any) => c.name).filter((n: string) => !Object.hasOwn(INFO, n));
  assert.deepEqual(faltam, []);
  for (const i of Object.values(INFO)) assert.ok((GRUPOS as readonly string[]).includes(i.grupo) && i.desc.length > 10);
});
