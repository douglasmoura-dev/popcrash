import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { renderContent } from '@/lib/render';
import { MateriaBody, splitContent } from '@/components/A2uiBlocks';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { NicheTag } from '@/components/PostCard';
import { materiaDoCaso } from '../../../../../scripts/evals/a2ui-fixtures.mjs';

// Matérias de fixture dos evals A2UI (#199), renderizadas pelo mesmo caminho do site (SSR, CSS e ilhas reais), para os
// screenshots desktop/mobile sem banco. Só existe com A2UI_FIXTURES=1 (dev/CI local); em produção é 404 e noindex.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function Fixture({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (process.env.A2UI_FIXTURES !== '1') notFound();
  const m = await materiaDoCaso(id);
  if (!m) notFound();
  const body = splitContent(m.content);
  return (
    <>
      <SiteHeader active={m.nicho} />
      <main className="container page">
        <article className="article">
          <header className="article-head">
            <NicheTag niche={m.nicho} />
            <h1>{m.titulo}</h1>
          </header>
          <MateriaBody nodes={renderContent(body.html)} blocks={body.blocks} slug={`fixture-${id}`} />
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
