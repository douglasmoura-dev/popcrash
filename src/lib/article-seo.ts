// SEO da matéria (metadados e JSON-LD NewsArticle) num lugar só, para os dois baterem e serem testados.
import { SITE_URL, absUrl, authorLd, clip, publisher } from './seo.ts';
import { safeUrl } from './html.ts';
import { isoDate, nicheByKey, nichePath } from '../components/niches.ts';
import { wordCount } from './article-body.ts';

type Post = Record<string, any>;
const stripTags = (html: string) => html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ');

export const describe = (post: Post) =>
  clip(String(post.meta_description || post.excerpt || stripTags(post.content || '')), 160);

export function articleLd(post: Post, sourceUrl: string | null) {
  const nicheInfo = nicheByKey(post.niche);
  const coverUrl = safeUrl(post.cover_url);
  const url = `${SITE_URL}/posts/${post.slug}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'NewsArticle',
        '@id': `${url}#article`,
        headline: clip(post.title, 110),
        description: describe(post),
        ...(coverUrl ? { image: [absUrl(coverUrl)] } : {}),
        datePublished: isoDate(post.created_at),
        dateModified: isoDate(post.updated_at ?? post.created_at),
        inLanguage: 'pt-BR',
        wordCount: wordCount(post.content || ''),
        mainEntityOfPage: url,
        ...(nicheInfo ? { articleSection: nicheInfo.label } : {}),
        ...(Array.isArray(post.tags) && post.tags.length ? { keywords: post.tags.join(', ') } : {}),
        ...(sourceUrl?.startsWith('http') ? { isBasedOn: sourceUrl } : {}),
        author: authorLd,
        publisher,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: SITE_URL },
          ...(nicheInfo
            ? [{ '@type': 'ListItem', position: 2, name: nicheInfo.label, item: `${SITE_URL}${nichePath(nicheInfo.key)}` }]
            : []),
          { '@type': 'ListItem', position: nicheInfo ? 3 : 2, name: post.title, item: url },
        ],
      },
    ],
  };
}
