import Link from 'next/link';
import { db } from '@/lib/db';
import { safeUrl } from '@/lib/html';
import { formatDate, nicheLabel } from '@/components/niches';
import { PUBLISHED, pendingStatus, postsSchema, rejectedStatus } from '@/lib/post-status';
import { approvePost, pinPost, rejectPost, setStatus, unpinPost } from './actions';
import { pinnedIds } from '@/lib/home-pins';
import { AdminShell } from './_ui/AdminShell';
import './admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Backoffice', robots: { index: false, follow: false } };

const TABS = [
  { key: 'pendentes', label: 'Para revisar', hint: 'Matérias novas esperando aprovação. Abra uma para revisar capa e texto.' },
  { key: 'publicadas', label: 'Publicadas', hint: 'No ar. Abra para trocar capa, editar ou despublicar. Fixar na home põe a matéria no topo do carrossel até você desafixar.' },
  { key: 'reprovadas', label: 'Reprovadas', hint: 'Fora do ar. Dá para aprovar de novo.' },
] as const;

export default async function AdminPage(props: { searchParams: Promise<{ s?: string; q?: string }> }) {
  const searchParams = await props.searchParams;
  const schema = await postsSchema();
  const statusOf = { pendentes: pendingStatus(schema), publicadas: PUBLISHED, reprovadas: rejectedStatus(schema) };
  const tab = TABS.find((t) => t.key === searchParams.s)?.key ?? 'pendentes';
  const status = statusOf[tab];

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
  const pins = tab === 'publicadas' ? new Set(await pinnedIds()) : new Set<number>();

  const current = TABS.find((t) => t.key === tab)!;

  return (
    <AdminShell active={tab}>
      <header className="adm-head">
        <div>
          <h1>{current.label}</h1>
          <p className="adm-hint">{current.hint}</p>
        </div>
        <form method="get" action="/admin" className="adm-search">
          <input type="hidden" name="s" value={tab} />
          <input name="q" type="search" defaultValue={q} placeholder="Buscar pelo título" />
          <button className="adm-btn">Buscar</button>
        </form>
      </header>

      {!pendingStatus(schema) && (
        <p className="adm-warn">O banco não aceita status de rascunho: as matérias novas continuam indo direto ao ar.</p>
      )}

      {rows.length === 0 && <p className="adm-empty">{q ? 'Nada com esse título.' : tab === 'pendentes' ? 'Fila vazia. Nada para revisar agora.' : 'Nada por aqui.'}</p>}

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
                <p className="adm-meta">{pins.has(Number(p.id)) && <strong>📌 Fixada na home · </strong>}{p.niche ? nicheLabel(p.niche) : 'sem categoria'} · {formatDate(p.created_at, true)}</p>
                {p.excerpt && <p className="adm-excerpt">{p.excerpt}</p>}
              </div>
              <form action={setStatus} className="adm-actions">
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="back" value={back} />
                <Link href={`/admin/posts/${p.id}`} className="adm-btn adm-primary">Revisar</Link>
                {tab === 'publicadas' && (pins.has(Number(p.id))
                  ? <button formAction={unpinPost} className="adm-btn">Desafixar</button>
                  : <button formAction={pinPost} className="adm-btn">Fixar na home</button>)}
                {tab !== 'publicadas' && <button formAction={approvePost} className="adm-btn adm-approve">Aprovar</button>}
                {tab !== 'reprovadas' && rejectedStatus(schema) && (
                  <button formAction={rejectPost} className="adm-btn adm-reject">Reprovar</button>
                )}
              </form>
            </li>
          );
        })}
      </ul>
    </AdminShell>
  );
}
