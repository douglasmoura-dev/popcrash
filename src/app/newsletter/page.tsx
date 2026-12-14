import type { Metadata } from 'next';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { NewsletterForm } from '@/components/NewsletterForm';

export const metadata: Metadata = {
  title: 'Newsletter',
  description: 'Receba toda sexta as principais notícias de games, cultura pop e tecnologia do PopCrash.',
  alternates: { canonical: '/newsletter' },
};

const MESSAGES: Record<string, { text: string; ok: boolean }> = {
  enviado: { text: 'Quase lá! Mandamos um link de confirmação para o seu e-mail.', ok: true },
  confirmado: { text: 'Inscrição confirmada. A próxima edição chega na sexta.', ok: true },
  'email-invalido': { text: 'Esse e-mail não parece válido. Confere e tenta de novo?', ok: false },
  'link-invalido': { text: 'O link de confirmação expirou ou é inválido. Inscreva-se de novo.', ok: false },
  indisponivel: { text: 'A newsletter ainda não está no ar. Volte em breve.', ok: false },
  erro: { text: 'Algo deu errado do nosso lado. Tente de novo em alguns minutos.', ok: false },
};

export default async function NewsletterPage(props: { searchParams: Promise<{ status?: string }> }) {
  const searchParams = await props.searchParams;
  const msg = typeof searchParams.status === 'string' ? MESSAGES[searchParams.status] : undefined;
  return (
    <>
      <SiteHeader />
      <main className="container page">
        <section className="author-box">
          <h1>Newsletter do PopCrash</h1>
          <p>Toda sexta, as matérias mais importantes da semana em games, cultura pop e tecnologia. Sem spam, e dá para sair com um clique.</p>
          {msg && (
            <p className={msg.ok ? 'newsletter-msg is-ok' : 'newsletter-msg is-error'} role="status">
              {msg.text}
            </p>
          )}
          <NewsletterForm />
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
