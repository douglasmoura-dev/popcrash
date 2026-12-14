import Link from 'next/link';
import { db } from '@/lib/db';
import { safeUrl } from '@/lib/html';
import { formatDate, nicheLabel } from '@/components/niches';
import { PUBLISHED, pendingStatus, postsSchema, rejectedStatus } from '@/lib/post-status';
import { approvePost, logout, rejectPost, setStatus } from './actions';
import { PasskeyButton } from './login/passkey/PasskeyClient';
import './admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Backoffice', robots: { index: false, follow: false } };

const TABS = [
  { key: 'pendentes', label: 'Pendentes' },
  { key: 'publicadas', label: 'Publicadas' },
  { key: 'reprovadas', label: 'Reprovadas' },
] as const;

export default async function AdminPage(props: { searchParams: Promise<{ s?: string; q?: string }> }) {
  const searchParams = await props.searchParams;
  const schema = await postsSchema();
  const statusOf = { pendentes: pendingStatus(schema), publicadas: PUBLISHED, reprovadas: rejectedStatus(schema) };
  const tab = TABS.find((t) => t.key === searchParams.s)?.key ?? 'pendentes';
  const status = statusOf[tab];

  const counts = new Map<string, number>(
    (await db`SELECT status::text AS s, COUNT(*)::int AS n FROM posts GROUP BY 1`).map((r) => [String(r.s), Number(r.n)]),
  );
  const q = (searchParams.q ?? '').trim().slice(0, 100);
  // Filtro por título (ILIKE parametrizado; % e _ do texto viram literais).
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = status
    ? await db.unsafe(
        'SELECT id, title, slug, excerpt, cover_url, niche, created_at FROM posts WHERE status::text = $1 AND title ILIKE $2 ORDER BY created_at DESC LIMIT 100',
        [status, like],
      )
    : [];
  const back = `/admin?s=${tab}`;

  return (
    <main className="adm">
      <header className="adm-top">
        <h1>PopCrash · Backoffice</h1>
        <div className="adm-actions">
          <Link href="/admin/ia" className="adm-link">IA: custo e qualidade</Link>
          <PasskeyButton mode="register" label="Adicionar passkey" next="/admin" />
          <form action={logout}><button className="adm-link">Sair</button></form>
        </div>
      </header>

      {!pendingStatus(schema) && (
        <p className="adm-warn">O banco não aceita status de rascunho: as matérias novas continuam indo direto ao ar.</p>
      )}

      <nav className="adm-tabs">
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin?s=${t.key}`} className={t.key === tab ? 'is-active' : ''}>
            {t.label} ({statusOf[t.key] ? (counts.get(statusOf[t.key]!) ?? 0) : '–'})
          </Link>
        ))}
      </nav>

      <form method="get" action="/admin" className="adm-search">
        <input type="hidden" name="s" value={tab} />
        <input name="q" defaultValue={q} placeholder="Filtrar pelo título" />
        <button className="adm-btn">Filtrar</button>
      </form>

      {rows.length === 0 && <p className="adm-empty">Nada por aqui.</p>}

      <ul className="adm-list">
        {rows.map((p) => {
          const cover = safeUrl(p.cover_url);
          return (
            <li key={p.id} className="adm-item">
              <Link href={`/admin/posts/${p.id}`} className="adm-thumb">
                {cover ? <img src={cover} alt="" loading="lazy" /> : <span>sem capa</span>}
              </Link>
              <div className="adm-info">
                <Link href={`/admin/posts/${p.id}`} className="adm-title">{p.title}</Link>
                <p className="adm-meta">{p.niche ? nicheLabel(p.niche) : 'sem categoria'} · {formatDate(p.created_at, true)}</p>
                {p.excerpt && <p className="adm-excerpt">{p.excerpt}</p>}
              </div>
              <form action={setStatus} className="adm-actions">
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="back" value={back} />
                <Link href={`/admin/posts/${p.id}`} className="adm-btn">Pré-visualizar</Link>
                {tab !== 'publicadas' && <button formAction={approvePost} className="adm-btn adm-approve">Aprovar</button>}
                {tab !== 'reprovadas' && rejectedStatus(schema) && (
                  <button formAction={rejectPost} className="adm-btn adm-reject">Reprovar</button>
                )}
              </form>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
