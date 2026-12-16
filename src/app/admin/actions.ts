'use server';

import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { cleanProject } from '@/lib/cover-editor';
import { lookup } from 'node:dns/promises';
import { BlockList } from 'node:net';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath, revalidateTag } from 'next/cache';
import { db } from '@/lib/db';
import {
  PRE_COOKIE, SESSION_COOKIE, clearLoginFailures, loginBlockedFor, registerLoginFailure, signToken, validSession,
} from '@/lib/admin-auth';
import { checkCredentials } from '@/lib/admin-password';
import { firstRegistrationOpen } from '@/lib/admin-passkey';
import { verifyTurnstile } from '@/lib/turnstile';
import { creditFromContent } from '@/lib/cover-credit';
import { articleImages } from '../../../scripts/visual/article-images.mjs';
import { PUBLISHED, pendingStatus, postsSchema, rejectedStatus } from '@/lib/post-status';
import { composeCropped, downloadImage, montageCredit, montageUrl } from '@/lib/cover-montage';
import { r2Ready, uploadR2 } from '@/lib/r2';
import { searchCovers, type PagedResult } from '@/lib/cover-search';
import { coverKeywords } from '@/lib/cover-keywords';
import { editContent, editText, editorialChecks } from '../../../scripts/editorial.mjs';
import { preencherBloco } from '../../../scripts/sugerir-blocos.mjs';
import { fotosNasPessoas, opcoesDeFoto } from '../../../scripts/cast-photos.mjs';
import { splitContent as lerBlocos } from '../../../scripts/a2ui.mjs';
import { renderBlock } from '@/components/A2uiBlocks';
import type { ReactNode } from 'react';
import { cleanHtml } from '@/lib/html';
import { NICHES } from '@/components/niches';
import { AI_CREDIT, AI_LICENSE, aiCoverReady, pollImage, promptFor, saveAiImage, startImage, aiImageProblem, HINT_MAX } from '@/lib/ai-cover';
import { MAX_PINS, pin, unpin } from '@/lib/home-pins';
import { composeCover, previewAll, seedFor, COVER_DIRECTIONS } from '../../../scripts/visual/cover-engine.mjs';
import { coverTaken } from '../../../scripts/visual/bank.mjs';
import { after } from 'next/server';
import { publicarSeMarcada } from '@/lib/instagram';

// Server actions podem ser chamadas direto por POST: cada uma confere a sessão de novo.
async function requireAdmin() {
  if (!(await validSession((await cookies()).get(SESSION_COOKIE)?.value))) redirect('/admin/login');
}

// Na Vercel, x-real-ip vem da própria plataforma (o cliente não consegue forjar); x-forwarded-for só como reserva.
const clientIp = async () => {
  const h = await headers();
  return h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'desconhecido';
};

// Trava global de login no Postgres (advisory lock, sem tabela nova): vale para todas as instâncias da Vercel.
// Só uma tentativa por vez no site inteiro, e cada senha errada segura a trava por 2 s. Resultado: no máximo
// ~1 tentativa errada a cada 2 s no mundo todo, mesmo distribuindo por vários IPs.
// Chave com namespace (dois inteiros: hash do nome do app + hash da finalidade) para não colidir com outras travas.
const LOCK_NS = 'popcrash';
const LOCK_NAME = 'admin-login';
type Attempt = 'ok' | 'bad' | 'busy';
async function guardedCheck(user: string, password: string): Promise<Attempt> {
  return db.begin(async (tx) => {
    const [{ got }] = await tx.unsafe('SELECT pg_try_advisory_xact_lock(hashtext($1), hashtext($2)) AS got', [LOCK_NS, LOCK_NAME]);
    if (!got) return 'busy';
    if (await checkCredentials(user, password)) return 'ok';
    await tx.unsafe('SELECT pg_sleep(2)');
    return 'bad';
  }) as Promise<Attempt>;
}

export async function login(_: string | null, form: FormData): Promise<string | null> {
  const user = String(form.get('user') ?? '').slice(0, 200);
  const password = String(form.get('password') ?? '');
  // Com passkey cadastrada, usuário e senha não servem para nada: login só pela passkey.
  if (!(await firstRegistrationOpen())) return 'Não foi possível entrar.';
  const ip = await clientIp();
  if (!(await verifyTurnstile(form.get('captcha'), ip))) return 'Confirme que você não é um robô.';
  const wait = loginBlockedFor(ip);
  if (wait > 0) return `Muitas tentativas. Tente de novo em ${Math.ceil(wait / 1000)} s.`;
  const result = await guardedCheck(user, password);
  if (result === 'busy') return 'Tente de novo em alguns segundos.';
  if (result === 'bad') {
    registerLoginFailure(ip);
    console.warn(`[admin] login falhou (ip ${ip})`);
    return 'Usuário ou senha incorretos.';
  }
  clearLoginFailures(ip);
  console.info(`[admin] usuário e senha ok (ip ${ip}), falta a passkey`);
  // Usuário e senha só liberam a etapa da passkey (5 min). A sessão de verdade sai só depois dela.
  (await cookies()).set(PRE_COOKIE, await signToken('pre', 'ok', 5 * 60_000), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: 300,
  });
  redirect('/admin/login/confirmar');
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/admin/login');
}

const postId = (form: FormData) => {
  const id = Number(form.get('id'));
  if (!Number.isInteger(id) || id <= 0) throw new Error('id inválido');
  return id;
};

function refresh(id: number) {
  revalidatePath('/', 'layout');
  revalidateTag('hubs'); // hubs de categoria (#269) ficam em cache por 10 min
  revalidateTag('home-modulos'); // módulos da home (#268), ver lib/home-modulos.ts
  revalidatePath(`/admin/posts/${id}`);
}

const back = (form: FormData, id: number) => {
  const to = String(form.get('back') ?? '');
  // Só volta para telas do próprio backoffice.
  return /^\/admin(\/|\?|$)/.test(to) && !to.includes('//') ? to : `/admin/posts/${id}`;
};

// Next 15/React 19 não manda o botão clicado no FormData quando o JS está ligado:
// cada botão usa formAction com a ação já fixada.
export async function approvePost(form: FormData) { form.set('action', 'approve'); return setStatus(form); }
export async function rejectPost(form: FormData) { form.set('action', 'reject'); return setStatus(form); }
export async function unpublishPost(form: FormData) { form.set('action', 'pending'); return setStatus(form); }

