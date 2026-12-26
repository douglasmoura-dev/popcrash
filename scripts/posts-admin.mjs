// Manutenção manual dos posts (rodar no container do fill-news):
//   node scripts/posts-admin.mjs list [horas]     -> lista posts recentes
//   node scripts/posts-admin.mjs delete <id> ...   -> apaga os posts com esses ids
//   node scripts/posts-admin.mjs reset-covers [horas] -> tira a capa dos posts recentes; o fill-news põe outra na próxima rodada
//   node scripts/posts-admin.mjs reset-cover <id> ... -> tira a capa só desses posts
//   node scripts/posts-admin.mjs foto-pessoa <nome>|<Qid> -> foto oficial da pessoa no Wikidata (P18), licença livre, 1280px
//   WRITE=1 node scripts/posts-admin.mjs capa <id> <url> -> troca a capa de um post (sem WRITE=1 só mostra a atual)
//   WRITE=1 node scripts/posts-admin.mjs tirar-quadro <id> <n> -> tira um quadro A2UI da matéria (número do `juiz.mjs ler`)
//   WRITE=1 node scripts/posts-admin.mjs categoria <id> <nicho> -> troca a categoria de um rascunho (sem WRITE=1 só mostra a atual)
//   node scripts/posts-admin.mjs home-pins         -> cria a tabela home_pins (matérias fixadas na home pelo /admin) e libera para o popcrash_web
//   node scripts/posts-admin.mjs instagram-tabelas -> cria instagram_conta e instagram_posts (publicar no Instagram pelo /admin) e libera para o popcrash_web
//   node scripts/posts-admin.mjs lock-public       -> liga RLS e tira anon/authenticated das tabelas e sequências do schema public
//   node scripts/posts-admin.mjs app-role          -> cria/atualiza o papel popcrash_web do site (senha em APP_DB_PASSWORD, 32+):
//                                                  sem BYPASSRLS, só DML nas tabelas do site, policy só para ele
//   node scripts/posts-admin.mjs app-grants        -> só dá leitura nas tabelas visual_* ao papel do site (sem trocar senha)
//   node scripts/posts-admin.mjs app-role-drop     -> desfaz o app-role (tira policies, grants e o papel)
//   node scripts/posts-admin.mjs audit             -> só leitura: host, RLS por tabela, policies, roles e grants (sem senha)
//   node scripts/posts-admin.mjs gj-doc <id> ...|auto [n] -> grava o documento da matéria generativa (#93) nesses posts
//                                                  (auto: n publicados recentes com blocos A2UI, padrão 4, máx 10)
//   node scripts/posts-admin.mjs show <id> ...      -> só leitura: blocos A2UI gravados (componente, apos, resumo)
//   node scripts/posts-admin.mjs dupes [dias]      -> só leitura: publicadas com título quase igual (fica a mais antiga)
//   node scripts/posts-admin.mjs consistencia [dias] -> só leitura: validador de consistência (#267) nas publicadas
//   node scripts/posts-admin.mjs unpublish <id> ... -> volta a rascunho (como o Despublicar do /admin; desfaz no /admin)
//   node scripts/posts-admin.mjs gj-undo <id> ...  -> tira o documento (volta ao visual legado; o HTML nunca muda)
//   node scripts/posts-admin.mjs find <texto>       -> só leitura: id/status/título de posts cujo título contém o texto
//   node scripts/posts-admin.mjs uso-a2ui           -> só leitura: uso real de cada componente nas publicadas e as elegíveis
//                                                  a simulador/comparação/anúncios que ainda não têm o bloco (#264/#272)
//   node scripts/posts-admin.mjs fuse-check <id> [nome no TMDB] -> só leitura: simula o "Fundir em uma arte" (nada é gravado)
//   node scripts/posts-admin.mjs cobertura [dias] [--posts] -> só leitura (#265): blocos A2UI gravados nas publicadas
//                                                  (uso por componente, sem bloco, gráfico, abas, imagem no corpo)
//   node scripts/posts-admin.mjs a2ui-rollback <id> ...|--versao <v> -> desfaz o reprocessamento (#273): volta a superfície (e o
//                                                  texto, se o motor mexeu) anterior. Simula; grava só com WRITE=1.
//   node scripts/posts-admin.mjs reprovar-rascunhos <AAAA-MM-DD> -> rascunhos pendentes criados até essa data (UTC) vão
//                                                  para Reprovadas. Simula; grava só com WRITE=1. Desfaz no /admin.
//   node scripts/posts-admin.mjs instagram <id> ...|auto [dias] -> post do Instagram citado na fonte vira bloco na matéria
//                                                  (sem IA; auto: publicadas dos últimos dias, padrão 30). Simula; grava só com WRITE=1.
//   node scripts/posts-admin.mjs banco-imagens [dias] -> banco de imagens próprio: guarda capa e fotos das publicadas na
//                                                  biblioteca visual (cópia no R2 quando a licença deixa) e lista capas
//                                                  repetidas entre matérias. Simula; grava só com WRITE=1.
//   node scripts/posts-admin.mjs cliques            -> só leitura: o que o fill-news aprende do Search Console/GA4 (pesos por
//                                                  categoria, termos quentes, títulos com melhor e pior CTR). Precisa GOOGLE_SA_JSON.
import postgres from 'postgres';
import { capaValida } from './capa-valida.mjs';
import { NICHES } from './a2ui-catalog.mjs';
import { carregarCliques } from './cliques.mjs';
import { fromLegacy, withDoc, stripDoc } from './article-doc.mjs';
import { nearDuplicates } from './same-story.mjs';
import { fuseCheck } from './fuse-check.mjs';
import { surfaceBlocks, readSurface, readBackup } from './a2ui.mjs';
import { consistencyChecks, materiasRelacionadas } from './consistencia.mjs';
import { usoA2ui } from './uso-a2ui.mjs';
import { cobertura } from './cobertura.mjs';
import { rollback } from './refazer.mjs';
import { withEmbeds, instagramIds } from './embeds.mjs';
import { socialIds } from './social.mjs';
import { fetchPublic } from './fonte.mjs';
import { lerQuadros, semQuadro, trocaNoConteudo } from './quadros.mjs';
import { withSurface, stripSurface } from './a2ui.mjs';

