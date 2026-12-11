// Aplica db/schema.sql (idempotente). Uso: DATABASE_URL=... npm run db:migrate
import { readFileSync } from 'node:fs';
import postgres from 'postgres';

const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
await sql.unsafe(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
await sql.end();
console.log('schema aplicado');
