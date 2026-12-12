// Manutenção manual dos posts (rodar no container do fill-news):
//   node scripts/posts-admin.mjs list [horas]     -> lista posts recentes
//   node scripts/posts-admin.mjs delete <id> ...   -> apaga os posts com esses ids
import postgres from 'postgres';

const [cmd, ...args] = process.argv.slice(2);
const db = postgres(process.env.DATABASE_URL);

try {
  if (cmd === 'list') {
    const hours = Math.min(Math.max(Number(args[0]) || 3, 1), 720);
    const rows = await db.unsafe(
      "select id, title, source_url, cover_url, created_at from posts where created_at > now() - make_interval(hours => $1) order by created_at",
      [hours],
    );
    console.log(JSON.stringify(rows, null, 1));
  } else if (cmd === 'delete') {
    const ids = args.filter((a) => /^[\w-]{1,64}$/.test(a));
    if (ids.length === 0) throw new Error('informe os ids');
    const rows = await db.unsafe('delete from posts where id::text = any($1::text[]) returning id, title', [ids]);
    console.log(`apagados ${rows.length}:`, JSON.stringify(rows));
  } else {
    console.error('uso: list [horas] | delete <id> ...');
    process.exitCode = 1;
  }
} finally {
  await db.end();
}
