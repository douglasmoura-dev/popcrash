import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ResendError, confirmEmailHtml, digestHtml, isDuplicateContact, makeToken, newsletterEnv, normalizeEmail, readToken } from './newsletter.ts';

const BASE = { RESEND_API_KEY: 'k', RESEND_SEGMENT_ID: 's', NEWSLETTER_FROM: 'f', NEWSLETTER_SECRET: 'x'.repeat(40) };
const env = newsletterEnv(BASE)!;
const other = newsletterEnv({ ...BASE, NEWSLETTER_SECRET: 'y'.repeat(40) })!;

test('normalizeEmail aceita e-mail válido e recusa lixo', () => {
  assert.equal(normalizeEmail('  Fulano@Exemplo.com.br '), 'fulano@exemplo.com.br');
  assert.equal(normalizeEmail('user+tag@example.dev'), 'user+tag@example.dev');
  assert.equal(normalizeEmail('sem-arroba'), null);
  assert.equal(normalizeEmail('a@b'), null);
  assert.equal(normalizeEmail('a<b>@x.com'), null);
  assert.equal(normalizeEmail(42), null);
  assert.equal(normalizeEmail(`${'a'.repeat(250)}@x.com`), null);
});

test('token confirma o e-mail, expira e não aceita adulteração', () => {
  const t = makeToken('a@x.com', env.mac, 0);
  assert.equal(readToken(t, env.mac, 1000), 'a@x.com');
  assert.equal(readToken(t, env.mac, 24 * 3600 * 1000), null);
  assert.equal(readToken(t, other.mac, 1000), null);
  const [p, mac] = t.split('.');
  const forged = Buffer.from('b@x.com|9999999999999').toString('base64url');
  assert.equal(readToken(`${forged}.${mac}`, env.mac, 1000), null);
  assert.equal(readToken(`${p}.${mac}.z`, env.mac, 1000), null);
  // Assinatura válida, mas conteúdo sem validade ou com e-mail inválido.
  for (const raw of ['a@x.com', 'nao-e-email|9999999999999']) {
    const payload = Buffer.from(raw).toString('base64url');
    assert.equal(readToken(`${payload}.${env.mac(payload)}`, env.mac, 1000), null);
  }
  assert.ok(makeToken(`${'a'.repeat(240)}@exemplo.com`, env.mac).length <= 512);
});

test('newsletterEnv exige todas as variáveis, segredo longo e não expõe chaves', () => {
  assert.deepEqual(Object.keys(env).sort(), ['authHeader', 'from', 'mac', 'segmentId']);
  assert.equal(JSON.stringify(env).includes('xxxx'), false);
  assert.equal(newsletterEnv({ ...BASE, NEWSLETTER_SECRET: 'curto' }), null);
  for (const k of Object.keys(BASE)) assert.equal(newsletterEnv({ ...BASE, [k]: undefined }), null, k);
});

test('só 409/422 do Resend contam como contato duplicado', () => {
  assert.equal(isDuplicateContact(new ResendError('x', 409)), true);
  assert.equal(isDuplicateContact(new ResendError('x', 422)), true);
  assert.equal(isDuplicateContact(new ResendError('x', 429)), false);
  assert.equal(isDuplicateContact(new Error('rede')), false);
});

test('digestHtml escapa conteúdo e traz o link de descadastro', () => {
  const html = digestHtml([{ title: '<b>x</b>', slug: 'a b', excerpt: '"oi"' }], 'https://s');
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'));
  assert.ok(html.includes('https://s/posts/a%20b'));
  assert.ok(html.includes('&quot;oi&quot;'));
  assert.ok(html.includes('{{{RESEND_UNSUBSCRIBE_URL}}}'));
});

test('e-mails usam a marca, tema escuro e só aceitam capa https', () => {
  const c = confirmEmailHtml('https://s/api/newsletter/confirmar?t=a"b', 'https://s');
  assert.ok(c.includes('https://s/brand/logo-header.png'));
  assert.ok(c.includes('name="color-scheme" content="dark"'));
  assert.ok(c.includes('t=a&quot;b'));
  assert.equal(c.includes('a"b'), false);
  const d = digestHtml(
    [
      { title: 'a', slug: 'a', excerpt: null, cover_url: 'javascript:alert(1)' },
      { title: 'b', slug: 'b', excerpt: null, cover_url: 'https://img.popcrash.com.br/b.jpg' },
    ],
    'https://s',
  );
  assert.equal(d.includes('javascript:'), false);
  assert.equal(c.includes('googleapis'), false);
  assert.ok(c.includes('https://s/fonts/email/barlow-condensed-latin-900-italic.woff2'));
  const u = digestHtml([{ title: 'a', slug: 'a', excerpt: null, cover_url: 'https://user:pw@evil.example/a.jpg' }], 'https://s');
  assert.equal(u.includes('evil.example'), false);
  const e = digestHtml([{ title: 'a', slug: 'a', excerpt: null, cover_url: 'https://img.popcrash.com.br/a.jpg' }], 'https://s');
  assert.ok(e.includes('src="https://img.popcrash.com.br/a.jpg"'));
});
