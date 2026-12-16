import { notFound, permanentRedirect } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import { cache, type ReactNode } from 'react';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { PostCard, toCard } from '@/components/PostCard';
import { JsonLd } from '@/components/JsonLd';
import { PlayerVideo } from '@/components/A2uiInteractive';
import { Avatar, StatCard } from '@/components/a2ui/ui';
import { SITE_URL, absUrl } from '@/lib/seo';
import { safeUrl } from '@/lib/html';
import { tagSlug, tagPath } from '@/lib/tags';
import { postsByTag } from '@/lib/tag-queries';
import { montarEntidade, entidadeLd, nomeCanonico, ROTULO_TIPO, type Entidade, type PostEntidade } from '@/lib/entidade';

export const dynamic = 'force-dynamic';

// Central da entidade (jogo, filme/série, pessoa, empresa): ficha, números, notícias, histórico, trailers e
// personagens montados das matérias com essa tag e dos blocos A2UI delas. Tudo no servidor (SEO).
const getTema = cache(async (raw: string) => {
  const slug = tagSlug(decodeURIComponent(raw));
  if (!slug) return null;
  const rows = (await postsByTag(slug)) as unknown as PostEntidade[];
  if (!rows.length) return null;
  // Nome exibido: a grafia mais usada da tag entre as matérias.
  const names = new Map<string, number>();
  for (const r of rows) for (const t of r.tags ?? []) if (tagSlug(t) === slug) names.set(t, (names.get(t) ?? 0) + 1);
  const name = [...names].sort((a, b) => b[1] - a[1])[0]?.[0] ?? slug;
  // Sigla/apelido da mesma obra (GTA 6 -> Grand Theft Auto VI): uma página só, a do nome da ficha.
  const canonico = nomeCanonico(name, rows.filter((r) => tagSlug(r.tags?.[0] ?? '') === slug));
  // Só redireciona para uma página que existe (tag publicada com matérias); senão fica nesta.
  if (canonico && (await postsByTag(tagSlug(canonico), 1)).length) return { redirect: tagSlug(canonico) } as const;
  return montarEntidade(name, slug, rows);
});

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params;
  const e = await getTema(params.slug);
  if (!e) return { robots: { index: false } };
  if ('redirect' in e) return { alternates: { canonical: `/tema/${e.redirect}` }, robots: { index: false } };
  const path = `/tema/${e.slug}`;
  const title = e.tipo === 'tema' ? `${e.nome}: todas as notícias` : `${e.nome}: notícias, trailers e ficha`;
  const capa = e.capa && safeUrl(e.capa.url);
  return {
    title,
    description: e.descricao,
    alternates: { canonical: path },
    // Tema com uma matéria só e sem dado de ficha não ajuda a busca; fica fora do índice até ter mais.
    robots: e.posts.length < 2 && !e.ficha.length ? { index: false, follow: true } : undefined,
    openGraph: { title, description: e.descricao, url: path, type: 'website', images: capa ? [{ url: absUrl(capa), alt: e.nome }] : undefined },
  };
}

// Proveniência: todo dado da central aponta para a matéria do PopCrash de onde saiu.
function Fonte({ post, rotulo = 'fonte' }: { post?: string; rotulo?: string }) {
  return post ? <Link href={`/posts/${post}`} className="ent-fonte-link">({rotulo})</Link> : null;
}

