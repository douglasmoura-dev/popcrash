// Newsletter via Resend: contatos ficam num segmento do Resend (sem tabela no banco).
// Inscrição com confirmação: o link leva um token HMAC com o e-mail e a validade.
import { createHmac, timingSafeEqual } from 'node:crypto';

const RESEND = 'https://api.resend.com';
// Link de confirmação vale 24h. Reusar o link dentro da validade só repete a mesma inscrição (idempotente):
// o token carrega o e-mail assinado, então não dá para inscrever outro endereço com ele.
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

// As chaves ficam presas em closures: o objeto de config não carrega nenhum segredo como campo.
export type NewsletterEnv = {
  segmentId: string;
  from: string;
  authHeader: () => string;
  mac: (payload: string) => string;
};

export function newsletterEnv(env: Record<string, string | undefined> = process.env): NewsletterEnv | null {
  const { RESEND_API_KEY, RESEND_SEGMENT_ID, NEWSLETTER_FROM, NEWSLETTER_SECRET } = env;
  if (!RESEND_API_KEY || !RESEND_SEGMENT_ID || !NEWSLETTER_FROM || !NEWSLETTER_SECRET || NEWSLETTER_SECRET.length < 32) {
    return null;
  }
  return {
    segmentId: RESEND_SEGMENT_ID,
    from: NEWSLETTER_FROM,
    authHeader: () => `Bearer ${RESEND_API_KEY}`,
    mac: (payload) => createHmac('sha256', NEWSLETTER_SECRET).update(payload).digest('base64url'),
  };
}

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (email.length > 254) return null;
  return /^[^\s@<>"',;]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email) ? email : null;
}

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url');

export function makeToken(email: string, mac: NewsletterEnv['mac'], now = Date.now()): string {
  const payload = b64(`${email}|${now + TOKEN_TTL_MS}`);
  return `${payload}.${mac(payload)}`;
}

// Maior token possível: e-mail de 254 + '|' + 13 dígitos = 268 bytes -> 358 em base64url, + '.' + 43 do HMAC = 402.
const TOKEN_MAX = 512;

export function readToken(token: unknown, sign: NewsletterEnv['mac'], now = Date.now()): string | null {
  if (typeof token !== 'string' || token.length > TOKEN_MAX) return null;
  const [payload, mac, extra] = token.split('.');
  if (!payload || !mac || extra !== undefined) return null;
  const want = Buffer.from(sign(payload));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const [email, exp] = Buffer.from(payload, 'base64url').toString('utf8').split('|');
  if (!exp || !(Number(exp) > now)) return null;
  return normalizeEmail(email);
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function confirmEmailHtml(link: string): string {
  const href = escapeHtml(link);
  return `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#0e0e0e">
<p>Oi! Falta só um passo para receber a newsletter do PopCrash.</p>
<p><a href="${href}" style="display:inline-block;background:#ff6a00;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">Confirmar inscrição</a></p>
<p style="font-size:13px;color:#555">Se não foi você, ignore este e-mail. O link vale por 24 horas.</p>
</div>`;
}

export type DigestPost = { title: string; slug: string; excerpt: string | null };

export function digestHtml(posts: DigestPost[], siteUrl: string): string {
  const items = posts
    .map((p) => {
      const url = escapeHtml(`${siteUrl}/posts/${encodeURIComponent(p.slug)}`);
      const excerpt = p.excerpt ? `<p style="margin:4px 0 0;color:#444">${escapeHtml(p.excerpt)}</p>` : '';
      return `<li style="margin:0 0 18px"><a href="${url}" style="color:#ff6a00;font-weight:bold;text-decoration:none">${escapeHtml(p.title)}</a>${excerpt}</li>`;
    })
    .join('\n');
  return `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#0e0e0e;max-width:600px">
<h1 style="font-size:22px">O melhor da semana no PopCrash</h1>
<ul style="padding-left:18px">
${items}
</ul>
<p style="font-size:13px;color:#555">Você recebe este e-mail porque se inscreveu em popcrash.com.br. <a href="{{{RESEND_UNSUBSCRIBE_URL}}}">Cancelar inscrição</a>.</p>
</div>`;
}

export class ResendError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// Só "contato já existe" (409/422) cai na reativação; rede, 401/403 e 429 sobem como erro.
export const isDuplicateContact = (err: unknown) =>
  err instanceof ResendError && (err.status === 409 || err.status === 422);

async function resend(env: NewsletterEnv, path: string, init: { method: string; body?: unknown }) {
  const res = await fetch(`${RESEND}${path}`, {
    method: init.method,
    headers: { Authorization: env.authHeader(), 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new ResendError(`Resend ${init.method} ${path.split('/')[1]}: HTTP ${res.status}`, res.status);
  return res.json().catch(() => ({}));
}

export const sendConfirmation = (env: NewsletterEnv, email: string, link: string) =>
  resend(env, '/emails', {
    method: 'POST',
    body: { from: env.from, to: [email], subject: 'Confirme sua inscrição na newsletter do PopCrash', html: confirmEmailHtml(link) },
  });

// Cria o contato no segmento; se já existir (inscrito antes ou descadastrado), reativa e põe no segmento.
export async function subscribe(env: NewsletterEnv, email: string) {
  try {
    await resend(env, '/contacts', { method: 'POST', body: { email, unsubscribed: false, segments: [{ id: env.segmentId }] } });
  } catch (err) {
    if (!isDuplicateContact(err)) throw err;
    const id = encodeURIComponent(email);
    await resend(env, `/contacts/${id}`, { method: 'PATCH', body: { unsubscribed: false } });
    await resend(env, `/contacts/${id}/segments/${encodeURIComponent(env.segmentId)}`, { method: 'POST' }).catch((err) => {
      // Já estar no segmento também cai aqui; registra para não esconder falha real.
      console.warn('newsletter: falha ao pôr contato no segmento', (err as Error).message);
    });
  }
}

export const sendDigest = (env: NewsletterEnv, subject: string, html: string) =>
  resend(env, '/broadcasts', {
    method: 'POST',
    body: { segment_id: env.segmentId, from: env.from, subject, html, name: subject, send: true },
  });
