// RSS 2.0 das matérias (Flipboard e leitores de feed). Função pura para dar para testar sem banco.
import { EDITOR, LOGO_URL, SITE_NAME, SITE_URL, absUrl, xmlEscape } from './seo.ts';
import { safeUrl } from './html.ts';
import { nicheByKey } from '../components/niches.ts';
import { describe } from './article-seo.ts';

type Post = Record<string, any>;

const DESC = 'Notícias de games, cultura pop, filmes, séries, animes e tecnologia, atualizadas todo dia pelo PopCrash.';
const rfc822 = (d: unknown) => new Date(d as string).toUTCString();
const mimeOf = (url: string) =>
  /\.png(\?|$)/i.test(url) ? 'image/png' : /\.webp(\?|$)/i.test(url) ? 'image/webp' : 'image/jpeg';

export function rssItem(p: Post) {
  const link = `${SITE_URL}/posts/${encodeURIComponent(p.slug)}`;
  const cover = safeUrl(p.cover_url);
  const img = cover ? absUrl(cover) : null;
  const niche = nicheByKey(p.niche);
  return [
    '    <item>',
    `      <title>${xmlEscape(String(p.title))}</title>`,
    `      <link>${xmlEscape(link)}</link>`,
    `      <guid isPermaLink="true">${xmlEscape(link)}</guid>`,
    `      <pubDate>${rfc822(p.created_at)}</pubDate>`,
    `      <description>${xmlEscape(describe(p))}</description>`,
    niche ? `      <category>${xmlEscape(niche.label)}</category>` : '',
    `      <dc:creator>${xmlEscape(EDITOR.name)}</dc:creator>`,
    img ? `      <media:content url="${xmlEscape(img)}" medium="image" type="${mimeOf(img)}" />` : '',
    img ? `      <media:thumbnail url="${xmlEscape(img)}" />` : '',
    '    </item>',
  ]
    .filter(Boolean)
    .join('\n');
}

export function rssFeed(posts: Post[]) {
  const last = posts[0]?.created_at ? rfc822(posts[0].created_at) : new Date().toUTCString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${SITE_NAME}</title>
    <link>${SITE_URL}</link>
    <description>${xmlEscape(DESC)}</description>
    <language>pt-BR</language>
    <lastBuildDate>${last}</lastBuildDate>
    <atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml" />
    <image>
      <url>${LOGO_URL}</url>
      <title>${SITE_NAME}</title>
      <link>${SITE_URL}</link>
    </image>
${posts.map(rssItem).join('\n')}
  </channel>
</rss>
`;
}