export async function setStatus(form: FormData) {
  await requireAdmin();
  const id = postId(form);
  const schema = await postsSchema();
  const action = String(form.get('action'));
  const status =
    action === 'approve' ? PUBLISHED : action === 'reject' ? rejectedStatus(schema) : action === 'pending' ? pendingStatus(schema) : null;
  if (!status) throw new Error('ação indisponível neste banco');
  if (action === 'approve') {
    // Checagem editorial (#95): sem capa, crédito, título ou fonte a matéria não vai ao ar.
    const [post] = await db.unsafe('SELECT * FROM posts WHERE id = $1', [id]);
    const { ok, issues } = editorialChecks(post ?? {});
    if (!ok) {
      const msg = issues.filter((x) => x.level === 'bloqueia').map((x) => x.msg).join(' ');
      redirect(`/admin/posts/${id}?erro_status=${encodeURIComponent(`não aprovei: ${msg}`.slice(0, 200))}`);
    }
    // A data da matéria passa a ser a da aprovação, para ela entrar no topo e no sitemap de notícias.
    await db.unsafe('UPDATE posts SET status = $1, created_at = now() WHERE id = $2', [status, id]);
    // Marcada para o Instagram (aba Instagram/lista): publica depois da resposta, sem segurar a aprovação.
    after(() => publicarSeMarcada(id));
  } else {
    await db.unsafe('UPDATE posts SET status = $1 WHERE id = $2', [status, id]);
  }
  console.info(`[admin] post ${id}: ${action} -> ${status}`);
  refresh(id);
  redirect(back(form, id));
}

// Fixar/desafixar na home (home_pins). Só matéria publicada entra; a home só mostra fixadas publicadas.
export async function pinPost(form: FormData) { form.set('pin', '1'); return setPin(form); }
export async function unpinPost(form: FormData) { form.set('pin', '0'); return setPin(form); }

async function setPin(form: FormData) {
  await requireAdmin();
  const id = postId(form);
  const fail = (msg: string) => redirect(`/admin/posts/${id}?erro_status=${encodeURIComponent(msg)}`);
  let r;
  if (form.get('pin') === '1') {
    const [post] = await db.unsafe('SELECT status FROM posts WHERE id = $1', [id]);
    if (String(post?.status ?? '') !== PUBLISHED) fail('só dá para fixar matéria publicada.');
    r = await pin(id);
  } else {
    r = await unpin(id);
  }
  if (r === 'cheio') fail(`já tem ${MAX_PINS} fixadas na home: desafixe uma antes.`);
  if (r === 'sem-tabela') fail('fixar ainda não está ligado: falta criar a tabela home_pins (scripts/posts-admin.mjs home-pins).');
  console.info(`[admin] post ${id}: ${form.get('pin') === '1' ? 'fixada' : 'desafixada'} na home`);
  refresh(id);
  redirect(back(form, id));
}

const esc = (s = '') => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const CREDIT_TAIL = /<p><em>Imagem: [^<]*<\/em><\/p>\s*$/;
const field = (form: FormData, k: string, max: number) => String(form.get(k) ?? '').trim().slice(0, max);

// Só aceita imagem de host público, conferindo que o link responde com content-type de imagem (até 15 MB).
const MAX_BYTES = 15 * 1024 * 1024;
function parseCoverUrl(raw: string) {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error('URL da capa inválida');
  }
  if (u.protocol !== 'https:') throw new Error('a capa precisa ser https');
  const host = u.hostname;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || /^[\d.]+$/.test(host) || host.includes(':')) {
    throw new Error('host da capa não permitido');
  }
  return u;
}

// Resolve o host e recusa IP privado/interno (o mesmo bloqueio do fill-news). Sem seguir redirect,
// para um 30x não levar a requisição para dentro da rede.
const PRIVATE = new BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) PRIVATE.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10]] as const) PRIVATE.addSubnet(a, p, 'ipv6');

function isPrivate({ address, family }: { address: string; family: number }) {
  const mapped = family === 6 && address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return PRIVATE.check(mapped[1], 'ipv4');
  return PRIVATE.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

async function assertPublicHost(u: URL) {
  const addrs = await lookup(u.hostname, { all: true }).catch(() => []);
  if (addrs.length === 0 || addrs.some(isPrivate)) throw new Error('host da capa não permitido');
}

// Segue até 3 redirects na mão, conferindo o host de cada salto (CDNs de imagem costumam redirecionar).
const UA = 'Mozilla/5.0 (compatible; PopCrashAdmin/1.0; +https://popcrash.com.br)';
async function probe(u: URL, method: 'HEAD' | 'GET') {
  const headers: Record<string, string> = { 'user-agent': UA, accept: 'image/*' };
  if (method === 'GET') headers.range = 'bytes=0-0';
  let url = u;
  for (let hop = 0; hop < 4; hop++) {
    await assertPublicHost(url);
    const res = await fetch(url, { method, headers, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(8000) }).catch(() => null);
    res?.body?.cancel().catch(() => {});
    const loc = res && res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!loc) return { res, url };
    url = parseCoverUrl(new URL(loc, url).toString());
  }
  return { res: null, url };
}

async function assertImage(u: URL): Promise<URL> {
  let { res, url } = await probe(u, 'HEAD');
  if (!res?.ok) ({ res, url } = await probe(u, 'GET'));
  if (!res?.ok) {
    console.warn(`[admin] capa não abriu: ${u} -> HTTP ${res?.status ?? 'sem resposta'}`);
    throw new Error(`a capa não abriu (HTTP ${res?.status ?? 'sem resposta'}). Tente outro link.`);
  }
  if (!(res.headers.get('content-type') ?? '').startsWith('image/')) throw new Error('o link da capa não é uma imagem');
  const size = Number(res.headers.get('content-length') ?? 0);
  if (res.status === 200 && size > MAX_BYTES) throw new Error('imagem grande demais (máx. 15 MB)');
  return url;
}

function creditTail(content: string, credit: string, license: string) {
  const base = content.replace(CREDIT_TAIL, '');
  return credit ? `${base}<p><em>Imagem: ${esc(credit)}${license ? `, ${esc(license)}` : ''}</em></p>` : base;
}

type CoverValues = { url: string; credit: string; license: string; sourceUrl: string | null };

