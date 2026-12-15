import { db } from '@/lib/db';

// Matérias fixadas na home pelo /admin, numa tabela própria e pequena (home_pins); posts não muda.
// A tabela é criada por `node scripts/posts-admin.mjs home-pins` (o papel do site não tem CREATE).
// Sem a tabela, nada quebra: a home segue só com o ranking automático e o /admin avisa.
export const MAX_PINS = 6; // mesmo tamanho do carrossel de destaques

const missing = (e: unknown) => (e as { code?: string })?.code === '42P01'; // undefined_table

// Ids fixados, o mais recente primeiro. Tabela ausente vira lista vazia.
export async function pinnedIds(): Promise<number[]> {
  try {
    const rows = await db.unsafe('SELECT post_id FROM home_pins ORDER BY pinned_at DESC LIMIT $1', [MAX_PINS]);
    return rows.map((r) => Number(r.post_id));
  } catch (e) {
    if (missing(e)) return [];
    throw e;
  }
}

export async function pinsReady(): Promise<boolean> {
  const [{ t }] = await db.unsafe("SELECT to_regclass('home_pins') AS t");
  return Boolean(t);
}

export type PinResult = 'ok' | 'cheio' | 'sem-tabela';

// Fixa no topo. Passou do limite, recusa (o Douglas escolhe qual desafixar).
export async function pin(id: number): Promise<PinResult> {
  try {
    return await db.begin(async (tx) => {
      // Serializa fixações concorrentes para o limite valer.
      await tx.unsafe('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', ['popcrash', 'home-pins']);
      const [{ n }] = await tx.unsafe('SELECT COUNT(*)::int AS n FROM home_pins WHERE post_id <> $1', [id]);
      if (n >= MAX_PINS) return 'cheio';
      await tx.unsafe(
        'INSERT INTO home_pins (post_id) VALUES ($1) ON CONFLICT (post_id) DO UPDATE SET pinned_at = now()',
        [id],
      );
      return 'ok';
    }) as PinResult;
  } catch (e) {
    if (missing(e)) return 'sem-tabela';
    throw e;
  }
}

export async function unpin(id: number): Promise<PinResult> {
  try {
    await db.unsafe('DELETE FROM home_pins WHERE post_id = $1', [id]);
    return 'ok';
  } catch (e) {
    if (missing(e)) return 'sem-tabela';
    throw e;
  }
}
