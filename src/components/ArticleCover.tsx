import { safeUrl } from '@/lib/html';

export function ArticleCover({ post, url }: { post: Record<string, any>; url: string }) {
  const creditUrl = safeUrl(post.cover_source_url);
  return (
    <figure className="article-cover">
      <img src={url} alt={post.title} decoding="async" />
      {post.cover_credit && (
        <figcaption>
          Foto:{' '}
          {creditUrl ? (
            <a href={creditUrl} target="_blank" rel="noopener noreferrer">
              {post.cover_credit}
            </a>
          ) : (
            post.cover_credit
          )}
          {post.cover_license ? `, ${post.cover_license}` : ''}
        </figcaption>
      )}
    </figure>
  );
}
