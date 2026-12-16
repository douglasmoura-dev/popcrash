import type { MetadataRoute } from 'next';
import { db } from '@/lib/db';
import { NICHES } from '@/components/niches';
import { AUTHOR, SITE_URL } from '@/lib/seo';
import { TAG_FROM, TAG_TO } from '@/lib/tags';

// Gerado na hora (sem acesso ao banco no build).
export const dynamic = 'force-dynamic';

// Limite do protocolo: 50 mil URLs por arquivo.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await db`
    SELECT slug, created_at FROM posts WHERE status = 'published'
    ORDER BY created_at DESC LIMIT 45000
  `;
  // Centrais de entidade (/tema/<slug>) com 2+ matérias: as mesmas que a página deixa indexar.
  const temas = await db`
    SELECT s, max(p.created_at) AS mod
    FROM posts p, unnest(p.tags) t,
      LATERAL (SELECT trim(both '-' from regexp_replace(lower(translate(t, ${TAG_FROM}, ${TAG_TO})), '[^a-z0-9]+', '-', 'g')) AS s) x
    WHERE p.status = 'published' AND length(s) >= 2
    GROUP BY s HAVING count(DISTINCT p.id) >= 2
    ORDER BY max(p.created_at) DESC LIMIT 4000
  `;
  // lastmod real: home = matéria mais recente; categoria = matéria mais recente dela (não a hora de gerar o arquivo).
  const porNicho = await db`
    SELECT niche, max(created_at) AS mod FROM posts WHERE status = 'published' GROUP BY niche
  `;
  const latest = posts[0]?.created_at ? new Date(posts[0].created_at) : undefined;
  const nichoMod = (key: string) => {
    const r = porNicho.find((x) => x.niche === key);
    return r?.mod ? new Date(r.mod) : undefined; // editoria sem matéria: sem lastmod
  };
  return [
    { url: SITE_URL, lastModified: latest, changeFrequency: 'hourly', priority: 1 },
    ...NICHES.map((n) => ({
      url: `${SITE_URL}/categoria/${n.slug}`,
      lastModified: nichoMod(n.key),
      changeFrequency: 'hourly' as const,
      priority: 0.8,
    })),
    { url: `${SITE_URL}/newsletter`, changeFrequency: 'monthly' as const, priority: 0.4 },
    ...['/sobre', '/politica-editorial', '/contato', '/privacidade', '/termos', '/autor/douglas-moura'].map((path) => ({
      url: `${SITE_URL}${path}`,
      changeFrequency: 'yearly' as const,
      priority: 0.3,
    })),
    { url: `${SITE_URL}${AUTHOR.path}`, lastModified: latest, changeFrequency: 'daily' as const, priority: 0.5 },
    ...temas.map((t) => ({
      url: `${SITE_URL}/tema/${t.s}`,
      lastModified: new Date(t.mod),
      changeFrequency: 'daily' as const,
      priority: 0.5,
    })),
    ...posts.map((p) => ({
      url: `${SITE_URL}/posts/${encodeURIComponent(p.slug)}`,
      lastModified: new Date(p.created_at),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
  ];
}
