import { safeUrl } from '@/lib/html';

export function ArticleCover({ post, url }: { post: Record<string, any>; url: string }) {
  const creditUrl = safeUrl(post.cover_source_url);
  return (
    <figure className="article-cover">
      {/* Tamanho fixo (1200x630, padrão da capa) evita salto de layout (CLS); é o maior elemento da página (LCP). */}
      <img src={url} alt={post.title} width={1200} height={630} fetchPriority="high" decoding="async" />
      <figcaption>
        {post.cover_credit ? (
          <>
            Imagem:{' '}
            {creditUrl ? (
              <a href={creditUrl} target="_blank" rel="noopener noreferrer">
                {post.cover_credit}
              </a>
            ) : (
              post.cover_credit
            )}
            {post.cover_license ? `, ${post.cover_license}` : ''}
          </>
        ) : (
          // Capa sem crédito gravado (matérias antigas): nunca fica sem atribuição.
          'Imagem: reprodução/divulgação'
        )}
      </figcaption>
    </figure>
  );
}
