import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { JsonLd } from '@/components/JsonLd';
import { SITE_URL, publisher } from '@/lib/seo';

// Moldura das páginas institucionais (sobre, contato, política editorial, privacidade).
export function Institucional({ path, titulo, descricao, children }: { path: string; titulo: string; descricao: string; children: React.ReactNode }) {
  const ld = {
    '@context': 'https://schema.org',
    '@type': path === '/sobre' ? 'AboutPage' : path === '/contato' ? 'ContactPage' : 'WebPage',
    url: `${SITE_URL}${path}`,
    name: titulo,
    description: descricao,
    inLanguage: 'pt-BR',
    publisher: { '@id': publisher['@id'] },
  };
  return (
    <>
      <JsonLd data={ld} />
      <SiteHeader />
      <main className="container page">
        <article className="author-box institucional">
          <h1>{titulo}</h1>
          {children}
          <p className="institucional-links">
            <Link href="/sobre">Sobre</Link> · <Link href="/politica-editorial">Política editorial</Link> ·{' '}
            <Link href="/contato">Contato</Link> · <Link href="/privacidade">Privacidade</Link> · <Link href="/termos">Termos</Link>
          </p>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
