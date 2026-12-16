import { notFound } from 'next/navigation';
import Link from 'next/link';
import { db } from '@/lib/db';
import { safeUrl } from '@/lib/html';
import { renderContent } from '@/lib/render';
import { MateriaBody, splitContent } from '@/components/A2uiBlocks';
import { leaves } from '../../../../scripts/a2ui-catalog.mjs';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { NicheTag, PostCard, toCard } from '@/components/PostCard';
import { formatDate, formatDateTime, isoDate, nicheByKey, nichePath } from '@/components/niches';
import { AUTHOR, EDITOR, absUrl } from '@/lib/seo';
import { articleLd, describe, foiAtualizada, modifiedAt } from '@/lib/article-seo';
import { JsonLd } from '@/components/JsonLd';
import { ArticleCover } from '@/components/ArticleCover';
import { ArticleDoc } from '@/components/ArticleDoc';
import { articleBody } from '@/lib/article-body';
import type { Metadata } from 'next';
import { cache } from 'react';
import { tagPath, tagSlug, uniqueTags } from '@/lib/tags';
import { tagCounts } from '@/lib/tag-queries';


// Uma consulta por request, usada pelos metadados e pela página.
const getPost = cache(async (slug: string) => {
  const [post] = await db`
    SELECT * FROM posts
    WHERE slug = ${slug} AND status = 'published'
  `;
  return post ?? null;
});


export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params;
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
      modifiedTime: modifiedAt(post),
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

export default async function PostPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const post = await getPost(params.slug);
  if (!post) notFound();

  const nicheInfo = nicheByKey(post.niche);
  const niche = nicheInfo?.key ?? null;
  const tags = uniqueTags(post.tags);
  const [related, counts] = await Promise.all([niche ? getRelated(niche, post.id) : [], tagCounts(tags.map(tagSlug))]);
  // No texto, só liga quem tem outras matérias no site; os chips abaixo mostram todas as tags.
  const links = tags.filter((t) => (counts.get(tagSlug(t)) ?? 0) > 1).map((t) => ({ term: t, href: tagPath(t) }));

  const coverUrl = safeUrl(post.cover_url);
  const generativo = articleBody(post.content);
  const body = splitContent(post.content);
  const sourceUrl = safeUrl(post.source_url);
  const sourceHost = sourceUrl?.startsWith('http') ? new URL(sourceUrl).hostname.replace(/^www\./, '') : sourceUrl;

  return (
    <>
      <JsonLd data={articleLd(post, sourceUrl, leaves(body.blocks).find((b: Record<string, any>) => b.component === 'AoVivo'))} />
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
              <Link href={AUTHOR.path} rel="author" className="byline">
                Por {AUTHOR.name}
              </Link>
              <span className="byline-editor">
                Edição: <Link href={EDITOR.path} rel="author">{EDITOR.name}</Link>
              </span>
              <time dateTime={isoDate(post.created_at)}>{formatDateTime(post.created_at)}</time>
              {foiAtualizada(post) && (
                <span className="updated">
                  Atualizado em <time dateTime={modifiedAt(post)}>{formatDateTime(modifiedAt(post)!)}</time>
                </span>
              )}
            </div>
          </header>

          {coverUrl && <ArticleCover post={post} url={coverUrl} />}

          {generativo.kind === 'documento' ? (
            <ArticleDoc doc={generativo.doc} links={links} slug={post.slug} />
          ) : (
            <MateriaBody nodes={renderContent(body.html, links)} blocks={body.blocks} slug={post.slug} />
          )}

          {tags.length > 0 && (
            <nav className="temas" aria-label="Temas da matéria">
              <span className="temas-label">Mais sobre</span>
              {tags.map((t) => (
                <Link key={t} href={tagPath(t)} className="tema-chip">
                  {t}
                  {(counts.get(tagSlug(t)) ?? 0) > 1 && <span className="tema-n">{counts.get(tagSlug(t))}</span>}
                </Link>
              ))}
            </nav>
          )}

          {sourceUrl && (
            <p className="source">
              Fonte original:{' '}
              <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
                {sourceHost}
              </a>
              . Texto reescrito pela redação do PopCrash com base nessa reportagem.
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
