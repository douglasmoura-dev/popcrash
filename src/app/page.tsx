import Link from 'next/link';
import { db } from '@/lib/db';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { FeaturedCard, PostCard, type CardPost } from '@/components/PostCard';
import { NICHES, nicheLabel } from '@/components/niches';

export default async function HomePage({
  searchParams,
}: {
  searchParams: { niche?: string };
}) {
  const niche = NICHES.some((n) => n.key === searchParams.niche) ? searchParams.niche! : null;

  const posts = (niche
    ? await db`
        SELECT id, title, slug, excerpt, cover_url, niche, tags, created_at
        FROM posts WHERE status = 'published' AND niche = ${niche}
        ORDER BY created_at DESC LIMIT 20
      `
    : await db`
        SELECT id, title, slug, excerpt, cover_url, niche, tags, created_at
        FROM posts WHERE status = 'published'
        ORDER BY created_at DESC LIMIT 20
      `) as unknown as CardPost[];

  const [lead, ...rest] = posts;
  const secondary = rest.slice(0, 2);
  const grid = rest.slice(2);
  const ticker = posts.slice(0, 6);

  return (
    <>
      <SiteHeader active={niche} />

      {ticker.length > 0 && (
        <div className="ticker" aria-label="Últimas notícias">
          <div className="container ticker-inner">
            <span className="ticker-label">
              <span>Agora</span>
            </span>
            <div className="ticker-track">
              <div className="ticker-items">
                {[...ticker, ...ticker].map((p, i) => (
                  <Link key={`${p.id}-${i}`} href={`/posts/${p.slug}`} aria-hidden={i >= ticker.length || undefined} tabIndex={i >= ticker.length ? -1 : undefined}>
                    {p.title}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <main className="container page">
        {niche && (
          <div className="section-head">
            <h1>{nicheLabel(niche)}</h1>
          </div>
        )}

        {!lead ? (
          <p className="empty">Nenhuma matéria publicada ainda. Volte daqui a pouco.</p>
        ) : (
          <>
            <section className={secondary.length ? 'hero' : 'hero hero-single'}>
              <FeaturedCard post={lead} />
              {secondary.map((p) => (
                <FeaturedCard key={p.id} post={p} size="md" />
              ))}
            </section>

            {grid.length > 0 && (
              <section>
                <div className="section-head">
                  <h2>Mais notícias</h2>
                </div>
                <div className="grid">
                  {grid.map((p) => (
                    <PostCard key={p.id} post={p} />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
