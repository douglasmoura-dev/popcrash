import { headers } from 'next/headers';

export const STATE_COOKIE = 'popcrash_ig_state';

// Endereço de volta do login do Instagram (tem que ser igual ao cadastrado no app da Meta).
// INSTAGRAM_REDIRECT_URI fixa; sem ela, vem do host que atendeu o pedido: no subdomínio do backoffice o caminho
// não leva /admin (o middleware reescreve); em outro host (dev com ADMIN_ON_MAIN) leva.
export async function redirectUri(): Promise<string> {
  if (process.env.INSTAGRAM_REDIRECT_URI) return process.env.INSTAGRAM_REDIRECT_URI;
  const h = await headers();
  const host = (h.get('x-forwarded-host') || h.get('host') || '').split(',')[0].trim().toLowerCase();
  if (!/^[a-z0-9.-]+(:\d+)?$/.test(host)) throw new Error('host inválido');
  const proto = host.startsWith('localhost') ? 'http' : 'https';
  return `${proto}://${host}${host.startsWith('backoffice.') ? '' : '/admin'}/instagram/callback`;
}