const [cmd, ...args] = process.argv.slice(2);

// HTML da fonte para embeds e mídia: a página e, com FEED=<url do RSS>, o item do RSS com o mesmo link (site que
// recusa a leitura da página, como o GameSpot com 403, ainda traz os links do post no corpo do RSS).
const lePublico = (url) => fetchPublic(url).then((res) => (res.ok ? res.text() : '')).catch(() => '');
let feedXml;
async function htmlDaFonte(link) {
  const pagina = await lePublico(link);
  if (!process.env.FEED) return pagina;
  feedXml ??= await lePublico(process.env.FEED);
  const caminho = (() => { try { return new URL(link).pathname; } catch { return ''; } })();
  const item = (feedXml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).find((b) => caminho.length > 1 && b.includes(caminho)) || '';
  return `${pagina}\n${item.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')}`;
}
const db = postgres(process.env.DATABASE_URL);

// Tabelas que o site (Vercel) usa e o acesso de cada uma. llm_runs só é lida pelo /admin/ia; visual_* pelo "Nosso banco" do /admin.
const APP_ROLE = 'popcrash_web';
const APP_TABLES = { posts: 'rw', admin_passkeys: 'rw', poll_votes: 'rw', home_pins: 'rw', instagram_conta: 'rw', instagram_posts: 'rw', llm_runs: 'r', visual_assets: 'r', visual_asset_entities: 'r', visual_asset_uses: 'r' };
const POLICY = 'popcrash_web_app';

// Grants e policy do papel do site em cada tabela de APP_TABLES que existe (sem mexer na senha do papel).
async function grantAppTables(tx, only = null) {
  const tables = (await existingAppTables(tx)).filter((t) => !only || only.includes(t));
  for (const t of tables) {
    const privs = APP_TABLES[t] === 'rw' ? 'select, insert, update, delete' : 'select';
    await tx.unsafe(`grant ${privs} on public.${t} to ${APP_ROLE}`);
    await tx.unsafe(`alter table public.${t} enable row level security`);
    await tx.unsafe(`drop policy if exists ${POLICY} on public.${t}`);
    await tx.unsafe(APP_TABLES[t] === 'rw'
      ? `create policy ${POLICY} on public.${t} for all to ${APP_ROLE} using (true) with check (true)`
      : `create policy ${POLICY} on public.${t} for select to ${APP_ROLE} using (true)`);
  }
  return tables;
}

async function existingAppTables(tx) {
  const rows = await tx.unsafe(
    "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname = any($1::text[])",
    [Object.keys(APP_TABLES)],
  );
  return rows.map((r) => r.relname);
}

