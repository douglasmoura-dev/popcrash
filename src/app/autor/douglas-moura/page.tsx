import type { Metadata } from 'next';
import Link from 'next/link';
import { db } from '@/lib/db';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { PostCard, toCard } from '@/components/PostCard';
import { JsonLd } from '@/components/JsonLd';
import { AUTHOR, EDITOR, INSTAGRAM_URL, SITE_URL, editorLd } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: `${EDITOR.name}, ${EDITOR.role.toLowerCase()}`,
  description: EDITOR.bio,
  alternates: { canonical: EDITOR.path },
  openGraph: { title: EDITOR.name, description: EDITOR.bio, url: EDITOR.path, type: 'profile', images: [{ url: EDITOR.photo, width: 480, height: 480 }] },
};

// Página do responsável editorial: quem revisa e aprova as matérias da redação.
export default async function EditorPage() {
  const rows = await db`
    SELECT id, title, slug, excerpt, cover_url, niche, created_at
    FROM posts WHERE status = 'published'
    ORDER BY created_at DESC LIMIT 12
  `;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: `${SITE_URL}${EDITOR.path}`,
    name: EDITOR.name,
    mainEntity: editorLd,
  };
  return (
    <>
      <JsonLd data={ld} />
      <SiteHeader />
      <main className="container page">
        <section className="author-box editor-box">
          <img src={EDITOR.photo} alt={EDITOR.name} width={160} height={160} className="editor-foto" />
          <div>
            <h1>{EDITOR.name}</h1>
            <p className="editor-cargo">{EDITOR.role}</p>
            <p>{EDITOR.bio}</p>
            <p>
              Revisa e aprova as matérias da <Link href={AUTHOR.path}>{AUTHOR.name}</Link> antes de irem ao ar. Veja
              como trabalhamos na <Link href="/politica-editorial">política editorial</Link>.
            </p>
            <p className="editor-redes">
              <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">
                Instagram do PopCrash
              </a>
            </p>
            {EDITOR.sameAs.length > 0 && (
              <p className="editor-redes">
                {EDITOR.sameAs.map((u) => (
                  <a key={u} href={u} target="_blank" rel="noopener noreferrer me">
                    {new URL(u).hostname.replace(/^www\./, '')}
                  </a>
                ))}
              </p>
            )}
          </div>
        </section>
        <div className="section-head">
          <h2>Últimas matérias</h2>
        </div>
        <div className="grid">
          {rows.map((r) => {
            const p = toCard(r);
            return <PostCard key={p.id} post={p} />;
          })}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
