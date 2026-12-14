'use server';

import { cookies, headers } from 'next/headers';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import {
  CHALLENGE_COOKIE, PRE_COOKIE, SESSION_COOKIE, SESSION_HOURS, readToken, signToken, validSession,
} from '@/lib/admin-auth';
import { verifyTurnstile } from '@/lib/turnstile';
import { sendLoginAlert } from '@/lib/admin-alert';
import { ORIGINS, RP_ID, RP_NAME, firstRegistrationOpen, savePasskey, storedPasskeys, touchPasskey } from '@/lib/admin-passkey';

const FIVE_MIN = 5 * 60_000;
const secure = process.env.NODE_ENV === 'production';
// path '/': no subdomínio do backoffice as URLs não têm /admin (o middleware reescreve), então cookie em /admin nunca voltava.
const cookieOpts = (maxAge: number) => ({ httpOnly: true, secure, sameSite: 'strict' as const, path: '/', maxAge });

// Em produção o Next esconde a mensagem de erro lançado em server action; por isso as chamadas do cliente
// recebem o erro como valor ({ error }) em vez de exceção.
type Result<T> = { ok: T; error?: undefined } | { ok?: undefined; error: string };
async function asResult<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: await fn() };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Falhou.' };
  }
}

async function takeChallenge(kind: 'chal-auth' | 'chal-reg') {
  const challenge = await readToken(kind, (await cookies()).get(CHALLENGE_COOKIE)?.value);
  (await cookies()).delete({ name: CHALLENGE_COOKIE, path: '/' }); // desafio de uso único
  if (!challenge) throw new Error('Tempo esgotado, tente de novo.');
  return challenge;
}

async function startSession(how: string) {
  (await cookies()).delete({ name: PRE_COOKIE, path: '/' });
  (await cookies()).set(SESSION_COOKIE, await signToken('session', 'admin', SESSION_HOURS * 3_600_000), {
    httpOnly: true, secure, sameSite: 'strict', path: '/', maxAge: SESSION_HOURS * 3600,
  });
  const h = await headers();
  await sendLoginAlert({
    how,
    ip: h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'desconhecido',
    userAgent: h.get('user-agent') || '',
  });
}

// Quem pode cadastrar passkey: sessão já aberta com passkey, ou (só enquanto não há nenhuma) quem passou
// por usuário e senha nos últimos 5 min.
async function canRegister() {
  if (await validSession((await cookies()).get(SESSION_COOKIE)?.value)) return true;
  const pre = (await readToken('pre', (await cookies()).get(PRE_COOKIE)?.value)) === 'ok';
  return pre && (await firstRegistrationOpen());
}

// ---------- Login só com a passkey (digital/rosto/PIN do aparelho) ----------
async function authOptionsRaw(captcha: unknown) {
  const h = await headers();
  if (!(await verifyTurnstile(captcha, h.get('x-real-ip') || undefined))) throw new Error('Confirme que você não é um robô.');
  const keys = await storedPasskeys();
  if (!keys.length) throw new Error('Não foi possível entrar.');
  const options = await generateAuthenticationOptions({
    rpID: RP_ID, userVerification: 'required',
    allowCredentials: keys.map((k) => ({ id: k.id, transports: k.transports })),
  });
  (await cookies()).set(CHALLENGE_COOKIE, await signToken('chal-auth', options.challenge, FIVE_MIN), cookieOpts(300));
  return options;
}

async function authVerifyRaw(response: AuthenticationResponseJSON): Promise<true> {
  const expectedChallenge = await takeChallenge('chal-auth');
  const credential = (await storedPasskeys()).find((k) => k.id === response.id);
  if (!credential) throw new Error('Não foi possível entrar.');
  const result = await verifyAuthenticationResponse({
    response, expectedChallenge, expectedOrigin: ORIGINS, expectedRPID: RP_ID, credential, requireUserVerification: true,
  }).catch(logVerifyError);
  if (!result?.verified) throw new Error('Não foi possível entrar.');
  await touchPasskey(credential.id, result.authenticationInfo.newCounter);
  await startSession('digital');
  console.info('[admin] login com passkey');
  return true;
}

// Motivo da falha só no log do servidor (ex.: origin inesperada); o usuário vê mensagem genérica.
function logVerifyError(err: unknown): null {
  console.warn('[admin] passkey recusada:', err instanceof Error ? err.message.slice(0, 300) : 'erro');
  return null;
}

// ---------- Cadastro de passkey ----------
async function regOptionsRaw() {
  if (!(await canRegister())) throw new Error('Não permitido.');
  const options = await generateRegistrationOptions({
    rpName: RP_NAME, rpID: RP_ID, userName: process.env.ADMIN_USER || 'admin', attestationType: 'none',
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    excludeCredentials: (await storedPasskeys()).map((k) => ({ id: k.id, transports: k.transports })),
  });
  (await cookies()).set(CHALLENGE_COOKIE, await signToken('chal-reg', options.challenge, FIVE_MIN), cookieOpts(300));
  return options;
}

async function regVerifyRaw(response: RegistrationResponseJSON): Promise<true> {
  if (!(await canRegister())) throw new Error('Não permitido.');
  const expectedChallenge = await takeChallenge('chal-reg');
  const result = await verifyRegistrationResponse({
    response, expectedChallenge, expectedOrigin: ORIGINS, expectedRPID: RP_ID, requireUserVerification: true,
  }).catch(logVerifyError);
  if (!result?.verified || !result.registrationInfo) throw new Error('Não foi possível validar.');
  const ua = (await headers()).get('user-agent') ?? '';
  await savePasskey(result.registrationInfo.credential, ua);
  // Senha + passkey recém-criada com biometria: já entra.
  await startSession('cadastro de aparelho');
  console.info('[admin] passkey cadastrada');
  return true;
}

export async function authOptions(captcha?: string) { return asResult(() => authOptionsRaw(captcha)); }
export async function authVerify(r: AuthenticationResponseJSON) { return asResult(() => authVerifyRaw(r)); }
export async function regOptions() { return asResult(regOptionsRaw); }
export async function regVerify(r: RegistrationResponseJSON) { return asResult(() => regVerifyRaw(r)); }
