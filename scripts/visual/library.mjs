// Visual Asset Library (#147). Guarda recursos aprovados pelo validador, por entidade/versão, com direitos,
// variantes responsivas e histórico de uso. Objetivo: cada matéria nova reaproveita o que já foi pesquisado.
// db = cliente postgres (postgres.js); só usa db.unsafe com parâmetros. Tabelas em db/visual.sql.
import sharp from 'sharp';
import { canPublish, requestKey } from './contracts.mjs';

export const VARIANT_WIDTHS = [480, 828, 1200, 1600];
const SEARCH_TTL_DAYS = { hit: 30, abstain: 3 };
// Duplicata visual: pHash DCT de 64 bits (do validador #146) a até 10 bits, mesma regra do validador.
export const DUP_DISTANCE = 10;

export const nameKey = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function hamming(a = '', b = '') {
  if (a.length !== b.length || !a) return 64;
  let d = 0;
  for (let i = 0; i < a.length; i += 8) {
    let x = parseInt(a.slice(i, i + 8), 16) ^ parseInt(b.slice(i, i + 8), 16);
    while (x) { d += x & 1; x >>>= 1; }
  }
  return d;
}

const RATIO_OK = { wide: (r) => r >= 1.3, portrait: (r) => r <= 0.85, product: () => true, any: () => true };

function rowToAsset(r, entities = []) {
  return {
    id: Number(r.id), sha256: r.sha256, phash: r.phash, url: r.url, originalUrl: r.original_url, source: r.source,
    sourcePage: r.source_page, credit: r.credit, license: r.license, rights: r.rights, width: r.width, height: r.height,
    mime: r.mime, framing: r.framing, focal: r.focal_x == null ? null : { x: r.focal_x, y: r.focal_y },
    variants: r.variants || {}, status: r.status, checkedAt: r.checked_at, uses: Number(r.uses || 0), entities,
  };
}

/**
 * Recursos ativos e publicáveis da entidade (versão exata primeiro; sem versão aceita qualquer uma).
 * Ordena por menos usado (variedade entre matérias) e maior resolução. Exclui URLs/hashes do pedido.
 * Pedido de capa exclui recurso já usado como capa de alguma matéria (capa não se repete).
 */
export async function findAssets(db, request, { limit = request.count * 3 } = {}) {
  const keys = [request.entity.name, ...(request.entity.aliases || [])].map(nameKey).filter(Boolean);
  const rows = await db.unsafe(
    `select a.*, e.version as e_version, (select count(*) from visual_asset_uses u where u.asset_id = a.id) as uses
       from visual_assets a join visual_asset_entities e on e.asset_id = a.id
      where a.status = 'active' and e.kind = $1 and e.name_key = any($2::text[])
        and ($3 = '' or e.version = $3 or e.version = '') and a.width >= $4
        and (not $6::boolean or not exists (select 1 from visual_asset_uses c where c.asset_id = a.id and c.role = 'cover' and c.post_id is not null))
      order by (e.version = $3) desc, uses asc, a.width desc
      limit $5`,
    [request.entity.kind, keys, request.entity.version || '', request.minWidth, Math.max(limit, 1), request.purpose === 'cover'],
  );
  const exUrl = new Set(request.constraints.excludeUrls);
  const exHash = request.constraints.excludeHashes;
  const seen = new Set();
  return rows
    .map((r) => rowToAsset(r, [{ kind: request.entity.kind, name: request.entity.name, version: r.e_version }]))
    .filter((a) => {
      if (seen.has(a.id)) return false;
      seen.add(a.id);
      if (!canPublish(a) || exUrl.has(a.url) || exUrl.has(a.originalUrl)) return false;
      if (exHash.some((h) => hamming(h, a.phash) <= DUP_DISTANCE)) return false;
      if (request.framing !== 'any' && a.framing !== request.framing && !(RATIO_OK[request.framing]?.(a.width / a.height))) return false;
      return true;
    });
}

/**
 * Imagem não se repete como capa (Douglas 15/12): devolve o id da outra matéria que já usa o recurso como capa
 * (ou null). Capa de pedido de capa nunca sai de recurso já usado como capa.
 */
export async function coverUsedBy(db, assetId, postId = null) {
  const [r] = await db.unsafe(
    "select post_id from visual_asset_uses where asset_id = $1 and role = 'cover' and post_id is not null and post_id is distinct from $2 limit 1",
    [assetId, postId],
  );
  return r ? r.post_id : null;
}

/** Já existe um recurso igual (mesmos bytes ou mesma imagem visual)? */
export async function findDuplicate(db, { sha256, phash }) {
  const [exact] = await db.unsafe('select * from visual_assets where sha256 = $1', [sha256]);
  if (exact) return rowToAsset(exact);
  const prefix = phash.slice(0, 4); // pré-filtro barato; a distância real é calculada aqui
  const near = await db.unsafe('select * from visual_assets where left(phash, 4) = $1 limit 50', [prefix]);
  const hit = near.find((r) => hamming(r.phash, phash) <= DUP_DISTANCE);
  return hit ? rowToAsset(hit) : null;
}

