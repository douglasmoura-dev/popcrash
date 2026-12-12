import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, validSession } from '@/lib/admin-auth';

// Todo o /admin exige sessão completa (senha + passkey), menos as telas de login.
const PUBLIC = new Set(['/admin/login', '/admin/login/passkey', '/admin/login/gerar-hash']);
export async function middleware(req: NextRequest) {
  if (PUBLIC.has(req.nextUrl.pathname)) return NextResponse.next();
  if (await validSession(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = '/admin/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/admin', '/admin/:path*'] };