function Secao({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return (
    <section id={id} className="ent-secao" aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`} className="ent-secao-t">{titulo}</h2>
      {children}
    </section>
  );
}

type Sec = { id: string; titulo: string; ok: boolean };

// Títulos e presença das seções (índice só com as que têm conteúdo, como a lista do card de referência).
function secoesDe(e: Entidade): Record<string, Sec> {
  const linhaDoTempo = ['pessoa', 'empresa', 'franquia', 'evento'].includes(e.tipo);
  const obras: Partial<Record<string, string>> = { empresa: 'Jogos', franquia: 'Títulos da franquia' };
  const lista: Sec[] = [
    { id: 'noticias', titulo: 'Notícias relacionadas', ok: true },
    { id: 'historico', titulo: linhaDoTempo ? 'Linha do tempo' : 'Histórico de anúncios', ok: e.historico.length > 1 || e.proximas.length > 0 },
    { id: 'trailers', titulo: e.tipo === 'jogo' ? 'Trailers e gameplay' : 'Trailers', ok: e.trailers.length > 0 },
    { id: 'personagens', titulo: e.tipo === 'jogo' ? 'Personagens' : 'Elenco e personagens', ok: e.personagens.length > 0 },
    { id: 'obras', titulo: obras[e.tipo] ?? 'Trabalhos', ok: e.obras.length > 0 },
    { id: 'desempenho', titulo: e.tipo === 'jogo' ? 'Vendas e desempenho' : 'Crítica e desempenho', ok: e.notas.length > 0 || e.desempenho.length > 0 },
    { id: 'ficha', titulo: 'Ficha técnica', ok: e.ficha.length > 2 },
  ];
  return Object.fromEntries(lista.map((s) => [s.id, s]));
}

function Credito({ e }: { e: Entidade }) {
  const fonte = e.capa && safeUrl(e.capa.fonte);
  const credito = e.capa?.credito;
  const texto = credito ? (fonte ? <a href={fonte} target="_blank" rel="noopener noreferrer">{credito}</a> : credito) : 'reprodução/divulgação';
  return <figcaption>Imagem: {texto}{e.capa?.licenca ? `, ${e.capa.licenca}` : ''}</figcaption>;
}

function Hero({ e, secoes }: { e: Entidade; secoes: Sec[] }) {
  const capa = e.capa && safeUrl(e.capa.url);
  const linha = e.linha.filter((l) => l !== ROTULO_TIPO[e.tipo]);
  return (
    <header className="ent-hero">
      {capa && (
        <figure className={e.capa?.retrato ? 'ent-capa ent-capa-retrato' : 'ent-capa'}>
          <img src={capa} alt={e.nome} width={e.capa?.retrato ? 421 : 1200} height={e.capa?.retrato ? 632 : 630} fetchPriority="high" decoding="async" />
          <Credito e={e} />
        </figure>
      )}
      <div className="ent-cab">
        {e.tipo !== 'tema' && <span className="ent-tipo">{ROTULO_TIPO[e.tipo]}</span>}
        <h1>{e.nome}</h1>
        {linha.length > 0 && <p className="ent-linha">{linha.join(' · ')}</p>}
      </div>
      {e.numeros.length > 0 && (
        <div className="ent-numeros">{e.numeros.map((n) => <StatCard key={n.rotulo} valor={n.valor} rotulo={n.rotulo} />)}</div>
      )}
      {secoes.length > 1 && (
        <nav className="ent-indice" aria-label={`Seções sobre ${e.nome}`}>
          <ul>
            {secoes.map((s) => <li key={s.id}><a href={`#${s.id}`}><span>{s.titulo}</span><span aria-hidden="true">›</span></a></li>)}
          </ul>
        </nav>
      )}
    </header>
  );
}

function Noticias({ e, sec }: { e: Entidade; sec: Sec }) {
  const cards = e.posts.map((p) => toCard(p as unknown as Record<string, unknown>));
  return (
    <Secao id={sec.id} titulo={sec.titulo}>
      <p className="tema-count">{cards.length === 1 ? '1 matéria' : `${cards.length} matérias`} sobre {e.nome}</p>
      <div className="grid">{cards.slice(0, 12).map((p) => <PostCard key={p.id} post={p} />)}</div>
    </Secao>
  );
}

function Historico({ e, sec }: { e: Entidade; sec: Sec }) {
  return (
    <Secao id={sec.id} titulo={sec.titulo}>
      {e.proximas.length > 0 && (
        <>
          <h3 className="ent-sub">Próximas datas</h3>
          <ol className="ent-tempo">{e.proximas.map((ev, i) => <li key={i}><time dateTime={ev.iso}>{ev.data}</time><span>{ev.texto}</span></li>)}</ol>
        </>
      )}
      <ol className="ent-tempo">
        {e.historico.map((ev, i) => (
          <li key={i}><time dateTime={ev.iso}>{ev.data}</time>{ev.href ? <Link href={ev.href}>{ev.texto}</Link> : <span>{ev.texto}</span>}</li>
        ))}
      </ol>
    </Secao>
  );
}

