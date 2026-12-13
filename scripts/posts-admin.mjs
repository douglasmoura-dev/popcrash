// Manutenção manual dos posts (rodar no container do fill-news):
//   node scripts/posts-admin.mjs list [horas]     -> lista posts recentes
//   node scripts/posts-admin.mjs delete <id> ...   -> apaga os posts com esses ids
//   node scripts/posts-admin.mjs reset-covers [horas] -> tira a capa dos posts recentes; o fill-news põe outra na próxima rodada
//   node scripts/posts-admin.mjs reset-cover <id> ... -> tira a capa só desses posts
//   node scripts/posts-admin.mjs lock-public       -> liga RLS e tira anon/authenticated das tabelas e sequências do schema public
//   node scripts/posts-admin.mjs audit             -> só leitura: host, RLS por tabela, policies, roles e grants (sem senha)
//   node scripts/posts-admin.mjs gj-doc <id> ...|auto [n] -> grava o documento da matéria generativa (#93) nesses posts
//                                                  (auto: n publicados recentes com blocos A2UI, padrão 4, máx 10)
//   node scripts/posts-admin.mjs gj-undo <id> ...  -> tira o documento (volta ao visual legado; o HTML nunca muda)
import postgres from 'postgres';
import { fromLegacy, withDoc, stripDoc } from './article-doc.mjs';

const [cmd, ...args] = process.argv.slice(2);
const db = postgres(process.env.DATABASE_URL);

try {
  if (cmd === 'lock-public') {
    // A API pública do Supabase (PostgREST) usa os papéis anon/authenticated. O site e o fill-news conectam
    // como postgres (bypassrls), então RLS sem policies + revoke não muda nada para eles.
    const done = await db.begin(async (tx) => {
      const tables = await tx.unsafe("select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1");
      for (const { relname } of tables) {
        const ident = `"${relname.replace(/"/g, '""')}"`; // nome vem do catálogo; aspas escapadas por segurança
        await tx.unsafe(`alter table public.${ident} enable row level security`);
      }
      await tx.unsafe('revoke all on all tables in schema public from anon, authenticated');
      await tx.unsafe('revoke all on all sequences in schema public from anon, authenticated');
      await tx.unsafe('alter default privileges in schema public revoke all on tables from anon, authenticated');
      await tx.unsafe('alter default privileges in schema public revoke all on sequences from anon, authenticated');
      return tables.map((t) => t.relname);
    });
    console.log('RLS ligado e acesso anon/authenticated removido em:', done.join(', '));
  } else if (cmd === 'audit') {
    const url = new URL(process.env.DATABASE_URL);
    const q = (sql) => db.unsafe(sql);
    const out = {
      host: url.hostname,
      port: url.port || '5432',
      sslmode: url.searchParams.get('sslmode') || '(nenhum)',
      user: decodeURIComponent(url.username),
      server: (await q('select current_user, version(), inet_server_addr()::text as addr, current_setting(\'ssl\', true) as ssl'))[0],
      tables: await q("select n.nspname as schema, c.relname as table, c.relrowsecurity as rls, c.relforcerowsecurity as force_rls, pg_get_userbyid(c.relowner) as owner from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_toast%' order by 1, 2"),
      policies: await q('select schemaname, tablename, policyname, roles, cmd, qual, with_check from pg_policies order by 1, 2, 3'),
      roles: await q("select rolname, rolsuper, rolbypassrls, rolcanlogin, rolcreaterole from pg_roles where rolname not like 'pg\\_%' order by 1"),
      grants: await q("select grantee, table_schema, table_name, string_agg(privilege_type, ',' order by privilege_type) as privs from information_schema.role_table_grants where table_schema not in ('pg_catalog','information_schema') group by 1, 2, 3 order by 2, 3, 1"),
    };
    console.log(JSON.stringify(out, null, 1));
  } else if (cmd === 'list') {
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
  } else if (cmd === 'gj-doc') {
    const auto = args[0] === 'auto';
    const ids = args.filter((a) => /^\d{1,12}$/.test(a));
    const n = Math.min(Math.max(Number(args[1]) || 4, 1), 10);
    const rows = auto
      ? await db.unsafe("select id, slug, title, content from posts where status = 'published' and content like '<!--a2ui:%' and content not like '%<!--pcdoc:%' order by created_at desc limit $1", [n])
      : await db.unsafe('select id, slug, title, content from posts where id::text = any($1::text[])', [ids]);
    if (!rows.length) throw new Error('nenhum post (informe ids ou auto)');
    for (const r of rows) {
      const doc = fromLegacy(r.content, { title: r.title });
      if (!doc) { console.log(`- ${r.id} documento inválido, ficou o legado`); continue; }
      await db.unsafe('update posts set content = $1 where id = $2', [withDoc(r.content, doc), r.id]);
      console.log(`+ ${r.id} ${doc.intencao} ${doc.secoes.length} seções: https://popcrash.com.br/posts/${r.slug}`);
    }
  } else if (cmd === 'gj-undo') {
    const ids = args.filter((a) => /^\d{1,12}$/.test(a));
    if (ids.length === 0) throw new Error('informe os ids');
    const rows = await db.unsafe("select id, content from posts where id::text = any($1::text[]) and content like '%<!--pcdoc:%'", [ids]);
    for (const r of rows) await db.unsafe('update posts set content = $1 where id = $2', [stripDoc(r.content), r.id]);
    console.log(`documento removido de ${rows.length} post(s):`, rows.map((r) => r.id).join(', '));
  } else {
    console.error('uso: list [horas] | delete <id> ... | reset-covers [horas] | reset-cover <id> ... | gj-doc <id> ...|auto [n] | gj-undo <id> ...');
    process.exitCode = 1;
  }
} finally {
  await db.end();
}
