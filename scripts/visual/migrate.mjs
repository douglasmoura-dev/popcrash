// Cria as tabelas da biblioteca visual (#147) no DATABASE_URL. Idempotente: `node scripts/visual/migrate.mjs`.
// RLS e grants já vêm no SQL (mesmo efeito do posts-admin lock-public para estas tabelas).
import postgres from 'postgres';
import { readFileSync } from 'node:fs';

const db = postgres(process.env.DATABASE_URL, { max: 1 });
await db.begin((tx) => tx.unsafe(readFileSync(new URL('../../db/visual.sql', import.meta.url), 'utf8')));
const [{ n }] = await db`select count(*)::int as n from visual_assets`;
console.log(`Biblioteca visual pronta. recursos: ${n}`);
await db.end();
