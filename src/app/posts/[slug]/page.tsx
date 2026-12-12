import { notFound } from 'next/navigation';
import Link from 'next/link';
import { db } from '@/lib/db';
import { safeUrl } from '@/lib/html';
import { renderContent } from '@/lib/render';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { NicheTag, PostCard, toCard } from '@/components/PostCard';
import { NICHES, formatDate } from '@/components/niches';
import type { Metadata } from 'next';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const [post] = await db`
    SELECT title, meta_description, excerpt, cover_url FROM posts WHERE slug = ${params.slug}
  `;
  if (!post) return {};
  const description = post.meta_description || post.excerpt || '';
  const cover = safeUrl(post.cover_url);
  return {
    title: `${post.title} — PopCrash`,
    description,
    openGraph: { title: post.title, description, type: 'article', ...(cover ? { images: [cover] } : {}) },
  };
}

export default async function PostPage({ params }: { params: { slug: string } }) {
  const [post] = await db`
    SELECT * FROM posts WHERE slug = ${params.slug} AND status = 'published'
  `;

  if (!post) notFound();

  const niche = NICHES.find((n) => n.key === post.niche)?.key ?? null;
  const related = (niche
    ? await db`
        SELECT id, title, slug, excerpt, cover_url, niche, created_at
        FROM posts WHERE status = 'published' AND niche = ${niche} AND id <> ${post.id}
        ORDER BY created_at DESC LIMIT 3
      `
    : []).map(toCard);

  const coverUrl = safeUrl(post.cover_url);
  const coverSourceUrl = safeUrl(post.cover_source_url);
  const sourceUrl = safeUrl(post.source_url);
  const sourceHost = sourceUrl?.startsWith('http') ? new URL(sourceUrl).hostname.replace(/^www\./, '') : sourceUrl;

  return (
    <>
      <SiteHeader active={niche} />
      <main className="container page">
        <article className="article">
          <header className="article-head">
            <Link href={niche ? `/?niche=${niche}` : '/'} className="back">
              ← Voltar
            </Link>
            <NicheTag niche={post.niche} />
            <h1>{post.title}</h1>
            {post.excerpt && <p className="lead">{post.excerpt}</p>}
            <div className="article-meta">
              <time>{formatDate(post.created_at, true)}</time>
            </div>
          </header>

          {coverUrl && (
            <figure className="article-cover">
              <img src={coverUrl} alt={post.title} />
              {post.cover_credit && (
                <figcaption>
                  Foto:{' '}
                  {coverSourceUrl ? (
                    <a href={coverSourceUrl} target="_blank" rel="noopener noreferrer">
                      {post.cover_credit}
                    </a>
                  ) : (
                    post.cover_credit
                  )}
                  {post.cover_license ? `, ${post.cover_license}` : ''}
                </figcaption>
              )}
            </figure>
          )}

          <div className="prose">{renderContent(post.content)}</div>

          {sourceUrl && (
            <p className="source">
              Fonte:{' '}
              <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
                {sourceHost}
              </a>
            </p>
          )}
        </article>

        {related.length > 0 && (
          <section className="related">
            <div className="section-head">
              <h2>Leia também</h2>
            </div>
            <div className="grid">
              {related.map((p) => (
                <PostCard key={p.id} post={p} />
              ))}
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
