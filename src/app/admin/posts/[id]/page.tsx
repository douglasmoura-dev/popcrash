import Link from 'next/link';
import { SITE_URL } from '@/lib/seo';
import type { Row } from 'postgres';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { SESSION_COOKIE, validSession } from '@/lib/admin-auth';
import { db } from '@/lib/db';
import { safeUrl } from '@/lib/html';
import { renderContent } from '@/lib/render';
import { MateriaBody, renderBlock, splitContent } from '@/components/A2uiBlocks';
import { NicheTag } from '@/components/PostCard';
import { ArticleCover } from '@/components/ArticleCover';
import { NICHES, formatDate, isoDate } from '@/components/niches';
import { PUBLISHED, pendingStatus, postsSchema, rejectedStatus } from '@/lib/post-status';
import { searchCovers } from '@/lib/cover-search';
import { coverKeywords } from '@/lib/cover-keywords';
import { creditFromContent } from '@/lib/cover-credit';
import { articleImages } from '../../../../../scripts/visual/article-images.mjs';
import { CoverEditor } from './CoverEditor';
import { cleanProject, projectUrlFor, type Project } from '@/lib/cover-editor';
import { PontosEditor } from './PontosEditor';
import { AddBlock } from './AddBlock';
import { BlockStudio } from './BlockStudio';
import { infoDe } from '@/lib/block-catalog';
import { selectComponents } from '../../../../../scripts/prompts.mjs';
import { Sugestoes } from './Sugestoes';
import { Suspense } from 'react';
import { abaRotulo, leaves } from '../../../../../scripts/a2ui-catalog.mjs';
import { aiCoverReady } from '@/lib/ai-cover';
import { r2Ready } from '@/lib/r2';
import { approvePost, editBlock, editTextAction, pinPost, rejectPost, setNiche, setStatus, unpinPost, unpublishPost } from '../../actions';
import { pinnedIds } from '@/lib/home-pins';
import { relatedPosts } from '@/lib/consistencia';
import { CATALOGO_ADMIN, bodyForEdit, fotosDosBlocos, editorialChecks, editorialStructure, provenance } from '../../../../../scripts/editorial.mjs';
import { paragraphs } from '../../../../../scripts/visual-plan.mjs';
import { lerFiltros, temFiltro, urlDaLista } from '@/lib/admin-filtros';
import { NICHOS, filtrosLembrados, motivosDe, proximaPendente } from '@/lib/admin-lista';
import { AdminShell } from '../../_ui/AdminShell';
import { InstagramTab, type Candidata } from './InstagramTab';
import { conta as contaInstagram, registro as registroInstagram } from '@/lib/instagram';
import { ehVideo } from '@/lib/instagram-core';
import '../../admin.css';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export const metadata = { title: 'Pré-visualizar', robots: { index: false, follow: false } };

const LABEL: Record<string, string> = { published: 'Publicada', draft: 'Pendente', pending: 'Pendente', archived: 'Reprovada', rejected: 'Reprovada' };

type Post = Row;

