// Sessão do backoffice: cookie assinado com HMAC usando ADMIN_PASSWORD como chave.
// Trocar a senha derruba todas as sessões. Usa só Web Crypto, para rodar também no middleware (edge).
export const SESSION_COOKIE = 'popcrash_admin';
export const SESSION_DAYS = 7;

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

// Comparação em tempo constante de strings do mesmo tamanho.
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const secret = () => {
  const s = process.env.ADMIN_PASSWORD;
  // Fecha por padrão: sem senha forte configurada, ninguém entra.
  return s && s.length >= 12 ? s : null;
};

export async function checkPassword(input: string) {
  const s = secret();
  if (!s) return false;
  // Compara os HMACs (mesmo tamanho) em vez das senhas, para não vazar o tamanho.
  return safeEqual(await hmac(s, `pw:${input}`), await hmac(s, `pw:${s}`));
}

export async function createSession() {
  const s = secret();
  if (!s) throw new Error('ADMIN_PASSWORD não configurada');
  const exp = Date.now() + SESSION_DAYS * 86_400_000;
  return `${exp}.${await hmac(s, `session:${exp}`)}`;
}

export async function validSession(token: string | undefined) {
  const s = secret();
  if (!s || !token) return false;
  const [exp, sig] = token.split('.');
  if (!/^\d{13}$/.test(exp || '') || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac(s, `session:${exp}`));
}

// Freio contra força bruta no login: a cada erro do mesmo IP a espera dobra (2 s, 4 s, 8 s… até 15 min).
// Fica em memória da instância (sem mudar o banco); somado à senha forte, torna adivinhar inviável.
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
