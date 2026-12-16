import { db } from '@/lib/db';
import { rssFeed } from '@/lib/rss';

export const dynamic = 'force-dynamic';

// RSS 2.0 com as 50 matérias publicadas mais recentes (Flipboard, leitores de feed).
export async function GET() {
  const posts = await db`
    SELECT slug, title, excerpt, meta_description, left(content, 2000) AS content, cover_url, niche, created_at
    FROM posts
    WHERE status = 'published'
    ORDER BY created_at DESC
    LIMIT 50
  `;
  return new Response(rssFeed(posts), {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, s-maxage=600' },
  });
}