// Ações da matéria. Aprovar/Reprovar seguem para a próxima da fila, para revisar em sequência.
async function StatusBar({ id, post, next }: { id: number; post: Post; next: string }) {
  const schema = await postsSchema();
  const status = String(post.status ?? '');
  const rejected = rejectedStatus(schema);
  const pending = pendingStatus(schema);
  const isPublished = status === PUBLISHED;
  const pinned = (await pinnedIds()).includes(Number(id));
  return (
    <form action={setStatus} className="adm-actions">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={next} />
      {isPublished && <a href={`${SITE_URL}/posts/${post.slug}`} target="_blank" rel="noopener noreferrer" className="adm-btn">Ver no site ↗</a>}
      {isPublished && (pinned
        ? <button formAction={unpinPost} className="adm-btn">Desafixar da home</button>
        : <button formAction={pinPost} className="adm-btn">Fixar na home</button>)}
      {!isPublished && pinned && <button formAction={unpinPost} className="adm-btn">Desafixar da home</button>}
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

// Checagem editorial: o que impede ou pede atenção antes de aprovar (capa, crédito, fonte, dado sem evidência)
// e consistência (#267: datas entre matérias, prêmios x texto, ranking, unidades, nicho), com troca de categoria.
function Checks({ id, post, outras }: { id: number; post: Post; outras: Row[] }) {
  const { ok, issues } = editorialChecks(post, { outras });
  return (
    <section className="adm-checks" aria-label="Checagem editorial">
      <h2>{ok ? (issues.length ? 'Pronta, com avisos' : 'Pronta para publicar') : 'Não publicar ainda'}</h2>
      {issues.length > 0 && (
        <ul>
          {issues.map((x, i) => <li key={i} className={`adm-check-${x.level}`}>{x.level === 'bloqueia' ? 'Bloqueia' : 'Aviso'}: {x.msg}</li>)}
        </ul>
      )}
      <form action={setNiche} className="adm-fields">
        <input type="hidden" name="id" value={id} />
        <label>Categoria{' '}
          <select name="niche" defaultValue={String(post.niche ?? '')}>
            {NICHES.map((n) => <option key={n.key} value={n.key}>{n.label}</option>)}
          </select>
        </label>
        <button className="adm-btn">Trocar categoria</button>
      </form>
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
type Pedido = { parte: number | null; pedido: string } | null;
// "Sugerir com IA" (Douglas, 16/12): escolhe a parte da matéria e, se quiser, escreve o que quer; a IA lê a matéria,
// a fonte e o catálogo e propõe blocos já preenchidos (scripts/sugerir-blocos.mjs). Formulário GET: a sugestão
// é feita ao abrir a página, com prévia de cada bloco.
function SugerirForm({ id, html, atual }: { id: number; html: string; atual: Pedido }) {
  const ps = [...html.matchAll(/<(p|ul|ol|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  return (
    <form method="get" className="adm-sugerir">
      <input type="hidden" name="aba" value="blocos" />
      <input type="hidden" name="sugerir" value="1" />
      <label>Parte da matéria{' '}
        <select name="parte" defaultValue={atual?.parte ?? ''}>
          <option value="">A matéria toda</option>
          {ps.map((t, i) => <option key={i} value={i + 1}>§{i + 1} · {t.slice(0, 70)}{t.length > 70 ? '…' : ''}</option>)}
        </select>
      </label>
      <label className="adm-addblock-json">O que você quer (opcional)
        <textarea name="pedido" rows={3} maxLength={4000} defaultValue={atual?.pedido ?? ''} placeholder="Ex.: um gráfico de linhas com as vendas por ano" />
      </label>
      <button className="adm-btn adm-approve">✨ Sugerir com IA</button>
    </form>
  );
}

function BlockEditor({ id, post, erro, sugerir }: { id: number; post: Post; erro?: string; sugerir: Pedido }) {
  const { html, blocks } = splitContent(post.content);
  const total = paragraphs(html).length;
  const version = String(post.content_version ?? '');
  const studio = <Studio id={id} post={post} html={html} blocks={blocks} version={version} />;
  const mais = (
    <details className="bs-mais" open={!!sugerir}>
      <summary>Mais opções: a IA escolhe os blocos, ou escrever o bloco à mão</summary>
      <div className="adm-ia-box">
        <h3>Deixar a IA escolher</h3>
        <SugerirForm id={id} html={html} atual={sugerir} />
        {sugerir && (
          <Suspense fallback={<p className="adm-empty">A IA está lendo a matéria, a fonte e o catálogo… (até 1 minuto)</p>}>
            <Sugestoes id={id} post={post} parte={sugerir.parte} pedido={sugerir.pedido} />
          </Suspense>
        )}
      </div>
      <AddBlock id={id} version={version} total={total} catalogo={CATALOGO_ADMIN} action={editBlock} />
    </details>
  );
  const add = <>{studio}{mais}</>;
  if (!blocks.length) return <section className="adm-blocks" id="blocos">{erro && <p className="adm-error" role="alert">Não editei o bloco: {erro}</p>}{add}</section>;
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
      {add}
      <details className="bs-mais">
      <summary>Lista detalhada dos blocos (origem, licença, pontos da imagem)</summary>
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
      </details>
    </section>
  );
}

// Estúdio de blocos: dados para o componente de arrastar (parágrafos, blocos atuais com prévia e posição, catálogo
// com desenho e o que combina com o texto). Posição igual à do MateriaBody: Resumo no topo, "apos", ou espalhado.
function Studio({ id, post, html, blocks, version }: { id: number; post: Post; html: string; blocks: Record<string, any>[]; version: string }) {
  // O crédito da capa ("Imagem: …" no fim do texto) não é parágrafo da matéria: não vira lugar de bloco.
  const paragrafos = [...html.replace(CREDITO_CAPA, '').matchAll(/<(p|ul|ol|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map((m) => m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).map((t) => (t.length > 160 ? `${t.slice(0, 160)}…` : t));
  const total = paragrafos.length;
  const lugaresFoto = fotosDosBlocos(blocks, { vazios: true }) as Foto[];
  const atuais = blocks.map((b, i) => {
    const fixo = b.component === 'Destaques';
    const at = fixo ? Math.min(1, total) : Number.isInteger(b.apos) ? Math.min(b.apos, total) : Math.round(((i + 1) * total) / (blocks.length + 1));
    const info = infoDe(String(b.component));
    return { index: i, component: String(b.component), rotulo: rotuloDe(String(b.component)), titulo: String(b.titulo || b.nome || b.pergunta || '').slice(0, 80), at, icone: info.icone, fixo, preview: renderBlock(b as never, `p${i}`, false), pessoas: pessoasDe(b), imagens: lugaresFoto.filter((f) => f.indice === i).length };
  });
  const texto = `${post.title ?? ''} ${html.replace(/<[^>]+>/g, ' ')}`;
  const combina = new Set(selectComponents({ niche: String(post.niche ?? ''), text: texto, mode: 'dinamico' }));
  const tipos = CATALOGO_ADMIN.map((c: { name: string; rotulo: string }) => ({ name: c.name, rotulo: c.rotulo, ...infoDe(c.name), combina: combina.has(c.name) }));
  return <BlockStudio id={id} version={version} paragrafos={paragrafos} atuais={atuais} tipos={tipos} />;
}
const rotuloDe = (name: string) => abaRotulo(name) || name;
const CREDITO_CAPA = /<p>\s*<em>\s*Imagem: [^<]*<\/em>\s*<\/p>\s*$/i;
// Elenco: nome e foto de cada pessoa para o painel de fotos da aba Blocos.
const pessoasDe = (b: Record<string, any>) => (b.component === 'Elenco' && Array.isArray(b.pessoas)
  ? b.pessoas.map((p: Record<string, any>) => ({ nome: String(p?.nome ?? ''), ...(typeof p?.foto?.url === 'string' ? { foto: safeUrl(p.foto.url) ?? undefined } : {}) }))
  : undefined);

// Fotos do meio da matéria (Ilustração, Galeria, imagens dos blocos): escolhe uma e edita no mesmo editor da capa.
// Lugares vazios (bloco que aceita imagem e está sem) também aparecem, para pôr uma (Douglas, 16/12).
// ?bloco=i mostra só as de um bloco (botão "Imagens" da aba Blocos).
type Foto = { ref: string; bloco: string; indice: number; dica: string; vazio?: boolean; url: string; alt: string; credito: string; licenca: string; pagina: string };
function PhotoEditor({ id, post, q, foto, bloco }: { id: number; post: Post; q?: string; foto?: string; bloco?: string }) {
  const todas = fotosDosBlocos(splitContent(post.content).blocks, { vazios: true }) as Foto[];
  const so = bloco !== undefined && /^\d+$/.test(bloco) ? Number(bloco) : null;
  const fotos = so === null ? todas : todas.filter((f) => f.indice === so);
  if (!fotos.length) return <p className="adm-empty">Esta matéria não tem lugar para foto no meio do texto. Para pôr uma, use a aba Blocos.</p>;
  const atual = fotos.find((f) => f.ref === foto) ?? (fotos.length === 1 ? fotos[0] : undefined);
  const filtro = so === null ? '' : `&bloco=${so}`;
  return (
    <section className="adm-blocks" id="fotos">
      <h2>{so === null ? 'Fotos do meio da matéria' : `Imagens do bloco ${rotuloDe(fotos[0].bloco)}`}</h2>
      {so !== null && <p><Link href={`/admin/posts/${id}?aba=fotos`}>Ver todas as fotos da matéria</Link></p>}
      <ul className="adm-fotos">
        {fotos.map((f) => (
          <li key={f.ref} className={f.ref === atual?.ref ? 'is-on' : ''}>
            <Link href={`/admin/posts/${id}?aba=fotos${filtro}&foto=${encodeURIComponent(f.ref)}`}>
              {f.vazio ? <span className="adm-foto-vazia">+ Pôr imagem</span> : <img src={safeUrl(f.url) ?? ''} alt={f.alt} loading="lazy" />}
              <span>{rotuloDe(f.bloco)}{f.dica ? ` · ${f.dica}` : ''} · {f.vazio ? 'sem imagem' : f.credito || 'sem crédito'}</span>
            </Link>
          </li>
        ))}
      </ul>
      {atual ? <CoverPicker id={id} post={post} q={q || (atual.vazio ? atual.dica : '') || undefined} foto={atual} /> : <p className="adm-empty">Escolha uma foto para trocar ou um lugar vazio para pôr uma.</p>}
    </section>
  );
}

// Fotos que podem ir para o Instagram: capa, imagens validadas da matéria e fotos dos blocos (sem repetir).
function candidatasInstagram(post: Post): Candidata[] {
  const out: Candidata[] = [];
  const vistos = new Set<string>();
  const add = (url: unknown, credito: unknown, rotulo: string) => {
    const u = safeUrl(url);
    if (!u || !u.startsWith('https://') || vistos.has(u)) return;
    vistos.add(u);
    out.push({ url: u, credito: String(credito ?? '').slice(0, 200), rotulo });
  };
  const content = String(post.content ?? '');
  add(post.cover_url, creditFromContent(content).credit, 'Capa');
  for (const c of articleImages(content, { sourcePage: safeUrl(post.source_url) ?? '' }).candidates as { url: string; credit: string; title?: string }[]) add(c.url, c.credit, c.title || 'Da matéria');
  for (const f of fotosDosBlocos(splitContent(post.content).blocks) as Foto[]) add(f.url, f.credito, rotuloDe(f.bloco));
  return out.slice(0, 40);
}

async function InstagramPanel({ id, post }: { id: number; post: Post }) {
  const [c, r] = await Promise.all([contaInstagram(), registroInstagram(id)]);
  if (!c.tabelas || !r) return <p className="adm-warn">Falta criar as tabelas do Instagram no banco. Veja em <Link href="/admin/instagram">Instagram</Link>.</p>;
  return (
    <InstagramTab
      id={id}
      publicada={String(post.status) === PUBLISHED}
      conectada={c.conectada}
      username={c.username}
      candidatas={[...r.fotos.filter((f) => ehVideo(f.url)).map((f) => ({ ...f, rotulo: 'Reel' })), ...candidatasInstagram(post)]}
      inicial={{ ativo: r.ativo, fotos: r.fotos, enquadrar: r.enquadrar, legenda: r.legenda }}
      base={{ title: String(post.title ?? ''), excerpt: String(post.excerpt ?? ''), niche: String(post.niche ?? '') }}
      estado={r.estado}
      permalink={safeUrl(r.permalink)}
      erro={r.erro}
    />
  );
}

// Capa feita no editor guarda o projeto ao lado (R2, .json): a aba Capa reabre a arte com as fotos e posições.
async function savedProject(coverUrl: string | null): Promise<Project | null> {
  const at = coverUrl && projectUrlFor(coverUrl, process.env.IMG_PUBLIC_URL || 'https://img.popcrash.com.br');
  if (!at) return null;
  try {
    const res = await fetch(at, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
    if (!res.ok || Number(res.headers.get('content-length') ?? 0) > 200_000) return null;
    return cleanProject(await res.json());
  } catch {
    return null;
  }
}

async function CoverPicker({ id, post, q: typed, erro, foto }: { id: number; post: Post; q?: string; erro?: string; foto?: Foto }) {
  // Sem busca digitada: já busca sozinho pelas palavras-chave do assunto (tags/nomes próprios), não pelo título inteiro.
  const q = typed?.trim() || coverKeywords(post);
  // Vários assuntos separados por + ou ; (ex.: "Embracer + EA"): busca cada um, para montar a capa dividida.
  const terms = [...new Set(q.split(/\s*[+;]\s*/).map((t) => t.trim()).filter(Boolean))].slice(0, 3);
  const groups = (await Promise.all(terms.map(async (t) => (await searchCovers(t))
    .map((r) => ({ ...r, term: t, base: r.source, source: terms.length > 1 ? `${t} · ${r.source}` : r.source }))))).flat();
  // Imagens que a matéria já mostra (galeria, figuras dos blocos), com o crédito gravado: primeiro grupo, aberto.
  const own = (articleImages(String(post.content ?? ''), { sourcePage: safeUrl(post.source_url) ?? '' }).candidates as { url: string; credit: string; license: string; sourcePage: string; title: string }[])
    .filter((c) => c.credit)
    .map((c) => ({ cover_url: c.url, cover_credit: c.credit, cover_license: c.license, cover_source_url: c.sourcePage || null, label: c.title || c.credit }));
  const url = safeUrl(post.cover_url);
  // A capa atual entra primeiro na biblioteca: "fundir" parte do que já está na matéria, nunca de busca sem relação.
  const credit = String(post.cover_credit ?? '') || creditFromContent(String(post.content ?? '')).credit;
  if (url && credit) own.unshift({ cover_url: url, cover_credit: credit, cover_license: '', cover_source_url: null, label: 'Capa atual' });
  if (foto) return <PhotoTarget id={id} post={post} q={q} own={own} groups={groups} foto={foto} />;
  return (
    <>
      {erro && <p className="adm-error" role="alert">{erro}</p>}
      <CoverEditor id={id} q={q} own={own} groups={groups} project={await savedProject(url)}
        current={url ? { url, credit } : null} aiReady={aiCoverReady()} r2={r2Ready()} />
    </>
  );
}

// Foto do meio da matéria no editor da capa: abre com a foto atual (ou vazio, para pôr uma) e grava só nela.
type Own = { cover_url: string; cover_credit: string; cover_license: string; cover_source_url: string | null; label: string };
function PhotoTarget({ id, post, q, own, groups, foto }: { id: number; post: Post; q: string; own: Own[]; groups: Parameters<typeof CoverEditor>[0]['groups']; foto: Foto }) {
  const atual = foto.vazio ? null : foto;
  const start = atual && { cover_url: atual.url, cover_credit: atual.credito, cover_license: atual.licenca, cover_source_url: atual.pagina || null, label: 'Foto atual' };
  return (
    <CoverEditor id={id} q={q} own={own.filter((o) => o.cover_url !== atual?.url)} groups={groups} project={null}
      current={atual && { url: atual.url, credit: atual.credito }} aiReady={aiCoverReady()} r2={r2Ready()}
      target={{ ref: foto.ref, version: String(post.content_version ?? ''), start }} />
  );
}

const ABAS = [
  { key: 'revisar', label: 'Revisar' },
  { key: 'capa', label: 'Capa' },
  { key: 'texto', label: 'Texto' },
  { key: 'blocos', label: 'Blocos' },
  { key: 'fotos', label: 'Fotos' },
  { key: 'instagram', label: 'Instagram' },
] as const;
type Aba = (typeof ABAS)[number]['key'];

const SECTION: Record<string, 'pendentes' | 'publicadas' | 'reprovadas'> = {
  published: 'publicadas', draft: 'pendentes', pending: 'pendentes', archived: 'reprovadas', rejected: 'reprovadas',
};

type Search = { aba?: string; q?: string; foto?: string; bloco?: string; sugerir?: string; parte?: string; pedido?: string; erro?: string; erro_bloco?: string; erro_status?: string; erro_texto?: string };

// Pedido de sugestão vindo do formulário GET (parte = parágrafo; pedido = texto do editor, inteiro até 4000).
function pedidoDe(sp: Search): Pedido {
  if (sp.sugerir !== '1') return null;
  const n = Number(sp.parte);
  return { parte: sp.parte && Number.isInteger(n) && n >= 0 && n <= 60 ? n : null, pedido: String(sp.pedido ?? '').slice(0, 4000) };
}

// Aba aberta: a pedida, ou a do erro que voltou da ação (capa, bloco, texto), ou Revisar.
function pickAba(sp: Search): Aba {
  const asked = ABAS.find((a) => a.key === sp.aba)?.key;
  if (asked) return asked;
  if (sp.erro || sp.q) return 'capa';
  if (sp.erro_bloco) return 'blocos';
  return sp.erro_texto ? 'texto' : 'revisar';
}

const SECTION_LABEL = { pendentes: 'Para revisar', publicadas: 'Publicadas', reprovadas: 'Reprovadas' } as const;

function CheckPill({ post, outras }: { post: Post; outras: Row[] }) {
  const { ok, issues } = editorialChecks(post, { outras });
  if (!ok) return <span className="adm-pill-bad">Falta coisa</span>;
  return issues.length ? <span className="adm-pill-warn">{issues.length} aviso(s)</span> : <span className="adm-pill-ok">Pronta</span>;
}

function TabLabel({ aba, post }: { aba: Aba; post: Post }) {
  const label = ABAS.find((a) => a.key === aba)!.label;
  if (aba === 'blocos') {
    const n = splitContent(post.content).blocks.length;
    return <>{label}{n ? ` (${n})` : ''}</>;
  }
  return <>{label}{aba === 'capa' && !post.cover_url ? ' ⚠' : ''}</>;
}

// Volta e segue dentro dos filtros da lista de onde a pessoa veio (a fila desta matéria ou "Todas").
async function caminhoDaLista(id: number, post: Post, section: keyof typeof SECTION_LABEL) {
  const lembrados = await filtrosLembrados();
  const f = lembrados && [section, 'todas'].includes(lembrados.s) ? lembrados : lerFiltros({ s: section }, NICHOS);
  const nome = f.s === 'todas' ? 'Todas' : SECTION_LABEL[section];
  const filtroDaFila = f.s === 'pendentes' ? f : lerFiltros({}, NICHOS);
  return {
    lista: urlDaLista(f, { p: f.p }),
    voltar: temFiltro(f) ? `${nome} (com filtros)` : nome,
    nextId: section === 'pendentes' ? await proximaPendente(id, post.created_at, filtroDaFila) : null,
  };
}

// Cabeçalho fixo: volta para a fila, status, checagem, título, abas e ações.
async function PostHeader({ id, post, aba, section, outras }: { id: number; post: Post; aba: Aba; section: keyof typeof SECTION_LABEL; outras: Row[] }) {
  const status = String(post.status ?? '');
  const { lista, voltar, nextId } = await caminhoDaLista(id, post, section);
  const next = nextId ? `/admin/posts/${nextId}` : lista;
  return (
    <div className="adm-post-head">
      <div className="adm-crumbs">
        <Link href={lista} className="adm-link">← {voltar}</Link>
        <span className={`adm-status adm-status-${status}`}>{LABEL[status] ?? status}</span>
        <CheckPill post={post} outras={outras} />
        {nextId && <Link href={next} className="adm-link adm-next">Pular para a próxima →</Link>}
      </div>
      <h1 className="adm-post-title">{post.title}</h1>
      <div className="adm-post-bar">
        <nav className="adm-tabs" aria-label="Partes da matéria">
          {ABAS.map((a) => (
            <Link key={a.key} href={`/admin/posts/${id}?aba=${a.key}`} className={a.key === aba ? 'is-active' : ''}>
              <TabLabel aba={a.key} post={post} />
            </Link>
          ))}
        </nav>
        <StatusBar id={id} post={post} next={section === 'pendentes' ? next : `/admin/posts/${id}`} />
      </div>
    </div>
  );
}

function TabBody({ id, post, aba, sp }: { id: number; post: Post; aba: Aba; sp: Search }) {
  const err = (e?: string) => e?.slice(0, 200);
  switch (aba) {
    case 'capa': return <CoverPicker id={id} post={post} q={sp.q} erro={err(sp.erro)} />;
    case 'texto': return <TextEditor id={id} post={post} erro={err(sp.erro_texto)} />;
    case 'blocos': return <BlockEditor id={id} post={post} erro={err(sp.erro_bloco)} sugerir={pedidoDe(sp)} />;
    case 'fotos': return <PhotoEditor id={id} post={post} q={sp.q} foto={sp.foto} bloco={sp.bloco} />;
    case 'instagram': return <InstagramPanel id={id} post={post} />;
    default: return <Preview post={post} />;
  }
}

// Por que o agente de aprovação segurou a matéria (checklist de clique, 20/12). Gravado pelo fill-news em llm_runs.
async function MotivoAgente({ id }: { id: number }) {
  const motivos = await motivosDe(id);
  if (!motivos.length) return null;
  return (
    <section className="adm-card" aria-label="Motivo do agente">
      <h2>Segurada pelo agente</h2>
      <ul>{motivos.map((m) => <li key={m}>{m}</li>)}</ul>
    </section>
  );
}

// Link interno do texto (/posts/<slug>) clicado na prévia: no subdomínio cai aqui; abre a mesma matéria no backoffice.
// Só segue para o id numérico achado no banco: nada do endereço vai para o redirect.
const SLUG = /^(?!\d+$)[a-z0-9]+(?:-[a-z0-9]+)*$/;
async function abrirPeloSlug(slug: string) {
  const [alvo] = await db.unsafe('SELECT id FROM posts WHERE slug = $1', [slug]);
  if (!alvo) notFound();
  redirect(`/admin/posts/${Number(alvo.id)}`);
}

export default async function PreviewPage(props: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const searchParams = await props.searchParams;
  // O middleware já barra sem sessão; confere de novo aqui, como a lista e as ações.
  if (!(await validSession((await cookies()).get(SESSION_COOKIE)?.value))) redirect('/admin/login');
  const param = (await props.params).id;
  if (SLUG.test(param)) await abrirPeloSlug(param);
  const id = Number(param);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [post] = await db.unsafe('SELECT *, status::text AS status, md5(content) AS content_version FROM posts WHERE id = $1', [id]);
  if (!post) notFound();
  const section = SECTION[String(post.status ?? '')] ?? 'pendentes';
  const aba = pickAba(searchParams);
  const outras = await relatedPosts(post).catch(() => [] as Row[]);
  return (
    <AdminShell active={section}>
      <PostHeader id={id} post={post} aba={aba} section={section} outras={outras} />
      {searchParams.erro_status && <p className="adm-error" role="alert">{searchParams.erro_status.slice(0, 200)}</p>}
      <div className="adm-layout">
        <div className="adm-main"><TabBody id={id} post={post} aba={aba} sp={searchParams} /></div>
        <aside className="adm-side">
          {section === 'pendentes' && <MotivoAgente id={id} />}
          <Checks id={id} post={post} outras={outras} />
          <Structure post={post} />
        </aside>
      </div>
    </AdminShell>
  );
}
