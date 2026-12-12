import { notFound } from 'next/navigation';
import Link from 'next/link';
import { db } from '@/lib/db';
import { safeUrl } from '@/lib/html';
import { renderContent } from '@/lib/render';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { NicheTag, PostCard, toCard } from '@/components/PostCard';
import { formatDate, isoDate, nicheByKey, nichePath } from '@/components/niches';
import { SITE_NAME, SITE_URL, absUrl, clip, publisher } from '@/lib/seo';
import { JsonLd } from '@/components/JsonLd';
import type { Metadata } from 'next';
import { cache } from 'react';

const stripTags = (html: string) => html.replace(/<[^>]*>/g, ' ');

// Uma consulta por request, usada pelos metadados e pela página.
const getPost = cache(async (slug: string) => {
  const [post] = await db`
    SELECT * FROM posts
    WHERE slug = ${slug} AND status = 'published'
  `;
  return post ?? null;
});

const describe = (post: Record<string, any>) =>
  clip(String(post.meta_description || post.excerpt || stripTags(post.content || '')), 160);

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const post = await getPost(params.slug);
  if (!post) return { robots: { index: false } };
  const description = describe(post);
  const cover = safeUrl(post.cover_url);
  const image = cover ? [{ url: absUrl(cover), alt: post.title }] : undefined;
  const path = `/posts/${post.slug}`;
  const tags = Array.isArray(post.tags) ? post.tags.map(String) : undefined;
  return {
    title: post.title,
    description,
    keywords: tags,
    alternates: { canonical: path },
    openGraph: {
      title: post.title,
      description,
      url: path,
      type: 'article',
      publishedTime: isoDate(post.created_at),
      modifiedTime: isoDate(post.updated_at ?? post.created_at),
      section: nicheByKey(post.niche)?.label,
      tags,
      images: image,
    },
    twitter: { card: 'summary_large_image', title: post.title, description, images: image?.map((i) => i.url) },
  };
}

async function getRelated(niche: string, id: number) {
  const rows = await db`
    SELECT id, title, slug, excerpt, cover_url, niche, created_at
    FROM posts WHERE status = 'published' AND niche = ${niche} AND id <> ${id}
    ORDER BY created_at DESC LIMIT 3
  `;
  return rows.map(toCard);
}

function ArticleCover({ post, url }: { post: Record<string, any>; url: string }) {
  const creditUrl = safeUrl(post.cover_source_url);
  return (
    <figure className="article-cover">
      <img src={url} alt={post.title} decoding="async" />
      {post.cover_credit && (
        <figcaption>
          Foto:{' '}
          {creditUrl ? (
            <a href={creditUrl} target="_blank" rel="noopener noreferrer">
              {post.cover_credit}
            </a>
          ) : (
            post.cover_credit
          )}
          {post.cover_license ? `, ${post.cover_license}` : ''}
        </figcaption>
      )}
    </figure>
  );
}

function articleLd(post: Record<string, any>, sourceUrl: string | null) {
  const nicheInfo = nicheByKey(post.niche);
  const coverUrl = safeUrl(post.cover_url);
  const url = `${SITE_URL}/posts/${post.slug}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'NewsArticle',
        '@id': `${url}#article`,
        headline: clip(post.title, 110),
        description: describe(post),
        ...(coverUrl ? { image: [absUrl(coverUrl)] } : {}),
        datePublished: isoDate(post.created_at),
        dateModified: isoDate(post.updated_at ?? post.created_at),
        inLanguage: 'pt-BR',
        mainEntityOfPage: url,
        ...(nicheInfo ? { articleSection: nicheInfo.label } : {}),
        ...(Array.isArray(post.tags) && post.tags.length ? { keywords: post.tags.join(', ') } : {}),
        ...(sourceUrl?.startsWith('http') ? { isBasedOn: sourceUrl } : {}),
        author: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
        publisher,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: SITE_URL },
          ...(nicheInfo
            ? [{ '@type': 'ListItem', position: 2, name: nicheInfo.label, item: `${SITE_URL}${nichePath(nicheInfo.key)}` }]
            : []),
          { '@type': 'ListItem', position: nicheInfo ? 3 : 2, name: post.title, item: url },
        ],
      },
    ],
  };

}

export default async function PostPage({ params }: { params: { slug: string } }) {
  const post = await getPost(params.slug);
  if (!post) notFound();

  const nicheInfo = nicheByKey(post.niche);
  const niche = nicheInfo?.key ?? null;
  const related = niche ? await getRelated(niche, post.id) : [];

  const coverUrl = safeUrl(post.cover_url);
  const sourceUrl = safeUrl(post.source_url);
  const sourceHost = sourceUrl?.startsWith('http') ? new URL(sourceUrl).hostname.replace(/^www\./, '') : sourceUrl;

  return (
    <>
      <JsonLd data={articleLd(post, sourceUrl)} />
      <SiteHeader active={niche} />
      <main className="container page">
        <article className="article">
          <header className="article-head">
            <Link href={nichePath(niche)} className="back">
              ← {nicheInfo ? nicheInfo.label : 'Início'}
            </Link>
            <NicheTag niche={post.niche} />
            <h1>{post.title}</h1>
            {post.excerpt && <p className="lead">{post.excerpt}</p>}
            <div className="article-meta">
              <time dateTime={isoDate(post.created_at)}>{formatDate(post.created_at, true)}</time>
            </div>
          </header>

          {coverUrl && <ArticleCover post={post} url={coverUrl} />}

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
