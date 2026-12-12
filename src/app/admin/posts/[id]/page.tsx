import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { safeUrl } from '@/lib/html';
import { renderContent } from '@/lib/render';
import { NicheTag } from '@/components/PostCard';
import { ArticleCover } from '@/components/ArticleCover';
import { formatDate, isoDate } from '@/components/niches';
import { PUBLISHED, pendingStatus, postsSchema, rejectedStatus } from '@/lib/post-status';
import { searchCovers } from '@/lib/cover-search';
import { setCover, setStatus } from '../../actions';
import '../../admin.css';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;
export const metadata = { title: 'Pré-visualizar', robots: { index: false, follow: false } };

const LABEL: Record<string, string> = { published: 'Publicada', draft: 'Pendente', pending: 'Pendente', archived: 'Reprovada', rejected: 'Reprovada' };

export default async function PreviewPage({ params, searchParams }: { params: { id: string }; searchParams: { q?: string } }) {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [post] = await db.unsafe('SELECT *, status::text AS status FROM posts WHERE id = $1', [id]);
  if (!post) notFound();

  const schema = await postsSchema();
  const status = String(post.status ?? '');
  const coverUrl = safeUrl(post.cover_url);
  const sourceUrl = safeUrl(post.source_url);
  const q = (searchParams.q ?? '').trim();
  const results = q ? await searchCovers(q) : [];

  return (
    <main className="adm">
      <header className="adm-top">
        <Link href="/admin" className="adm-link">← Voltar</Link>
        <span className={`adm-status adm-status-${status}`}>{LABEL[status] ?? status}</span>
      </header>

      <form action={setStatus} className="adm-actions adm-bar">
        <input type="hidden" name="id" value={id} />
        {status !== PUBLISHED && <button name="action" value="approve" className="adm-btn adm-approve">Aprovar e publicar</button>}
        {status !== rejectedStatus(schema) && rejectedStatus(schema) && (
          <button name="action" value="reject" className="adm-btn adm-reject">Reprovar</button>
        )}
        {status === PUBLISHED && pendingStatus(schema) && (
          <button name="action" value="pending" className="adm-btn">Despublicar (volta a pendente)</button>
        )}
        {status === PUBLISHED && <a href={`/posts/${post.slug}`} target="_blank" rel="noopener noreferrer" className="adm-btn">Ver no site</a>}
      </form>

      <article className="article adm-preview">
        <header className="article-head">
          <NicheTag niche={post.niche} />
          <h1>{post.title}</h1>
          {post.excerpt && <p className="lead">{post.excerpt}</p>}
          <div className="article-meta">
            <time dateTime={isoDate(post.created_at)}>{formatDate(post.created_at, true)}</time>
          </div>
        </header>
        {coverUrl ? <ArticleCover post={post} url={coverUrl} /> : <p className="adm-warn">Matéria sem capa.</p>}
        <div className="prose">{renderContent(post.content)}</div>
        {sourceUrl && (
          <p className="source">
            Fonte: <a href={sourceUrl} target="_blank" rel="noopener noreferrer">{sourceUrl}</a>
          </p>
        )}
      </article>

      <section className="adm-covers" id="capa">
        <h2>Trocar capa</h2>
        <form method="get" action={`/admin/posts/${id}#capa`} className="adm-search">
          <input name="q" defaultValue={q || post.title} placeholder="Nome do jogo, filme, série…" />
          <button className="adm-btn">Buscar nos bancos de imagem</button>
        </form>

        {results.map((r) => (
          <div key={r.source} className="adm-source">
            <h3>{r.source} <small>{r.error ? `erro: ${r.error}` : `${r.items.length} resultado(s)`}</small></h3>
            <div className="adm-grid">
              {r.items.map((c) => (
                <form key={c.cover_url} action={setCover} className="adm-option">
                  <input type="hidden" name="id" value={id} />
                  <input type="hidden" name="cover_url" value={c.cover_url} />
                  <input type="hidden" name="cover_credit" value={c.cover_credit} />
                  <input type="hidden" name="cover_license" value={c.cover_license} />
                  <input type="hidden" name="cover_source_url" value={c.cover_source_url ?? ''} />
                  <img src={c.cover_url} alt={c.label} loading="lazy" />
                  <p title={c.cover_credit}>{c.label || c.cover_credit}</p>
                  <button className="adm-btn adm-approve">Usar esta</button>
                </form>
              ))}
            </div>
          </div>
        ))}

        <details className="adm-manual">
          <summary>Colar link de imagem manualmente</summary>
          <form action={setCover} className="adm-fields">
            <input type="hidden" name="id" value={id} />
            <input name="cover_url" type="url" placeholder="https://… (link da imagem)" required />
            <input name="cover_credit" placeholder="Crédito (ex.: Fulano / Wikimedia Commons)" required />
            <input name="cover_license" placeholder="Licença (ex.: CC BY-SA 4.0, material de divulgação)" />
            <input name="cover_source_url" type="url" placeholder="Página de origem (opcional)" />
            <button className="adm-btn adm-approve">Salvar capa</button>
          </form>
        </details>
      </section>
    </main>
  );
}
