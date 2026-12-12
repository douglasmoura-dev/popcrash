import type { AuthenticatorTransportFuture, WebAuthnCredential } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';

// Passkeys do admin ficam na env ADMIN_PASSKEYS (JSON), sem tabela nova no banco:
//   [{"id":"<base64url>","publicKey":"<base64url>","transports":["internal","hybrid"]}]
// A chave pública não é segredo; o segredo fica no dispositivo do Douglas e nunca sai dele.
export const RP_ID = process.env.ADMIN_RP_ID || 'popcrash.com.br';
export const ORIGIN = process.env.ADMIN_ORIGIN || `https://${RP_ID}`;
export const RP_NAME = 'PopCrash Backoffice';

type StoredPasskey = { id: string; publicKey: string; transports?: AuthenticatorTransportFuture[] };

export function storedPasskeys(): WebAuthnCredential[] {
  try {
    const list = JSON.parse(process.env.ADMIN_PASSKEYS || '[]') as StoredPasskey[];
    if (!Array.isArray(list)) return [];
    return list
      .filter((k) => typeof k?.id === 'string' && typeof k?.publicKey === 'string')
      .map((k) => ({ id: k.id, publicKey: isoBase64URL.toBuffer(k.publicKey), counter: 0, transports: k.transports }));
  } catch {
    return [];
  }
}

// Cadastro de passkey: liberado só quando ainda não há nenhuma, ou com ADMIN_PASSKEY_SETUP=1 (para adicionar outra).
export const registrationOpen = () => storedPasskeys().length === 0 || process.env.ADMIN_PASSKEY_SETUP === '1';

export function toStored(c: { id: string; publicKey: Uint8Array<ArrayBuffer>; transports?: AuthenticatorTransportFuture[] }): StoredPasskey {
  return { id: c.id, publicKey: isoBase64URL.fromBuffer(c.publicKey), transports: c.transports };
}
