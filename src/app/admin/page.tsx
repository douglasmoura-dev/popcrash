import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, validSession } from '@/lib/admin-auth';
import type { Row } from 'postgres';
import { safeUrl } from '@/lib/html';
import { NICHES, formatDate, nicheLabel } from '@/components/niches';
import { PUBLISHED, pendingStatus, postsSchema, rejectedStatus } from '@/lib/post-status';
import { INSTAGRAM, ORDENS, PERIODOS, SEM_CATEGORIA, lerFiltros, situacoesDe, temFiltro, urlDaLista, type Filtros as F } from '@/lib/admin-filtros';
import { LISTA_COOKIE, NICHOS, fixadasNaHome, listar, seguradas, type ContagemNicho, type Fixada } from '@/lib/admin-lista';
import { approvePost, pinPost, rejectPost, setStatus, unpinPost } from './actions';
import { MAX_PINS } from '@/lib/home-pins';
import { AdminShell } from './_ui/AdminShell';
import { Filtros } from './_ui/Filtros';
import { registros as registrosInstagram } from '@/lib/instagram';
import { marcarAction } from './instagram/actions';
import './admin.css';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // aprovar publica no Instagram depois da resposta (after)
export const metadata = { title: 'Backoffice', robots: { index: false, follow: false } };

const TITULO = { pendentes: 'Para revisar', publicadas: 'Publicadas', reprovadas: 'Reprovadas', todas: 'Todas as matérias' } as const;

export default async function AdminPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // O middleware já barra sem sessão; confere de novo aqui, como as ações.
  if (!(await validSession((await cookies()).get(SESSION_COOKIE)?.value))) redirect('/admin/login');
  const filtros = lerFiltros(await props.searchParams, NICHOS);
  const schema = await postsSchema();
  const presas = await seguradas();
  const { rows, total, nichos, pagina, paginas } = await listar(filtros, presas);
  const [ig, fixadas] = await Promise.all([
    registrosInstagram(rows.map((r) => Number(r.id))).catch(() => new Map()),
    fixadasNaHome(),
  ]);
  const atual = { ...filtros, p: pagina };
  const back = urlDaLista(atual, { p: pagina });
  const pins = new Map(fixadas.map((x) => [x.id, x]));
  const filtrado = temFiltro(filtros);

  return (
    <AdminShell active={filtros.s}>
      <header className="adm-head"><h1>{TITULO[filtros.s]}</h1></header>

      {filtros.s === 'publicadas' && <NaHome fixadas={fixadas} back={back} />}

      <Filtros
        filtros={atual}
        cookie={LISTA_COOKIE}
        campos={[
          { nome: 'd', rotulo: 'Data', opcoes: PERIODOS },
          { nome: 'f', rotulo: 'Situação', opcoes: situacoesDe(filtros.s).map(({ key, label }) => ({ key, label })) },
          { nome: 'ig', rotulo: 'Instagram', opcoes: INSTAGRAM },
          { nome: 'o', rotulo: 'Ordem', opcoes: ORDENS },
        ]}
      />
      <Categorias filtros={filtros} nichos={nichos} />

      {!pendingStatus(schema) && (
        <p className="adm-warn">O banco não aceita status de rascunho: as matérias novas continuam indo direto ao ar.</p>
      )}

      <p className="adm-total" role="status">
        <span>{total === 1 ? '1 matéria' : `${total} matérias`}</span>
        {filtrado && <Link href={urlDaLista(filtros, { q: '', n: '', d: '', f: '', ig: '' })} className="adm-link">Limpar filtros</Link>}
      </p>
      {rows.length === 0 && (
        <p className="adm-empty">{filtrado ? 'Nenhuma matéria com esses filtros.' : filtros.s === 'pendentes' ? 'Fila vazia. Nada para revisar agora.' : 'Nada por aqui.'}</p>
      )}

      <ul className="adm-list is-enxuta">
        {rows.map((p) => (
          <Item
            key={p.id} p={p} back={back} fixada={pins.get(Number(p.id))} motivos={presas.get(Number(p.id))}
            reprovada={rejectedStatus(schema)} mostrarStatus={filtros.s === 'todas'} ig={ig.get(Number(p.id))}
          />
        ))}
      </ul>

      {paginas > 1 && (
        <nav className="adm-paginas" aria-label="Páginas">
          {pagina > 1 && <Link href={urlDaLista(filtros, { p: pagina - 1 })} className="adm-btn">← Anterior</Link>}
          <span>Página {pagina} de {paginas}</span>
          {pagina < paginas && <Link href={urlDaLista(filtros, { p: pagina + 1 })} className="adm-btn">Próxima →</Link>}
        </nav>
      )}
    </AdminShell>
  );
}

