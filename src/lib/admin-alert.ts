// Alerta por e-mail a cada login no backoffice (Resend, a mesma conta da newsletter).
// Precisa de ADMIN_ALERT_EMAIL; sem ele, só registra no log. Nunca bloqueia o login.
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export async function sendLoginAlert(info: { ip: string; userAgent: string; how: string }, fetcher: typeof fetch = fetch) {
  const to = process.env.ADMIN_ALERT_EMAIL;
  const key = process.env.RESEND_API_KEY;
  const from = process.env.NEWSLETTER_FROM;
  console.info(`[admin] login ok (${info.how}, ip ${info.ip})`);
  if (!to || !key || !from) return;
  const when = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const html = `<p>Novo login no backoffice do PopCrash.</p><ul>`
    + `<li>Quando: ${esc(when)}</li><li>Como: ${esc(info.how)}</li><li>IP: ${esc(info.ip)}</li>`
    + `<li>Navegador: ${esc(info.userAgent.slice(0, 200))}</li></ul><p>Se não foi você, troque ADMIN_PASSWORD_HASH na Vercel: isso derruba todas as sessões.</p>`;
  try {
    await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: 'PopCrash: novo login no backoffice', html }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (e) {
    console.error(`[admin] alerta de login não enviado: ${e instanceof Error ? e.message : e}`);
  }
}
