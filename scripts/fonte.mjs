// Leitura da página de origem, compartilhada pelo fill-news e pela atualização ao vivo (#206).
// Só https público (sem IP privado), redirecionamento manual com limite, tempo máximo de 20 s.
import { isPublicHttps, assertPublicHost } from './safe-url.mjs';
import { semInvisiveis } from './texto.mjs';

export async function fetchPublic(url, hops = 3, visited = new Set()) {
  if (!isPublicHttps(url)) throw new Error(`redirecionamento para URL não permitida: ${url}`);
  if (visited.has(url)) throw new Error('redirecionamento em loop');
  visited.add(url);
  await assertPublicHost(url);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PopCrashBot/1.0; +https://popcrash.com.br)' },
    redirect: 'manual', signal: AbortSignal.timeout(20000),
  });
  const next = res.headers.get('location');
  if (res.status >= 300 && res.status < 400 && next) {
    if (hops <= 0) throw new Error('redirecionamentos demais');
    return fetchPublic(new URL(next, url).toString(), hops - 1, visited);
  }
  return res;
}

const stripHtml = (s = '') => semInvisiveis(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// Texto da página (o <article>, quando existe), sem script/estilo, até 12 mil caracteres.
export function pageText(html = '') {
  const clean = html.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ');
  const article = clean.match(/<article\b[\s\S]*<\/article>/i)?.[0];
  return stripHtml(article || clean).slice(0, 12000);
}
