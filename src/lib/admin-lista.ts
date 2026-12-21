import { cookies } from 'next/headers';
import { db } from '@/lib/db';
import { NICHES } from '@/components/niches';
import { PUBLISHED, pendingStatus, postsSchema, rejectedStatus } from '@/lib/post-status';
import { pinnedIds } from '@/lib/home-pins';
import { idsPorSituacao } from '@/lib/instagram';
import { POR_PAGINA, SEM_CATEGORIA, condicao, lerFiltros, type Fila, type Filtros } from './admin-filtros';

export const NICHOS = NICHES.map((n) => n.key as string);
// Cookie gravado pela própria lista (_ui/Filtros.tsx): a matéria aberta volta e segue dentro dos mesmos filtros.
export const LISTA_COOKIE = 'adm_lista';

export async function filtrosLembrados(): Promise<Filtros | null> {
  const v = (await cookies()).get(LISTA_COOKIE)?.value;
  return v ? lerFiltros(Object.fromEntries(new URLSearchParams(v.slice(0, 1000))), NICHOS) : null;
}

// Status gravado no banco para cada fila; undefined = o banco não tem essa fila; null = todas.
async function statusDa(fila: Fila): Promise<string | null | undefined> {
  if (fila === 'todas') return null;
  if (fila === 'publicadas') return PUBLISHED;
  const schema = await postsSchema();
  return (fila === 'pendentes' ? pendingStatus(schema) : rejectedStatus(schema)) ?? undefined;
}

// llm_runs.data chega como texto JSON dentro do jsonb (o postgres.js serializa de novo a string já pronta):
// desembrulha aqui e aceita os dois formatos.
export const DATA_LLM = "CASE jsonb_typeof(r.data) WHEN 'string' THEN (r.data #>> '{}')::jsonb ELSE r.data END";

// Último motivo por matéria que o agente de aprovação segurou (gravado pelo fill-news).
// Sem a tabela ou sem permissão, o backoffice segue sem essa informação.
async function motivos(cond: string, param: unknown): Promise<Map<number, string[]>> {
  const rows = await db.unsafe(
    `SELECT DISTINCT ON (r.post_id) r.post_id, d.v->'segurada' AS m
     FROM llm_runs r JOIN posts p ON p.id = r.post_id CROSS JOIN LATERAL (SELECT ${DATA_LLM} AS v) d
     WHERE ${cond} AND d.v->>'fase' = 'aprovacao' AND d.v ? 'segurada'
     ORDER BY r.post_id, r.created_at DESC`, [param] as never[],
  ).catch((e) => {
    console.warn('[admin] motivos do agente indisponíveis:', e instanceof Error ? e.message : e);
    return [];
  });
  return new Map(rows.filter((r) => Array.isArray(r.m) && r.m.length).map((r) => [Number(r.post_id), (r.m as unknown[]).map(String).slice(0, 10)]));
}

export async function seguradas(): Promise<Map<number, string[]>> {
  const pending = pendingStatus(await postsSchema());
  return pending ? motivos('p.status::text = $1', pending) : new Map();
}

export const motivosDe = async (id: number) => (await motivos('r.post_id = $1', id)).get(id) ?? [];

async function onde(f: Filtros, status: string | null, presas?: Map<number, string[]>) {
  const [s, fixadas, instagram] = await Promise.all([
    f.f === 'segurada' || f.f === 'livre' ? (presas ?? seguradas()) : new Map<number, string[]>(),
    f.f === 'fixada' ? pinnedIds() : [],
    f.ig ? idsPorSituacao(f.ig) : [],
  ]);
  return condicao(f, status, NICHOS, { seguradas: [...s.keys()], fixadas, instagram });
}

export type ContagemNicho = { key: string; n: number };

// Uma página da lista + quantas matérias há em cada categoria com os outros filtros aplicados.
export async function listar(f: Filtros, presas: Map<number, string[]>) {
  const status = await statusDa(f.s);
  if (status === undefined) return { rows: [], total: 0, nichos: [] as ContagemNicho[], pagina: 1, paginas: 1 };
  const geral = await onde({ ...f, n: '' }, status, presas);
  const grupos = await db.unsafe(`SELECT niche::text AS k, COUNT(*)::int AS n FROM posts WHERE ${geral.where} GROUP BY 1`, geral.params as never[]);
  const porNicho = new Map<string, number>();
  for (const g of grupos) {
    const k = NICHOS.includes(String(g.k)) ? String(g.k) : SEM_CATEGORIA;
    porNicho.set(k, (porNicho.get(k) ?? 0) + Number(g.n));
  }
  const total = f.n ? (porNicho.get(f.n) ?? 0) : [...porNicho.values()].reduce((a, b) => a + b, 0);
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const pagina = Math.min(f.p, paginas); // aprovar a última da página não pode deixar a tela vazia
  const { where, params } = await onde(f, status, presas);
  const dir = f.o === 'antigas' ? 'ASC' : 'DESC';
  const rows = await db.unsafe(
    `SELECT id, title, slug, cover_url, niche, created_at, status::text AS status FROM posts WHERE ${where}
     ORDER BY created_at ${dir}, id ${dir} LIMIT ${POR_PAGINA} OFFSET ${(pagina - 1) * POR_PAGINA}`,
    params as never[],
  );
  return { rows, total, nichos: [...porNicho].map(([key, n]) => ({ key, n })), pagina, paginas };
}

// Próxima pendente depois desta, respeitando os filtros e a ordem da lista de onde a pessoa veio.
export async function proximaPendente(id: number, createdAt: unknown, f: Filtros): Promise<number | null> {
  const pending = pendingStatus(await postsSchema());
  if (!pending) return null;
  const { where, params } = await onde({ ...f, s: 'pendentes' }, pending);
  const antigas = f.o === 'antigas';
  const n = params.length;
  const [row] = await db.unsafe(
    `SELECT id FROM posts WHERE ${where} AND id <> $${n + 1}
     ORDER BY (created_at ${antigas ? '>' : '<'} $${n + 2}) DESC, created_at ${antigas ? 'ASC' : 'DESC'} LIMIT 1`,
    [...params, id, createdAt] as never[],
  );
  return row ? Number(row.id) : null;
}
