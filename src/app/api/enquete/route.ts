import { NextRequest, NextResponse } from 'next/server';
import { vote, voterHash } from '@/lib/poll';
import { percentages } from '@/lib/poll-key';

export const dynamic = 'force-dynamic';

const SLUG = /^[a-z0-9-]{1,200}$/;
const KEY = /^[a-z0-9]{1,8}$/;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Só aceita voto vindo do próprio site (sem Origin, como em alguns navegadores com form, também passa).
function sameOrigin(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get('host');
  } catch {
    return false;
  }
}

// POST JSON (com JS) devolve contagens; POST de formulário (sem JS) devolve uma página simples com o resultado.
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'origem' }, { status: 403 });
  const isJson = (req.headers.get('content-type') || '').includes('application/json');
  const body: any = isJson ? await req.json().catch(() => ({})) : Object.fromEntries((await req.formData().catch(() => new FormData())).entries());
  const slug = String(body.slug || '');
  const poll = String(body.poll || '');
  const opcao = Number(body.opcao);
  if (!SLUG.test(slug) || !KEY.test(poll)) return NextResponse.json({ error: 'dados' }, { status: 400 });
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  const r = await vote(slug, poll, opcao, voterHash(ip, req.headers.get('user-agent') || ''));
  if (!r) return NextResponse.json({ error: 'enquete' }, { status: 404 });
  if (isJson) return NextResponse.json({ counts: r.counts });
  const pct = percentages(r.counts);
  const rows = r.opcoes.map((o, i) => `<li>${esc(o)}: ${pct[i]}%</li>`).join('');
  const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width"><title>Enquete</title><body style="font-family:system-ui;max-width:600px;margin:40px auto;padding:0 16px"><h1>Obrigado pelo voto!</h1><p>${esc(r.pergunta)}</p><ul>${rows}</ul><p><a href="/posts/${slug}">Voltar para a matéria</a></p></body></html>`;
  return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
