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

// Visual dos e-mails: identidade do DS (fundo #0e0e0e, laranja #ff6a00, Barlow Condensed itálica + Inter).
// HTML de e-mail: tabelas, CSS inline e fontes com fallback (Outlook e Gmail ignoram web font).
// Tema escuro declarado (color-scheme) para o app do Outlook não inverter as cores; o botão usa
// background-image além do background-color porque os clientes que forçam dark mode não mexem em imagem.
const C = { bg: '#0e0e0e', surface: '#161616', line: '#2a2a2a', orange: '#ff6a00', amber: '#ffb000', text: '#f5f5f5', text2: '#bdbdbd', muted: '#8a8a8a' };
const DISPLAY = "'Barlow Condensed','Arial Narrow',Impact,Arial,sans-serif";
const BODY = "Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
// Fontes servidas pelo próprio site (sem Google Fonts: não vaza IP/UA do leitor para terceiros).
const fontFaces = (site: string) =>
  [
    ['Barlow Condensed', 800, 'italic', 'barlow-condensed-latin-800-italic'],
    ['Barlow Condensed', 900, 'italic', 'barlow-condensed-latin-900-italic'],
    ['Inter', 400, 'normal', 'inter-latin-400-normal'],
    ['Inter', 700, 'normal', 'inter-latin-700-normal'],
  ]
    .map(([f, w, st, file]) => `@font-face{font-family:'${f}';font-weight:${w};font-style:${st};font-display:swap;src:url(${site}/fonts/email/${file}.woff2) format('woff2')}`)
    .join('');

