// Volta do login do Instagram: confere o state, troca o código pelo token de 60 dias e guarda cifrado.
import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, safeEqual, validSession } from '@/lib/admin-auth';
import { trocarCodigo } from '@/lib/instagram';
import { redirectUri, STATE_COOKIE } from '../config';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const jar = await cookies();
  const volta = await redirectUri();
  const base = volta.replace(/\/instagram\/callback$/, '');
  const ir = (q: string) => {
    const res = NextResponse.redirect(`${base}/instagram?${q}`);
    res.cookies.delete(STATE_COOKIE);
    return res;
  };
  if (!(await validSession(jar.get(SESSION_COOKIE)?.value))) return NextResponse.redirect(`${base}/login`);
  const sp = req.nextUrl.searchParams;
  const state = sp.get('state') ?? '';
  const salvo = jar.get(STATE_COOKIE)?.value ?? '';
  if (!salvo || !safeEqual(state, salvo)) return ir('erro=' + encodeURIComponent('login do Instagram expirou; clique em Conectar de novo'));
  if (sp.get('error')) return ir('erro=' + encodeURIComponent(`Instagram: ${String(sp.get('error_description') ?? sp.get('error')).slice(0, 150)}`));
  const code = (sp.get('code') ?? '').replace(/#_$/, '');
  if (!/^[\w.-]{10,1000}$/.test(code)) return ir('erro=' + encodeURIComponent('Instagram não mandou o código'));
  try {
    const p = await trocarCodigo(code, volta);
    return ir('ok=' + encodeURIComponent(`Conectado como @${p.username}`));
  } catch (e) {
    return ir('erro=' + encodeURIComponent((e instanceof Error ? e.message : String(e)).slice(0, 200)));
  }
}
