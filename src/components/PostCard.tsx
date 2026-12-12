import Link from 'next/link';
import { safeUrl } from '@/lib/html';
import { formatDate, nicheLabel } from './niches';

export type CardPost = {
  id: number;
  title: string;
  slug: string;
  excerpt: string | null;
  cover_url: string | null;
  niche: string | null;
  created_at: string | Date;
};

export function NicheTag({ niche }: { niche: string | null }) {
  if (!niche) return null;
  return <span className={`tag n-${niche}`}>{nicheLabel(niche)}</span>;
}

function Cover({ post, className }: { post: CardPost; className: string }) {
  const url = safeUrl(post.cover_url);
  return url ? (
    <img src={url} alt="" className={className} loading="lazy" />
  ) : (
    <div className={`${className} cover-fallback`} aria-hidden="true" />
  );
}

export function FeaturedCard({ post }: { post: CardPost }) {
  return (
    <Link href={`/posts/${post.slug}`} className="featured">
      <Cover post={post} className="featured-img" />
      <div className="featured-body">
        <NicheTag niche={post.niche} />
        <h2>{post.title}</h2>
        {post.excerpt && <p>{post.excerpt}</p>}
        <time>{formatDate(post.created_at, true)}</time>
      </div>
    </Link>
  );
}

export function PostCard({ post }: { post: CardPost }) {
  return (
    <Link href={`/posts/${post.slug}`} className="card">
      <div className="card-media">
        <Cover post={post} className="card-img" />
      </div>
      <div className="card-body">
        <NicheTag niche={post.niche} />
        <h3>{post.title}</h3>
        {post.excerpt && <p>{post.excerpt}</p>}
        <time>{formatDate(post.created_at)}</time>
      </div>
    </Link>
  );
}
