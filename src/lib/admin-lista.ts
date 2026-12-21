import { cookies } from 'next/headers';
import { db } from '@/lib/db';
import { NICHES } from '@/components/niches';
import { PUBLISHED, pendingStatus, postsSchema, rejectedStatus } from '@/lib/post-status';
import { pinnedIds } from '@/lib/home-pins';
import { idsPorSituacao } from '@/lib/instagram';
import { POR_PAGINA, SEM_CATEGORIA, lerFiltros, valores, type Fila, type Filtros } from './admin-filtros';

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
const dataLlm = () => db`CASE jsonb_typeof(r.data) WHEN 'string' THEN (r.data #>> '{}')::jsonb ELSE r.data END`;

// Último motivo por matéria que o agente de aprovação segurou (gravado pelo fill-news): de uma matéria ou de um status.
// Sem a tabela ou sem permissão, o backoffice segue sem essa informação.
async function motivos({ id = null, status = null }: { id?: number | null; status?: string | null }): Promise<Map<number, string[]>> {
  const rows = await db`
    SELECT DISTINCT ON (r.post_id) r.post_id, d.v->'segurada' AS m
    FROM llm_runs r JOIN posts p ON p.id = r.post_id CROSS JOIN LATERAL (SELECT ${dataLlm()} AS v) d
    WHERE (${id}::bigint IS NULL OR r.post_id = ${id}::bigint) AND (${status}::text IS NULL OR p.status::text = ${status}::text)
      AND d.v->>'fase' = 'aprovacao' AND d.v ? 'segurada'
    ORDER BY r.post_id, r.created_at DESC`.catch((e) => {
    console.warn('[admin] motivos do agente indisponíveis:', e instanceof Error ? e.message : e);
    return [];
  });
  return new Map(rows.filter((r) => Array.isArray(r.m) && r.m.length).map((r) => [Number(r.post_id), (r.m as unknown[]).map(String).slice(0, 10)]));
}

export async function seguradas(): Promise<Map<number, string[]>> {
  const pending = pendingStatus(await postsSchema());
  return pending ? motivos({ status: pending }) : new Map();
}

export const motivosDe = async (id: number) => (await motivos({ id })).get(id) ?? [];

// O trecho volta dentro de um objeto: devolvido direto, o await o executaria como consulta.
async function onde(f: Filtros, status: string | null, presas?: Map<number, string[]>) {
  const [s, fixadas, instagram] = await Promise.all([
    f.f === 'segurada' || f.f === 'livre' ? (presas ?? seguradas()) : new Map<number, string[]>(),
    f.f === 'fixada' ? pinnedIds() : [],
    f.ig ? idsPorSituacao(f.ig) : [],
  ]);
  const v = valores(f, { seguradas: [...s.keys()], fixadas, instagram });
  // Consulta fixa: o que a pessoa filtra entra só como parâmetro. "Hoje" é o dia de Brasília (o banco roda em UTC).
  return { where: db`
    (${status}::text IS NULL OR status::text = ${status}::text)
    AND (${v.titulo}::text IS NULL OR title ILIKE ${v.titulo}::text)
    AND (${v.nicho}::text IS NULL OR niche::text = ${v.nicho}::text
      OR (${v.nicho}::text = ${SEM_CATEGORIA}::text AND (niche IS NULL OR NOT (niche::text = ANY(${NICHOS}::text[])))))
    AND (NOT ${v.hoje}::boolean OR created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')
    AND (${v.dias}::int IS NULL OR created_at >= now() - make_interval(days => ${v.dias}::int))
    AND (${v.situacao}::text <> 'sem-capa' OR COALESCE(cover_url, '') = '')
    AND (${v.situacao}::text <> 'sem-fonte' OR COALESCE(source_url, '') = '')
    AND (${v.dentro}::bigint[] IS NULL OR id = ANY(${v.dentro}::bigint[]))
    AND NOT (id = ANY(${v.fora}::bigint[]))
    AND (${v.igDentro}::bigint[] IS NULL OR id = ANY(${v.igDentro}::bigint[]))
    AND NOT (id = ANY(${v.igFora}::bigint[]))` };
}

export type ContagemNicho = { key: string; n: number };

// Uma página da lista + quantas matérias há em cada categoria com os outros filtros aplicados.
export async function listar(f: Filtros, presas: Map<number, string[]>) {
  const status = await statusDa(f.s);
  if (status === undefined) return { rows: [], total: 0, nichos: [] as ContagemNicho[], pagina: 1, paginas: 1 };
  const { where: geral } = await onde({ ...f, n: '' }, status, presas);
  const grupos = await db`SELECT niche::text AS k, COUNT(*)::int AS n FROM posts WHERE ${geral} GROUP BY 1`;
  const porNicho = new Map<string, number>();
  for (const g of grupos) {
    const k = NICHOS.includes(String(g.k)) ? String(g.k) : SEM_CATEGORIA;
    porNicho.set(k, (porNicho.get(k) ?? 0) + Number(g.n));
  }
  const total = f.n ? (porNicho.get(f.n) ?? 0) : [...porNicho.values()].reduce((a, b) => a + b, 0);
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const pagina = Math.min(f.p, paginas); // aprovar a última da página não pode deixar a tela vazia
  const { where } = await onde(f, status, presas);
  const ordem = f.o === 'antigas' ? db`created_at ASC, id ASC` : db`created_at DESC, id DESC`;
  const rows = await db`
    SELECT id, title, slug, cover_url, niche, created_at, status::text AS status FROM posts WHERE ${where}
    ORDER BY ${ordem} LIMIT ${POR_PAGINA} OFFSET ${(pagina - 1) * POR_PAGINA}`;
  return { rows, total, nichos: [...porNicho].map(([key, n]) => ({ key, n })), pagina, paginas };
}

// Próxima pendente depois desta, respeitando os filtros e a ordem da lista de onde a pessoa veio.
export async function proximaPendente(id: number, createdAt: unknown, f: Filtros): Promise<number | null> {
  const pending = pendingStatus(await postsSchema());
  if (!pending) return null;
  const { where } = await onde({ ...f, s: 'pendentes' }, pending);
  const data = new Date(createdAt as string);
  const ordem = f.o === 'antigas' ? db`(created_at > ${data}) DESC, created_at ASC` : db`(created_at < ${data}) DESC, created_at DESC`;
  const [row] = await db`SELECT id FROM posts WHERE ${where} AND id <> ${id} ORDER BY ${ordem} LIMIT 1`;
  return row ? Number(row.id) : null;
}

export type Fixada = { id: number; title: string; cover_url: string | null; posicao: number | null };

// Fixadas na ordem do carrossel da home. A home pula as que saíram do ar: elas ficam sem posição, mas ocupam vaga.
export async function fixadasNaHome(): Promise<Fixada[]> {
  const ids = await pinnedIds();
  if (!ids.length) return [];
  const rows = await db`
    SELECT id, title, cover_url, status::text AS status FROM posts
    WHERE id = ANY(${ids}::bigint[]) ORDER BY array_position(${ids}::bigint[], id::bigint)`;
  let n = 0;
  return rows.map((r) => ({
    id: Number(r.id), title: String(r.title), cover_url: r.cover_url, posicao: r.status === PUBLISHED ? ++n : null,
  }));
}
