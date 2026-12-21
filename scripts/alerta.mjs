// Alerta por e-mail (Resend) quando o robô para de publicar ou a rodada do fill-news trava/falha.
// Envs: RESEND_API_KEY, ALERT_EMAIL_FROM (domínio verificado no Resend), ALERT_EMAIL_TO (padrão contato@popcrash.com.br),
// ALERT_HOURS (padrão 6: horas sem matéria publicada), ALERT_REPEAT_H (padrão 6: intervalo entre lembretes do mesmo alerta).
// Sem RESEND_API_KEY ou ALERT_EMAIL_FROM só registra no log. Nunca derruba o worker.

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (v, d, min) => Math.max(min, Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);

// Endereço simples ou "Nome <endereço>"; qualquer outra coisa é tratada como ausente (só loga, não envia).
const EMAIL = /^(?:[^<>@\r\n]{0,80}<)?[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?$/;
const email = (v) => (typeof v === 'string' && EMAIL.test(v.trim()) ? v.trim() : '');

export function alertConfig(env = process.env) {
  const key = typeof env.RESEND_API_KEY === 'string' && /^re_[A-Za-z0-9_]{8,}$/.test(env.RESEND_API_KEY.trim()) ? env.RESEND_API_KEY.trim() : '';
  return {
    key,
    from: email(env.ALERT_EMAIL_FROM),
    to: email(env.ALERT_EMAIL_TO) || 'contato@popcrash.com.br',
    hours: num(env.ALERT_HOURS, 6, 1),
    repeatMs: num(env.ALERT_REPEAT_H, 6, 1) * 3_600_000,
  };
}

// Horas desde a última matéria publicada (created_at vira a hora da aprovação). null = nenhuma publicada.
export function horasSemPublicar(ultima, now = Date.now()) {
  if (!ultima) return null;
  return (now - new Date(ultima).getTime()) / 3_600_000;
}

// Decide o que mandar, sem efeitos: alertas ativos, lembrete a cada repeatMs, e aviso único quando volta ao normal.
// estado: Map tipo -> hora do último envio. Devolve [{ tipo, assunto, texto }].
export function decidir({ tipo, ativo, assunto, texto, estado, now = Date.now(), repeatMs }) {
  const ultimo = estado.get(tipo);
  if (ativo) {
    if (ultimo !== undefined && now - ultimo < repeatMs) return [];
    estado.set(tipo, now);
    return [{ tipo, assunto, texto }];
  }
  if (ultimo === undefined) return [];
  estado.delete(tipo);
  return [{ tipo: `${tipo}-ok`, assunto: `PopCrash: resolvido (${tipo})`, texto: 'Voltou ao normal.' }];
}

export async function enviar({ assunto, texto }, cfg = alertConfig(), fetcher = fetch) {
  // Só o assunto e o texto do alerta (contagens e horas) vão para o log; chave e endereços nunca.
  console.error(`[alerta] ${assunto}: ${texto}`);
  if (!/^re_[A-Za-z0-9_]{8,}$/.test(cfg.key || '') || !cfg.from || !cfg.to) {
    console.error('[alerta] e-mail desligado: RESEND_API_KEY/ALERT_EMAIL_FROM ausentes ou inválidas');
    return false;
  }
  const quando = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const html = `<p>${esc(texto)}</p><p style="color:#666">${esc(quando)} (Brasília). Logs: Coolify, app popcrash-news.</p>`;
  try {
    const res = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: cfg.from, to: [cfg.to], subject: assunto, html }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(`[alerta] Resend respondeu ${res.status}`);
    return res.ok;
  } catch (e) {
    console.error(`[alerta] e-mail não enviado: ${String(e instanceof Error ? e.message : e).slice(0, 200)}`);
    return false;
  }
}

// Última matéria publicada, numa conexão curta (o worker não mantém conexão aberta).
export async function ultimaPublicada(url = process.env.DATABASE_URL) {
  if (!url) return undefined;
  const { default: postgres } = await import('postgres');
  const db = postgres(url, { max: 1, connect_timeout: 15, idle_timeout: 5 });
  try {
    const [row] = await db`select max(created_at) as ultima from posts where status::text = 'published'`;
    return row?.ultima ?? null;
  } finally {
    await Promise.race([db.end({ timeout: 5 }), new Promise((r) => setTimeout(r, 10_000).unref())]);
  }
}
