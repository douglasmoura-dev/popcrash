// Mostra o SHA-256 de um arquivo baixado (para fixar o checksum de downloads no Dockerfile).
// Uso: node scripts/sha256-url.mjs https://...
import { createHash } from 'node:crypto';
import { isPublicHttps } from './safe-url.mjs';

const url = process.argv[2];
if (!isPublicHttps(url)) { console.error('URL https pública obrigatória'); process.exit(1); }
const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
if (!res.ok) { console.error(`HTTP ${res.status}`); process.exit(1); }
const hash = createHash('sha256');
for await (const chunk of res.body) hash.update(chunk);
console.log(`${hash.digest('hex')}  ${url}`);
