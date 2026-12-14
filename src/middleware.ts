import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, validSession } from '@/lib/admin-auth';
import { createLimiter } from '@/lib/rate-limit';

// Limites best-effort, na memória de cada instância (sem Redis/KV de propósito): barram rajadas de uma
// origem, não um ataque distribuído entre instâncias. Abuso pesado fica com o firewall da Vercel.
// Busca pública: 30 consultas por minuto por IP (por instância).
const searchLimiter = createLimiter(30, 60_000);
// Inscrição na newsletter: 5 por minuto por IP (cada uma manda um e-mail).
const newsletterLimiter = createLimiter(5, 60_000);
// API pública de posts (leitura): 60 por minuto por IP (por instância). O cache da CDN absorve o resto.
const apiLimiter = createLimiter(60, 60_000);
// Cobertura ao vivo (#206): a página consulta a cada 60 s; 20 por minuto por IP dá folga para várias abas.
const aoVivoLimiter = createLimiter(20, 60_000);
const clientIp = (req: NextRequest) =>
  req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anon';

// Todo o backoffice exige sessão completa (senha + passkey), menos as telas de login.
const PUBLIC = new Set(['/admin/login', '/admin/login/confirmar']);
// O backoffice mora no subdomínio próprio; no site público /admin não existe (404).
const BACKOFFICE_HOST = 'backoffice.popcrash.com.br'; // fixo: o matcher abaixo precisa ser estático
const hostOf = (req: NextRequest) => (req.headers.get('host') || '').split(':')[0].toLowerCase();

// No subdomínio, "/x" é servido por "/admin/x" (rewrite; a URL fica sem /admin).
async function backoffice(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const internal = path === '/admin' || path.startsWith('/admin/') ? path : `/admin${path === '/' ? '' : path}`;
  if (!PUBLIC.has(internal) && !(await validSession(req.cookies.get(SESSION_COOKIE)?.value))) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  if (internal === path) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = internal;
  return NextResponse.rewrite(url);
}

export async function middleware(req: NextRequest) {
  if (hostOf(req) === BACKOFFICE_HOST) return backoffice(req);
  if (req.nextUrl.pathname.startsWith('/api/posts') && req.method === 'GET') {
    if (apiLimiter.hit(clientIp(req))) return NextResponse.next();
    return NextResponse.json({ error: 'muitas requisições' }, { status: 429, headers: { 'Retry-After': '60' } });
  }
  if (req.nextUrl.pathname.startsWith('/api/ao-vivo/')) {
    if (aoVivoLimiter.hit(clientIp(req))) return NextResponse.next();
    return NextResponse.json({ error: 'muitas requisições' }, { status: 429, headers: { 'Retry-After': '60' } });
  }
  if (req.nextUrl.pathname === '/api/newsletter/inscrever') {
    if (newsletterLimiter.hit(clientIp(req))) return NextResponse.next();
    return new NextResponse('Muitas tentativas. Tente de novo em um minuto.', {
      status: 429,
      headers: { 'Retry-After': '60', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  if (req.nextUrl.pathname === '/busca') {
    if (searchLimiter.hit(clientIp(req))) return NextResponse.next();
    return new NextResponse('Muitas buscas seguidas. Tente de novo em um minuto.', {
      status: 429,
      headers: { 'Retry-After': '60', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  const path = req.nextUrl.pathname;
  if (path === '/admin' || path.startsWith('/admin/')) {
    // Fora do subdomínio o backoffice não existe (local/dev: ADMIN_ON_MAIN=1 libera).
    if (process.env.ADMIN_ON_MAIN !== '1') return new NextResponse(null, { status: 404 });
    if (PUBLIC.has(path)) return NextResponse.next();
    if (await validSession(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = '/admin/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    // No subdomínio do backoffice, qualquer caminho (menos estáticos) passa por aqui; no site público, só os de sempre.
    { source: '/((?!_next/static|_next/image|favicon.ico).*)', has: [{ type: 'header', key: 'host', value: 'backoffice\\.popcrash\\.com\\.br(:\\d+)?' }] },
    '/api/posts', '/api/posts/:path*', '/api/ao-vivo/:path*', '/admin', '/admin/:path*', '/busca', '/api/newsletter/inscrever',
  ],
};
