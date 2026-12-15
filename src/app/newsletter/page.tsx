import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { NewsletterForm } from '@/components/NewsletterForm';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Newsletter',
  description: 'Receba toda sexta as principais notícias de games, cultura pop e tecnologia do PopCrash.',
  alternates: { canonical: '/newsletter' },
};

type Estado = { titulo: string; texto: string; tipo: 'sucesso' | 'aguardando' | 'erro' };

const ESTADOS: Record<string, Estado> = {
  enviado: { tipo: 'aguardando', titulo: 'Confira seu e-mail', texto: 'Mandamos um link de confirmação. Clique nele para ativar a inscrição (vale por 24 horas). Não achou? Olhe no spam ou em Promoções.' },
  confirmado: { tipo: 'sucesso', titulo: 'Inscrição confirmada', texto: 'Tudo certo! A próxima edição chega na sua caixa de entrada na sexta.' },
  'email-invalido': { tipo: 'erro', titulo: 'E-mail inválido', texto: 'Esse e-mail não parece válido. Confere e tenta de novo?' },
  'link-invalido': { tipo: 'erro', titulo: 'Link expirado', texto: 'O link de confirmação expirou ou é inválido. Inscreva-se de novo.' },
  indisponivel: { tipo: 'erro', titulo: 'Ainda não está no ar', texto: 'A newsletter ainda não está no ar. Volte em breve.' },
  erro: { tipo: 'erro', titulo: 'Algo deu errado', texto: 'Algo deu errado do nosso lado. Tente de novo em alguns minutos.' },
};

type Previa = { title: string; slug: string; cover_url: string | null };

// Prévia da edição: as matérias publicadas mais recentes (consulta fixa, sem entrada do usuário).
async function previa(): Promise<Previa[]> {
  try {
    const rows = await db`
      SELECT title, slug, cover_url FROM posts
      WHERE status = 'published' ORDER BY created_at DESC LIMIT 3
    `;
    return rows.map((r) => ({
      title: String(r.title),
      slug: String(r.slug),
      cover_url: typeof r.cover_url === 'string' && r.cover_url.startsWith('https://') ? r.cover_url : null,
    }));
  } catch {
    return [];
  }
}

export default async function NewsletterPage(props: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await props.searchParams;
  const estado = typeof status === 'string' ? ESTADOS[status] : undefined;
  const concluido = estado?.tipo === 'sucesso' || estado?.tipo === 'aguardando';
  const posts = await previa();
  return (
    <>
      <SiteHeader />
      <main className="container page nl-page">
        <section className="nl-hero">
          <div className="nl-intro">
            <span className="tag"><span>Newsletter</span></span>
            <h1 className="nl-title">
              O melhor da semana <em>no seu e-mail</em>
            </h1>
            <p className="nl-lede">Toda sexta, as matérias mais importantes em games, filmes, séries, animes e tecnologia. Sem spam, e dá para sair com um clique.</p>

            {estado && (
              <div className={`nl-estado is-${estado.tipo}`} role="status">
                <strong>{estado.titulo}</strong>
                <p>{estado.texto}</p>
                {concluido && (
                  <Link href="/" className="nl-voltar">
                    Ler as notícias de hoje →
                  </Link>
                )}
              </div>
            )}

            {!concluido && (
              <>
                <NewsletterForm />
                <ul className="nl-beneficios">
                  <li>Uma edição por semana, na sexta</li>
                  <li>Até 10 matérias escolhidas</li>
                  <li>Cancelamento em um clique</li>
                </ul>
              </>
            )}
          </div>

          {posts.length > 0 && (
            <aside className="nl-previa" aria-label="Prévia da edição">
              <p className="nl-previa-kicker">Prévia da edição</p>
              <p className="nl-previa-h">O melhor da semana</p>
              <ol>
                {posts.map((p, i) => (
                  <li key={p.slug} className={i === 0 ? 'is-destaque' : undefined}>
                    {i === 0 && p.cover_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.cover_url} alt="" loading="lazy" />
                    )}
                    <Link href={`/posts/${encodeURIComponent(p.slug)}`}>{p.title}</Link>
                  </li>
                ))}
              </ol>
            </aside>
          )}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
