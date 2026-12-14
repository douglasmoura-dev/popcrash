import Link from 'next/link';
import { SITE_URL } from '@/lib/seo';
import type { Row } from 'postgres';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { safeUrl } from '@/lib/html';
import { renderContent } from '@/lib/render';
import { MateriaBody, splitContent } from '@/components/A2uiBlocks';
import { NicheTag } from '@/components/PostCard';
import { ArticleCover } from '@/components/ArticleCover';
import { formatDate, isoDate } from '@/components/niches';
import { PUBLISHED, pendingStatus, postsSchema, rejectedStatus } from '@/lib/post-status';
import { searchCovers } from '@/lib/cover-search';
import { coverKeywords } from '@/lib/cover-keywords';
import { CoverStudio } from './CoverStudio';
import { PontosEditor } from './PontosEditor';
import { leaves } from '../../../../../scripts/a2ui-catalog.mjs';
import { aiCoverReady } from '@/lib/ai-cover';
import { r2Ready } from '@/lib/r2';
import { approvePost, editBlock, editTextAction, rejectPost, setStatus, unpublishPost } from '../../actions';
import { bodyForEdit, editorialChecks, editorialStructure, provenance } from '../../../../../scripts/editorial.mjs';
import { paragraphs } from '../../../../../scripts/visual-plan.mjs';
import { AdminShell } from '../../_ui/AdminShell';
import '../../admin.css';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export const metadata = { title: 'Pré-visualizar', robots: { index: false, follow: false } };

const LABEL: Record<string, string> = { published: 'Publicada', draft: 'Pendente', pending: 'Pendente', archived: 'Reprovada', rejected: 'Reprovada' };

type Post = Row;
type CoverGroup = Parameters<typeof CoverStudio>[0]['groups'][number];

// Ações da matéria. Aprovar/Reprovar seguem para a próxima da fila, para revisar em sequência.
async function StatusBar({ id, post, next }: { id: number; post: Post; next: string }) {
  const schema = await postsSchema();
  const status = String(post.status ?? '');
  const rejected = rejectedStatus(schema);
  const pending = pendingStatus(schema);
  const isPublished = status === PUBLISHED;
  return (
    <form action={setStatus} className="adm-actions">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={next} />
      {isPublished && <a href={`${SITE_URL}/posts/${post.slug}`} target="_blank" rel="noopener noreferrer" className="adm-btn">Ver no site ↗</a>}
      {isPublished && pending && <button formAction={unpublishPost} className="adm-btn">Despublicar</button>}
      {rejected && status !== rejected && <button formAction={rejectPost} className="adm-btn adm-reject">Reprovar</button>}
      {!isPublished && <button formAction={approvePost} className="adm-btn adm-approve">Aprovar e publicar</button>}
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
      <MateriaBody nodes={renderContent(body.html)} blocks={body.blocks} evidence />
      {sourceUrl && (
        <p className="source">
          Fonte: <a href={sourceUrl} target="_blank" rel="noopener noreferrer">{sourceUrl}</a>
        </p>
      )}
    </article>
  );
}

// Checagem editorial: o que impede ou pede atenção antes de aprovar (capa, crédito, fonte, dado sem evidência).
function Checks({ post }: { post: Post }) {
  const { ok, issues } = editorialChecks(post);
  return (
    <section className="adm-checks" aria-label="Checagem editorial">
      <h2>{ok ? (issues.length ? 'Pronta, com avisos' : 'Pronta para publicar') : 'Não publicar ainda'}</h2>
      {issues.length > 0 && (
        <ul>
          {issues.map((x, i) => <li key={i} className={`adm-check-${x.level}`}>{x.level === 'bloqueia' ? 'Bloqueia' : 'Aviso'}: {x.msg}</li>)}
        </ul>
      )}
    </section>
  );
}

// Estrutura do documento editorial (#93): intenção e seções com papel; "legado" = migrado na hora, não gravado.
function Structure({ post }: { post: Post }) {
  const e = editorialStructure(post);
  if (!e) return null;
  return (
    <details className="adm-checks" aria-label="Estrutura editorial">
      <summary><strong>Estrutura:</strong> {e.intencao} · {e.origem === 'documento' ? 'documento gravado' : 'migrado do texto (não gravado)'}</summary>
      <ol>
        {e.secoes.map((s: { papel: string; titulo?: string; blocos: string[] }, i: number) => (
          <li key={i}><strong>{s.papel}</strong>{s.titulo ? ` — ${s.titulo}` : ''}: {s.blocos.join(', ')}</li>
        ))}
      </ol>
    </details>
  );
}