async function saveCover(form: FormData, id: number) {
  const url = await assertImage(parseCoverUrl(field(form, 'cover_url', 2000)));
  // Capa não se repete (Douglas 15/12): a mesma imagem (endereço ou pHash no banco de imagens) já é capa de outra matéria.
  const other = await coverTaken(db, { cover_url: url.toString() }, { postId: id });
  if (other) throw new Error(`essa imagem já é capa da matéria ${other}; escolha outra`);
  const source = field(form, 'cover_source_url', 2000);
  await writeCover(id, {
    url: url.toString(),
    credit: field(form, 'cover_credit', 300),
    license: field(form, 'cover_license', 120),
    sourceUrl: /^https?:\/\//.test(source) ? source : null,
  });
}

async function writeCover(id: number, { url, credit, license, sourceUrl }: CoverValues) {
  const { columns } = await postsSchema();
  await db.begin(async (tx) => {
    await tx.unsafe('UPDATE posts SET cover_url = $1 WHERE id = $2', [url, id]);
    if (columns.has('cover_credit')) await tx.unsafe('UPDATE posts SET cover_credit = $1 WHERE id = $2', [credit || null, id]);
    if (columns.has('cover_license')) await tx.unsafe('UPDATE posts SET cover_license = $1 WHERE id = $2', [license || null, id]);
    if (columns.has('cover_source_url')) await tx.unsafe('UPDATE posts SET cover_source_url = $1 WHERE id = $2', [sourceUrl, id]);
    if (!columns.has('cover_credit')) {
      // Sem coluna de crédito, o crédito fica no fim do texto (mesma regra do fill-news).
      const [row] = await tx.unsafe('SELECT content FROM posts WHERE id = $1', [id]);
      if (!row) throw new Error('matéria não encontrada');
      await tx.unsafe('UPDATE posts SET content = $1 WHERE id = $2', [creditTail(String(row.content), credit, license), id]);
    }
  });
  console.info(`[admin] post ${id}: capa trocada para ${url}`);
}

