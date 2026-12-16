import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { FeaturedCard, PostCard, type CardPost } from '@/components/PostCard';
import { nicheByKey, nichePath } from '@/components/niches';
import { Carousel } from '@/components/Carousel';
import { tagPath } from '@/lib/tags';
import type { Topic } from '@/lib/featured';

export type HomeSections = {
  featured: CardPost[];
  topics: Topic[];
  sections: { niche: string; posts: CardPost[] }[];
  // Módulos generativos da home (#268): resumo, agenda, radar e enquete (HomeModulos).
  modulos?: ReactNode;
  radar?: ReactNode;
};

// Lista de matérias usada na home e nas páginas de categoria.
// Na home (com `home`), o topo vira carrossel de destaques e entram as seções por editoria.
// `hub` (#269): painel A2UI da categoria, entre o destaque e a lista; só no ramo de categoria.
export function NewsFeed({ posts, niche, home, hub }: { posts: CardPost[]; niche: string | null; home?: HomeSections; hub?: ReactNode }) {
  const featuredIds = new Set(home?.featured.map((p) => p.id));
  const [lead, ...rest] = home ? posts.filter((p) => !featuredIds.has(p.id)) : posts;
  const secondary = home ? [] : rest.slice(0, 2);
  const grid = home ? [lead, ...rest].filter(Boolean).slice(0, 9) : rest.slice(2);
  const ticker = posts.slice(0, 6);
  const latestGrid = grid.length > 0 && (
    <section>
      <div className="section-head">
        <h2>{home ? 'Últimas notícias' : 'Mais notícias'}</h2>
      </div>
      <div className="grid">
        {grid.map((p) => (
          <PostCard key={p.id} post={p} />
        ))}
      </div>
    </section>
  );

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

        {!lead && !home?.featured.length ? (
          <p className="empty">Nenhuma matéria publicada ainda. Volte daqui a pouco.</p>
        ) : (
          <>
            {home ? (
              <>
                {home.featured.length > 0 && (
                  <section className="home-featured">
                    <h2 className="sr-only">Destaques</h2>
                    <Carousel label="Destaques" variant="hero" autoplay={7000}>
                      {home.featured.map((p, i) => (
                        <FeaturedCard key={p.id} post={p} priority={i === 0} />
                      ))}
                    </Carousel>
                  </section>
                )}

                {home.topics.length > 0 && (
                  <nav className="topics" aria-label="Assuntos do momento">
                    <span className="topics-label">Assuntos do momento</span>
                    {home.topics.map((t) => (
                      <Link key={t.slug} href={tagPath(t.name)} className="topic-chip">
                        {t.name}
                      </Link>
                    ))}
                  </nav>
                )}

                {/* Matérias logo abaixo do carrossel; módulos entram entre as editorias e o radar fica no fim. */}
                {latestGrid}

                {home.sections.map((sec, i) => (
                  <Fragment key={sec.niche}>
                    {i === 1 && home.modulos}
                    <section className="home-section">
                      <div className="section-head">
                        <h2>{nicheByKey(sec.niche)?.label}</h2>
                        <Link href={nichePath(sec.niche)} className="section-more">
                          Ver tudo
                        </Link>
                      </div>
                      <Carousel label={`Notícias de ${nicheByKey(sec.niche)?.label}`}>
                        {sec.posts.map((p) => (
                          <PostCard key={p.id} post={p} />
                        ))}
                      </Carousel>
                    </section>
                  </Fragment>
                ))}
                {home.sections.length < 2 && home.modulos}

                {home.radar}
              </>
            ) : (
              <section className={secondary.length ? 'hero' : 'hero hero-single'}>
                <FeaturedCard post={lead} priority />
                {secondary.map((p) => (
                  <FeaturedCard key={p.id} post={p} size="md" />
                ))}
              </section>
            )}

            {!home && hub}

            {!home && latestGrid}

          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
