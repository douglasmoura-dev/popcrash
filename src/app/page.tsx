import { permanentRedirect } from 'next/navigation';
import { db } from '@/lib/db';
import { toCard } from '@/components/PostCard';
import { NewsFeed } from '@/components/NewsFeed';
import { nicheByKey, nichePath } from '@/components/niches';
import { SITE_NAME, SITE_URL, jsonLd, publisher } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export const metadata = { alternates: { canonical: '/' } };

export default async function HomePage({ searchParams }: { searchParams: { niche?: string } }) {
  // URLs antigas (/?niche=games) passam para a página de categoria indexável.
  if (nicheByKey(searchParams.niche)) permanentRedirect(nichePath(searchParams.niche));

  const rows = await db`
    SELECT id, title, slug, excerpt, cover_url, niche, created_at
    FROM posts WHERE status = 'published'
    ORDER BY created_at DESC LIMIT 20
  `;

  const site = {
    '@context': 'https://schema.org',
    '@graph': [
      publisher,
      { '@type': 'WebSite', '@id': `${SITE_URL}/#site`, name: SITE_NAME, url: SITE_URL, inLanguage: 'pt-BR', publisher: { '@id': `${SITE_URL}/#org` } },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(site)} />
      <NewsFeed posts={rows.map(toCard)} niche={null} />
    </>
  );
}
