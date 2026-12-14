import postgres from 'postgres';

const globalForDb = globalThis as unknown as { db: postgres.Sql };

export const db =
  globalForDb.db ||
  // APP_DATABASE_URL (opcional): papel próprio do site, sem BYPASSRLS e só com as tabelas que ele usa
// (criado por `node scripts/posts-admin.mjs app-role`). Sem ela, usa DATABASE_URL como antes.
  postgres((process.env.APP_DATABASE_URL || process.env.DATABASE_URL)!, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });

if (process.env.NODE_ENV !== 'production') globalForDb.db = db;