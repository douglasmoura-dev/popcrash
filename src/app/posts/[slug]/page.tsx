import { notFound } from 'next/navigation';
import Link from 'next/link';
import { db } from '@/lib/db';
import { safeUrl } from '@/lib/html';
import { renderContent } from '@/lib/render';
import type { Metadata } from 'next';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const [post] = await db`SELECT title, meta_description, excerpt FROM posts WHERE slug = ${params.slug}`;
  if (!post) return {};
  return {
    title: `${post.title} — PopCrash`,
    description: post.meta_description || post.excerpt || '',
  };
}

export default async function PostPage({ params }: { params: { slug: string } }) {
  const [post] = await db`
    SELECT * FROM posts WHERE slug = ${params.slug} AND status = 'published'
  `;

  if (!post) notFound();

  const coverUrl = safeUrl(post.cover_url);
  const coverSourceUrl = safeUrl(post.cover_source_url);
  const sourceUrl = safeUrl(post.source_url);

  return (
    <main style={{ maxWidth: 800, margin: '0 auto', padding: '40px 24px' }}>
      <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#555570', textDecoration: 'none', fontSize: 14 }}>
        <img src="/logo.png" alt="PopCrash" style={{ height: 28, width: 'auto' }} />
        <span>← Voltar</span>
      </Link>

      {coverUrl && (
        <figure style={{ margin: '24px 0 0' }}>
          <img src={coverUrl} alt={post.title}
            style={{ width: '100%', height: 400, objectFit: 'cover', borderRadius: 8 }} />
          {post.cover_credit && (
            <figcaption style={{ fontSize: 12, color: '#555570', marginTop: 6 }}>
              Foto:{' '}
              {coverSourceUrl ? (
                <a href={coverSourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#555570' }}>
                  {post.cover_credit}
                </a>
              ) : post.cover_credit}
              {post.cover_license ? `, ${post.cover_license}` : ''}
            </figcaption>
          )}
        </figure>
      )}

      <article style={{ marginTop: 32 }}>
        {post.niche && (
          <span style={{ fontSize: 10, fontFamily: 'monospace', color: '#00ff88', textTransform: 'uppercase', letterSpacing: 2 }}>
            {post.niche.replace('_', ' ')}
          </span>
        )}
        <h1 style={{ fontSize: 36, fontWeight: 900, marginTop: 12, lineHeight: 1.2 }}>{post.title}</h1>
        <p style={{ color: '#555570', fontSize: 13, marginTop: 8 }}>
          {new Date(post.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
        </p>
        <div style={{ marginTop: 32, lineHeight: 1.8, color: '#c0c0d0' }}>
          {renderContent(post.content)}
        </div>
        {sourceUrl && (
          <p style={{ marginTop: 32, fontSize: 13, color: '#333350' }}>
            Fonte: <a href={sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#555570' }}>
              {sourceUrl}
            </a>
          </p>
        )}
      </article>
    </main>
  );
}