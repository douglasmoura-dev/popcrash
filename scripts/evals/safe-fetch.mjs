// fetch que só segue destinos https públicos, conferindo cada redirecionamento (para baixar capas nos evals).
import { isPublicHttps, assertPublicHost } from '../safe-url.mjs';

export async function safeFetchUrl(url, hops = 3) {
  if (!isPublicHttps(url)) throw new Error('URL não permitida');
  await assertPublicHost(url);
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'PopCrashBot/1.0' } });
  const next = res.headers.get('location');
  if (res.status >= 300 && res.status < 400 && next) {
    if (hops <= 0) throw new Error('redirecionamentos demais');
    return safeFetchUrl(new URL(next, url).toString(), hops - 1);
  }
  return res;
}
