import Link from 'next/link';
import { db } from '@/lib/db';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { FeaturedCard, NicheTag, PostCard, type CardPost } from '@/components/PostCard';
import { NICHES, formatDate, nicheLabel } from '@/components/niches';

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

  const [featured, ...rest] = posts;
  const side = rest.slice(0, 3);
  const grid = rest.slice(3);

  return (
    <>
      <SiteHeader active={niche} />
      <main className="container page">
        {niche && (
          <div className="section-head">
            <h1>{nicheLabel(niche)}</h1>
          </div>
        )}

        {!featured ? (
          <p className="empty">Nenhuma matéria publicada ainda. Volte daqui a pouco.</p>
        ) : (
          <>
            <section className="hero">
              <FeaturedCard post={featured} />
              {side.length > 0 && (
                <aside className="side-list">
                  <h2 className="side-title">Últimas</h2>
                  {side.map((p) => (
                    <Link key={p.id} href={`/posts/${p.slug}`} className="side-item">
                      <NicheTag niche={p.niche} />
                      <h3>{p.title}</h3>
                      <time>{formatDate(p.created_at)}</time>
                    </Link>
                  ))}
                </aside>
              )}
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
