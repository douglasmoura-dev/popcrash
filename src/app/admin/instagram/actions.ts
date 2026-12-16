'use server';

// Ações do Instagram no backoffice: configurar o app, conectar a conta, escolher o que vai por matéria e publicar.
import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { SESSION_COOKIE, validSession } from '@/lib/admin-auth';
import { desconectar, marcar, publicar, salvarApp, salvarSelecao, urlDeAutorizacao, usarTokenColado, conta } from '@/lib/instagram';
import { lerSelecao, problemaDaSelecao } from '@/lib/instagram-core';
import { redirectUri, STATE_COOKIE } from './config';
import { createLimiter } from '@/lib/rate-limit';

// Freio contra cliques em rajada (por instância); publicar tem ainda a trava global do Postgres e a cota diária.
const freio = createLimiter(30, 60_000);
const devagar = 'muitas ações seguidas; espere um minuto';

async function requireAdmin(acao = 'geral') {
  if (!(await validSession((await cookies()).get(SESSION_COOKIE)?.value))) redirect('/admin/login');
  return freio.hit(acao);
}

const volta = (msg: string, ok = false) => redirect(`/admin/instagram?${ok ? 'ok' : 'erro'}=${encodeURIComponent(msg.slice(0, 200))}`);
const msgDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function salvarAppAction(form: FormData) {
  if (!(await requireAdmin('app'))) volta(devagar);
  const appId = String(form.get('app_id') ?? '').trim();
  const segredo = String(form.get('app_secret') ?? '').trim();
  if (!/^\d{5,30}$/.test(appId)) volta('App ID do Instagram inválido (só números)');
  if (segredo && !/^[A-Za-z0-9]{16,64}$/.test(segredo)) volta('chave secreta do app inválida');
  await salvarApp(appId, segredo || null);
  volta('App salvo. Agora clique em Conectar.', true);
}

export async function conectarAction() {
  if (!(await requireAdmin('conectar'))) volta(devagar);
  const c = await conta();
  if (!c.appId || !c.temSegredo) volta('preencha o App ID e a chave secreta primeiro');
  const state = randomBytes(16).toString('hex');
  (await cookies()).set(STATE_COOKIE, state, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 600 });
  redirect(urlDeAutorizacao(c.appId!, redirectUri(), state));
}

export async function colarTokenAction(form: FormData) {
  if (!(await requireAdmin('token'))) volta(devagar);
  const token = String(form.get('token') ?? '').trim();
  if (!/^[A-Za-z0-9_.|-]{40,600}$/.test(token)) volta('token inválido');
  let nome = '';
  try {
    nome = (await usarTokenColado(token)).username;
  } catch (e) {
    volta(msgDe(e));
  }
  volta(`Conectado como @${nome}`, true);
}

export async function desconectarAction() {
  await requireAdmin();
  await desconectar();
  volta('Instagram desconectado', true);
}

const idDe = (form: FormData) => {
  const id = Number(form.get('id'));
  if (!Number.isInteger(id) || id <= 0) throw new Error('id inválido');
  return id;
};

// Liga/desliga "vai para o Instagram" direto da lista.
export async function marcarAction(form: FormData) {
  if (!(await requireAdmin('marcar'))) throw new Error(devagar);
  const id = idDe(form);
  await marcar(id, form.get('ativo') === '1');
  const back = String(form.get('back') ?? '');
  revalidatePath('/admin');
  redirect(/^\/admin(\/|\?|$)/.test(back) && !back.includes('//') ? back : `/admin/posts/${id}?aba=instagram`);
}

// Salva a escolha da aba Instagram (chamada pelo cliente). Devolve erro em vez de redirect.
export async function salvarSelecaoAction(id: number, dados: unknown): Promise<{ ok: true } | { error: string }> {
  if (!(await requireAdmin('salvar'))) return { error: devagar };
  if (!Number.isInteger(id) || id <= 0) return { error: 'id inválido' };
  const sel = lerSelecao(dados);
  if (sel.ativo) {
    const p = problemaDaSelecao(sel);
    if (p) return { error: p };
  }
  try {
    await salvarSelecao(id, sel);
  } catch (e) {
    return { error: msgDe(e).slice(0, 200) };
  }
  revalidatePath(`/admin/posts/${id}`);
  return { ok: true };
}

// "Publicar agora" (matéria já no ar). forcar = publicar de novo mesmo já publicada.
export async function publicarAgoraAction(id: number, forcar = false): Promise<{ ok: true; permalink: string | null } | { error: string }> {
  if (!(await requireAdmin('publicar'))) return { error: devagar };
  if (!Number.isInteger(id) || id <= 0) return { error: 'id inválido' };
  try {
    const r = await publicar(id, { forcar });
    revalidatePath(`/admin/posts/${id}`);
    return { ok: true, permalink: r.permalink };
  } catch (e) {
    revalidatePath(`/admin/posts/${id}`);
    return { error: msgDe(e).slice(0, 200) };
  }
}
