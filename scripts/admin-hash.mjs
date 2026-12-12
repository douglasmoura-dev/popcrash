// Gera o ADMIN_PASSWORD_HASH do backoffice (scrypt). Rode na sua máquina: node scripts/admin-hash.mjs
// A senha é digitada sem aparecer na tela e não fica no histórico do terminal.
import { randomBytes, scryptSync } from 'node:crypto';
import { createInterface } from 'node:readline';

const N = 32768, r = 8, p = 1;
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
rl._writeToOutput = (s) => { if (s.includes('Senha')) process.stdout.write(s); };
rl.question('Senha do backoffice (12 a 1024 caracteres): ', (pw) => {
  rl.close();
  process.stdout.write('\n');
  if (pw.length < 12 || pw.length > 1024) {
    console.error('A senha precisa ter de 12 a 1024 caracteres.');
    process.exit(1);
  }
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 32, { N, r, p, maxmem: 256 * 1024 * 1024 });
  console.log(`ADMIN_PASSWORD_HASH=scrypt$${N}$${r}$${p}$${salt.toString('base64url')}$${hash.toString('base64url')}`);
});
