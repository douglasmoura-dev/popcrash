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

// Todo o /admin exige sessão completa (senha + passkey), menos as telas de login.
const PUBLIC = new Set(['/admin/login', '/admin/login/passkey']);
export async function middleware(req: NextRequest) {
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
  if (PUBLIC.has(req.nextUrl.pathname)) return NextResponse.next();
  if (await validSession(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = '/admin/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/api/posts', '/api/posts/:path*', '/api/ao-vivo/:path*', '/admin', '/admin/:path*', '/busca', '/api/newsletter/inscrever'] };
