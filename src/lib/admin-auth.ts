// Tokens assinados do backoffice (sessão, pré-login e desafio da passkey), com HMAC-SHA256.
// A chave é ADMIN_PASSWORD_HASH: trocar a senha derruba todas as sessões. Só Web Crypto, para rodar no middleware.
export const SESSION_COOKIE = 'popcrash_admin';
export const PRE_COOKIE = 'popcrash_admin_pre';
export const CHALLENGE_COOKIE = 'popcrash_admin_chal';
// Sessão curta: meio dia. Depois disso, digital de novo.
export const SESSION_HOURS = 12;

export type TokenKind = 'session' | 'pre' | 'chal-auth' | 'chal-reg';

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

// Comparação em tempo constante de strings do mesmo tamanho.
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Fecha por padrão: sem usuário e hash de senha configurados, ninguém entra.
export const signingKey = () => {
  const h = process.env.ADMIN_PASSWORD_HASH;
  return process.env.ADMIN_USER && h?.startsWith('scrypt$') ? h : null;
};

// Formato: kind.expiração.payload(base64url).assinatura
export async function signToken(kind: TokenKind, payload: string, ttlMs: number) {
  const key = signingKey();
  if (!key) throw new Error('backoffice não configurado');
  const exp = Date.now() + ttlMs;
  const body = `${kind}.${exp}.${btoa(payload).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  return `${body}.${await hmac(key, body)}`;
}

// Devolve o payload se o token for do tipo certo, estiver no prazo e com assinatura válida; senão null.
export async function readToken(kind: TokenKind, token: string | undefined): Promise<string | null> {
  const key = signingKey();
  if (!key || !token) return null;
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== kind || !/^\d{13}$/.test(parts[1]) || Number(parts[1]) < Date.now()) return null;
  const body = parts.slice(0, 3).join('.');
  if (!safeEqual(parts[3], await hmac(key, body))) return null;
  // Repõe o padding '=' tirado no signToken antes de decodificar.
  const b64 = parts[2].replace(/-/g, '+').replace(/_/g, '/');
  return atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
}

export const validSession = async (token: string | undefined) => (await readToken('session', token)) === 'admin';

// Freio contra força bruta por IP: a cada erro a espera dobra (2 s, 4 s, 8 s… até 15 min).
// Fica na memória da instância; o limite que vale para todas as instâncias é a trava global no Postgres
// (guardedCheck em src/app/admin/actions.ts). E sem a passkey a senha sozinha não abre o backoffice.
const failures = new Map<string, { count: number; until: number }>();
const MAX_TRACKED = 5000;

export function loginBlockedFor(ip: string) {
  const f = failures.get(ip);
  return f ? Math.max(0, f.until - Date.now()) : 0;
}

export function registerLoginFailure(ip: string) {
  if (failures.size >= MAX_TRACKED) failures.delete(failures.keys().next().value as string);
  const count = (failures.get(ip)?.count ?? 0) + 1;
  const delay = Math.min(2 ** count * 1000, 15 * 60_000);
  failures.set(ip, { count, until: Date.now() + delay });
  return delay;
}

export function clearLoginFailures(ip: string) {
  failures.delete(ip);
}