// DDL da home_pins (Douglas aprovou tabela nova em 15/12). Também roda dentro do app-role.
async function createHomePins(tx) {
  await tx.unsafe(`create table if not exists home_pins (
    post_id   bigint primary key references posts(id) on delete cascade,
    pinned_at timestamptz not null default now()
  )`);
  await tx.unsafe('alter table home_pins enable row level security');
  await tx.unsafe(`do $$ begin
    if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on home_pins from anon; end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on home_pins from authenticated; end if;
  end $$`);
}

// DDL do Instagram no /admin (16/12): conta conectada (token cifrado pelo app) e o que vai por matéria.
// Policy do popcrash_web é ampla (como as outras 'rw') porque só o backoffice, logado, lê e grava essas tabelas.
async function createInstagram(tx) {
  await tx.unsafe(`create table if not exists instagram_conta (
    id             smallint primary key default 1 check (id = 1),
    app_id         text,
    app_secret_enc text,
    token_enc      text,
    token_expira   timestamptz,
    ig_user_id     text,
    username       text,
    atualizado_em  timestamptz not null default now()
  )`);
  await tx.unsafe(`create table if not exists instagram_posts (
    post_id       bigint primary key references posts(id) on delete cascade,
    ativo         boolean not null default false,
    fotos         jsonb not null default '[]'::jsonb,
    enquadrar     text not null default 'preencher' check (enquadrar in ('preencher', 'inteira')),
    legenda       text not null default '',
    estado        text not null default 'rascunho' check (estado in ('rascunho', 'publicando', 'publicado', 'erro')),
    media_id      text,
    permalink     text,
    erro          text,
    publicado_em  timestamptz,
    atualizado_em timestamptz not null default now()
  )`);
  for (const t of ['instagram_conta', 'instagram_posts']) {
    await tx.unsafe(`alter table ${t} enable row level security`);
    await tx.unsafe(`do $$ begin
      if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on ${t} from anon; end if;
      if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on ${t} from authenticated; end if;
    end $$`);
  }
}

