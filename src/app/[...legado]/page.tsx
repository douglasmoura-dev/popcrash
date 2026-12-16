import { notFound, permanentRedirect } from 'next/navigation';
import { db } from '@/lib/db';
import { legacyPostSlug } from '@/lib/legacy-url';

export const dynamic = 'force-dynamic';

// /<slug> e /AAAA/MM/DD/<slug> (formatos antigos) → 308 para /posts/<slug>. O resto é 404.
export default async function Legado(props: { params: Promise<{ legado: string[] }> }) {
  const { legado } = await props.params;
  const slug = legacyPostSlug(legado);
  if (!slug) notFound();
  const [post] = await db`SELECT slug FROM posts WHERE slug = ${slug} AND status = 'published' LIMIT 1`;
  if (!post) notFound();
  permanentRedirect(`/posts/${encodeURIComponent(post.slug)}`);
}
