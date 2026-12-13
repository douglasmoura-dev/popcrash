import { test } from 'node:test';
import assert from 'node:assert/strict';
import { digestHtml, makeToken, newsletterEnv, normalizeEmail, readToken } from './newsletter.ts';

const SECRET = 'x'.repeat(40);

test('normalizeEmail aceita e-mail válido e recusa lixo', () => {
  assert.equal(normalizeEmail('  Fulano@Exemplo.com.br '), 'fulano@exemplo.com.br');
  assert.equal(normalizeEmail('sem-arroba'), null);
  assert.equal(normalizeEmail('a@b'), null);
  assert.equal(normalizeEmail('a<b>@x.com'), null);
  assert.equal(normalizeEmail(42), null);
});

test('token confirma o e-mail, expira e não aceita adulteração', () => {
  const t = makeToken('a@x.com', SECRET, 0);
  assert.equal(readToken(t, SECRET, 1000), 'a@x.com');
  assert.equal(readToken(t, SECRET, 4 * 24 * 3600 * 1000), null);
  assert.equal(readToken(t, 'y'.repeat(40), 1000), null);
  const [p, mac] = t.split('.');
  const forged = Buffer.from('b@x.com|9999999999999').toString('base64url');
  assert.equal(readToken(`${forged}.${mac}`, SECRET, 1000), null);
  assert.equal(readToken(`${p}.${mac}.z`, SECRET, 1000), null);
});

test('newsletterEnv exige todas as variáveis e segredo longo', () => {
  const base = { RESEND_API_KEY: 'k', RESEND_SEGMENT_ID: 's', NEWSLETTER_FROM: 'f', NEWSLETTER_SECRET: SECRET };
  assert.ok(newsletterEnv(base));
  assert.equal(newsletterEnv({ ...base, NEWSLETTER_SECRET: 'curto' }), null);
  assert.equal(newsletterEnv({ ...base, RESEND_API_KEY: undefined }), null);
});

test('digestHtml escapa conteúdo e traz o link de descadastro', () => {
  const html = digestHtml([{ title: '<b>x</b>', slug: 'a b', excerpt: '"oi"' }], 'https://s');
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'));
  assert.ok(html.includes('https://s/posts/a%20b'));
  assert.ok(html.includes('&quot;oi&quot;'));
  assert.ok(html.includes('{{{RESEND_UNSUBSCRIBE_URL}}}'));
});
