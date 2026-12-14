import type { Metadata } from 'next';
import { db } from '@/lib/db';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { PostCard, toCard } from '@/components/PostCard';
import { likePattern, normalizeQuery, SEARCH_MIN } from '@/lib/search';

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
  const pattern = likePattern(q);
  const rows = ok
    ? await db`
        SELECT id, title, slug, excerpt, cover_url, niche, created_at
        FROM posts
        WHERE status = 'published'
          AND (title ILIKE ${pattern} ESCAPE '\\' OR excerpt ILIKE ${pattern} ESCAPE '\\')
        ORDER BY (title ILIKE ${pattern} ESCAPE '\\') DESC, created_at DESC
        LIMIT 30
      `
    : [];

  return (
    <>
      <SiteHeader />
      <main className="container page">
        <div className="section-head">
          <h1>Busca</h1>
        </div>
        <form action="/busca" method="get" role="search" className="search-form">
          <label htmlFor="busca-q" className="sr-only">Buscar matérias</label>
          <input id="busca-q" type="search" name="q" defaultValue={q} placeholder="Ex.: GTA 6, Marvel, iPhone" minLength={SEARCH_MIN} maxLength={80} />
          <button type="submit">Buscar</button>
        </form>
        {!ok ? (
          <p className="empty">Digite pelo menos {SEARCH_MIN} letras.</p>
        ) : rows.length === 0 ? (
          <p className="empty">Nada encontrado para “{q}”.</p>
        ) : (
          <>
            <p className="search-count">
              {rows.length === 30 ? '30+' : rows.length} resultado{rows.length === 1 ? '' : 's'} para “{q}”
            </p>
            <div className="grid">
              {rows.map((r) => {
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
