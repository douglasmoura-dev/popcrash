import { timingSafeEqual } from 'node:crypto';

// O Cron da Vercel manda Authorization: Bearer $CRON_SECRET. Sem segredo (ou curto demais), ninguém entra.
export function cronAutorizado(req: { headers: { get(nome: string): string | null } }): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) return false;
  const want = Buffer.from(`Bearer ${secret}`);
  const got = Buffer.from(req.headers.get('authorization') ?? '');
  return want.length === got.length && timingSafeEqual(want, got);
}
