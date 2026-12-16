import { headers } from 'next/headers';
import { ORIGINS } from '@/lib/admin-passkey';

export const STATE_COOKIE = 'popcrash_ig_state';
const PADRAO = 'https://backoffice.popcrash.com.br/instagram/callback';

// Endereço de volta do login do Instagram (tem que ser igual ao cadastrado no app da Meta).
// INSTAGRAM_REDIRECT_URI fixa. Sem ela, só aceita o host do pedido se ele estiver na lista de origens do backoffice
// (ADMIN_ORIGIN, as mesmas da passkey) ou for localhost fora de produção; senão usa o backoffice de produção.
// No subdomínio do backoffice o caminho não leva /admin (o middleware reescreve); em outro host leva.
export async function redirectUri(): Promise<string> {
  if (process.env.INSTAGRAM_REDIRECT_URI) return process.env.INSTAGRAM_REDIRECT_URI;
  const h = await headers();
  const host = (h.get('x-forwarded-host') || h.get('host') || '').split(',')[0].trim().toLowerCase();
  const local = process.env.NODE_ENV !== 'production' && /^localhost(:\d+)?$/.test(host);
  const origem = local ? `http://${host}` : ORIGINS.find((o) => o.toLowerCase() === `https://${host}`);
  if (!origem) return PADRAO;
  return `${origem}${host.startsWith('backoffice.') ? '' : '/admin'}/instagram/callback`;
}
