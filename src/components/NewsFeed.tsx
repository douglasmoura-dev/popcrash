import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { FeaturedCard, PostCard, type CardPost } from '@/components/PostCard';
import { nicheByKey } from '@/components/niches';

// Lista de matérias usada na home e nas páginas de categoria.
export function NewsFeed({ posts, niche }: { posts: CardPost[]; niche: string | null }) {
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
        {niche ? (
          <div className="section-head">
            <h1>Notícias de {nicheByKey(niche)?.label}</h1>
          </div>
        ) : (
          <h1 className="sr-only">PopCrash: notícias de games, cultura pop e tecnologia</h1>
        )}

        {!lead ? (
          <p className="empty">Nenhuma matéria publicada ainda. Volte daqui a pouco.</p>
        ) : (
          <>
            <section className={secondary.length ? 'hero' : 'hero hero-single'}>
              <FeaturedCard post={lead} priority />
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
