import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { db } from '@/lib/db';
import { toCard } from '@/components/PostCard';
import { NewsFeed } from '@/components/NewsFeed';
import { nicheBySlug } from '@/components/niches';
import { SITE_URL, jsonLd } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export function generateMetadata({ params }: { params: { niche: string } }): Metadata {
  const niche = nicheBySlug(params.niche);
  if (!niche) return {};
  const path = `/categoria/${niche.slug}`;
  const title = `Notícias de ${niche.label}`;
  return {
    title,
    description: niche.description,
    alternates: { canonical: path },
    openGraph: { title, description: niche.description, url: path, type: 'website' },
  };
}

export default async function CategoryPage({ params }: { params: { niche: string } }) {
  const niche = nicheBySlug(params.niche);
  if (!niche) notFound();

  const rows = await db`
    SELECT id, title, slug, excerpt, cover_url, niche, created_at
    FROM posts WHERE status = 'published' AND niche = ${niche.key}
    ORDER BY created_at DESC LIMIT 30
  `;

  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Início', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: niche.label, item: `${SITE_URL}/categoria/${niche.slug}` },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumb)} />
      <NewsFeed posts={rows.map(toCard)} niche={niche.key} />
    </>
  );
}
