// Aplica db/schema.sql no DATABASE_URL (e db/rls.sql se RLS=1). Idempotente: `node scripts/migrate.mjs`.
// O SQL roda numa única transação: se algo falhar, nada é aplicado.
import postgres from 'postgres';
import { readFileSync } from 'node:fs';

const db = postgres(process.env.DATABASE_URL, { max: 1 });
const sql = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
await db.unsafe(sql);
if (process.env.RLS === '1') {
  await db.unsafe(readFileSync(new URL('../db/rls.sql', import.meta.url), 'utf8'));
  console.log('RLS aplicado.');
}
const [{ count }] = await db`SELECT COUNT(*)::int AS count FROM posts`;
console.log(`Schema aplicado. posts: ${count}`);
await db.end();
