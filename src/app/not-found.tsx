import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { NICHES } from '@/components/niches';

export const metadata: Metadata = { title: 'Página não encontrada', robots: { index: false, follow: true } };

// 404 em português (o status continua 404; o Next cuida disso).
// Sem lista de matérias: a 404 é gerada no build e ficaria com links velhos.
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="container page">
        <section className="author-box">
          <h1>Página não encontrada</h1>
          <p>
            Esse endereço não existe ou a matéria saiu do ar. Tente a <Link href="/busca">busca</Link>, volte para a{' '}
            <Link href="/">página inicial</Link> ou escolha uma editoria:
          </p>
          <nav className="notfound-cats" aria-label="Editorias">
            {NICHES.map((n) => (
              <Link key={n.key} href={`/categoria/${n.slug}`} className="tema-chip">
                {n.label}
              </Link>
            ))}
          </nav>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