function Trailers({ e, sec }: { e: Entidade; sec: Sec }) {
  return (
    <Secao id={sec.id} titulo={sec.titulo}>
      <div className="ent-trailers">
        {e.trailers.map((t) => (
          <figure key={t.videoId} className="a2ui-trailer">
            <PlayerVideo videoId={t.videoId} titulo={t.titulo} />
            <figcaption>{t.titulo} · <Link href={`/posts/${t.post}`}>matéria</Link></figcaption>
          </figure>
        ))}
      </div>
    </Secao>
  );
}

function Pessoa({ p }: { p: Entidade['personagens'][number] }) {
  const foto = p.foto && safeUrl(p.foto.url);
  return (
    <li>
      {foto && <Avatar src={foto} alt={p.nome} credito={p.foto?.credito ?? ''} pagina={p.foto?.pagina} />}
      <strong>{p.nome}</strong>
      {p.papel && <small>{p.papel}</small>}
      {p.descricao && <span>{p.descricao}</span>}
    </li>
  );
}

function Personagens({ e, sec }: { e: Entidade; sec: Sec }) {
  return (
    <Secao id={sec.id} titulo={sec.titulo}>
      <ul className="ent-pessoas">{e.personagens.map((p) => <Pessoa key={p.nome} p={p} />)}</ul>
    </Secao>
  );
}

function Obras({ e, sec }: { e: Entidade; sec: Sec }) {
  return (
    <Secao id={sec.id} titulo={sec.titulo}>
      <ul className="ent-obras">
        {e.obras.map((o) => <li key={o.slug}><Link href={tagPath(o.nome)} className="tema-chip">{o.nome}</Link>{o.papel && <small>{o.papel}</small>}</li>)}
      </ul>
    </Secao>
  );
}

function Desempenho({ e, sec }: { e: Entidade; sec: Sec }) {
  return (
    <Secao id={sec.id} titulo={sec.titulo}>
      {e.notas.length > 0 && (
        <dl className="ent-dl">{e.notas.map((n) => <div key={n.veiculo}><dt>{n.veiculo}</dt><dd>{n.nota} <Fonte post={n.post} /></dd></div>)}</dl>
      )}
      {e.desempenho.length > 0 && (
        <div className="ent-numeros">{e.desempenho.map((d) => <StatCard key={d.rotulo} valor={d.valor} rotulo={<>{d.rotulo} <Fonte post={d.post} /></>} />)}</div>
      )}
    </Secao>
  );
}

function Ficha({ e, sec }: { e: Entidade; sec: Sec }) {
  return (
    <Secao id={sec.id} titulo={sec.titulo}>
      <dl className="ent-dl">{e.ficha.map((f) => <div key={f.rotulo}><dt>{f.rotulo}</dt><dd>{f.valor}</dd></div>)}</dl>
      {e.fichaPost && <p className="ent-fonte">Dados da ficha: <Fonte post={e.fichaPost} rotulo="matéria de origem" /></p>}
    </Secao>
  );
}

const SECOES: Record<string, (x: { e: Entidade; sec: Sec }) => ReactNode> = {
  noticias: Noticias, historico: Historico, trailers: Trailers, personagens: Personagens, obras: Obras, desempenho: Desempenho, ficha: Ficha,
};

export default async function TemaPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const e = await getTema(params.slug);
  if (!e) notFound();
  if ('redirect' in e) permanentRedirect(`/tema/${e.redirect}`);

  const url = `${SITE_URL}/tema/${e.slug}`;
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Início', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: e.nome, item: url },
    ],
  };
  const secoes = Object.values(secoesDe(e)).filter((s) => s.ok);

  return (
    <>
      <JsonLd data={breadcrumb} />
      {e.tipo !== 'tema' && <JsonLd data={entidadeLd(e, url, absUrl)} />}
      <SiteHeader active={null} />
      <main className="container page ent">
        <Hero e={e} secoes={secoes} />
        {secoes.map((sec) => {
          const Comp = SECOES[sec.id];
          return <Comp key={sec.id} e={e} sec={sec} />;
        })}
      </main>
      <SiteFooter />
    </>
  );
}
