'use server';

import { cookies } from 'next/headers';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { CHALLENGE_COOKIE, PRE_COOKIE, SESSION_COOKIE, SESSION_DAYS, readToken, signToken } from '@/lib/admin-auth';
import { ORIGIN, RP_ID, RP_NAME, registrationOpen, storedPasskeys, toStored } from '@/lib/admin-passkey';

const FIVE_MIN = 5 * 60_000;
const secure = process.env.NODE_ENV === 'production';
const cookieOpts = (maxAge: number) => ({ httpOnly: true, secure, sameSite: 'strict' as const, path: '/admin', maxAge });

// Toda etapa da passkey exige ter passado antes por usuário e senha (cookie de pré-login, 5 min).
async function requirePre() {
  if ((await readToken('pre', cookies().get(PRE_COOKIE)?.value)) !== 'ok') throw new Error('Sua etapa de senha expirou (5 min). Volte e entre com usuário e senha de novo.');
}

async function takeChallenge(kind: 'chal-auth' | 'chal-reg') {
  const challenge = await readToken(kind, cookies().get(CHALLENGE_COOKIE)?.value);
  cookies().delete({ name: CHALLENGE_COOKIE, path: '/admin' }); // desafio de uso único
  if (!challenge) throw new Error('desafio expirado, tente de novo');
  return challenge;
}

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

export const authOptions = async () => asResult(authOptionsRaw);
export const regOptions = async () => asResult(regOptionsRaw);

async function authOptionsRaw() {
  await requirePre();
  const keys = storedPasskeys();
  if (!keys.length) throw new Error('nenhuma passkey cadastrada');
  const options = await generateAuthenticationOptions({
    rpID: RP_ID, userVerification: 'required',
    allowCredentials: keys.map((k) => ({ id: k.id, transports: k.transports })),
  });
  cookies().set(CHALLENGE_COOKIE, await signToken('chal-auth', options.challenge, FIVE_MIN), cookieOpts(300));
  return options;
}

export async function authVerify(response: AuthenticationResponseJSON): Promise<string | null> {
  const r = await asResult(authVerifyRaw.bind(null, response));
  return r.error ?? r.ok;
}

async function authVerifyRaw(response: AuthenticationResponseJSON): Promise<string | null> {
  await requirePre();
  const expectedChallenge = await takeChallenge('chal-auth');
  const credential = storedPasskeys().find((k) => k.id === response.id);
  if (!credential) return 'Passkey não reconhecida.';
  const { verified } = await verifyAuthenticationResponse({
    response, expectedChallenge, expectedOrigin: ORIGIN, expectedRPID: RP_ID, credential, requireUserVerification: true,
  }).catch(() => ({ verified: false }));
  if (!verified) return 'Passkey inválida.';
  cookies().delete({ name: PRE_COOKIE, path: '/admin' });
  cookies().set(SESSION_COOKIE, await signToken('session', 'admin', SESSION_DAYS * 86_400_000), {
    httpOnly: true, secure, sameSite: 'strict', path: '/', maxAge: SESSION_DAYS * 86400,
  });
  console.info('[admin] login completo com passkey');
  return null;
}

async function regOptionsRaw() {
  await requirePre();
  if (!registrationOpen()) throw new Error('cadastro de passkey fechado');
  const options = await generateRegistrationOptions({
    rpName: RP_NAME, rpID: RP_ID, userName: process.env.ADMIN_USER || 'admin', attestationType: 'none',
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    excludeCredentials: storedPasskeys().map((k) => ({ id: k.id, transports: k.transports })),
  });
  cookies().set(CHALLENGE_COOKIE, await signToken('chal-reg', options.challenge, FIVE_MIN), cookieOpts(300));
  return options;
}

// Devolve o valor para colar em ADMIN_PASSKEYS na Vercel. Nada é gravado aqui: só quem tem acesso
// à Vercel consegue ativar a passkey, então quem souber só a senha não consegue cadastrar a própria.
export async function regVerify(response: RegistrationResponseJSON): Promise<{ error?: string; env?: string }> {
  const r = await asResult(regVerifyRaw.bind(null, response));
  return r.error ? { error: r.error } : r.ok!;
}

async function regVerifyRaw(response: RegistrationResponseJSON): Promise<{ error?: string; env?: string }> {
  await requirePre();
  if (!registrationOpen()) return { error: 'Cadastro de passkey fechado.' };
  const expectedChallenge = await takeChallenge('chal-reg');
  const result = await verifyRegistrationResponse({
    response, expectedChallenge, expectedOrigin: ORIGIN, expectedRPID: RP_ID, requireUserVerification: true,
  }).catch(() => null);
  if (!result?.verified || !result.registrationInfo) return { error: 'Não deu para validar a passkey.' };
  const all = [...storedPasskeys().map(toStored), toStored(result.registrationInfo.credential)];
  console.info('[admin] passkey nova gerada (aguardando entrar em ADMIN_PASSKEYS)');
  return { env: JSON.stringify(all) };
}
