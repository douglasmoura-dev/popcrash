// Cloudflare Access na frente de backoffice.popcrash.com.br: confere o JWT que a Cloudflare manda
// (Cf-Access-Jwt-Assertion), para ninguém pular o Access indo direto na Vercel com o Host do subdomínio.
// Só liga com CF_ACCESS_AUD definido (o "aud" da aplicação no Access). Web Crypto puro: roda no middleware.
const TEAM = process.env.CF_ACCESS_TEAM || 'popcrash.cloudflareaccess.com';

type Jwk = JsonWebKey & { kid?: string };
let keys: { at: number; list: Jwk[] } | null = null;

async function certs(fetcher: typeof fetch): Promise<Jwk[]> {
  if (keys && Date.now() - keys.at < 3_600_000) return keys.list;
  const res = await fetcher(`https://${TEAM}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(5000) });
  const list = ((await res.json()) as { keys?: Jwk[] }).keys ?? [];
  keys = { at: Date.now(), list };
  return list;
}

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
const json = (s: string) => JSON.parse(new TextDecoder().decode(b64url(s)));

export const accessOn = () => Boolean(process.env.CF_ACCESS_AUD);

// true = token assinado pela Cloudflare, para esta aplicação, dentro da validade.
export async function verifyAccess(token: string | null | undefined, fetcher: typeof fetch = fetch, now = Date.now()): Promise<boolean> {
  const aud = process.env.CF_ACCESS_AUD;
  if (!aud) return true;
  if (!token) return false;
  try {
    const [h, p, s] = token.split('.');
    const header = json(h);
    const payload = json(p);
    if (header.alg !== 'RS256') return false;
    const auds: string[] = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!auds.includes(aud) || payload.iss !== `https://${TEAM}`) return false;
    if (typeof payload.exp !== 'number' || payload.exp * 1000 < now) return false;
    const jwk = (await certs(fetcher)).find((k) => k.kid === header.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(s), new TextEncoder().encode(`${h}.${p}`));
  } catch {
    return false;
  }
}
