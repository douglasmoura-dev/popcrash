// SEO da matéria (metadados e JSON-LD NewsArticle) num lugar só, para os dois baterem e serem testados.
import { SITE_URL, absUrl, authorLd, clip, editorLd, publisher } from './seo.ts';
import { safeUrl } from './html.ts';
import { isoDate, nicheByKey, nichePath } from '../components/niches.ts';
import { wordCount } from './article-body.ts';

type Post = Record<string, any>;
const stripTags = (html: string) => html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ');

export const describe = (post: Post) =>
  clip(String(post.meta_description || post.excerpt || stripTags(post.content || '')), 160);

// A aprovação no /admin regrava created_at (publicação) sem mexer em updated_at:
// dateModified nunca pode ficar antes de datePublished.
export function modifiedAt(post: Post) {
  const pub = new Date(post.created_at).getTime();
  const upd = post.updated_at ? new Date(post.updated_at).getTime() : NaN;
  return isoDate(Number.isFinite(upd) && upd > pub ? post.updated_at : post.created_at);
}

// Mostra "Atualizado em" só quando a mudança veio bem depois da publicação (1 h), não no ajuste logo após aprovar.
export function foiAtualizada(post: Post) {
  const pub = new Date(post.created_at).getTime();
  const upd = post.updated_at ? new Date(post.updated_at).getTime() : NaN;
  return Number.isFinite(pub) && Number.isFinite(upd) && upd - pub > 3600_000;
}

// #206: cobertura ao vivo (bloco AoVivo) vira um LiveBlogPosting no mesmo grafo, com as entradas carimbadas pelo
// código (liveBlogUpdate). Sem carimbo, a entrada fica de fora (datePublished é obrigatório para o Google).
export function liveBlogLd(post: Post, b: Post | null | undefined) {
  if (!b || b.component !== 'AoVivo' || !Array.isArray(b.entradas)) return null;
  const url = `${SITE_URL}/posts/${post.slug}`;
  const updates = b.entradas.filter((e: Post) => typeof e?.em === 'string' && typeof e?.texto === 'string').map((e: Post) => ({
    '@type': 'BlogPosting', headline: clip(e.texto, 110), articleBody: e.texto, datePublished: e.em, url: `${url}#ao-vivo`,
  }));
  if (!updates.length) return null;
  return {
    '@type': 'LiveBlogPosting',
    '@id': `${url}#ao-vivo`,
    headline: clip(b.evento || post.title, 110),
    url,
    isPartOf: { '@id': `${url}#article` },
    ...(b.inicio ? { coverageStartTime: b.inicio } : {}),
    ...(b.status === 'encerrado' && b.atualizado ? { coverageEndTime: b.atualizado } : {}),
    ...(b.atualizado ? { dateModified: b.atualizado } : {}),
    liveBlogUpdate: updates,
  };
}

export function articleLd(post: Post, sourceUrl: string | null, aoVivo?: Post | null) {
  const live = liveBlogLd(post, aoVivo);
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
        dateModified: modifiedAt(post),
        inLanguage: 'pt-BR',
        wordCount: wordCount(post.content || ''),
        mainEntityOfPage: url,
        ...(nicheInfo ? { articleSection: nicheInfo.label } : {}),
        ...(Array.isArray(post.tags) && post.tags.length ? { keywords: post.tags.join(', ') } : {}),
        ...(sourceUrl?.startsWith('http') ? { isBasedOn: sourceUrl } : {}),
        // Autor Person (editor responsável, com página própria) + a redação que apura e escreve.
        author: [editorLd, authorLd],
        editor: editorLd,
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
      ...(live ? [live] : []),
    ],
  };
}
