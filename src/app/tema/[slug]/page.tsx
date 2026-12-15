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
import { montarEntidade, entidadeLd, nomeCanonico, ROTULO_TIPO, type PostEntidade } from '@/lib/entidade';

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
  if (canonico) return { redirect: tagSlug(canonico) } as const;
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
  const capa = e.capa && safeUrl(e.capa.url);
  const fonteCapa = e.capa && safeUrl(e.capa.fonte);
  const cards = e.posts.map((p) => toCard(p as unknown as Record<string, unknown>));
  const personagensRotulo = e.tipo === 'jogo' ? 'Personagens' : 'Elenco e personagens';

  // Índice só com as seções que têm conteúdo (como a lista do card de referência).
  const secoes = [
    { id: 'noticias', titulo: 'Notícias relacionadas', ok: true },
    { id: 'historico', titulo: ['pessoa', 'empresa', 'franquia', 'evento'].includes(e.tipo) ? 'Linha do tempo' : 'Histórico de anúncios', ok: e.historico.length > 1 || e.proximas.length > 0 },
    { id: 'trailers', titulo: e.tipo === 'jogo' ? 'Trailers e gameplay' : 'Trailers', ok: e.trailers.length > 0 },
    { id: 'personagens', titulo: personagensRotulo, ok: e.personagens.length > 0 },
    { id: 'obras', titulo: e.tipo === 'empresa' ? 'Jogos' : e.tipo === 'franquia' ? 'Títulos da franquia' : 'Trabalhos', ok: e.obras.length > 0 },
    { id: 'desempenho', titulo: e.tipo === 'jogo' ? 'Vendas e desempenho' : 'Crítica e desempenho', ok: e.notas.length > 0 || e.desempenho.length > 0 },
    { id: 'ficha', titulo: 'Ficha técnica', ok: e.ficha.length > 2 },
  ].filter((s) => s.ok);

  return (
    <>
      <JsonLd data={breadcrumb} />
      {e.tipo !== 'tema' && <JsonLd data={entidadeLd(e, url, absUrl)} />}
      <SiteHeader active={null} />
      <main className="container page ent">
        <header className="ent-hero">
          {capa && (
            <figure className="ent-capa">
              <img src={capa} alt={e.nome} width={1200} height={630} fetchPriority="high" decoding="async" />
              <figcaption>
                Imagem:{' '}
                {e.capa?.credito ? (
                  fonteCapa ? <a href={fonteCapa} target="_blank" rel="noopener noreferrer">{e.capa.credito}</a> : e.capa.credito
                ) : 'reprodução/divulgação'}
                {e.capa?.licenca ? `, ${e.capa.licenca}` : ''}
              </figcaption>
            </figure>
          )}
          <div className="ent-cab">
            {e.tipo !== 'tema' && <span className="ent-tipo">{ROTULO_TIPO[e.tipo]}</span>}
            <h1>{e.nome}</h1>
            {e.linha.filter((l) => l !== ROTULO_TIPO[e.tipo]).length > 0 && (
              <p className="ent-linha">{e.linha.filter((l) => l !== ROTULO_TIPO[e.tipo]).join(' · ')}</p>
            )}
          </div>
          {e.numeros.length > 0 && (
            <div className="ent-numeros">
              {e.numeros.map((n) => <StatCard key={n.rotulo} valor={n.valor} rotulo={n.rotulo} />)}
            </div>
          )}
          {secoes.length > 1 && (
            <nav className="ent-indice" aria-label={`Seções sobre ${e.nome}`}>
              <ul>
                {secoes.map((s) => (
                  <li key={s.id}><a href={`#${s.id}`}><span>{s.titulo}</span><span aria-hidden="true">›</span></a></li>
                ))}
              </ul>
            </nav>
          )}
        </header>

        <Secao id="noticias" titulo="Notícias relacionadas">
          <p className="tema-count">{cards.length === 1 ? '1 matéria' : `${cards.length} matérias`} sobre {e.nome}</p>
          <div className="grid">
            {cards.slice(0, 12).map((p) => <PostCard key={p.id} post={p} />)}
          </div>
        </Secao>

        {secoes.some((s) => s.id === 'historico') && (
          <Secao id="historico" titulo={secoes.find((s) => s.id === 'historico')!.titulo}>
            {e.proximas.length > 0 && (
              <>
                <h3 className="ent-sub">Próximas datas</h3>
                <ol className="ent-tempo">
                  {e.proximas.map((ev, i) => <li key={i}><time dateTime={ev.iso}>{ev.data}</time><span>{ev.texto}</span></li>)}
                </ol>
              </>
            )}
            <ol className="ent-tempo">
              {e.historico.map((ev, i) => (
                <li key={i}>
                  <time dateTime={ev.iso}>{ev.data}</time>
                  {ev.href ? <Link href={ev.href}>{ev.texto}</Link> : <span>{ev.texto}</span>}
                </li>
              ))}
            </ol>
          </Secao>
        )}

        {e.trailers.length > 0 && (
          <Secao id="trailers" titulo={secoes.find((s) => s.id === 'trailers')!.titulo}>
            <div className="ent-trailers">
              {e.trailers.map((t) => (
                <figure key={t.videoId} className="a2ui-trailer">
                  <PlayerVideo videoId={t.videoId} titulo={t.titulo} />
                  <figcaption>{t.titulo} · <Link href={`/posts/${t.post}`}>matéria</Link></figcaption>
                </figure>
              ))}
            </div>
          </Secao>
        )}

        {e.personagens.length > 0 && (
          <Secao id="personagens" titulo={personagensRotulo}>
            <ul className="ent-pessoas">
              {e.personagens.map((p) => (
                <li key={p.nome}>
                  {p.foto?.url && safeUrl(p.foto.url) && <Avatar src={safeUrl(p.foto.url)!} alt={p.nome} credito={p.foto.credito ?? ''} pagina={p.foto.pagina} />}
                  <strong>{p.nome}</strong>
                  {p.papel && <small>{p.papel}</small>}
                  {p.descricao && <span>{p.descricao}</span>}
                </li>
              ))}
            </ul>
          </Secao>
        )}

        {e.obras.length > 0 && (
          <Secao id="obras" titulo={secoes.find((s) => s.id === 'obras')!.titulo}>
            <ul className="ent-obras">
              {e.obras.map((o) => (
                <li key={o.slug}><Link href={tagPath(o.nome)} className="tema-chip">{o.nome}</Link>{o.papel && <small>{o.papel}</small>}</li>
              ))}
            </ul>
          </Secao>
        )}

        {(e.notas.length > 0 || e.desempenho.length > 0) && (
          <Secao id="desempenho" titulo={secoes.find((s) => s.id === 'desempenho')!.titulo}>
            {e.notas.length > 0 && (
              <dl className="ent-dl">
                {e.notas.map((n) => <div key={n.veiculo}><dt>{n.veiculo}</dt><dd>{n.nota} <Fonte post={n.post} /></dd></div>)}
              </dl>
            )}
            {e.desempenho.length > 0 && (
              <div className="ent-numeros">{e.desempenho.map((d) => <StatCard key={d.rotulo} valor={d.valor} rotulo={<>{d.rotulo} <Fonte post={d.post} /></>} />)}</div>
            )}
          </Secao>
        )}

        {e.ficha.length > 2 && (
          <Secao id="ficha" titulo="Ficha técnica">
            <dl className="ent-dl">
              {e.ficha.map((f) => <div key={f.rotulo}><dt>{f.rotulo}</dt><dd>{f.valor}</dd></div>)}
            </dl>
            {e.fichaPost && <p className="ent-fonte">Dados da ficha: <Fonte post={e.fichaPost} rotulo="matéria de origem" /></p>}
          </Secao>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
