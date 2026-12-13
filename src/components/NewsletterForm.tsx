// Formulário simples (sem JS): posta para a rota de inscrição, que manda o e-mail de confirmação.
export function NewsletterForm({ compact = false }: { compact?: boolean }) {
  return (
    <form action="/api/newsletter/inscrever" method="post" className={compact ? 'newsletter-form is-compact' : 'newsletter-form'}>
      <label htmlFor={compact ? 'nl-email-footer' : 'nl-email'} className={compact ? 'newsletter-label' : 'sr-only'}>
        Receba o melhor da semana por e-mail
      </label>
      <div className="newsletter-row">
        <input id={compact ? 'nl-email-footer' : 'nl-email'} type="email" name="email" required maxLength={254} placeholder="seu@email.com" autoComplete="email" />
        <input type="text" name="site" tabIndex={-1} autoComplete="off" className="newsletter-hp" aria-hidden="true" />
        <button type="submit">Assinar</button>
      </div>
    </form>
  );
}
