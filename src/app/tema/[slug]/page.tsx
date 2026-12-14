import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { cache } from 'react';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { PostCard, toCard } from '@/components/PostCard';
import { JsonLd } from '@/components/JsonLd';
import { SITE_URL } from '@/lib/seo';
import { tagSlug } from '@/lib/tags';
import { postsByTag } from '@/lib/tag-queries';

export const dynamic = 'force-dynamic';

// Página de uma pessoa, empresa ou obra: todas as matérias que levam essa tag.
const getTema = cache(async (raw: string) => {
  const slug = tagSlug(decodeURIComponent(raw));
  if (!slug) return null;
  const rows = await postsByTag(slug);
  if (!rows.length) return null;
  // Nome exibido: a grafia mais usada da tag entre as matérias.
  const names = new Map<string, number>();
  for (const r of rows) for (const t of (r.tags as string[]) ?? []) if (tagSlug(t) === slug) names.set(t, (names.get(t) ?? 0) + 1);
  const name = [...names].sort((a, b) => b[1] - a[1])[0]?.[0] ?? slug;
  return { slug, name, posts: rows.map(toCard) };
});

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params;
  const tema = await getTema(params.slug);
  if (!tema) return { robots: { index: false } };
  const path = `/tema/${tema.slug}`;
  const title = `${tema.name}: todas as notícias`;
  const description = `Todas as matérias do PopCrash sobre ${tema.name}.`;
  return {
    title,
    description,
    alternates: { canonical: path },
    // Tema com uma matéria só não ajuda a busca; fica fora do índice até ter mais.
    robots: tema.posts.length < 2 ? { index: false, follow: true } : undefined,
    openGraph: { title, description, url: path, type: 'website' },
  };
}

export default async function TemaPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const tema = await getTema(params.slug);
  if (!tema) notFound();

  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Início', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: tema.name, item: `${SITE_URL}/tema/${tema.slug}` },
    ],
  };

  return (
    <>
      <JsonLd data={breadcrumb} />
      <SiteHeader active={null} />
      <main className="container page">
        <div className="section-head">
          <h1>{tema.name}</h1>
        </div>
        <p className="tema-count">
          {tema.posts.length === 1 ? '1 matéria' : `${tema.posts.length} matérias`} sobre {tema.name}
        </p>
        <div className="grid">
          {tema.posts.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