// Capa montada: 2 ou 3 opções marcadas na busca viram uma capa só, com o crédito de todas.
// Cada opção chega como JSON {u, c, l, s}; cada foto é conferida (host público, é imagem) antes de salvar.
async function saveMontage(form: FormData, id: number) {
  const picks = form.getAll('pick').slice(0, 4).map((v) => {
    try {
      const o: unknown = JSON.parse(String(v).slice(0, 5000));
      return o && typeof o === 'object' ? (o as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }).filter((o): o is Record<string, unknown> => o !== null);
  if (picks.length < 2 || picks.length > 3) throw new Error('marque 2 ou 3 imagens para montar a capa');
  const s = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const covers = await Promise.all(picks.map(async (p) => {
    await assertImage(parseCoverUrl(s(p.u, 2000)));
    const src = s(p.s, 2000);
    if (!s(p.c, 300)) throw new Error('cada imagem da capa dividida precisa de crédito');
    return { url: s(p.u, 2000), cover_credit: s(p.c, 300), cover_license: s(p.l, 120), cover_source_url: /^https?:\/\//.test(src) ? src : null };
  }));
  const credit = montageCredit(covers);
  await writeCover(id, {
    url: montageUrl(covers.map((c) => c.url)),
    credit: credit.cover_credit.slice(0, 300),
    license: credit.cover_license.slice(0, 120),
    sourceUrl: credit.cover_source_url,
  });
}

export async function setMontage(form: FormData) {
  await requireAdmin();
  const id = postId(form);
  let erro = '';
  try {
    await saveMontage(form, id);
  } catch (e) {
    erro = e instanceof Error ? e.message : 'não deu para montar a capa';
  }
  refresh(id);
  redirect(erro ? `/admin/posts/${id}?aba=capa&erro=${encodeURIComponent(erro.slice(0, 200))}` : `/admin/posts/${id}`);
}

// Capa recortada à mão (1 a 3 imagens, link ou arquivo do computador, com foco e zoom): gera a imagem final
// aqui mesmo e sobe no R2. Arquivo enviado é reprocessado pelo sharp (só pixels saem). Cada imagem exige crédito.
const MAX_UPLOAD = 4 * 1024 * 1024;
async function saveComposite(form: FormData, id: number) {
  const n = Number(form.get('n'));
  if (![1, 2, 3].includes(n)) throw new Error('use de 1 a 3 imagens');
  if (!r2Ready()) throw new Error('recorte e envio de arquivo precisam do R2 configurado na Vercel');
  const items = await Promise.all(Array.from({ length: n }, async (_, i) => {
    const credit = field(form, `c${i}`, 300);
    if (!credit) throw new Error(`falta o crédito da imagem ${i + 1}`);
    const file = form.get(`f${i}`);
    let buf: Buffer;
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_UPLOAD) throw new Error(`imagem ${i + 1} grande demais (máx. 4 MB)`);
      if (!file.type.startsWith('image/')) throw new Error(`o arquivo ${i + 1} não é imagem`);
      buf = Buffer.from(await file.arrayBuffer());
    } else {
      const url = await assertImage(parseCoverUrl(field(form, `u${i}`, 2000)));
      buf = await downloadImage(url.toString());
    }
    const src = field(form, `s${i}`, 2000);
    return {
      crop: { buf, fx: Number(form.get(`x${i}`)), fy: Number(form.get(`y${i}`)), z: Number(form.get(`z${i}`)) },
      credit: { cover_credit: credit, cover_license: field(form, `l${i}`, 120), cover_source_url: /^https?:\/\//.test(src) ? src : null },
    };
  }));
  const jpg = await composeCropped(items.map((x) => x.crop));
  const url = await uploadR2(`admin/${id}-${Date.now()}.jpg`, jpg, 'image/jpeg');
  const credit = montageCredit(items.map((x) => x.credit));
  await writeCover(id, {
    url, credit: credit.cover_credit.slice(0, 300), license: credit.cover_license.slice(0, 120), sourceUrl: credit.cover_source_url,
  });
}

export async function setComposite(form: FormData) {
  await requireAdmin();
  const id = postId(form);
  let erro = '';
  try {
    await saveComposite(form, id);
  } catch (e) {
    erro = e instanceof Error ? e.message : 'não deu para montar a capa';
  }
  refresh(id);
  redirect(erro ? `/admin/posts/${id}?aba=capa&erro=${encodeURIComponent(erro.slice(0, 200))}` : `/admin/posts/${id}?aba=capa`);
}

// Capa por IA: lê a matéria, gera a ilustração (NVIDIA), sobe no R2 e grava com crédito de ilustração por IA.
// Capa por IA em duas etapas (a NVIDIA pode levar mais que o limite da função): startAi dispara e, se a imagem
// não sair na hora, devolve o número do pedido; o navegador chama pollAi até sair. Disparo: uma vez por vez no
// site inteiro (trava advisory no Postgres, vale para todas as instâncias).
type AiResult = { done: true; url: string } | { pending: string } | { error: string };

async function finishAi(id: number, step: Awaited<ReturnType<typeof startImage>>): Promise<AiResult> {
  if ('reqId' in step) return { pending: step.reqId };
  const bad = await aiImageProblem(step.img.body);
  if (bad) throw new Error(`a IA devolveu uma imagem ruim (${bad}); não troquei a capa, tente de novo`);
  // Só gera e guarda no R2: a imagem entra no editor como camada e só vira capa quando o editor aplicar.
  const url = await saveAiImage(id, step.img);
  console.info(`[admin] post ${id}: ilustração por IA gerada (rascunho)`);
  return { done: true, url };
}

const aiError = (id: number, e: unknown): AiResult => {
  const error = (e instanceof Error ? e.message : 'não deu para gerar a capa').slice(0, 200);
  console.error(`[admin] post ${id}: capa por IA falhou: ${error}`);
  return { error };
};

export async function startAi(postIdRaw: number, hint: string): Promise<AiResult> {
  await requireAdmin();
  const id = Number(postIdRaw);
  if (!Number.isInteger(id) || id <= 0) return { error: 'id inválido' };
  try {
    if (!aiCoverReady()) throw new Error('geração por IA não configurada na Vercel');
    const [post] = await db.unsafe('SELECT title, excerpt, content FROM posts WHERE id = $1', [id]);
    if (!post) throw new Error('matéria não encontrada');
    const step = await db.begin(async (tx) => {
      const [{ got }] = await tx.unsafe('SELECT pg_try_advisory_xact_lock(hashtext($1), hashtext($2)) AS got', [LOCK_NS, 'admin-ai-cover']);
      if (!got) throw new Error('já tem uma capa por IA sendo disparada; espere alguns segundos');
      return startImage(await promptFor(post as Record<string, unknown>, String(hint ?? '').slice(0, HINT_MAX)));
    });
    return await finishAi(id, step as Awaited<ReturnType<typeof startImage>>);
  } catch (e) {
    return aiError(id, e);
  }
}

export async function pollAi(postIdRaw: number, reqId: string): Promise<AiResult> {
  await requireAdmin();
  const id = Number(postIdRaw);
  if (!Number.isInteger(id) || id <= 0) return { error: 'id inválido' };
  try {
    return await finishAi(id, await pollImage(String(reqId ?? '')));
  } catch (e) {
    return aiError(id, e);
  }
}

// Diretor de arte (#149): o motor de capas compõe as direções editoriais a partir de 1 a 3 fotos com crédito
// (ou da capa atual), o editor vê as prévias, pede outra variação de uma direção só e aprova uma. A prévia é
// gerada na hora (não grava nada); aprovar compõe em 1200x630 com a mesma semente, sobe no R2 e troca a capa.
export type ArtPick = { u: string; c: string; l: string; s: string };
export type ArtCard = { direction: string; label: string; recommended?: boolean; img?: string; error?: string; round: number; warnings?: string[] };
const FREE = /^(cc0|pd|public domain|domínio público|cc[- ]by(-sa)?[- ]?\d(\.\d)?)/i;
const KINDS = new Set(['game', 'film', 'series', 'anime', 'person', 'character', 'company', 'product', 'event', 'concept']);
const NICHE_KIND: Record<string, string> = { games: 'game', filmes: 'film', animes: 'anime', tech_ai: 'company' };

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Fotos escolhidas no admin (até 3); sem escolha, a capa atual (se não for montagem).
function artPicks(rawPicks: unknown, post: Record<string, unknown>): ArtPick[] {
  const list = Array.isArray(rawPicks) ? rawPicks.slice(0, 3) : [];
  const picks = list.map((p) => ({ u: str(p?.u, 2000), c: str(p?.c, 300), l: str(p?.l, 120), s: str(p?.s, 2000) })).filter((p) => p.u);
  if (picks.length) return picks;
  const cur = String(post.cover_url ?? '');
  if (!cur) throw new Error('a matéria não tem capa; escolha 1 a 3 imagens');
  if (cur.includes('/capa-montada') || cur.includes('/capas/')) {
    // Remontar uma montagem piora a capa: usa as fotos que a própria matéria mostra (com crédito gravado).
    const own = (articleImages(String(post.content ?? '')).candidates as { url: string; credit: string; license: string; sourcePage: string }[])
      .filter((c) => c.credit).slice(0, 3).map((c) => ({ u: c.url, c: c.credit, l: c.license, s: c.sourcePage }));
    if (own.length) return own;
    throw new Error('a capa atual já é uma montagem e a matéria não tem fotos próprias; marque 1 a 3 imagens da busca');
  }
  const tail = creditFromContent(String(post.content ?? ''));
  return [{ u: cur, c: String(post.cover_credit ?? '') || tail.credit, l: String(post.cover_license ?? '') || tail.license, s: String(post.cover_source_url ?? '') }];
}


// Baixa a foto (host público, é imagem) e decide o direito por código: IA, licença livre ou divulgação creditada.
async function artAsset(p: ArtPick, i: number) {
  if (!p.c) throw new Error(`falta o crédito da imagem ${i + 1}`);
  const url = await assertImage(parseCoverUrl(p.u));
  const rights = p.c === AI_CREDIT ? 'ai_illustration' : FREE.test(p.l) ? 'licensed' : 'press_kit';
  return { buf: await downloadImage(url.toString()), credit: p.c, license: p.l, sourcePage: /^https:\/\//.test(p.s) ? p.s : url.toString(), rights };
}

async function artInput(id: number, rawPicks: unknown, rawKind: unknown) {
  const [post] = await db.unsafe('SELECT * FROM posts WHERE id = $1', [id]);
  if (!post) throw new Error('matéria não encontrada');
  const tried = artPicks(rawPicks, post);
  // Foto que não baixa (fora do ar, não é imagem) sai da lista em vez de derrubar a capa inteira.
  const got = await Promise.allSettled(tried.map(artAsset));
  const ok = got.flatMap((g, i) => (g.status === 'fulfilled' ? [{ p: tried[i], a: g.value }] : []));
  if (!ok.length) throw (got[0] as PromiseRejectedResult).reason;
  const picks = ok.map((x) => x.p);
  const assets = ok.map((x) => x.a);
  const kind = typeof rawKind === 'string' && KINDS.has(rawKind) ? rawKind : NICHE_KIND[String(post.niche ?? '')] ?? '';
  return { post: { title: String(post.title ?? ''), niche: String(post.niche ?? '') }, picks, assets, entities: kind ? [{ kind }] : [] };
}

export async function previewArt(postIdRaw: number, picks: ArtPick[], kind: string, only?: string, round = 0): Promise<{ cards: ArtCard[]; picks: ArtPick[] } | { error: string }> {
  await requireAdmin();
  const id = Number(postIdRaw);
  if (!Number.isInteger(id) || id <= 0) return { error: 'id inválido' };
  try {
    const { post, assets, entities, picks: used } = await artInput(id, picks, kind);
    const dir = only && COVER_DIRECTIONS.includes(only) ? only : null;
    const r = Math.max(0, Math.min(99, Math.trunc(Number(round) || 0)));
    const list = await previewAll({ post, entities, assets, only: dir, seeds: dir ? { [dir]: r } : {} });
    return {
      cards: list.map((x: { direction: string; label: string; recommended?: boolean; preview?: Buffer; error?: string; round?: number; spec?: { warnings?: string[] } }) => ({
        direction: x.direction, label: x.label, recommended: x.recommended, error: x.error, round: x.round ?? r,
        img: x.preview ? `data:image/jpeg;base64,${x.preview.toString('base64')}` : undefined, warnings: x.spec?.warnings,
      })),
      // Fotos usadas de fato: o cliente reenvia estas no Aplicar/Outra variação (a capa atual pode mudar no meio).
      picks: used,
    };
  } catch (e) {
    return { error: (e instanceof Error ? e.message : 'não deu para gerar as prévias').slice(0, 200) };
  }
}

export async function approveArt(postIdRaw: number, picks: ArtPick[], kind: string, direction: string, round: number): Promise<{ ok: true } | { error: string }> {
  await requireAdmin();
  const id = Number(postIdRaw);
  if (!Number.isInteger(id) || id <= 0) return { error: 'id inválido' };
  try {
    if (!COVER_DIRECTIONS.includes(direction)) throw new Error('direção inválida');
    if (!r2Ready()) throw new Error('aprovar capa do motor precisa do R2 configurado na Vercel');
    const { post, picks: used, assets } = await artInput(id, picks, kind);
    const r = Math.max(0, Math.min(99, Math.trunc(Number(round) || 0)));
    const { main, spec } = await composeCover({ direction, assets, title: post.title, seed: seedFor(`${post.title}|${direction}|${r}`), sizes: ['main'] });
    if (!main) throw new Error('o motor não gerou a capa');
    const url = await uploadR2(`capas/${id}-${direction}-${spec.id}.jpg`, main, 'image/jpeg');
    const ai = assets.some((a) => a.rights === 'ai_illustration');
    const credit = montageCredit(used.map((p) => ({ cover_credit: p.c, cover_license: p.l, cover_source_url: /^https?:\/\//.test(p.s) ? p.s : null })));
    await writeCover(id, ai && assets.length === 1
      ? { url, credit: AI_CREDIT, license: AI_LICENSE, sourceUrl: null }
      : { url, credit: credit.cover_credit.slice(0, 300), license: credit.cover_license.slice(0, 120), sourceUrl: credit.cover_source_url });
    console.info(`[admin] post ${id}: capa do motor aprovada (${direction}, ${spec.id})`);
    refresh(id);
    return { ok: true };
  } catch (e) {
    return { error: (e instanceof Error ? e.message : 'não deu para aprovar a capa').slice(0, 200) };
  }
}

// Erro de capa volta como aviso na própria página (em produção o Next esconde a mensagem e quebra a tela).
export async function setCover(form: FormData) {
  await requireAdmin();
  const id = postId(form);
  let erro = '';
  try {
    await saveCover(form, id);
  } catch (e) {
    erro = e instanceof Error ? e.message : 'não deu para trocar a capa';
  }
  refresh(id);
  redirect(erro ? `/admin/posts/${id}?aba=capa&erro=${encodeURIComponent(erro.slice(0, 200))}` : `/admin/posts/${id}`);
}

// Edição dos blocos A2UI (issue #95): subir, descer, remover e mudar a posição no texto.
// A versão vem do formulário (md5 do content lido): se o fill-news mexeu na matéria no meio, não sobrescreve.
// #199: "pontos" leva JSON com as coordenadas; "add" leva o JSON do bloco novo e o parágrafo depois do qual entra
// (os dois validados em editContent). Os outros, número.
const TEXTO_MAX: Record<string, number> = { pontos: 2000, add: 20000, foto: 5000 };
function blockOp(form: FormData) {
  const type = String(form.get('op') ?? '');
  const max = TEXTO_MAX[type] ?? 0;
  const raw = form.get('value') ?? '';
  return { type, index: Number(form.get('index')), value: max ? String(raw).slice(0, max) : Number(raw), apos: Number(form.get('apos')) };
}

export async function editBlock(form: FormData) {
  await requireAdmin();
  const id = postId(form);
  const version = String(form.get('version') ?? '');
  let erro = '';
  try {
    const [post] = await db.unsafe('SELECT content, md5(content) AS v FROM posts WHERE id = $1', [id]);
    if (!post) throw new Error('matéria não encontrada');
    if (post.v !== version) throw new Error('a matéria mudou desde que a página abriu; confira e tente de novo');
    const op = blockOp(form);
    const content = editContent(String(post.content ?? ''), op as Parameters<typeof editContent>[1]);
    const res = await db.unsafe('UPDATE posts SET content = $1 WHERE id = $2 AND md5(content) = $3', [content, id, version]);
    if (!res.count) throw new Error('a matéria mudou desde que a página abriu; confira e tente de novo');
    console.info(`[admin] post ${id}: bloco ${op.type === 'add' ? 'novo' : op.index} ${op.type}`);
  } catch (e) {
    erro = e instanceof Error ? e.message : 'não deu para editar o bloco';
  }
  refresh(id);
  redirect(erro ? `/admin/posts/${id}?aba=blocos&erro_bloco=${encodeURIComponent(erro.slice(0, 200))}` : `/admin/posts/${id}?aba=blocos`);
}

// Troca de categoria (#267): o validador avisa quando o nicho parece errado (ex.: games em Tech & IA).
export async function setNiche(form: FormData) {
  await requireAdmin();
  const id = postId(form);
  const niche = String(form.get('niche') ?? '');
  if (!NICHES.some((n) => n.key === niche)) throw new Error('categoria inválida');
  await db.unsafe('UPDATE posts SET niche = $1 WHERE id = $2', [niche, id]);
  console.info(`[admin] post ${id}: categoria -> ${niche}`);
  refresh(id);
  redirect(`/admin/posts/${id}`);
}

// Edição do texto (#95): título, linha fina e corpo. Corpo passa pelo mesmo sanitizador do site;
// blocos A2UI, crédito da capa e documento editorial são mantidos. Mesma trava otimista do editBlock.
const plain = (s: string, max: number) => s.replace(/<[^>]*>/g, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
export async function editTextAction(form: FormData) {
  await requireAdmin();
  const id = postId(form);
  const version = String(form.get('version') ?? '');
  let erro = '';
  try {
    const { columns } = await postsSchema();
    const title = plain(String(form.get('title') ?? ''), 200);
    const excerpt = plain(String(form.get('excerpt') ?? ''), 400);
    if (!title) throw new Error('título vazio');
    const [post] = await db.unsafe('SELECT content, md5(content) AS v FROM posts WHERE id = $1', [id]);
    if (!post) throw new Error('matéria não encontrada');
    if (post.v !== version) throw new Error('a matéria mudou desde que a página abriu; confira e tente de novo');
    const content = editText(String(post.content ?? ''), String(form.get('body') ?? '').slice(0, 100_000), cleanHtml);
    // Duas consultas fixas e parametrizadas (com ou sem a coluna excerpt).
    const res = columns.has('excerpt')
      ? await db.unsafe('UPDATE posts SET content = $1, title = $2, excerpt = $3 WHERE id = $4 AND md5(content) = $5', [content, title, excerpt, id, version])
      : await db.unsafe('UPDATE posts SET content = $1, title = $2 WHERE id = $3 AND md5(content) = $4', [content, title, id, version]);
    if (!res.count) throw new Error('a matéria mudou desde que a página abriu; confira e tente de novo');
    console.info(`[admin] post ${id}: texto editado`);
  } catch (e) {
    erro = e instanceof Error ? e.message : 'não deu para salvar o texto';
  }
  refresh(id);
  redirect(erro ? `/admin/posts/${id}?aba=texto&erro_texto=${encodeURIComponent(erro.slice(0, 200))}` : `/admin/posts/${id}?aba=texto`);
}

// Editor de capa (arrastar/zoom/degradê no navegador). A foto vem por aqui (mesma origem) para o canvas
// poder exportar: host público conferido, reduzida a 1600 px e reprocessada pelo sharp.
// Freio GLOBAL das ações externas (download, busca, upload), valendo para todas as instâncias da Vercel:
// N vagas por trava do Postgres, e cada vaga fica presa no mínimo `minMs`. Teto = vagas x 60s / minMs por minuto
// (load: 3 x 1s = 180/min; search: 2 x 2s = 60/min; save: 1 x 3s = 20/min).
const SLOTS = { load: [3, 1000], search: [2, 2000], save: [1, 3000] } as const;
const MAX_PIXELS = 50_000_000; // sharp recusa "bomba de descompressão" acima disso

async function globalSlot<T>(name: keyof typeof SLOTS, fn: () => Promise<T>): Promise<T> {
  const [slots, minMs] = SLOTS[name];
  return (await db.begin(async (tx) => {
    for (let k = 0; k < slots; k++) {
      const [{ got }] = await tx.unsafe('SELECT pg_try_advisory_xact_lock(hashtext($1), hashtext($2)) AS got', [LOCK_NS, `editor-${name}-${k}`]);
      if (!got) continue;
      const t0 = Date.now();
      const out = await fn();
      await new Promise((ok) => setTimeout(ok, Math.max(0, minMs - (Date.now() - t0))));
      return out;
    }
    throw new Error('o editor está ocupado com outras imagens; tente em alguns segundos');
  })) as T;
}

export async function loadImage(raw: string): Promise<{ data: string } | { error: string }> {
  await requireAdmin();
  try {
    const url = await assertImage(parseCoverUrl(String(raw ?? '').slice(0, 2000)));
    return await globalSlot('load', async () => {
      const img = sharp(await downloadImage(url.toString()), { limitInputPixels: MAX_PIXELS }).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true });
      // Logo com fundo transparente continua PNG (vira camada sem caixa preta); foto vira JPEG.
      const alpha = (await img.clone().metadata()).hasAlpha;
      const buf = alpha ? await img.png().toBuffer() : await img.jpeg({ quality: 88 }).toBuffer();
      return { data: `data:image/${alpha ? 'png' : 'jpeg'};base64,${buf.toString('base64')}` };
    });
  } catch (e) {
    return { error: (e instanceof Error ? e.message : 'não deu para abrir a imagem').slice(0, 200) };
  }
}

export type EditorCredit = { c: string; l: string; s: string };
const EDITOR_MAX = 1_500_000;

// Aplica exatamente a arte que o editor mostrou: só pixels (sharp reprocessa), 1200x630, crédito de cada camada.
export async function saveEditorCover(postIdRaw: number, dataUrl: string, credits: EditorCredit[], projectRaw?: unknown): Promise<{ ok: true } | { error: string }> {
  await requireAdmin();
  const id = Number(postIdRaw);
  if (!Number.isInteger(id) || id <= 0) return { error: 'id inválido' };
  try {
    if (!r2Ready()) throw new Error('salvar a arte precisa do R2 configurado na Vercel');
    const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''));
    if (!m || m[2].length > EDITOR_MAX * 1.4) throw new Error('imagem inválida ou grande demais');
    const list = (Array.isArray(credits) ? credits.slice(0, 6) : []).map((c) => ({ c: str(c?.c, 300), l: str(c?.l, 120), s: str(c?.s, 2000) }));
    if (!list.length || list.some((c) => !c.c)) throw new Error('toda imagem da arte precisa de crédito');
    // O editor exporta 1200x630: qualquer coisa muito maior que isso não veio dele.
    const url = await globalSlot('save', async () => {
      const jpg = await sharp(Buffer.from(m[2], 'base64'), { limitInputPixels: 2400 * 1260 }).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
      const key = `admin/${id}-${Date.now()}-${randomUUID().slice(0, 8)}`;
      // Projeto ao lado da imagem: permite reabrir a capa no editor depois (mesmo nome, .json).
      const project = cleanProject(projectRaw);
      if (project) await uploadR2(`${key}.json`, Buffer.from(JSON.stringify(project)), 'application/json');
      return uploadR2(`${key}.jpg`, jpg, 'image/jpeg');
    });
    const ai = list.every((c) => c.c === AI_CREDIT);
    const credit = montageCredit(list.map((c) => ({ cover_credit: c.c, cover_license: c.l, cover_source_url: /^https?:\/\//.test(c.s) ? c.s : null })));
    await writeCover(id, ai ? { url, credit: AI_CREDIT, license: AI_LICENSE, sourceUrl: null }
      : { url, credit: credit.cover_credit.slice(0, 300), license: credit.cover_license.slice(0, 120), sourceUrl: credit.cover_source_url });
    refresh(id);
    return { ok: true };
  } catch (e) {
    return { error: (e instanceof Error ? e.message : 'não deu para salvar a arte').slice(0, 200) };
  }
}

// Foto enviada do computador vira arquivo no R2 (para o projeto da capa guardar só URLs). Reprocessada pelo sharp.
export async function stashImage(dataUrl: string): Promise<{ url: string } | { error: string }> {
  await requireAdmin();
  try {
    if (!r2Ready()) throw new Error('precisa do R2 configurado na Vercel');
    const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''));
    if (!m || m[2].length > 4_000_000) throw new Error('imagem inválida ou grande demais');
    return await globalSlot('load', async () => {
      const img = sharp(Buffer.from(m[2], 'base64'), { limitInputPixels: MAX_PIXELS }).resize(1600, 1600, { fit: 'inside', withoutEnlargement: true });
      const png = m[1] === 'png';
      const buf = png ? await img.png().toBuffer() : await img.jpeg({ quality: 88 }).toBuffer();
      return { url: await uploadR2(`admin/src-${randomUUID()}.${png ? 'png' : 'jpg'}`, buf, png ? 'image/png' : 'image/jpeg') };
    });
  } catch (e) {
    return { error: (e instanceof Error ? e.message : 'não deu para guardar a imagem').slice(0, 200) };
  }
}

// Busca do editor sem recarregar a página (a arte em edição fica na tela). "A + B" busca cada assunto.
export async function findCovers(raw: string): Promise<PagedResult[]> {
  await requireAdmin();
  const terms = [...new Set(String(raw ?? '').slice(0, 200).split(/\s*[+;]\s*/).map((t) => t.trim()).filter(Boolean))].slice(0, 4);
  try {
    const all = await globalSlot('search', () => Promise.all(terms.map(async (t) => (await searchCovers(t)).map((r) => ({ ...r, source: terms.length > 1 ? `${t} · ${r.source}` : r.source })))));
    return all.flat();
  } catch (e) {
    return [{ source: 'Busca', error: e instanceof Error ? e.message.slice(0, 200) : 'busca falhou', items: [], page: 0, hasMore: false }];
  }
}


// Foto do meio da matéria (Ilustração, Galeria, imagem de bloco) feita no mesmo editor da capa: sobe o JPG no R2
// e troca só aquela foto no bloco (ref de fotosDosBlocos), com a trava md5 do content.
function editorImage(dataUrl: string) {
  const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''));
  if (!m || m[2].length > EDITOR_MAX * 1.4) throw new Error('imagem inválida ou grande demais');
  return Buffer.from(m[2], 'base64');
}
function editorCredits(credits: EditorCredit[]) {
  const list = (Array.isArray(credits) ? credits.slice(0, 6) : []).map((c) => ({ c: str(c?.c, 300), l: str(c?.l, 120), s: str(c?.s, 2000) }));
  if (!list.length || list.some((c) => !c.c)) throw new Error('toda imagem da arte precisa de crédito');
  if (list.every((c) => c.c === AI_CREDIT)) return { credito: AI_CREDIT, licenca: AI_LICENSE };
  const m = montageCredit(list.map((c) => ({ cover_credit: c.c, cover_license: c.l, cover_source_url: null })));
  return { credito: m.cover_credit, licenca: m.cover_license };
}
const MUDOU = 'a matéria mudou desde que a página abriu; recarregue e tente de novo';
async function swapPhoto(id: number, version: string, ref: string, url: string, credit: { credito: string; licenca: string }) {
  const [post] = await db.unsafe('SELECT content, md5(content) AS v FROM posts WHERE id = $1', [id]);
  if (!post || post.v !== version) throw new Error(post ? MUDOU : 'matéria não encontrada');
  const value = JSON.stringify({ ref: str(ref, 40), url, ...credit, width: 1200, height: 630 });
  const content = editContent(String(post.content ?? ''), { type: 'foto', value } as Parameters<typeof editContent>[1]);
  const res = await db.unsafe('UPDATE posts SET content = $1 WHERE id = $2 AND md5(content) = $3', [content, id, version]);
  if (!res.count) throw new Error(MUDOU);
}
export async function saveBlockPhoto(postIdRaw: number, version: string, ref: string, dataUrl: string, credits: EditorCredit[]): Promise<{ ok: true } | { error: string }> {
  await requireAdmin();
  const id = Number(postIdRaw);
  if (!Number.isInteger(id) || id <= 0) return { error: 'id inválido' };
  try {
    if (!r2Ready()) throw new Error('salvar a foto precisa do R2 configurado na Vercel');
    const img = editorImage(dataUrl);
    const credit = editorCredits(credits);
    const url = await globalSlot('save', async () => {
      const jpg = await sharp(img, { limitInputPixels: 2400 * 1260 }).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
      return uploadR2(`admin/${id}-foto-${Date.now()}-${randomUUID().slice(0, 8)}.jpg`, jpg, 'image/jpeg');
    });
    await swapPhoto(id, String(version), ref, url, credit);
    console.info(`[admin] post ${id}: foto ${ref} trocada`);
    refresh(id);
    return { ok: true };
  } catch (e) {
    return { error: (e instanceof Error ? e.message : 'não deu para salvar a foto').slice(0, 200) };
  }
}

// Aba Blocos (Douglas, 16/12): o editor arrasta um tipo de bloco para um ponto da matéria e a IA preenche com os
// dados da matéria e da fonte (scripts/sugerir-blocos.mjs, conferido como no fill-news). Nada é gravado aqui:
// volta o bloco e a prévia; "Inserir" usa editBlock (op add). Uma IA por vez no site, com prazo.
const IA_PRAZO_MS = 50_000;
const FOTOS_PRAZO_MS = 30_000;
const comPrazo = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('a busca de fotos demorou demais; tente de novo')), ms))]);
async function aiSlot<T>(fn: () => Promise<T>): Promise<T> {
  return (await db.begin(async (tx) => {
    const [{ got }] = await tx.unsafe('SELECT pg_try_advisory_xact_lock(hashtext($1), hashtext($2)) AS got', [LOCK_NS, 'admin-ia-blocos']);
    if (!got) throw new Error('a IA está montando outro bloco agora; tente em alguns segundos');
    return Promise.race([fn(), new Promise<never>((_, no) => setTimeout(() => no(new Error('a IA demorou demais; tente de novo')), IA_PRAZO_MS))]);
  })) as T;
}
export async function fillBlock(postIdRaw: number, componente: string, aposRaw: number): Promise<{ bloco: Record<string, unknown>; preview: ReactNode } | { error: string }> {
  await requireAdmin();
  const id = Number(postIdRaw);
  const apos = Number(aposRaw);
  if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(apos) || apos < 0 || apos > 60) return { error: 'posição inválida' };
  try {
    const [post] = await db.unsafe('SELECT title, niche, content, source_url FROM posts WHERE id = $1', [id]);
    if (!post) throw new Error('matéria não encontrada');
    const { bloco } = await aiSlot(() => preencherBloco(post, { componente: str(componente, 40), apos }));
    if (!bloco) return { error: 'a matéria e a fonte não têm dados para esse bloco; tente outro tipo' };
    // Elenco já vem com as fotos certas (TMDB/Commons), como no fill-news; sem foto certa fica com as iniciais.
    if (bloco.component === 'Elenco') await comPrazo(globalSlot('search', () => fotosNasPessoas(bloco.pessoas)), FOTOS_PRAZO_MS).catch(() => 0);
    return { bloco, preview: renderBlock(bloco as never, 'previa', false) };
  } catch (e) {
    return { error: (e instanceof Error ? e.message : 'não deu para montar o bloco').slice(0, 200) };
  }
}

