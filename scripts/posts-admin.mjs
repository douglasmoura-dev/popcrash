// Manutenção manual dos posts (rodar no container do fill-news):
//   node scripts/posts-admin.mjs list [horas]     -> lista posts recentes
//   node scripts/posts-admin.mjs delete <id> ...   -> apaga os posts com esses ids
//   node scripts/posts-admin.mjs reset-covers [horas] -> tira a capa dos posts recentes; o fill-news põe outra na próxima rodada
//   node scripts/posts-admin.mjs reset-cover <id> ... -> tira a capa só desses posts
import postgres from 'postgres';

const [cmd, ...args] = process.argv.slice(2);
const db = postgres(process.env.DATABASE_URL);

try {
  if (cmd === 'list') {
    const hours = Math.min(Math.max(Number(args[0]) || 3, 1), 720);
    const rows = await db.unsafe(
      "select id, title, niche, source_url, cover_url, created_at from posts where created_at > now() - make_interval(hours => $1) order by created_at",
      [hours],
    );
    console.log(JSON.stringify(rows, null, 1));
  } else if (cmd === 'delete') {
    const ids = args.filter((a) => /^[\w-]{1,64}$/.test(a));
    if (ids.length === 0) throw new Error('informe os ids');
    const rows = await db.unsafe('delete from posts where id::text = any($1::text[]) returning id, title', [ids]);
    console.log(`apagados ${rows.length}:`, JSON.stringify(rows));
  } else if (cmd === 'reset-covers') {
    const hours = Math.min(Math.max(Number(args[0]) || 3, 1), 720);
    const rows = await db.unsafe(
      "update posts set cover_url = '' where created_at > now() - make_interval(hours => $1) and coalesce(cover_url, '') <> '' returning id",
      [hours],
    );
    console.log(`capas zeradas em ${rows.length} post(s):`, rows.map((r) => r.id).join(', '));
  } else if (cmd === 'reset-cover') {
    const ids = args.filter((a) => /^[\w-]{1,64}$/.test(a));
    if (ids.length === 0) throw new Error('informe os ids');
    const rows = await db.unsafe("update posts set cover_url = '' where id::text = any($1::text[]) returning id", [ids]);
    console.log(`capas zeradas em ${rows.length} post(s):`, rows.map((r) => r.id).join(', '));
  } else {
    console.error('uso: list [horas] | delete <id> ... | reset-covers [horas] | reset-cover <id> ...');
    process.exitCode = 1;
  }
} finally {
  await db.end();
}
