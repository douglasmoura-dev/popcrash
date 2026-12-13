import type { MetadataRoute } from 'next';
import { db } from '@/lib/db';
import { NICHES } from '@/components/niches';
import { AUTHOR, SITE_URL } from '@/lib/seo';

// Gerado na hora (sem acesso ao banco no build).
export const dynamic = 'force-dynamic';

// Limite do protocolo: 50 mil URLs por arquivo.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await db`
    SELECT slug, created_at FROM posts WHERE status = 'published'
    ORDER BY created_at DESC LIMIT 45000
  `;
  const latest = posts[0]?.created_at ? new Date(posts[0].created_at) : new Date();
  return [
    { url: SITE_URL, lastModified: latest, changeFrequency: 'hourly', priority: 1 },
    ...NICHES.map((n) => ({
      url: `${SITE_URL}/categoria/${n.slug}`,
      lastModified: latest,
      changeFrequency: 'hourly' as const,
      priority: 0.8,
    })),
    { url: `${SITE_URL}/newsletter`, lastModified: latest, changeFrequency: 'monthly' as const, priority: 0.4 },
    { url: `${SITE_URL}${AUTHOR.path}`, lastModified: latest, changeFrequency: 'daily' as const, priority: 0.5 },
    ...posts.map((p) => ({
      url: `${SITE_URL}/posts/${encodeURIComponent(p.slug)}`,
      lastModified: new Date(p.created_at),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
  ];
}