// Só https, sem credenciais na URL (sem '@') e sem caracteres que quebrem o atributo.
const safeHttps = (u: string | null | undefined) => (u && /^https:\/\/[^\s"'<>@\\]+$/.test(u) ? u : null);

export function emailButton(href: string, label: string): string {
  const h = escapeHtml(href);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td bgcolor="${C.orange}" style="background-color:${C.orange};background-image:linear-gradient(${C.orange},${C.orange});border-radius:6px">
<a href="${h}" style="display:inline-block;padding:14px 28px;font-family:${DISPLAY};font-size:20px;font-weight:900;font-style:italic;text-transform:uppercase;letter-spacing:.02em;color:${C.bg};text-decoration:none;border-radius:6px">${escapeHtml(label)}</a>
</td></tr></table>`;
}

export function emailLayout(opts: { siteUrl: string; title: string; preheader: string; body: string; footer: string }): string {
  const site = escapeHtml(opts.siteUrl);
  return `<!DOCTYPE html>
<html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<title>${escapeHtml(opts.title)}</title>
<style>${fontFaces(site)}
:root{color-scheme:dark;supported-color-schemes:dark}body{margin:0;padding:0;background:${C.bg}}a{color:${C.orange}}
@media (max-width:620px){.pc-pad{padding-left:20px!important;padding-right:20px!important}.pc-h1{font-size:30px!important}}</style>
</head>
<body style="margin:0;padding:0;background-color:${C.bg}" bgcolor="${C.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg}">${escapeHtml(opts.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.bg}" style="background-color:${C.bg}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:${C.surface};border-top:4px solid ${C.orange}" bgcolor="${C.surface}">
<tr><td class="pc-pad" style="padding:28px 40px 8px">
<a href="${site}" style="text-decoration:none"><img src="${site}/brand/logo-header.png" width="180" height="61" alt="PopCrash" style="display:block;border:0;width:180px;height:auto;color:${C.orange};font-family:${DISPLAY};font-size:28px;font-weight:900;font-style:italic"></a>
</td></tr>
<tr><td class="pc-pad" style="padding:16px 40px 32px;font-family:${BODY};font-size:16px;line-height:1.6;color:${C.text}">
${opts.body}
</td></tr>
<tr><td class="pc-pad" style="padding:20px 40px 28px;border-top:1px solid ${C.line};font-family:${BODY};font-size:12px;line-height:1.6;color:${C.muted}">
${opts.footer}
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

const h1 = (t: string) =>
  `<h1 class="pc-h1" style="margin:0 0 12px;font-family:${DISPLAY};font-size:36px;line-height:1.05;font-weight:900;font-style:italic;text-transform:uppercase;color:${C.text}">${t}</h1>`;

export function confirmEmailHtml(link: string, siteUrl = 'https://www.popcrash.com.br'): string {
  const body = `${h1(`Falta <span style="color:${C.orange}">um passo</span>`)}
<p style="margin:0 0 24px;color:${C.text2}">Confirme seu e-mail para receber toda sexta o melhor da semana em games, filmes, séries, animes e tecnologia.</p>
${emailButton(link, 'Confirmar inscrição')}
<p style="margin:24px 0 0;font-size:13px;color:${C.muted}">Se o botão não abrir, copie este link no navegador:<br><a href="${escapeHtml(link)}" style="color:${C.amber};word-break:break-all">${escapeHtml(link)}</a></p>`;
  return emailLayout({
    siteUrl,
    title: 'Confirme sua inscrição',
    preheader: 'Falta só um clique para receber a newsletter do PopCrash.',
    body,
    footer: 'Se não foi você, ignore este e-mail. O link vale por 24 horas.',
  });
}

export type DigestPost = { title: string; slug: string; excerpt: string | null; cover_url?: string | null };

export function digestHtml(posts: DigestPost[], siteUrl: string): string {
  const items = posts
    .map((p, i) => {
      const url = escapeHtml(`${siteUrl}/posts/${encodeURIComponent(p.slug)}`);
      const cover = safeHttps(p.cover_url);
      const img = cover
        ? `<a href="${url}" style="text-decoration:none"><img src="${escapeHtml(cover)}" width="520" alt="" style="display:block;width:100%;max-width:520px;height:auto;border:0;border-radius:6px;margin:0 0 12px"></a>`
        : '';
      const excerpt = p.excerpt ? `<p style="margin:6px 0 0;color:${C.text2};font-size:15px">${escapeHtml(p.excerpt)}</p>` : '';
      const sep = i === 0 ? '' : `border-top:1px solid ${C.line};`;
      return `<tr><td style="${sep}padding:20px 0">${i === 0 ? img : ''}
<a href="${url}" style="font-family:${DISPLAY};font-size:${i === 0 ? 28 : 22}px;line-height:1.1;font-weight:800;font-style:italic;color:${C.text};text-decoration:none">${escapeHtml(p.title)}</a>${excerpt}
<p style="margin:10px 0 0"><a href="${url}" style="font-family:${DISPLAY};font-size:15px;font-weight:800;font-style:italic;text-transform:uppercase;color:${C.orange};text-decoration:none">Ler matéria &rarr;</a></p>
</td></tr>`;
    })
    .join('\n');
  const body = `<p style="margin:0 0 4px;font-family:${DISPLAY};font-size:15px;font-weight:800;font-style:italic;text-transform:uppercase;color:${C.amber}">Resumo semanal</p>
${h1(`O melhor <span style="color:${C.orange}">da semana</span>`)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${items}
</table>
<div style="margin-top:12px">${emailButton(siteUrl, 'Ver tudo no site')}</div>`;
  return emailLayout({
    siteUrl,
    title: 'O melhor da semana no PopCrash',
    preheader: posts[0] ? posts[0].title : 'O melhor da semana no PopCrash.',
    body,
    footer: `Você recebe este e-mail porque se inscreveu em popcrash.com.br. <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:${C.muted};text-decoration:underline">Cancelar inscrição</a>.`,
  });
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

export const sendConfirmation = (env: NewsletterEnv, email: string, link: string, siteUrl?: string) =>
  resend(env, '/emails', {
    method: 'POST',
    body: { from: env.from, to: [email], subject: 'Confirme sua inscrição na newsletter do PopCrash', html: confirmEmailHtml(link, siteUrl) },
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
