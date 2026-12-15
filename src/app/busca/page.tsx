import type { Metadata } from 'next';
import { db } from '@/lib/db';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { PostCard, toCard } from '@/components/PostCard';
import { normalizeQuery, SEARCH_MAX, SEARCH_MIN } from '@/lib/search';
import { buscar, interpretar, responder } from '@/lib/busca-inteligente';
import { renderBlock } from '@/components/A2uiBlocks';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Busca',
  description: 'Busque matérias do PopCrash sobre games, cultura pop e tecnologia.',
  alternates: { canonical: '/busca' },
  robots: { index: false, follow: true },
};

export default async function SearchPage(props: { searchParams: Promise<{ q?: string | string[] }> }) {
  const searchParams = await props.searchParams;
  const q = normalizeQuery(searchParams.q);
  const ok = q.length >= SEARCH_MIN;
  const pergunta = interpretar(q);
  const rows = ok ? await buscar(db, q, pergunta) : [];
  const resposta = ok ? responder(pergunta, rows) : null;
  const usados = new Set(resposta?.fontes.map((f) => f.slug) ?? []);

  return (
    <>
      <SiteHeader />
      <main className="container page">
        <div className="section-head">
          <h1>Busca</h1>
        </div>
        <form action="/busca" method="get" role="search" className="search-form">
          <label htmlFor="busca-q" className="sr-only">Buscar matérias</label>
          <input id="busca-q" type="search" name="q" defaultValue={q} placeholder="Ex.: Quais filmes da Marvel estreiam em 2027?" minLength={SEARCH_MIN} maxLength={SEARCH_MAX} />
          <button type="submit">Buscar</button>
        </form>
        {!ok ? (
          <p className="empty">Digite pelo menos {SEARCH_MIN} letras.</p>
        ) : rows.length === 0 ? (
          <p className="empty">Nada encontrado para “{q}”.</p>
        ) : (
          <>
            {resposta && (
              <section className="search-answer" aria-label="Resposta">
                {renderBlock(resposta.block, 'resposta', false)}
                <p className="search-sources">
                  Com dados de: {resposta.fontes.map((f, i) => (
                    <span key={f.slug}>{i ? ' · ' : ''}<a href={`/posts/${f.slug}`}>{f.title}</a></span>
                  ))}
                </p>
              </section>
            )}
            {!resposta && pergunta.intencao !== 'lista' && (
              <p className="search-sources">As matérias publicadas ainda não trazem dados suficientes para montar uma resposta a essa pergunta. Veja as matérias relacionadas.</p>
            )}
            <p className="search-count">
              {rows.length === 30 ? '30+' : rows.length} resultado{rows.length === 1 ? '' : 's'} para “{q}”
            </p>
            <div className="grid">
              {[...rows].sort((a, b) => Number(usados.has(String(b.slug))) - Number(usados.has(String(a.slug)))).map((r) => {
                const p = toCard(r);
                return <PostCard key={p.id} post={p} />;
              })}
            </div>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
