const BACKOFFICE_HOST = 'backoffice.popcrash.com.br';

// URL que vai para o Web Analytics da Vercel: null no backoffice (não é visita de leitor) e
// sem query/hash, para não mandar termo de busca nem token de confirmação da newsletter.
export function urlParaAnalytics(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.hostname === BACKOFFICE_HOST || /^\/admin(\/|$)/.test(url.pathname)) return null;
  return url.origin + url.pathname;
}
