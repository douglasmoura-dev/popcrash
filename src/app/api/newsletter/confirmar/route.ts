import { NextResponse, type NextRequest } from 'next/server';
import { SITE_URL } from '@/lib/seo';
import { newsletterEnv, readToken, subscribe } from '@/lib/newsletter';

export const dynamic = 'force-dynamic';

const back = (status: string) => NextResponse.redirect(`${SITE_URL}/newsletter?status=${status}`, 303);

export async function GET(req: NextRequest) {
  const env = newsletterEnv();
  if (!env) return back('indisponivel');
  const email = readToken(req.nextUrl.searchParams.get('t'), env.secret);
  if (!email) return back('link-invalido');
  try {
    await subscribe(env, email);
  } catch (err) {
    console.error('newsletter: falha ao inscrever', (err as Error).message);
    return back('erro');
  }
  return back('confirmado');
}
