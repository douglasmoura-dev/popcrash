import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, validSession } from '@/lib/admin-auth';
import { createLimiter } from '@/lib/rate-limit';
import { SITE_URL } from '@/lib/seo';
import { verifyAccess } from '@/lib/cf-access';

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
// Central da entidade (/tema/<slug>): consulta e monta a página por request; 60/min por IP cobre leitura normal.
const temaLimiter = createLimiter(60, 60_000);
const clientIp = (req: NextRequest) =>
  req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anon';

// Todo o backoffice exige sessão completa (senha + passkey), menos as telas de login.
const PUBLIC = new Set(['/admin/login', '/admin/login/confirmar']);
// O backoffice mora no subdomínio próprio; no site público /admin não existe (404).
const BACKOFFICE_HOST = 'backoffice.popcrash.com.br'; // fixo: o matcher abaixo precisa ser estático
const ARQUIVO_PUBLICO = /^\/(?!admin\/|api\/)[\w\-/]+\.(svg|png|jpe?g|webp|avif|gif|ico|txt|woff2?)$/;
// Páginas do site que a prévia da matéria linka (categoria, tema, autor...): no subdomínio vão para o site público.
const PAGINA_DO_SITE = /^\/(categoria|tema|autor|busca|newsletter|sobre|contato|politica-editorial|privacidade|termos)(\/|$)/;
const hostOf = (req: NextRequest) => (req.headers.get('host') || '').split(':')[0].toLowerCase();

// No subdomínio, "/x" é servido por "/admin/x" (rewrite; a URL fica sem /admin).
async function backoffice(req: NextRequest) {
  // Sem o JWT do Cloudflare Access (quem tenta ir direto na Vercel), nem chega no login.
  if (!(await verifyAccess(req.headers.get('cf-access-jwt-assertion')))) return new NextResponse(null, { status: 403 });
  const path = req.nextUrl.pathname;
  // Arquivos de public/ (ex.: /a2ui/mundo.svg, base do bloco Mapa) são os mesmos do site: sem rewrite para /admin.
  if (ARQUIVO_PUBLICO.test(path)) return NextResponse.next();
  if (PAGINA_DO_SITE.test(path)) return NextResponse.redirect(new URL(path + req.nextUrl.search, SITE_URL));
  const internal = isAdminPath(path) ? path : `/admin${path === '/' ? '' : path}`;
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

const tooMany = (msg: string) =>
  new NextResponse(msg, { status: 429, headers: { 'Retry-After': '60', 'Content-Type': 'text/plain; charset=utf-8' } });
const tooManyJson = () => NextResponse.json({ error: 'muitas requisições' }, { status: 429, headers: { 'Retry-After': '60' } });

// Limite por rota pública: [casa o caminho?, limitador, resposta quando estoura].
const LIMITS: [(req: NextRequest) => boolean, ReturnType<typeof createLimiter>, () => NextResponse][] = [
  [(r) => r.nextUrl.pathname.startsWith('/api/posts') && r.method === 'GET', apiLimiter, tooManyJson],
  [(r) => r.nextUrl.pathname.startsWith('/api/ao-vivo/'), aoVivoLimiter, tooManyJson],
  [(r) => r.nextUrl.pathname === '/api/newsletter/inscrever', newsletterLimiter, () => tooMany('Muitas tentativas. Tente de novo em um minuto.')],
  [(r) => r.nextUrl.pathname.startsWith('/tema/'), temaLimiter, () => tooMany('Muitas páginas seguidas. Tente de novo em um minuto.')],
  [(r) => r.nextUrl.pathname === '/busca', searchLimiter, () => tooMany('Muitas buscas seguidas. Tente de novo em um minuto.')],
];

const isAdminPath = (p: string) => p === '/admin' || p.startsWith('/admin/');

// /admin no domínio público: 404 (o backoffice mora no subdomínio). ADMIN_ON_MAIN=1 libera em dev.
async function adminOnMain(req: NextRequest) {
  if (process.env.ADMIN_ON_MAIN !== '1') return new NextResponse(null, { status: 404 });
  const path = req.nextUrl.pathname;
  if (PUBLIC.has(path) || (await validSession(req.cookies.get(SESSION_COOKIE)?.value))) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = '/admin/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export async function middleware(req: NextRequest) {
  if (hostOf(req) === BACKOFFICE_HOST) return backoffice(req);
  const limit = LIMITS.find(([match]) => match(req));
  if (limit) return limit[1].hit(clientIp(req)) ? NextResponse.next() : limit[2]();
  if (isAdminPath(req.nextUrl.pathname)) return adminOnMain(req);
  return NextResponse.next();
}

export const config = {
  matcher: [
    // No subdomínio do backoffice, qualquer caminho (menos estáticos) passa por aqui; no site público, só os de sempre.
    { source: '/((?!_next/static|_next/image|favicon.ico).*)', has: [{ type: 'header', key: 'host', value: 'backoffice\\.popcrash\\.com\\.br(:\\d+)?' }] },
    '/api/posts', '/api/posts/:path*', '/api/ao-vivo/:path*', '/admin', '/admin/:path*', '/busca', '/api/newsletter/inscrever', '/tema/:path*',
  ],
};