// Fotos das pessoas do Elenco no /admin (Douglas, 16/12: "add um de elenco e ele não buscou as imagens"; "tem que ter
// um botão de buscar imagem"). Só TMDB/Commons (a validação do Elenco recusa outro host). Mesma trava otimista do editBlock.
type FotoPessoa = { url: string; credito: string; pagina: string; licenca?: string; legenda?: string };
async function gravaPessoas(id: number, version: string, index: number, value: { k: number; foto: FotoPessoa | null }[]) {
  const [post] = await db.unsafe('SELECT content, md5(content) AS v FROM posts WHERE id = $1', [id]);
  if (!post || post.v !== version) throw new Error(post ? MUDOU : 'matéria não encontrada');
  const content = editContent(String(post.content ?? ''), { type: 'pessoas', index, value: JSON.stringify(value) } as Parameters<typeof editContent>[1]);
  const res = await db.unsafe('UPDATE posts SET content = $1 WHERE id = $2 AND md5(content) = $3', [content, id, version]);
  if (!res.count) throw new Error(MUDOU);
  refresh(id);
}
const idx = (v: unknown, max: number) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) < max ? Number(v) : null);
const erroDe = (e: unknown, msg: string) => ({ error: (e instanceof Error ? e.message : msg).slice(0, 200) });

