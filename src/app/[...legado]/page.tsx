import { notFound, permanentRedirect } from 'next/navigation';
import { db } from '@/lib/db';
import { legacyPostSlug } from '@/lib/legacy-url';

export const dynamic = 'force-dynamic';

// /<slug>, /AAAA/MM/DD/<slug> e /AAAA/MM/<slug>.html (formatos antigos) → 308 para /posts/<slug>. O resto é 404.
export default async function Legado(props: { params: Promise<{ legado: string[] }> }) {
  const { legado } = await props.params;
  const slug = legacyPostSlug(legado);
  if (!slug) notFound();
  // postgres.js: o valor interpolado vira parâmetro ($1), não texto do SQL.
  let [post] = await db`
    SELECT slug FROM posts
    WHERE slug = ${slug} AND status = 'published'
    LIMIT 1
  `;
  // Blogger cortava o slug do título (/AAAA/MM/<começo-do-título>.html): procura matéria cujo slug
  // começa com ele. SLUG (legacy-url.ts) só deixa [a-z0-9-], então não há % ou _ no padrão do LIKE.
  if (!post && slug.length >= 12) {
    [post] = await db`
      SELECT slug FROM posts
      WHERE slug LIKE ${slug + '%'} AND status = 'published'
      ORDER BY length(slug), created_at DESC
      LIMIT 1
    `;
  }
  if (!post) notFound();
  permanentRedirect(`/posts/${encodeURIComponent(post.slug)}`);
}
