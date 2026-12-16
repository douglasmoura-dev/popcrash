// "Nosso banco" no /admin (Douglas 15/12): imagens que já saíram nas matérias, guardadas na biblioteca visual (#147)
// pelo fill-news (scripts/visual/bank.mjs). Só as que ainda não são capa de nenhuma matéria (capa não se repete).
import type { CoverOption } from './cover-search';

const MIN = Number(process.env.MIN_COVER_WIDTH || 1200);
const norm = (s = '') => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

type Row = { url: string; source_page: string; credit: string; license: string; width: number; name: string | null };

export async function bankOptions(query: string): Promise<CoverOption[]> {
  const key = norm(query);
  if (!key) return [];
  const { db } = await import('./db.ts');
  // Sem as tabelas (ou sem grant para o papel do site): fonte vazia, as externas seguem normais.
  const [ok] = await db.unsafe("select to_regclass('visual_assets') is not null as ok").catch(() => [] as { ok?: boolean }[]);
  if (!ok?.ok) return [];
  const rows = (await db.unsafe(
    `select a.url, a.source_page, a.credit, a.license, a.width,
            (select e.name from visual_asset_entities e where e.asset_id = a.id limit 1) as name
       from visual_assets a
      where a.status = 'active' and a.rights not in ('unknown', 'revoked') and a.width >= $3
        and (exists (select 1 from visual_asset_entities e where e.asset_id = a.id and position($1 in e.name_key) > 0)
             or position($2 in lower(a.credit)) > 0)
        and not exists (select 1 from visual_asset_uses u where u.asset_id = a.id and u.role = 'cover' and u.post_id is not null)
      order by a.width desc limit 24`,
    [key, query.toLowerCase().slice(0, 100), MIN],
  ).catch((e) => { console.warn(`[banco] busca no banco falhou: ${e instanceof Error ? e.message : e}`); return []; })) as unknown as Row[];
  return rows.map((r) => ({
    cover_url: r.url, cover_credit: r.credit, cover_license: r.license, cover_source_url: r.source_page || null,
    label: r.name ? `${r.name} · ${r.width}px` : `${r.width}px`,
  }));
}