export async function buscarFotosElenco(postIdRaw: number, version: string, indexRaw: number): Promise<{ achadas: number; faltam: number } | { error: string }> {
  await requireAdmin();
  const id = Number(postIdRaw);
  const index = idx(indexRaw, 60);
  if (!Number.isInteger(id) || id <= 0 || index === null) return { error: 'bloco inválido' };
  try {
    const [post] = await db.unsafe('SELECT content FROM posts WHERE id = $1', [id]);
    const pessoas = (lerBlocos(String(post?.content ?? '')).blocks[index]?.pessoas ?? []) as { nome: string; foto?: FotoPessoa }[];
    if (!Array.isArray(pessoas) || !pessoas.length) throw new Error('esse bloco não tem pessoas');
    const copia = pessoas.map((p) => ({ ...p }));
    const achadas = await comPrazo(globalSlot('search', () => fotosNasPessoas(copia)), FOTOS_PRAZO_MS);
    const novas = copia.map((p, k) => ({ k, foto: p.foto ?? null })).filter((x, k) => x.foto && !pessoas[k].foto);
    if (novas.length) await gravaPessoas(id, String(version), index, novas);
    return { achadas, faltam: copia.filter((p) => !p.foto).length };
  } catch (e) {
    return erroDe(e, 'não deu para buscar as fotos');
  }
}

