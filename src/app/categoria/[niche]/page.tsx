import { notFound, permanentRedirect } from 'next/navigation';
import { NICHE_ALIASES } from '@/lib/legacy-url';
import type { Metadata } from 'next';
import { db } from '@/lib/db';
import { toCard } from '@/components/PostCard';
import { NewsFeed } from '@/components/NewsFeed';
import { JsonLd } from '@/components/JsonLd';
import { nicheBySlug } from '@/components/niches';
import { SITE_URL } from '@/lib/seo';
import { CategoryHub } from '@/components/CategoryHub';
import { hubDoNicho } from '@/lib/category-hub-data';

export const dynamic = 'force-dynamic';

export async function generateMetadata(props: { params: Promise<{ niche: string }> }): Promise<Metadata> {
  const params = await props.params;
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

export default async function CategoryPage(props: { params: Promise<{ niche: string }> }) {
  const params = await props.params;
  const niche = nicheBySlug(params.niche);
  if (!niche && Object.hasOwn(NICHE_ALIASES, params.niche)) permanentRedirect(`/categoria/${NICHE_ALIASES[params.niche]}`);
  if (!niche) notFound();

  const [rows, modulos] = await Promise.all([
    db`
      SELECT id, title, slug, excerpt, cover_url, niche, created_at
      FROM posts WHERE status = 'published' AND niche = ${niche.key}
      ORDER BY created_at DESC LIMIT 30
    `,
    // Painel do nicho (#269); se falhar, a categoria abre só com a lista.
    hubDoNicho(niche.key).catch(() => []),
  ]);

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
      <JsonLd data={breadcrumb} />
      <NewsFeed posts={rows.map(toCard)} niche={niche.key} hub={<CategoryHub label={niche.label} modulos={modulos} />} />
    </>
  );
}
