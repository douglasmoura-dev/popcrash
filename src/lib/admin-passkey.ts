import type { AuthenticatorTransportFuture, WebAuthnCredential } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';

// Passkeys do admin ficam na env ADMIN_PASSKEYS (JSON), sem tabela nova no banco:
//   [{"id":"<base64url>","publicKey":"<base64url>","transports":["internal","hybrid"]}]
// A chave pública não é segredo; o segredo fica no dispositivo do Douglas e nunca sai dele.
export const RP_ID = process.env.ADMIN_RP_ID || 'popcrash.com.br';
export const ORIGIN = process.env.ADMIN_ORIGIN || `https://${RP_ID}`;
export const RP_NAME = 'PopCrash Backoffice';

type StoredPasskey = { id: string; publicKey: string; transports?: AuthenticatorTransportFuture[] };

// Contador de assinaturas: não é guardado (seria preciso gravar a cada login, e o banco não ganha tabela nova).
// LIMITAÇÃO CONHECIDA E ACEITA: sem contador não dá para detectar autenticador clonado. Na prática as passkeys
// sincronizadas (iCloud, Google, 1Password) sempre informam contador 0, então esse controle não se aplica a elas;
// a proteção vem da chave privada nunca sair do dispositivo e da verificação do usuário (biometria/PIN) obrigatória.
type Parsed = { keys: WebAuthnCredential[]; invalid: boolean };

function parse(): Parsed {
  const raw = process.env.ADMIN_PASSKEYS?.trim();
  if (!raw) return { keys: [], invalid: false };
  try {
    const list = JSON.parse(raw) as StoredPasskey[];
    if (!Array.isArray(list)) throw new Error('não é lista');
    const keys = list
      .filter((k) => typeof k?.id === 'string' && typeof k?.publicKey === 'string')
      .map((k) => ({ id: k.id, publicKey: isoBase64URL.toBuffer(k.publicKey), counter: 0, transports: k.transports }));
    return { keys, invalid: keys.length !== list.length };
  } catch {
    console.error('[admin] ADMIN_PASSKEYS inválida: login e cadastro de passkey ficam bloqueados até corrigir');
    return { keys: [], invalid: true };
  }
}

export const storedPasskeys = () => parse().keys;

// Cadastro de passkey: liberado só quando a env está vazia de verdade (não malformada), ou com
// ADMIN_PASSKEY_SETUP=1 (para adicionar outra). Env com erro fecha tudo.
export function registrationOpen() {
  const { keys, invalid } = parse();
  if (invalid) return false;
  return keys.length === 0 || process.env.ADMIN_PASSKEY_SETUP === '1';
}

export function toStored(c: { id: string; publicKey: Uint8Array<ArrayBuffer>; transports?: AuthenticatorTransportFuture[] }): StoredPasskey {
  return { id: c.id, publicKey: isoBase64URL.fromBuffer(c.publicKey), transports: c.transports };
}
