// Aplica db/schema.sql no DATABASE_URL. Idempotente: `node scripts/migrate.mjs`.
// O SQL roda numa única transação: se algo falhar, nada é aplicado.
import postgres from 'postgres';
import { readFileSync } from 'node:fs';

const db = postgres(process.env.DATABASE_URL, { max: 1 });
const sql = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
await db.unsafe(sql);
const [{ count }] = await db`SELECT COUNT(*)::int AS count FROM posts`;
console.log(`Schema aplicado. posts: ${count}`);
await db.end();
