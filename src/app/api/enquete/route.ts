import { NextRequest, NextResponse } from 'next/server';
import { vote, voterHash, pollEnabled, pollResults } from '@/lib/poll';
import { percentages } from '@/lib/poll-key';
import { createLimiter } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

// Até 10 votos por minuto por IP, por instância (mesmo limitador da busca). Proteção extra e best-effort contra rajada:
// o que garante um voto por pessoa é a chave da tabela (voter), não este contador.
const limiter = createLimiter(10, 60_000);

const SLUG = /^[a-z0-9-]{1,200}$/; // vazio (prévia do /admin) não passa
const KEY = /^[a-z0-9]{1,8}$/;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Hosts do site: lista fixa (raiz e www) + POLL_HOSTS opcional (ex.: domínio de preview). Nunca vem da requisição.
const HOSTS = new Set(['popcrash.com.br', 'www.popcrash.com.br', ...(process.env.POLL_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean)]);

// Só aceita voto vindo do próprio site: Origin (ou, sem ele, Referer) tem que ser do mesmo host. Sem nenhum dos dois, recusa.
function sameOrigin(req: NextRequest) {
  const from = req.headers.get('origin') || req.headers.get('referer');
  if (!from) return false;
  try {
    return HOSTS.has(new URL(from).host);
  } catch {
    return false;
  }
}

async function readBody(req: NextRequest, isJson: boolean): Promise<Record<string, unknown>> {
  if (isJson) {
    const j: unknown = await req.json().catch(() => null);
    return j && typeof j === 'object' ? (j as Record<string, unknown>) : {};
  }
  const f = await req.formData().catch(() => null);
  return f ? Object.fromEntries(f.entries()) : {};
}

// POST JSON (com JS) devolve contagens; POST de formulário (sem JS) devolve uma página simples com o resultado.
export async function POST(req: NextRequest) {
  if (!pollEnabled()) return NextResponse.json({ error: 'desligada' }, { status: 503 });
  if (!sameOrigin(req)) return NextResponse.json({ error: 'origem' }, { status: 403 });
  const isJson = (req.headers.get('content-type') || '').includes('application/json');
  const body = await readBody(req, isJson);
  const slug = String(body.slug ?? '');
  const poll = String(body.poll ?? '');
  const opcao = Number(body.opcao);
  if (!SLUG.test(slug) || !KEY.test(poll)) return NextResponse.json({ error: 'dados' }, { status: 400 });
  // IP vindo da Vercel (req.ip / x-real-ip são definidos pela borda dela, não pelo cliente).
  const ip = req.ip || req.headers.get('x-real-ip') || '';
  if (!limiter.hit(ip || 'sem-ip')) return NextResponse.json({ error: 'limite' }, { status: 429 });
  const r = await vote(slug, poll, opcao, voterHash(ip, req.headers.get('user-agent') || ''));
  if (!r) return NextResponse.json({ error: 'enquete' }, { status: 404 });
  if (isJson) return NextResponse.json({ counts: r.counts });
  const pct = percentages(r.counts);
  const rows = r.opcoes.map((o, i) => `<li>${esc(o)}: ${pct[i]}%</li>`).join('');
  const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width"><title>Enquete</title><body style="font-family:system-ui;max-width:600px;margin:40px auto;padding:0 16px"><h1>Obrigado pelo voto!</h1><p>${esc(r.pergunta)}</p><ul>${rows}</ul><p><a href="/posts/${slug}">Voltar para a matéria</a></p></body></html>`;
  return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

// GET (#81): resultado atual sem votar (botão "Ver resultado"). Mesmo limite por IP; nunca cacheado.
export async function GET(req: NextRequest) {
  if (!pollEnabled()) return NextResponse.json({ error: 'desligada' }, { status: 503 });
  // Mesmo controle de origem do POST: só o próprio site lê o resultado por aqui.
  if (!sameOrigin(req)) return NextResponse.json({ error: 'origem' }, { status: 403 });
  const slug = req.nextUrl.searchParams.get('slug') ?? '';
  const poll = req.nextUrl.searchParams.get('poll') ?? '';
  if (!SLUG.test(slug) || !KEY.test(poll)) return NextResponse.json({ error: 'dados' }, { status: 400 });
  const ip = req.ip || req.headers.get('x-real-ip') || '';
  if (!limiter.hit(ip || 'sem-ip')) return NextResponse.json({ error: 'limite' }, { status: 429 });
  const r = await pollResults(slug, poll);
  if (!r) return NextResponse.json({ error: 'enquete' }, { status: 404 });
  return NextResponse.json({ counts: r.counts }, { headers: { 'Cache-Control': 'no-store' } });
}
