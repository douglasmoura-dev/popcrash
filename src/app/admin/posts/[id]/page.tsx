import Link from 'next/link';
import type { Row } from 'postgres';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { safeUrl } from '@/lib/html';
import { renderContent } from '@/lib/render';
import { A2uiBlocks, splitContent } from '@/components/A2uiBlocks';
import { NicheTag } from '@/components/PostCard';
import { ArticleCover } from '@/components/ArticleCover';
import { formatDate, isoDate } from '@/components/niches';
import { PUBLISHED, pendingStatus, postsSchema, rejectedStatus } from '@/lib/post-status';
import { searchCovers, type CoverOption } from '@/lib/cover-search';
import { setCover, setMontage, setStatus } from '../../actions';
import '../../admin.css';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;
export const metadata = { title: 'Pré-visualizar', robots: { index: false, follow: false } };

const LABEL: Record<string, string> = { published: 'Publicada', draft: 'Pendente', pending: 'Pendente', archived: 'Reprovada', rejected: 'Reprovada' };

type Post = Row;

async function StatusBar({ id, post }: { id: number; post: Post }) {
  const schema = await postsSchema();
  const status = String(post.status ?? '');
  const rejected = rejectedStatus(schema);
  const pending = pendingStatus(schema);
  const isPublished = status === PUBLISHED;
  return (
    <form action={setStatus} className="adm-actions adm-bar">
      <input type="hidden" name="id" value={id} />
      {!isPublished && <button name="action" value="approve" className="adm-btn adm-approve">Aprovar e publicar</button>}
      {rejected && status !== rejected && <button name="action" value="reject" className="adm-btn adm-reject">Reprovar</button>}
      {isPublished && pending && <button name="action" value="pending" className="adm-btn">Despublicar (volta a pendente)</button>}
      {isPublished && <a href={`/posts/${post.slug}`} target="_blank" rel="noopener noreferrer" className="adm-btn">Ver no site</a>}
    </form>
  );
}

function Preview({ post }: { post: Post }) {
  const coverUrl = safeUrl(post.cover_url);
  const body = splitContent(post.content);
  const sourceUrl = safeUrl(post.source_url);
  return (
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
      <div className="prose">{renderContent(body.html)}</div>
      <A2uiBlocks blocks={body.blocks} />
      {sourceUrl && (
        <p className="source">
          Fonte: <a href={sourceUrl} target="_blank" rel="noopener noreferrer">{sourceUrl}</a>
        </p>
      )}
    </article>
  );
}

function CoverOptionCard({ id, c }: { id: number; c: CoverOption }) {
  return (
    <form action={setCover} className="adm-option">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="cover_url" value={c.cover_url} />
      <input type="hidden" name="cover_credit" value={c.cover_credit} />
      <input type="hidden" name="cover_license" value={c.cover_license} />
      <input type="hidden" name="cover_source_url" value={c.cover_source_url ?? ''} />
      <img src={c.cover_url} alt={c.label} loading="lazy" />
      <p title={c.cover_credit}>{c.label || c.cover_credit}</p>
      <button className="adm-btn adm-approve">Usar esta</button>
      <label className="adm-pick">
        <input type="checkbox" name="pick" form="montar"
          value={JSON.stringify({ u: c.cover_url, c: c.cover_credit, l: c.cover_license, s: c.cover_source_url ?? '' })} />
        Montar
      </label>
    </form>
  );
}

async function CoverPicker({ id, title, q, erro }: { id: number; title: string; q: string; erro?: string }) {
  // Vários assuntos separados por + ou ; (ex.: "Embracer + EA + Ubisoft"): busca cada um, para montar a capa.
  const terms = [...new Set(q.split(/\s*[+;]\s*/).map((t) => t.trim()).filter(Boolean))].slice(0, 3);
  const results = (await Promise.all(terms.map(async (t) => (await searchCovers(t))
    .map((r) => ({ ...r, source: terms.length > 1 ? `${t} · ${r.source}` : r.source }))))).flat();
  return (
    <section className="adm-covers" id="capa">
      <h2>Trocar capa</h2>
      {erro && <p className="adm-error" role="alert">Não troquei a capa: {erro}</p>}
      <form method="get" action={`/admin/posts/${id}#capa`} className="adm-search">
        <input name="q" defaultValue={q || title} placeholder="Nome do jogo, filme, série… (vários: A + B + C)" />
        <button className="adm-btn">Buscar nos bancos de imagem</button>
      </form>
      {results.length > 0 && (
        <form id="montar" action={setMontage} className="adm-montage">
          <input type="hidden" name="id" value={id} />
          <span>Marque 2 ou 3 imagens em &quot;Montar&quot; (ex.: uma de cada empresa) para juntar lado a lado.</span>
          <button className="adm-btn adm-approve">Montar capa com as marcadas</button>
        </form>
      )}
      {results.map((r) => (
        <div key={r.source} className="adm-source">
          <h3>{r.source} <small>{r.error ? `erro: ${r.error}` : `${r.items.length} resultado(s)`}</small></h3>
          <div className="adm-grid">
            {r.items.map((c) => <CoverOptionCard key={c.cover_url} id={id} c={c} />)}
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
  );
}

export default async function PreviewPage({ params, searchParams }: { params: { id: string }; searchParams: { q?: string; erro?: string } }) {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [post] = await db.unsafe('SELECT *, status::text AS status FROM posts WHERE id = $1', [id]);
  if (!post) notFound();
  const status = String(post.status ?? '');
  return (
    <main className="adm">
      <header className="adm-top">
        <Link href="/admin" className="adm-link">← Voltar</Link>
        <span className={`adm-status adm-status-${status}`}>{LABEL[status] ?? status}</span>
      </header>
      <StatusBar id={id} post={post} />
      <Preview post={post} />
      <CoverPicker id={id} title={String(post.title)} q={(searchParams.q ?? '').trim()} erro={searchParams.erro?.slice(0, 200)} />
    </main>
  );
}
