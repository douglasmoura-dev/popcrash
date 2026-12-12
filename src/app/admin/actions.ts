'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import {
  SESSION_COOKIE, SESSION_DAYS, checkPassword, clearLoginFailures, createSession, loginBlockedFor, registerLoginFailure, validSession,
} from '@/lib/admin-auth';
import { PUBLISHED, pendingStatus, postsSchema, rejectedStatus } from '@/lib/post-status';

// Server actions podem ser chamadas direto por POST: cada uma confere a sessão de novo.
async function requireAdmin() {
  if (!(await validSession(cookies().get(SESSION_COOKIE)?.value))) redirect('/admin/login');
}

const clientIp = () => headers().get('x-forwarded-for')?.split(',')[0]?.trim() || 'desconhecido';

export async function login(_: string | null, form: FormData): Promise<string | null> {
  const password = String(form.get('password') ?? '');
  const ip = clientIp();
  const wait = loginBlockedFor(ip);
  if (wait > 0) return `Muitas tentativas. Tente de novo em ${Math.ceil(wait / 1000)} s.`;
  if (!(await checkPassword(password))) {
    const delay = registerLoginFailure(ip);
    console.warn(`[admin] login falhou (ip ${ip})`);
    await new Promise((r) => setTimeout(r, Math.min(delay, 3000)));
    return 'Senha incorreta.';
  }
  clearLoginFailures(ip);
  console.info(`[admin] login ok (ip ${ip})`);
  cookies().set(SESSION_COOKIE, await createSession(), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict',
    path: '/', maxAge: SESSION_DAYS * 86400,
  });
  redirect('/admin');
}

export async function logout() {
  cookies().delete(SESSION_COOKIE);
  redirect('/admin/login');
}

const postId = (form: FormData) => {
  const id = Number(form.get('id'));
  if (!Number.isInteger(id) || id <= 0) throw new Error('id inválido');
  return id;
};

function refresh(id: number) {
  revalidatePath('/', 'layout');
  revalidatePath(`/admin/posts/${id}`);
}

const back = (form: FormData, id: number) => {
  const to = String(form.get('back') ?? '');
  // Só volta para telas do próprio backoffice.
  return /^\/admin(\/|\?|$)/.test(to) && !to.includes('//') ? to : `/admin/posts/${id}`;
};

export async function setStatus(form: FormData) {
  await requireAdmin();
  const id = postId(form);
  const schema = await postsSchema();
  const action = String(form.get('action'));
  const status =
    action === 'approve' ? PUBLISHED : action === 'reject' ? rejectedStatus(schema) : action === 'pending' ? pendingStatus(schema) : null;
  if (!status) throw new Error('ação indisponível neste banco');
  if (action === 'approve') {
    // A data da matéria passa a ser a da aprovação, para ela entrar no topo e no sitemap de notícias.
    await db.unsafe('UPDATE posts SET status = $1, created_at = now() WHERE id = $2', [status, id]);
  } else {
    await db.unsafe('UPDATE posts SET status = $1 WHERE id = $2', [status, id]);
  }
  console.info(`[admin] post ${id}: ${action} -> ${status}`);
  refresh(id);
  redirect(back(form, id));
}

const esc = (s = '') => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const CREDIT_TAIL = /<p><em>Imagem: [^<]*<\/em><\/p>\s*$/;
const field = (form: FormData, k: string, max: number) => String(form.get(k) ?? '').trim().slice(0, max);

export async function setCover(form: FormData) {
  await requireAdmin();
  const id = postId(form);
  const url = field(form, 'cover_url', 2000);
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('URL da capa inválida');
  }
  if (parsed.protocol !== 'https:') throw new Error('a capa precisa ser https');
  const credit = field(form, 'cover_credit', 300);
  const license = field(form, 'cover_license', 120);
  const source = field(form, 'cover_source_url', 2000);
  const sourceUrl = /^https?:\/\//.test(source) ? source : null;

  const { columns } = await postsSchema();
  const set: Record<string, string | null> = { cover_url: parsed.toString() };
  if (columns.has('cover_credit')) set.cover_credit = credit || null;
  if (columns.has('cover_license')) set.cover_license = license || null;
  if (columns.has('cover_source_url')) set.cover_source_url = sourceUrl;
  if (!columns.has('cover_credit')) {
    // Sem coluna de crédito, o crédito fica no fim do texto (mesma regra do fill-news).
    const [row] = await db.unsafe('SELECT content FROM posts WHERE id = $1', [id]);
    if (!row) throw new Error('matéria não encontrada');
    const base = String(row.content).replace(CREDIT_TAIL, '');
    set.content = credit ? `${base}<p><em>Imagem: ${esc(credit)}${license ? `, ${esc(license)}` : ''}</em></p>` : base;
  }
  await db`UPDATE posts SET ${db(set)} WHERE id = ${id}`;
  console.info(`[admin] post ${id}: capa trocada para ${set.cover_url}`);
  refresh(id);
  redirect(`/admin/posts/${id}`);
}
