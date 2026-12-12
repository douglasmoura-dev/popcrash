import { db } from '@/lib/db';

// O banco de produção não é migrado por este código: descobre em tempo de execução quais colunas existem
// e quais valores o status aceita (texto livre, CHECK ou enum).
export type PostsSchema = { columns: Set<string>; statuses: string[] | null };

let cached: Promise<PostsSchema> | null = null;

export function postsSchema(): Promise<PostsSchema> {
  cached ??= (async () => {
    const cols = await db`
      SELECT column_name, data_type, udt_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'posts'`;
    const status = cols.find((c) => c.column_name === 'status');
    let statuses: string[] | null = null; // null = texto livre, qualquer valor
    if (status?.data_type === 'USER-DEFINED') {
      const rows = await db.unsafe(
        'SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = $1 ORDER BY e.enumsortorder',
        [String(status.udt_name)],
      );
      statuses = rows.map((r) => String(r.enumlabel));
    } else if (status) {
      const defs = await db`
        SELECT pg_get_constraintdef(c.oid) AS d FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE t.relname = 'posts' AND n.nspname = current_schema() AND c.contype = 'c'`;
      const def = defs.map((r) => String(r.d)).find((d) => /\bstatus\b/.test(d));
      if (def) statuses = [...def.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    }
    return { columns: new Set(cols.map((c) => String(c.column_name))), statuses };
  })().catch((e) => {
    cached = null;
    throw e;
  });
  return cached;
}

const pick = (s: PostsSchema, prefs: string[]) =>
  !s.columns.has('status') ? null : s.statuses === null ? prefs[0] : (prefs.find((p) => s.statuses!.includes(p)) ?? null);

export const PUBLISHED = 'published';
export const pendingStatus = (s: PostsSchema) => pick(s, ['draft', 'pending']);
export const rejectedStatus = (s: PostsSchema) => pick(s, ['archived', 'rejected']);