try {
  if (cmd === 'instagram-tabelas') {
    // Não mexe na senha do papel do site: cria as tabelas e dá o mesmo acesso das outras tabelas 'rw'.
    const tables = await db.begin(async (tx) => {
      await createInstagram(tx);
      const [{ exists }] = await tx.unsafe('select exists (select 1 from pg_roles where rolname = $1) as exists', [APP_ROLE]);
      return exists ? grantAppTables(tx, ['instagram_conta', 'instagram_posts']) : [];
    });
    console.log(`instagram_conta e instagram_posts prontas; acesso do ${APP_ROLE}: ${tables.join(', ') || 'papel não existe'}`);
  } else if (cmd === 'home-pins') {
    // Não mexe na senha do papel do site: só cria a tabela e dá o mesmo acesso das outras tabelas 'rw'.
    await db.begin(async (tx) => {
      await createHomePins(tx);
      const [{ exists }] = await tx.unsafe('select exists (select 1 from pg_roles where rolname = $1) as exists', [APP_ROLE]);
      if (exists) {
        await tx.unsafe(`grant select, insert, update, delete on public.home_pins to ${APP_ROLE}`);
        await tx.unsafe(`drop policy if exists ${POLICY} on public.home_pins`);
        await tx.unsafe(`create policy ${POLICY} on public.home_pins for all to ${APP_ROLE} using (true) with check (true)`);
      }
    });
    console.log('home_pins pronta');
  } else if (cmd === 'app-grants') {
    // Só leitura nas tabelas visual_* para o papel do site ("Nosso banco" do /admin). Não troca senha nem toca nas outras.
    const visual = Object.keys(APP_TABLES).filter((t) => t.startsWith('visual_'));
    const [{ exists }] = await db.unsafe('select exists (select 1 from pg_roles where rolname = $1) as exists', [APP_ROLE]);
    if (!exists) throw new Error(`papel ${APP_ROLE} não existe; rode app-role`);
    const tables = await db.begin((tx) => grantAppTables(tx, visual));
    console.log(`select + policy ${POLICY} para ${APP_ROLE} em: ${tables.join(', ') || 'nenhuma (tabelas não existem)'}`);
  } else if (cmd === 'app-role') {
    const pw = process.env.APP_DB_PASSWORD ?? '';
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(pw)) throw new Error('APP_DB_PASSWORD precisa ter 32-128 caracteres [A-Za-z0-9_-]');
    const done = await db.begin(async (tx) => {
      const [{ exists }] = await tx.unsafe('select exists (select 1 from pg_roles where rolname = $1) as exists', [APP_ROLE]);
      const lit = `'${pw}'`; // senha validada acima: só [A-Za-z0-9_-], sem aspas
      // No Supabase o postgres não pode ALTER com NOSUPERUSER/NOBYPASSRLS; ao reexecutar só troca a senha.
      await tx.unsafe(exists
        ? `alter role ${APP_ROLE} with login password ${lit}`
        : `create role ${APP_ROLE} with login nosuperuser nobypassrls nocreaterole nocreatedb noinherit password ${lit}`);
      await tx.unsafe(`grant usage on schema public to ${APP_ROLE}`);
      // poll_votes nasce no primeiro voto, mas o papel do site não tem CREATE: cria aqui (mesma DDL de src/lib/poll.ts).
      await tx.unsafe(`create table if not exists poll_votes (
        post_slug  text not null,
        poll       text not null,
        opcao      smallint not null check (opcao between 0 and 3),
        voter      text not null,
        created_at timestamptz not null default now(),
        primary key (post_slug, poll, voter)
      )`);
      await tx.unsafe(`do $$ begin
        if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on poll_votes from anon; end if;
        if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on poll_votes from authenticated; end if;
      end $$`);
      await createHomePins(tx);
      const tables = await grantAppTables(tx);
      const seqs = await tx.unsafe(
        "select s.relname from pg_depend d join pg_class s on s.oid = d.objid and s.relkind = 'S' join pg_class t on t.oid = d.refobjid join pg_namespace n on n.oid = t.relnamespace where n.nspname = 'public' and t.relname = any($1::text[])",
        [tables.filter((t) => APP_TABLES[t] === 'rw')],
      );
      for (const { relname } of seqs) await tx.unsafe(`grant usage, select on sequence public."${relname.replace(/"/g, '""')}" to ${APP_ROLE}`);
      return { tables, seqs: seqs.map((r) => r.relname) };
    });
    const url = new URL(process.env.DATABASE_URL);
    const ref = decodeURIComponent(url.username).split('.')[1]; // pooler do Supabase: usuário = papel.ref_do_projeto
    url.username = ref ? `${APP_ROLE}.${ref}` : APP_ROLE;
    url.password = 'SENHA';
    console.log(JSON.stringify({ role: APP_ROLE, ...done, app_database_url: url.toString() }, null, 1));
  } else if (cmd === 'app-role-drop') {
    await db.begin(async (tx) => {
      for (const t of await existingAppTables(tx)) {
        await tx.unsafe(`drop policy if exists ${POLICY} on public.${t}`);
      }
      const [{ exists }] = await tx.unsafe('select exists (select 1 from pg_roles where rolname = $1) as exists', [APP_ROLE]);
      if (exists) {
        await tx.unsafe(`revoke all on all tables in schema public from ${APP_ROLE}`);
        await tx.unsafe(`revoke all on all sequences in schema public from ${APP_ROLE}`);
        await tx.unsafe(`revoke usage on schema public from ${APP_ROLE}`);
        await tx.unsafe(`drop role ${APP_ROLE}`);
      }
    });
    console.log(`papel ${APP_ROLE} removido`);
  } else if (cmd === 'lock-public') {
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
  } else if (cmd === 'show') {
    const ids = args.filter((a) => /^\d{1,12}$/.test(a)).slice(0, 20);
    const rows = await db.unsafe('select id, title, content from posts where id::text = any($1::text[]) order by id', [ids]);
    const resumo = (b) => ({
      component: b.component, apos: b.apos, titulo: b.titulo,
      ...(b.videoId ? { video: b.videoId, rotulo: b.rotulo, outros: (b.outros || []).map((o) => `${o.rotulo}: ${o.titulo} (${o.videoId})`) } : {}),
      ...(b.imagens ? { imagens: b.imagens.map((i) => i.legenda || i.alt) } : {}),
      ...(b.filhos ? { filhos: b.filhos.map(resumo) } : {}),
    });
    for (const r of rows) console.log(JSON.stringify({ id: r.id, title: r.title, blocos: surfaceBlocks(readSurface(r.content)).map(resumo) }, null, 1));
  } else if (cmd === 'find') {
    const q = args.join(' ').slice(0, 80);
    if (q.length < 3) throw new Error('informe o texto (3+ letras)');
    const rows = await db.unsafe("select id, status::text as status, title from posts where title ilike '%' || $1 || '%' order by id desc limit 20", [q]);
    for (const r of rows) console.log(`${r.id} | ${r.status} | ${r.title}`);
  } else if (cmd === 'uso-a2ui') {
    const rows = await db.unsafe("select id, title, niche::text as niche, content from posts where status::text = 'published' order by id");
    console.log(JSON.stringify(usoA2ui(rows), null, 1));
  } else if (cmd === 'dupes') {
    const days = Math.min(Math.max(Number(args[0]) || 7, 1), 90);
    const rows = await db.unsafe(
      "select id, title, source_url, created_at from posts where status::text = 'published' and created_at > now() - make_interval(days => $1)",
      [days],
    );
    const pairs = nearDuplicates(rows);
    for (const { keep, dupe } of pairs) console.log(`fica ${keep.id} | repetida ${dupe.id} | "${dupe.title}" | ${dupe.source_url}`);
    console.log(`${pairs.length} repetida(s) em ${rows.length} publicada(s) nos últimos ${days} dia(s)`);
  } else if (cmd === 'consistencia') {
    // #267, só leitura: roda o validador de consistência nas publicadas dos últimos N dias (padrão 30, máx 180).
    const days = Math.min(Math.max(Number(args[0]) || 30, 1), 180);
    const rows = await db.unsafe(
      "select id, title, excerpt, niche, tags, content, created_at from posts where status::text = 'published' and created_at > now() - make_interval(days => $1) order by id",
      [days],
    );
    let n = 0;
    for (const r of rows) {
      const outras = await materiasRelacionadas(db, r);
      for (const x of consistencyChecks(r, { outras })) { n++; console.log(`${r.id} | ${x.level} | ${x.tipo} | ${x.msg}`); }
    }
    console.log(`${n} achado(s) em ${rows.length} publicada(s) nos últimos ${days} dia(s)`);
  } else if (cmd === 'corrigir') {
    // Correção de fato numa matéria (22/12, post 665: dia da semana e horário errados): troca o texto exato no
    // título, meta, resumo, corpo e quadros. Sem WRITE=1 só mostra quantas trocas faria.
    const [id, de, para] = args;
    if (!/^\d{1,12}$/.test(id || '') || !de || de.length < 3 || para == null) throw new Error('uso: corrigir <id> "<de>" "<para>"');
    const [r] = await db.unsafe('select id, title, meta_description, excerpt, content from posts where id = $1', [Number(id)]);
    if (!r) throw new Error(`post ${id} não existe`);
    const troca = (t) => String(t ?? '').split(de).join(para);
    const trocaOuNulo = (t) => (t == null ? null : troca(t));
    const corpo = trocaNoConteudo(r.content, de, para);
    const n = ['title', 'meta_description', 'excerpt'].reduce((acc, c) => acc + (String(r[c] ?? '').split(de).length - 1), corpo.n);
    if (process.env.WRITE === '1' && n) {
      await db.unsafe('update posts set title = $1, meta_description = $2, excerpt = $3, content = $4, updated_at = now() where id = $5',
        [troca(r.title), trocaOuNulo(r.meta_description), trocaOuNulo(r.excerpt), corpo.content, r.id]);
    }
    console.log(`${process.env.WRITE === '1' ? 'trocado' : 'trocaria'} ${n}x em ${r.id} (${r.title})`);
  } else if (cmd === 'tirar-quadro') {
    // Quadro errado ou sem sentido (26/12: "ficha do filme" num álbum). O número é o do `juiz.mjs ler`. Sem WRITE=1 só mostra.
    const [id, num] = args;
    if (!/^\d{1,12}$/.test(id || '') || !/^\d{1,2}$/.test(num || '')) throw new Error('uso: tirar-quadro <id> <número do quadro>');
    const [r] = await db.unsafe('select id, title, content from posts where id = $1', [Number(id)]);
    if (!r) throw new Error(`post ${id} não existe`);
    const novo = semQuadro(r.content, Number(num));
    if (process.env.WRITE === '1') await db.unsafe('update posts set content = $1, updated_at = now() where id = $2', [novo, r.id]);
    console.log(`${process.env.WRITE === '1' ? 'tirado' : 'tiraria'} de ${r.id} (${r.title}): ${lerQuadros(r.content)[Number(num) - 1]}`);
  } else if (cmd === 'foto-pessoa') {
    // Capa errada no ar (24/12, post 840 com arte de jogo): foto da pessoa pelo Wikidata (P18) -> Commons, só licença livre.
    // Com homônimos a busca por nome não acha: passe o item do Wikidata (foto-pessoa Q123).
    const nome = args.join(' ').slice(0, 80);
    if (nome.length < 2) throw new Error('uso: foto-pessoa <nome> | foto-pessoa <Qid>');
    const { commonsPhoto } = await import('./cast-photos.mjs');
    const qid = /^Q\d{1,12}$/.test(nome) ? nome : undefined;
    const foto = await commonsPhoto(nome, { largura: 1280, qid });
    console.log(foto ? JSON.stringify(foto, null, 1) : 'nenhuma foto (homônimo ou sem P18 livre)');
  } else if (cmd === 'capa') {
    // Troca manual da capa de um post (o crédito no fim do texto se troca com `corrigir`). Sem WRITE=1 só mostra a atual.
    const [id, url] = args;
    if (!/^\d{1,12}$/.test(id || '') || !capaValida(url)) throw new Error('uso: capa <id> <url https de imagem>');
    const [r] = await db.unsafe('select id, title, cover_url from posts where id = $1', [Number(id)]);
    if (!r) throw new Error(`post ${id} não existe`);
    if (process.env.WRITE === '1') await db.unsafe('update posts set cover_url = $1, updated_at = now() where id = $2', [url, r.id]);
    console.log(`${process.env.WRITE === '1' ? 'trocada' : 'atual'} capa de ${r.id} (${r.title}): ${r.cover_url} -> ${url}`);
  } else if (cmd === 'categoria') {
    // Rascunho na categoria errada (25/12: série live-action em animes). Só mexe em rascunho; sem WRITE=1 só mostra a atual.
    const [id, nicho] = args;
    if (!/^\d{1,12}$/.test(id || '') || !NICHES.includes(nicho)) throw new Error(`uso: categoria <id> <${NICHES.join('|')}>`);
    const [r] = await db.unsafe("select id, title, niche::text as niche from posts where id = $1 and status::text in ('draft', 'pending')", [Number(id)]);
    if (!r) throw new Error(`post ${id} não é rascunho`);
    if (process.env.WRITE === '1') await db.unsafe("update posts set niche = $1, updated_at = now() where id = $2 and status::text in ('draft', 'pending')", [nicho, r.id]);
    console.log(`${process.env.WRITE === '1' ? 'trocada' : 'atual'} categoria de ${r.id} (${r.title}): ${r.niche} -> ${nicho}`);
  } else if (cmd === 'unpublish') {
    const ids = args.filter((a) => /^[\w-]{1,64}$/.test(a));
    if (ids.length === 0) throw new Error('informe os ids');
    const rows = await db.unsafe(
      "update posts set status = 'draft' where id::text = any($1::text[]) and status::text = 'published' returning id, title",
      [ids],
    );
    console.log(`despublicados ${rows.length}:`, JSON.stringify(rows));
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
  } else if (cmd === 'cobertura') {
    const dias = Math.min(Math.max(Number(args[0]) || 3650, 1), 3650);
    const rows = await db.unsafe(
      "select id, niche, status::text as status, content from posts where status::text = 'published' and created_at > now() - make_interval(days => $1) order by created_at desc",
      [dias],
    );
    const { posts, ...resumo } = cobertura(rows);
    console.log(JSON.stringify(resumo, null, 1));
    if (args.includes('--posts')) for (const p of posts) console.log(`${p.id} ${p.niche} blocos=${p.blocos} ${p.grafico ? 'G' : '-'}${p.abas ? 'A' : '-'}${p.imagemNoCorpo ? 'I' : '-'} ${p.folhas.join(',')}`);
  } else if (cmd === 'a2ui-rollback') {
    const vi = args.indexOf('--versao');
    const versao = vi >= 0 ? args[vi + 1] : '';
    const ids = args.filter((a) => /^\d{1,12}$/.test(a));
    if (!ids.length && !versao) throw new Error('informe ids ou --versao <v>');
    const rows = ids.length
      ? await db.unsafe("select id, title, content from posts where id::text = any($1::text[]) and content like '%<!--a2ui-ant:%'", [ids])
      : await db.unsafe("select id, title, content from posts where content like '%<!--a2ui-ant:%'");
    const alvo = rows.filter((r) => !versao || readBackup(r.content)?.v === versao);
    for (const r of alvo) {
      const antes = rollback(r.content);
      if (antes === null) continue;
      if (process.env.WRITE === '1') await db.unsafe('update posts set content = $1 where id = $2 and content = $3', [antes, r.id, r.content]);
      console.log(`${process.env.WRITE === '1' ? 'desfeito' : 'desfaria'} ${r.id} (${readBackup(r.content)?.v}) ${r.title}`);
    }
    console.log(`${alvo.length} matéria(s)${process.env.WRITE === '1' ? '' : '; rode com WRITE=1 para gravar'}.`);
  } else if (cmd === 'reprovar-rascunhos') {
    const ate = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
    if (!ate) throw new Error('informe a data limite AAAA-MM-DD');
    // Status de reprovada que o banco aceita (enum, CHECK ou texto livre), igual ao /admin (src/lib/post-status.ts).
    const enumRows = await db.unsafe(
      "select e.enumlabel as v from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_enum e on e.enumtypid = a.atttypid where c.relname = 'posts' and a.attname = 'status'",
    );
    const aceitos = enumRows.map((r) => r.v);
    const reprovado = aceitos.length ? ['archived', 'rejected'].find((v) => aceitos.includes(v)) : 'archived';
    const pendentes = aceitos.length ? ['draft', 'pending'].filter((v) => aceitos.includes(v)) : ['draft', 'pending'];
    if (!reprovado) throw new Error('o banco não tem status de reprovada');
    const rows = await db.unsafe(
      "select id, title, created_at from posts where status::text = any($1::text[]) and created_at < ($2::date + 1) order by created_at",
      [pendentes, ate],
    );
    for (const r of rows) console.log(`${r.id} ${new Date(r.created_at).toISOString().slice(0, 16)} ${r.title}`);
    if (process.env.WRITE === '1' && rows.length) {
      const done = await db.unsafe(
        "update posts set status = $1 where id::text = any($2::text[]) and status::text = any($3::text[]) returning id",
        [reprovado, rows.map((r) => String(r.id)), pendentes],
      );
      console.log(`reprovados ${done.length} rascunho(s) até ${ate} (status ${reprovado}).`);
    } else console.log(`${rows.length} rascunho(s) até ${ate} seriam reprovados (status ${reprovado}). Rode com WRITE=1 para gravar.`);
  } else if (cmd === 'instagram' || cmd === 'redes') {
    const ids = args.filter((a) => /^\d{1,12}$/.test(a)).slice(0, 200);
    const dias = Math.min(Math.max(Number(args[1]) || 30, 1), 3650);
    const rows = args[0] === 'auto'
      ? await db.unsafe("select id, title, content, source_url from posts where status::text = 'published' and created_at > now() - make_interval(days => $1) order by created_at desc limit 300", [dias])
      : await db.unsafe('select id, title, content, source_url from posts where id::text = any($1::text[]) order by id', [ids]);
    let mudou = 0;
    for (const r of rows) {
      const html = await htmlDaFonte(r.source_url);
      // redes (17/12): também X, Bluesky, TikTok, Reddit e Threads (bloco Social).
      if (!instagramIds(html).length && !(cmd === 'redes' && socialIds(html).length)) continue;
      const antes = readSurface(r.content);
      const depois = await withEmbeds(antes, html, fetch, stripSurface(r.content));
      const novos = surfaceBlocks(depois).filter((b) => b.component === 'Instagram' || b.component === 'Social').map((b) => `${b.provedor} @${b.autor || '?'} ${b.midia}`);
      if (depois === antes || !novos.length) continue;
      mudou++;
      if (process.env.WRITE === '1') await db.unsafe('update posts set content = $1 where id = $2 and content = $3', [withSurface(r.content, depois), r.id, r.content]);
      console.log(`${process.env.WRITE === '1' ? 'gravado' : 'gravaria'} ${r.id} ${r.title}: ${novos.join(', ')}`);
    }
    console.log(`${mudou} de ${rows.length} matéria(s) com post do Instagram na fonte${process.env.WRITE === '1' ? '' : '; rode com WRITE=1 para gravar'}.`);
  } else if (cmd === 'fonte-midia') {
    // Vídeo do YouTube e imagens da reportagem original (17/12). Alvo: ids, endereços da fonte ou "auto [dias]".
    // Simula por padrão; WRITE=1 sobe as imagens no R2 e grava.
    const { withFonteMidia } = await import('./fonte-midia.mjs');
    const { uploadStored } = await import('./fallback-covers.mjs');
    const { titleSubject } = await import('./trailer.mjs');
    const write = process.env.WRITE === '1';
    const ids = args.filter((a) => /^\d{1,12}$/.test(a)).slice(0, 200);
    const urls = args.filter((a) => /^https:\/\//.test(a)).slice(0, 50);
    const dias = Math.min(Math.max(Number(args[1]) || 7, 1), 3650);
    const rows = args[0] === 'auto'
      ? await db.unsafe("select id, title, content, source_url from posts where status::text = 'published' and created_at > now() - make_interval(days => $1) order by created_at desc limit 300", [dias])
      : await db.unsafe('select id, title, content, source_url from posts where id::text = any($1::text[]) or source_url = any($2::text[]) order by id', [ids, urls]);
    // Simulação: não sobe nada, só diz o que entraria (URL fictícia com o hash).
    const store = write ? (key, body, type) => uploadStored(key, { body, type }) : async (key) => `https://img.popcrash.com.br/${key}`;
    let mudou = 0;
    for (const r of rows) {
      const html = await htmlDaFonte(r.source_url);
      if (!html) { console.log(`${r.id} ${r.title}: fonte fora (${r.source_url})`); continue; }
      const antes = readSurface(r.content);
      const depois = await withFonteMidia(antes, html, { link: r.source_url, subjects: [titleSubject(r.title)], store, fetchImg: fetchPublic, fetchFn: fetchPublic, log: (m) => console.log(m) });
      if (depois === antes) { console.log(`${r.id} ${r.title}: nada novo na fonte`); continue; }
      mudou++;
      if (write) await db.unsafe('update posts set content = $1 where id = $2 and content = $3', [withSurface(r.content, depois), r.id, r.content]);
      const novos = surfaceBlocks(depois).map((b) => b.component).join(', ');
      console.log(`${write ? 'gravado' : 'gravaria'} ${r.id} ${r.title}: [${novos}]`);
    }
    console.log(`${mudou} de ${rows.length} matéria(s) ganham mídia da fonte${write ? '' : '; rode com WRITE=1 para gravar'}.`);
  } else if (cmd === 'banco-imagens') {
    const { ingestPost } = await import('./visual/bank.mjs');
    const { uploadStored } = await import('./fallback-covers.mjs');
    const dias = Math.min(Math.max(Number(args[0]) || 3650, 1), 3650);
    const write = process.env.WRITE === '1';
    // Banco de prod não tem as colunas de crédito: o crédito sai do fim do texto (coverCandidate).
    const cols = new Set((await db.unsafe("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'posts'")).map((c) => c.column_name));
    const extra = ['cover_credit', 'cover_license', 'cover_source_url'].filter((c) => cols.has(c)).map((c) => `, ${c}`).join('');
    const rows = await db.unsafe(
      `select id, niche::text as niche, title, tags, source_url, content, cover_url${extra} from posts
        where status::text = 'published' and created_at > now() - make_interval(days => $1) order by created_at asc`,
      [dias],
    );
    const tot = { novas: 0, reaproveitadas: 0, erros: 0, repetidas: [] };
    for (const r of rows) {
      const s = await ingestPost(db, r, { dry: !write, store: (key, body, type) => uploadStored(key, { body, type }), log: (m) => console.log(m) });
      for (const k of ['novas', 'reaproveitadas', 'erros']) tot[k] += s[k];
      tot.repetidas.push(...s.repetidas.map((o) => `${r.id}=${o}`));
    }
    const [dup] = await db.unsafe("select count(*)::int as n from (select cover_url from posts where status::text = 'published' and coalesce(cover_url, '') <> '' and cover_url not like '%popcrash.com.br/%' group by cover_url having count(*) > 1) x");
    console.log(`${rows.length} matéria(s): ${tot.novas} imagem(ns) ${write ? 'novas' : 'entrariam'}, ${tot.reaproveitadas} já no banco, ${tot.erros} erro(s).`);
    console.log(`Capas repetidas (pHash): ${tot.repetidas.join(', ') || 'nenhuma'}; mesmo endereço em mais de uma matéria: ${dup.n}.${write ? '' : ' Rode com WRITE=1 para gravar.'}`);
  } else if (cmd === 'cliques') {
    const r = await carregarCliques({ db });
    console.log(r ? JSON.stringify(r, null, 1) : 'sem dados (confira GOOGLE_SA_JSON e o acesso da conta de serviço no Search Console/GA4)');
  } else if (cmd === 'fuse-check') {
    await fuseCheck(db, Number(args[0]), args.slice(1).join(' '));
  } else {
    console.error('uso: list [horas] | cliques | instagram|redes <id> ...|auto [dias] | fonte-midia <id|url> ...|auto [dias] | cobertura [dias] [--posts] | reprovar-rascunhos <AAAA-MM-DD> | a2ui-rollback <id> ...|--versao <v> | delete <id> ... | reset-covers [horas] | reset-cover <id> ... | gj-doc <id> ...|auto [n] | gj-undo <id> ...');
    process.exitCode = 1;
  }
} finally {
  await db.end();
}