export async function opcoesFotoPessoa(nomeRaw: string): Promise<{ opcoes: FotoPessoa[] } | { error: string }> {
  await requireAdmin();
  const nome = str(nomeRaw, 60);
  if (!nome) return { error: 'nome vazio' };
  try {
    return { opcoes: await comPrazo(globalSlot('search', () => opcoesDeFoto(nome)), FOTOS_PRAZO_MS) };
  } catch (e) {
    return erroDe(e, 'não deu para buscar fotos');
  }
}

export async function salvarFotoPessoa(postIdRaw: number, version: string, indexRaw: number, kRaw: number, foto: FotoPessoa | null): Promise<{ ok: true } | { error: string }> {
  await requireAdmin();
  const id = Number(postIdRaw);
  const index = idx(indexRaw, 60);
  const k = idx(kRaw, 12);
  if (!Number.isInteger(id) || id <= 0 || index === null || k === null) return { error: 'pessoa inválida' };
  const limpa = foto && { url: str(foto.url, 400), credito: str(foto.credito, 140), pagina: str(foto.pagina, 300), ...(foto.licenca ? { licenca: str(foto.licenca, 40) } : {}) };
  try {
    await gravaPessoas(id, String(version), index, [{ k, foto: limpa || null }]);
    return { ok: true };
  } catch (e) {
    return erroDe(e, 'não deu para salvar a foto');
  }
}
