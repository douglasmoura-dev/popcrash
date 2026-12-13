import Link from 'next/link';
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
import { searchCovers, type CoverOption } from '@/lib/cover-search';
import { editBlock, editTextAction, setCover, setMontage, setStatus } from '../../actions';
import { bodyForEdit, editorialChecks, editorialStructure, provenance } from '../../../../../scripts/editorial.mjs';
import { paragraphs } from '../../../../../scripts/visual-plan.mjs';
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
    <details className="adm-blocks" id="texto" open={Boolean(erro)}>
      <summary><strong>Editar texto</strong></summary>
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
    </details>
  );
}

// Editor dos blocos A2UI: ordem, posição no texto (depois de qual parágrafo), remoção e proveniência de cada um.
function BlockEditor({ id, post, erro }: { id: number; post: Post; erro?: string }) {
  const { html, blocks } = splitContent(post.content);
  if (!blocks.length) return null;
  const total = paragraphs(html).length;
  const version = String(post.content_version ?? '');
  const Op = ({ i, op, label, disabled }: { i: number; op: string; label: string; disabled?: boolean }) => (
    <form action={editBlock}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="index" value={i} />
      <button name="op" value={op} className={`adm-btn${op === 'remove' ? ' adm-reject' : ''}`} disabled={disabled}>{label}</button>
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
                  <button name="op" value="apos" className="adm-btn">Mover</button>
                </form>
                <Op i={i} op="remove" label="Remover" />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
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

export default async function PreviewPage({ params, searchParams }: { params: { id: string }; searchParams: { q?: string; erro?: string; erro_bloco?: string; erro_status?: string; erro_texto?: string } }) {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [post] = await db.unsafe('SELECT *, status::text AS status, md5(content) AS content_version FROM posts WHERE id = $1', [id]);
  if (!post) notFound();
  const status = String(post.status ?? '');
  return (
    <main className="adm">
      <header className="adm-top">
        <Link href="/admin" className="adm-link">← Voltar</Link>
        <span className={`adm-status adm-status-${status}`}>{LABEL[status] ?? status}</span>
      </header>
      <StatusBar id={id} post={post} />
      {searchParams.erro_status && <p className="adm-error" role="alert">{searchParams.erro_status.slice(0, 200)}</p>}
      <Checks post={post} />
      <Structure post={post} />
      <TextEditor id={id} post={post} erro={searchParams.erro_texto?.slice(0, 200)} />
      <BlockEditor id={id} post={post} erro={searchParams.erro_bloco?.slice(0, 200)} />
      <Preview post={post} />
      <CoverPicker id={id} title={String(post.title)} q={(searchParams.q ?? '').trim()} erro={searchParams.erro?.slice(0, 200)} />
    </main>
  );
}
