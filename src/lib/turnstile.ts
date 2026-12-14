// Cloudflare Turnstile (antibot) no login do backoffice. A chave do site é pública; o segredo fica só no servidor.
// Sem TURNSTILE_SECRET_KEY o login funciona como antes (dev/local).
export const TURNSTILE_SITEKEY = process.env.NEXT_PUBLIC_TURNSTILE_SITEKEY || '0x4AAAAAAGvTDXX0FsCW7wCz';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const HOSTS = new Set(['backoffice.popcrash.com.br', 'popcrash.com.br', 'www.popcrash.com.br']);

type Verify = { success?: boolean; hostname?: string; 'error-codes'?: string[] };

// true = humano confirmado pela Cloudflare (token válido, de uso único, emitido para um host nosso).
export async function verifyTurnstile(token: unknown, ip?: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip && ip !== 'desconhecido') body.set('remoteip', ip);
  try {
    const res = await fetcher(SITEVERIFY, { method: 'POST', body, signal: AbortSignal.timeout(8000), cache: 'no-store' });
    const data = (await res.json()) as Verify;
    if (!data.success) console.warn(`[admin] turnstile recusou: ${(data['error-codes'] ?? []).join(',')}`);
    return Boolean(data.success) && (!data.hostname || HOSTS.has(data.hostname));
  } catch (e) {
    console.error(`[admin] turnstile indisponível: ${e instanceof Error ? e.message : e}`);
    return false; // falha fechada: sem confirmação, sem login
  }
}
