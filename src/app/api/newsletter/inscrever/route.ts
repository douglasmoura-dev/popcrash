import { NextResponse, type NextRequest } from 'next/server';
import { SITE_URL } from '@/lib/seo';
import { makeToken, newsletterEnv, normalizeEmail, sendConfirmation } from '@/lib/newsletter';

export const dynamic = 'force-dynamic';

const back = (status: string) => NextResponse.redirect(`${SITE_URL}/newsletter?status=${status}`, 303);

export async function POST(req: NextRequest) {
  const env = newsletterEnv();
  if (!env) return back('indisponivel');
  const form = await req.formData().catch(() => null);
  if (!form) return back('erro');
  // Campo escondido: robô que preenche tudo cai aqui e recebe a mesma resposta de sucesso.
  if (String(form.get('site') ?? '') !== '') return back('enviado');
  // normalizeEmail valida o formato e devolve null se for inválido; só e-mail válido segue.
  const email = normalizeEmail(form.get('email'));
  if (!email) return back('email-invalido');
  const link = `${SITE_URL}/api/newsletter/confirmar?t=${encodeURIComponent(makeToken(email, env.mac))}`;
  try {
    await sendConfirmation(env, email, link, SITE_URL);
  } catch (err) {
    console.error('newsletter: falha ao enviar confirmação', (err as Error).message);
    return back('erro');
  }
  return back('enviado');
}
