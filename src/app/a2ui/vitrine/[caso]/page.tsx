// Vitrine dos evals A2UI (#196): matéria completa de um caso de scripts/evals/a2ui-cases.json, com o mesmo corpo
// (MateriaBody) das matérias reais. Só com A2UI_VITRINE=1 (local/eval); fora disso, 404. Nunca indexada.
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { MateriaBody, splitContent } from '@/components/A2uiBlocks';
import { renderContent } from '@/lib/render';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function Vitrine({ params }: { params: Promise<{ caso: string }> }) {
  if (process.env.A2UI_VITRINE !== '1') notFound();
  const { caso } = await params;
  const { materiaDoCaso } = await import('../../../../../scripts/evals/a2ui-vitrine.mjs');
  const m = materiaDoCaso(caso);
  if (!m) notFound();
  const body = splitContent(m.content);
  return (
    <>
      <SiteHeader />
      <main className="container page">
        <article className="article">
          <header className="article-head">
            <h1>{m.titulo}</h1>
            <p className="lead">Fixture fictícia do eval A2UI ({m.nicho}). Blocos escolhidos e compostos pelo motor, sem IA na visita.</p>
          </header>
          <MateriaBody nodes={renderContent(body.html)} blocks={body.blocks} />
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