/** Variantes responsivas (WebP) de uma imagem. Nunca amplia. */
export async function variants(bytes, widths = VARIANT_WIDTHS) {
  const { width = 0 } = await sharp(bytes).metadata();
  const out = {};
  for (const w of widths.filter((x) => x <= width)) {
    out[w] = await sharp(bytes).resize({ width: w, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  }
  return out;
}

// Guardar cópia no R2 só quando a licença deixa (livre, própria, IA) ou é arte de divulgação usada como
// capa derivada (prática atual da capa montada). stock (Pexels/Unsplash) permite cópia; unknown nunca.
export const mayStore = (rights) => ['licensed', 'own', 'ai_illustration', 'stock', 'press_kit'].includes(rights);

/**
 * Grava (ou reaproveita) o recurso aprovado. Não grava o que não pode publicar.
 * store(key, buffer, type) -> url pública (R2). Sem store, serve a URL original e não gera variantes.
 * @returns {Promise<{ asset: import('./contracts.mjs').Asset, created: boolean }>}
 */
export async function upsertAsset(db, cand, verdict, { bytes, sha256, entities, store } = {}) {
  if (!verdict?.ok || !canPublish(cand)) throw new Error('recurso sem veredito ou direito: não entra na biblioteca');
  const dup = await findDuplicate(db, { sha256, phash: verdict.phash });
  if (dup) {
    await linkEntities(db, dup.id, entities);
    return { asset: { ...dup, entities }, created: false };
  }
  let url = cand.url;
  const vars = {};
  if (store && bytes && mayStore(cand.rights)) {
    const base = `biblioteca/${sha256.slice(0, 2)}/${sha256.slice(0, 24)}`;
    // store devolve null quando o R2 público não está servindo: aí fica a URL original, sem variantes.
    const saved = await store(`${base}.jpg`, await sharp(bytes).jpeg({ quality: 86, mozjpeg: true }).toBuffer(), 'image/jpeg');
    if (saved) {
      url = saved;
      for (const [w, buf] of Object.entries(await variants(bytes))) {
        const v = await store(`${base}-${w}.webp`, buf, 'image/webp');
        if (v) vars[w] = v;
      }
    }
  }
  const [row] = await db.unsafe(
    `insert into visual_assets (sha256, phash, url, original_url, source, source_page, credit, license, rights, width, height,
       mime, framing, focal_x, focal_y, variants, verdict)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb)
     on conflict (sha256) do update set checked_at = now()
     returning *`,
    [sha256, verdict.phash, url, cand.url, cand.source, cand.sourcePage, cand.credit, cand.license, cand.rights,
      verdict.width, verdict.height, verdict.mime || 'image/jpeg', cand.framing || 'any', verdict.focal?.x ?? null, verdict.focal?.y ?? null,
      JSON.stringify(vars), JSON.stringify(verdict)],
  );
  await linkEntities(db, row.id, entities);
  return { asset: rowToAsset(row, entities), created: true };
}

async function linkEntities(db, assetId, entities = []) {
  for (const e of entities) {
    await db.unsafe(
      `insert into visual_asset_entities (asset_id, kind, name_key, name, version) values ($1,$2,$3,$4,$5) on conflict do nothing`,
      [assetId, e.kind, nameKey(e.name), e.name, e.version || ''],
    );
  }
}

export async function recordUse(db, assetId, postId, role) {
  await db.unsafe('insert into visual_asset_uses (asset_id, post_id, role) values ($1,$2,$3)', [assetId, postId ?? null, role]);
  await db.unsafe('update visual_assets set last_used_at = now() where id = $1', [assetId]);
}

/** Revoga (direito retirado, imagem errada). Some da busca; devolve as matérias que usam, para trocar. */
export async function revoke(db, assetId, reason) {
  await db.unsafe("update visual_assets set status = 'revoked', rights = 'revoked', status_reason = $2 where id = $1", [assetId, String(reason).slice(0, 300)]);
  await db.unsafe("delete from visual_searches where $1 = any(asset_ids)", [assetId]);
  return (await db.unsafe('select distinct post_id from visual_asset_uses where asset_id = $1 and post_id is not null', [assetId])).map((r) => r.post_id);
}

// Cache de pesquisa (inclui abstenção: não repete a mesma busca sem resultado por alguns dias).
export async function getSearch(db, request) {
  const [r] = await db.unsafe('select * from visual_searches where request_key = $1 and expires_at > now()', [requestKey(request)]);
  return r ? { assetIds: (r.asset_ids || []).map(Number), abstained: r.abstained } : null;
}

export async function putSearch(db, request, { assetIds = [], abstained = false, cost = {} }) {
  const days = abstained ? SEARCH_TTL_DAYS.abstain : SEARCH_TTL_DAYS.hit;
  await db.unsafe(
    `insert into visual_searches (request_key, asset_ids, abstained, cost, expires_at)
     values ($1, $2::bigint[], $3, $4::jsonb, now() + make_interval(days => $5))
     on conflict (request_key) do update set asset_ids = excluded.asset_ids, abstained = excluded.abstained,
       cost = excluded.cost, expires_at = excluded.expires_at, updated_at = now()`,
    [requestKey(request), assetIds, abstained, JSON.stringify(cost), days],
  );
}

/** Taxa de reaproveitamento: usos de recursos que já existiam / usos totais (janela em dias). */
export async function cacheStats(db, days = 30) {
  const [r] = await db.unsafe(
    `select count(*)::int as uses,
            count(*) filter (where u.used_at > a.created_at + interval '1 minute')::int as reused
       from visual_asset_uses u join visual_assets a on a.id = u.asset_id
      where u.used_at > now() - make_interval(days => $1)`,
    [days],
  );
  return { uses: r.uses, reused: r.reused, hitRate: r.uses ? r.reused / r.uses : 0 };
}