// O que está fixado no carrossel da home agora, na ordem em que aparece. Não depende dos filtros da lista.
function NaHome({ fixadas, back }: { fixadas: Fixada[]; back: string }) {
  return (
    <section className="adm-home" aria-labelledby="adm-home-t">
      <h2 id="adm-home-t">📌 Fixadas na home <small>{fixadas.length} de {MAX_PINS}</small></h2>
      {!fixadas.length && <p className="adm-empty">Nenhuma. A home está escolhendo os destaques sozinha.</p>}
      <ol>
        {fixadas.map((x) => {
          const cover = safeUrl(x.cover_url);
          return (
            <li key={x.id}>
              <b title={x.posicao ? `Posição ${x.posicao} no carrossel` : 'Fora do ar: não aparece na home'}>{x.posicao ?? '–'}</b>
              {cover ? <img src={cover} alt="" loading="lazy" /> : <span className="adm-home-vazia" />}
              <Link href={`/admin/posts/${x.id}`}>{x.title}{x.posicao ? '' : ' (fora do ar)'}</Link>
              <form action={unpinPost}>
                <input type="hidden" name="id" value={x.id} />
                <input type="hidden" name="back" value={back} />
                <button className="adm-btn" aria-label={`Desafixar ${x.title}`}>Desafixar</button>
              </form>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// Categorias em um toque, com a contagem já considerando os outros filtros.
function Categorias({ filtros, nichos }: { filtros: F; nichos: ContagemNicho[] }) {
  const n = new Map(nichos.map((x) => [x.key, x.n]));
  const todas = nichos.reduce((a, x) => a + x.n, 0);
  const chip = (key: string, label: string, qtd: number) => {
    const on = filtros.n === key;
    return (
      <Link key={key} href={urlDaLista(filtros, { n: key })} aria-current={on ? 'true' : undefined} className={`adm-cat${on ? ' is-on' : ''}${qtd ? '' : ' is-zero'}`}>
        {label}<small>{qtd}</small>
      </Link>
    );
  };
  return (
    <nav className="adm-cats" aria-label="Categorias">
      {chip('', 'Tudo', todas)}
      {NICHES.map((x) => chip(x.key, x.label, n.get(x.key) ?? 0))}
      {(n.has(SEM_CATEGORIA) || filtros.n === SEM_CATEGORIA) && chip(SEM_CATEGORIA, 'Sem categoria', n.get(SEM_CATEGORIA) ?? 0)}
    </nav>
  );
}

const STATUS: Record<string, string> = { published: 'Publicada', draft: 'Para revisar', pending: 'Para revisar', archived: 'Reprovada', rejected: 'Reprovada' };

type ItemProps = {
  p: Row; back: string; fixada?: Fixada; motivos?: string[]; reprovada: string | null; mostrarStatus: boolean;
  ig?: { ativo: boolean; estado: string; fotos: unknown[] };
};

// Uma matéria da lista: capa, título, uma linha de contexto e só as ações que cabem no status dela.
function Item({ p, back, fixada, motivos, reprovada, mostrarStatus, ig }: ItemProps) {
  const cover = safeUrl(p.cover_url);
  const href = `/admin/posts/${p.id}`;
  return (
    <li className={`adm-item${fixada ? ' is-fixada' : ''}`}>
      <Link href={href} className="adm-thumb" tabIndex={-1} aria-hidden="true">
        {cover ? <img src={cover} alt="" loading="lazy" /> : <span>sem capa</span>}
      </Link>
      <div className="adm-info">
        <Link href={href} className="adm-title">{p.title}</Link>
        <div className="adm-meta">
          {mostrarStatus && <span className={`adm-status adm-status-${p.status}`}>{STATUS[p.status] ?? p.status}</span>}
          {fixada && <strong className="adm-fixada">📌 Fixada{fixada.posicao ? ` · posição ${fixada.posicao}` : ''}</strong>}
          <span>{p.niche ? nicheLabel(p.niche) : 'sem categoria'} · {formatDate(p.created_at)}</span>
          {p.status !== reprovada && <IgChip id={Number(p.id)} r={ig} back={back} />}
          {motivos && <span className="adm-motivo" title={motivos.join('; ')}>Segurada: {motivos[0]}{motivos.length > 1 ? ` (+${motivos.length - 1})` : ''}</span>}
        </div>
      </div>
      <Acoes id={p.id} back={back} fixada={Boolean(fixada)} publicada={p.status === PUBLISHED} podeReprovar={Boolean(reprovada) && p.status !== reprovada} />
    </li>
  );
}

// Botões da linha: publicada fixa/desafixa; as outras aprovam ou reprovam.
function Acoes({ id, back, fixada, publicada, podeReprovar }: { id: number; back: string; fixada: boolean; publicada: boolean; podeReprovar: boolean }) {
  return (
    <form action={setStatus} className="adm-actions">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={back} />
      {publicada
        ? <button formAction={fixada ? unpinPost : pinPost} className="adm-btn">{fixada ? 'Desafixar' : 'Fixar na home'}</button>
        : <button formAction={approvePost} className="adm-btn adm-approve">Aprovar</button>}
      {!publicada && podeReprovar && <button formAction={rejectPost} className="adm-btn adm-reject">Reprovar</button>}
    </form>
  );
}

// Chip do Instagram na lista: mostra se vai/foi e liga ou desliga com um clique.
function IgChip({ id, r, back }: { id: number; r?: { ativo: boolean; estado: string; fotos: unknown[] }; back: string }) {
  if (r?.estado === 'publicado') return <Link href={`/admin/posts/${id}?aba=instagram`} className="adm-ig-chip is-publicado">Instagram ✓</Link>;
  const on = !!r?.ativo;
  return (
    <form action={marcarAction} className="adm-ig-chip-form">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="ativo" value={on ? '0' : '1'} />
      <input type="hidden" name="back" value={back} />
      <button className={`adm-ig-chip${on ? ' is-on' : ''}${r?.estado === 'erro' ? ' is-erro' : ''}`} title={on ? 'Vai para o Instagram ao aprovar. Clique para tirar.' : 'Clique para mandar ao Instagram ao aprovar.'}>
        {r?.estado === 'erro' ? 'Instagram falhou' : on ? `Instagram ✔ ${r?.fotos.length ? `(${r.fotos.length} foto${r.fotos.length > 1 ? 's' : ''})` : ''}` : '+ Instagram'}
      </button>
    </form>
  );
}