// Editor do texto: título, linha fina e corpo em HTML simples (p, h2, h3, listas, negrito, itálico, citação).
function TextEditor({ id, post, erro }: { id: number; post: Post; erro?: string }) {
  return (
    <section className="adm-blocks" id="texto">
      <h2>Texto</h2>
      {erro && <p className="adm-error" role="alert">Não salvei o texto: {erro}</p>}
      <form action={editTextAction} className="adm-fields adm-text">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="version" value={String(post.content_version ?? '')} />
        <label>Título <input name="title" defaultValue={String(post.title ?? '')} maxLength={200} required /></label>
        <label>Linha fina <textarea name="excerpt" defaultValue={String(post.excerpt ?? '')} rows={2} maxLength={400} /></label>
        <label>Corpo (HTML simples; blocos e crédito da capa são mantidos)
          <textarea name="body" defaultValue={bodyForEdit(post.content)} rows={18} />
        </label>
        <button className="adm-btn adm-approve">Salvar texto</button>
      </form>
    </section>
  );
}

// Editor dos blocos A2UI: ordem, posição no texto (depois de qual parágrafo), remoção e proveniência de cada um.
function BlockEditor({ id, post, erro }: { id: number; post: Post; erro?: string }) {
  const { html, blocks } = splitContent(post.content);
  if (!blocks.length) return <p className="adm-empty">Esta matéria não tem blocos interativos.</p>;
  const total = paragraphs(html).length;
  const version = String(post.content_version ?? '');
  const Op = ({ i, op, label, disabled }: { i: number; op: string; label: string; disabled?: boolean }) => (
    <form action={editBlock}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="index" value={i} />
      <input type="hidden" name="op" value={op} />
      <button className={`adm-btn${op === 'remove' ? ' adm-reject' : ''}`} disabled={disabled}>{label}</button>
    </form>
  );
  return (
    <section className="adm-blocks" id="blocos">
      <h2>Blocos da matéria</h2>
      {erro && <p className="adm-error" role="alert">Não editei o bloco: {erro}</p>}
      <ol>
        {blocks.map((b: Record<string, any>, i: number) => {
          const p = provenance(b);
          return (
            <li key={i} className="adm-block">
              <div className="adm-block-head">
                <strong>{i + 1}. {b.component}</strong>
                {(b.titulo || b.nome || b.pergunta) && <span>{b.titulo || b.nome || b.pergunta}</span>}
                <span className={`adm-prov adm-prov-${p.kind}`}>{p.label}</span>
              </div>
              <p className="adm-block-src">
                {b.licenca ?? 'Licença não gravada'}
                {safeUrl(b.fonte) && <> · <a href={safeUrl(b.fonte)!} target="_blank" rel="noopener noreferrer">fonte do bloco</a></>}
              </p>
              <div className="adm-actions">
                <Op i={i} op="up" label="↑ Subir" disabled={i === 0} />
                <Op i={i} op="down" label="↓ Descer" disabled={i === blocks.length - 1} />
                <form action={editBlock} className="adm-apos">
                  <input type="hidden" name="id" value={id} />
                  <input type="hidden" name="version" value={version} />
                  <input type="hidden" name="index" value={i} />
                  <label>Depois do parágrafo{' '}
                    <input name="value" type="number" min={0} max={total} defaultValue={Number.isInteger(b.apos) ? b.apos : ''} required />
                  </label>
                  <input type="hidden" name="op" value="apos" />
                  <button className="adm-btn">Mover</button>
                </form>
                <Op i={i} op="remove" label="Remover" />
              </div>
              {(() => {
                const a = leaves([b]).find((f: Record<string, any>) => f.component === 'ImagemAnotada');
                return a?.figura?.url ? <PontosEditor id={id} version={version} index={i} url={a.figura.url} alt={a.figura.alt} pontos={a.pontos} action={editBlock} /> : null;
              })()}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

async function CoverPicker({ id, post, q: typed, erro }: { id: number; post: Post; q?: string; erro?: string }) {
  // Sem busca digitada: já busca sozinho pelas palavras-chave do assunto (tags/nomes próprios), não pelo título inteiro.
  const q = typed?.trim() || coverKeywords(post);
  // Vários assuntos separados por + ou ; (ex.: "Embracer + EA"): busca cada um, para montar a capa dividida.
  const terms = [...new Set(q.split(/\s*[+;]\s*/).map((t) => t.trim()).filter(Boolean))].slice(0, 3);
  const groups = (await Promise.all(terms.map(async (t) => (await searchCovers(t))
    .map((r) => ({ ...r, term: t, base: r.source, source: terms.length > 1 ? `${t} · ${r.source}` : r.source }))))).flat();
  const url = safeUrl(post.cover_url);
  return (
    <CoverStudio id={id} q={q} title={String(post.title)} erro={erro} groups={groups as CoverGroup[]}
      current={url ? { url, credit: String(post.cover_credit ?? '') } : null} aiReady={aiCoverReady()} r2={r2Ready()} />
  );
}

const ABAS = [
  { key: 'revisar', label: 'Revisar' },
  { key: 'capa', label: 'Capa' },
  { key: 'texto', label: 'Texto' },
  { key: 'blocos', label: 'Blocos' },
] as const;
type Aba = (typeof ABAS)[number]['key'];

const SECTION: Record<string, 'pendentes' | 'publicadas' | 'reprovadas'> = {
  published: 'publicadas', draft: 'pendentes', pending: 'pendentes', archived: 'reprovadas', rejected: 'reprovadas',
};

export default async function PreviewPage(
  props: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; q?: string; erro?: string; erro_bloco?: string; erro_status?: string; erro_texto?: string }> }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [post] = await db.unsafe('SELECT *, status::text AS status, md5(content) AS content_version FROM posts WHERE id = $1', [id]);
  if (!post) notFound();
  const status = String(post.status ?? '');
  const section = SECTION[status] ?? 'pendentes';
  const aba: Aba = ABAS.find((a) => a.key === searchParams.aba)?.key
    ?? (searchParams.erro || searchParams.q ? 'capa' : searchParams.erro_bloco ? 'blocos' : searchParams.erro_texto ? 'texto' : 'revisar');

  // Próxima pendente (a mais nova depois desta): depois de aprovar/reprovar, segue para ela.
  const pending = pendingStatus(await postsSchema());
  const [nextRow] = pending
    ? await db.unsafe(
        `SELECT id FROM posts WHERE status::text = $1 AND id <> $2
         ORDER BY (created_at < $3) DESC, created_at DESC LIMIT 1`,
        [pending, id, post.created_at],
      )
    : [];
  const next = nextRow ? `/admin/posts/${nextRow.id}` : '/admin?s=pendentes';
  const nBlocks = splitContent(post.content).blocks.length;
  const { ok, issues } = editorialChecks(post);

  return (
    <AdminShell active={section}>
      <div className="adm-post-head">
        <div className="adm-crumbs">
          <Link href={`/admin?s=${section}`} className="adm-link">← {section === 'pendentes' ? 'Para revisar' : section === 'publicadas' ? 'Publicadas' : 'Reprovadas'}</Link>
          <span className={`adm-status adm-status-${status}`}>{LABEL[status] ?? status}</span>
          <span className={ok ? (issues.length ? 'adm-pill-warn' : 'adm-pill-ok') : 'adm-pill-bad'}>
            {ok ? (issues.length ? `${issues.length} aviso(s)` : 'Pronta') : 'Falta coisa'}
          </span>
          {section === 'pendentes' && nextRow && <Link href={next} className="adm-link adm-next">Pular para a próxima →</Link>}
        </div>
        <h1 className="adm-post-title">{post.title}</h1>
        <div className="adm-post-bar">
          <nav className="adm-tabs" aria-label="Partes da matéria">
            {ABAS.map((a) => (
              <Link key={a.key} href={`/admin/posts/${id}?aba=${a.key}`} className={a.key === aba ? 'is-active' : ''}>
                {a.label}{a.key === 'blocos' && nBlocks ? ` (${nBlocks})` : ''}{a.key === 'capa' && !post.cover_url ? ' ⚠' : ''}
              </Link>
            ))}
          </nav>
          <StatusBar id={id} post={post} next={section === 'pendentes' ? next : `/admin/posts/${id}`} />
        </div>
      </div>
      {searchParams.erro_status && <p className="adm-error" role="alert">{searchParams.erro_status.slice(0, 200)}</p>}
      <div className="adm-layout">
        <div className="adm-main">
          {aba === 'revisar' && <Preview post={post} />}
          {aba === 'capa' && <CoverPicker id={id} post={post} q={searchParams.q} erro={searchParams.erro?.slice(0, 200)} />}
          {aba === 'texto' && <TextEditor id={id} post={post} erro={searchParams.erro_texto?.slice(0, 200)} />}
          {aba === 'blocos' && <BlockEditor id={id} post={post} erro={searchParams.erro_bloco?.slice(0, 200)} />}
        </div>
        <aside className="adm-side">
          <Checks post={post} />
          <Structure post={post} />
        </aside>
      </div>
    </AdminShell>
  );
}
