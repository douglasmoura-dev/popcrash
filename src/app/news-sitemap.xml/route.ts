import { db } from '@/lib/db';
import { SITE_NAME, SITE_URL, xmlEscape } from '@/lib/seo';

export const dynamic = 'force-dynamic';

// Google News sitemap: só matérias das últimas 48 horas, no máximo 1000.
export async function GET() {
  const posts = await db`
    SELECT slug, title, created_at FROM posts
    WHERE status = 'published' AND created_at > now() - interval '48 hours'
    ORDER BY created_at DESC LIMIT 1000
  `;
  const urls = posts
    .map(
      (p) => `  <url>
    <loc>${xmlEscape(`${SITE_URL}/posts/${encodeURIComponent(p.slug)}`)}</loc>
    <news:news>
      <news:publication><news:name>${SITE_NAME}</news:name><news:language>pt</news:language></news:publication>
      <news:publication_date>${new Date(p.created_at).toISOString()}</news:publication_date>
      <news:title>${xmlEscape(String(p.title))}</news:title>
    </news:news>
  </url>`,
    )
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${urls}
</urlset>
`;
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
  });
}
