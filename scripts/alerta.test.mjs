import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alertConfig, decidir, enviar, horasSemPublicar } from './alerta.mjs';

test('config com padrões', () => {
  const c = alertConfig({});
  assert.equal(c.to, 'contato@popcrash.com.br');
  assert.equal(c.hours, 6);
  assert.equal(alertConfig({ ALERT_HOURS: '0' }).hours, 1);
  const ok = alertConfig({ RESEND_API_KEY: 're_abcdefgh123', ALERT_EMAIL_FROM: 'PopCrash Robô <alertas@news.popcrash.com.br>' });
  assert.equal(ok.key, 're_abcdefgh123');
  assert.equal(ok.from, 'PopCrash Robô <alertas@news.popcrash.com.br>');
  const ruim = alertConfig({ RESEND_API_KEY: 'x', ALERT_EMAIL_FROM: 'nada', ALERT_EMAIL_TO: 'a b@c' });
  assert.deepEqual([ruim.key, ruim.from, ruim.to], ['', '', 'contato@popcrash.com.br']);
});

test('horas sem publicar', () => {
  assert.equal(horasSemPublicar(null), null);
  assert.equal(horasSemPublicar('2026-12-21T10:00:00Z', Date.parse('2026-12-21T16:30:00Z')), 6.5);
});

test('alerta repete só depois do intervalo e avisa quando resolve', () => {
  const estado = new Map();
  const base = { tipo: 'parado', assunto: 'a', texto: 't', estado, repeatMs: 1000 };
  assert.equal(decidir({ ...base, ativo: true, now: 0 }).length, 1);
  assert.equal(decidir({ ...base, ativo: true, now: 500 }).length, 0);
  assert.equal(decidir({ ...base, ativo: true, now: 1500 }).length, 1);
  const ok = decidir({ ...base, ativo: false, now: 1600 });
  assert.equal(ok[0].tipo, 'parado-ok');
  assert.equal(decidir({ ...base, ativo: false, now: 1700 }).length, 0);
});

test('enviar sem chave só registra; com chave chama o Resend', async () => {
  let chamado = null;
  const fake = async (url, opt) => { chamado = { url, body: JSON.parse(opt.body) }; return { ok: true, status: 200 }; };
  assert.equal(await enviar({ assunto: 's', texto: 't' }, { key: '', from: '' }, fake), false);
  assert.equal(chamado, null);
  assert.equal(await enviar({ assunto: 's', texto: '<b>' }, { key: 're_chave12345', from: 'f@x.io', to: 'y@x.io' }, fake), true);
  assert.equal(chamado.url, 'https://api.resend.com/emails');
  assert.deepEqual(chamado.body.to, ['y@x.io']);
  assert.ok(chamado.body.html.includes('&lt;b&gt;'));
});
