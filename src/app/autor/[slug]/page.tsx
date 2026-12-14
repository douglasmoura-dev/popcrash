import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { db } from '@/lib/db';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { PostCard, toCard } from '@/components/PostCard';
import { JsonLd } from '@/components/JsonLd';
import { AUTHOR, SITE_URL, authorLd, publisher } from '@/lib/seo';

export const dynamic = 'force-dynamic';

const DESCRIPTION =
  'Quem escreve o PopCrash: a redação usa IA para apurar e redigir as notícias, com fonte citada, imagens com crédito e checagem antes de publicar.';

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params;
  if (params.slug !== AUTHOR.slug) return {};
  return {
    title: AUTHOR.name,
    description: DESCRIPTION,
    alternates: { canonical: AUTHOR.path },
    openGraph: { title: AUTHOR.name, description: DESCRIPTION, url: AUTHOR.path, type: 'profile' },
  };
}

export default async function AuthorPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  if (params.slug !== AUTHOR.slug) notFound();

  const rows = await db`
    SELECT id, title, slug, excerpt, cover_url, niche, created_at
    FROM posts WHERE status = 'published'
    ORDER BY created_at DESC LIMIT 24
  `;

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: `${SITE_URL}${AUTHOR.path}`,
    name: AUTHOR.name,
    description: DESCRIPTION,
    mainEntity: { ...authorLd, description: DESCRIPTION, parentOrganization: publisher },
  };

  return (
    <>
      <JsonLd data={ld} />
      <SiteHeader />
      <main className="container page">
        <section className="author-box">
          <h1>{AUTHOR.name}</h1>
          <p>
            O PopCrash cobre games, cultura pop e tecnologia todo dia. As matérias são apuradas e escritas com
            ajuda de inteligência artificial a partir de fontes públicas. Antes de ir ao ar, cada uma passa por uma
            checagem automática de fatos, imagem e crédito, e a redação revisa as matérias no painel.
          </p>
          <ul>
            <li>Toda matéria cita e linka a fonte original. Não copiamos texto de outros sites.</li>
            <li>Imagens vêm de fontes oficiais ou de acervos livres, sempre com crédito e licença na matéria.</li>
          </ul>
        </section>

        <div className="section-head">
          <h2>Últimas da redação</h2>
        </div>
        {rows.length === 0 ? (
          <p className="empty">Nenhuma matéria publicada ainda.</p>
        ) : (
          <div className="grid">
            {rows.map((r) => {
              const p = toCard(r);
              return <PostCard key={p.id} post={p} />;
            })}
          </div>
        )}
        <p className="author-more">
          <Link href="/">Ver todas as notícias</Link>
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
