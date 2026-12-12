import { scrypt, timingSafeEqual, createHash, randomBytes } from 'node:crypto';
import { signingKey } from '@/lib/admin-auth';

// Senha guardada só como hash scrypt em ADMIN_PASSWORD_HASH (gerado por scripts/admin-hash.mjs):
//   scrypt$N$r$p$sal(base64url)$hash(base64url)
function scryptAsync(pw: string, salt: Buffer, len: number, opt: { N: number; r: number; p: number }) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(pw, salt, len, { ...opt, maxmem: 256 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

const sha = (v: string) => createHash('sha256').update(v).digest();

export const MAX_PASSWORD = 1024;

export async function checkCredentials(user: string, password: string) {
  // Senha acima do limite é recusada (não truncada); o script de hash aplica o mesmo limite.
  if (password.length > MAX_PASSWORD) return false;
  const stored = signingKey();
  const expectedUser = process.env.ADMIN_USER;
  if (!stored || !expectedUser) return false;
  const [, n, r, p, salt, hash] = stored.split('$');
  const want = Buffer.from(hash ?? '', 'base64url');
  if (!want.length) return false;
  const got = await scryptAsync(password, Buffer.from(salt, 'base64url'), want.length,
    { N: Number(n), r: Number(r), p: Number(p) });
  // Compara usuário e senha sempre (sem atalho), em tempo constante.
  const userOk = timingSafeEqual(sha(user), sha(expectedUser));
  const passOk = timingSafeEqual(got, want);
  return userOk && passOk;
}

// Gera o hash no formato acima (usado pela página de configuração inicial e equivalente a scripts/admin-hash.mjs).
const PARAMS = { N: 32768, r: 8, p: 1 };
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 32, PARAMS);
  return `scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}
