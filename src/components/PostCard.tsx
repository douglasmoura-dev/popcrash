import Link from 'next/link';
import { safeUrl } from '@/lib/html';
import { formatDate, isoDate, nicheLabel } from './niches';

export type CardPost = {
  id: number;
  title: string;
  slug: string;
  excerpt: string | null;
  cover_url: string | null;
  niche: string | null;
  created_at: string | Date;
};

// Converte a linha do banco no formato do card, com os campos checados pelo TypeScript.
export const toCard = (row: Record<string, unknown>): CardPost => ({
  id: Number(row.id),
  title: String(row.title ?? ''),
  slug: String(row.slug ?? ''),
  excerpt: typeof row.excerpt === 'string' ? row.excerpt : null,
  cover_url: typeof row.cover_url === 'string' ? row.cover_url : null,
  niche: typeof row.niche === 'string' ? row.niche : null,
  created_at: row.created_at as string | Date,
});

export function NicheTag({ niche }: { niche: string | null }) {
  if (!niche) return null;
  return (
    <span className="tag">
      <span>{nicheLabel(niche)}</span>
    </span>
  );
}

function Cover({ post, className, priority = false }: { post: CardPost; className: string; priority?: boolean }) {
  const url = safeUrl(post.cover_url);
  return url ? (
    <img src={url} alt={post.title} className={className} loading={priority ? 'eager' : 'lazy'} decoding="async" />
  ) : (
    <div className={`${className} cover-fallback`} aria-hidden="true" />
  );
}

// Destaque grande ("lead") e destaques secundários: imagem de fundo com título por cima.
export function FeaturedCard({ post, size = 'lg', priority = false }: { post: CardPost; size?: 'lg' | 'md'; priority?: boolean }) {
  return (
    <Link href={`/posts/${post.slug}`} className={`featured featured-${size}`}>
      <Cover post={post} className="featured-img" priority={priority} />
      <div className="featured-body">
        <NicheTag niche={post.niche} />
        <h2>{post.title}</h2>
        {size === 'lg' && post.excerpt && <p>{post.excerpt}</p>}
        <time dateTime={isoDate(post.created_at)}>{formatDate(post.created_at, true)}</time>
      </div>
    </Link>
  );
}

export function PostCard({ post }: { post: CardPost }) {
  return (
    <Link href={`/posts/${post.slug}`} className="card">
      <div className="card-media">
        <Cover post={post} className="card-img" />
        <NicheTag niche={post.niche} />
      </div>
      <div className="card-body">
        <h3>{post.title}</h3>
        {post.excerpt && <p>{post.excerpt}</p>}
        <time dateTime={isoDate(post.created_at)}>{formatDate(post.created_at)}</time>
      </div>
    </Link>
  );
}
