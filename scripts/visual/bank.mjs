// Banco de imagens próprio (Douglas 15/12: "ter o nosso banco de imagens, aproveitar as imagens que vem das matérias e
// salvar. Imagens não podem ser repetidas"). Usa a biblioteca visual (#147): toda imagem publicada numa matéria (capa e
// fotos do corpo) entra no banco com crédito/licença, cópia no R2 quando a licença deixa, sem duplicata (sha256/pHash).
// A mesma imagem não vira capa de duas matérias. Só entra imagem com direito reconhecido (canPublish).
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { fetchImage } from './fetch-image.mjs';
import { isPublicHttps } from '../safe-url.mjs';
import { phash } from './validate.mjs';
import { candidate, canPublish } from './contracts.mjs';
import { upsertAsset, findDuplicate, coverUsedBy, nameKey } from './library.mjs';
import { articleImages, sourceOfUrl, FONTE_COPY } from './article-images.mjs';

const KIND_BY_NICHE = { games: 'game', filmes: 'film', animes: 'anime', tech_ai: 'product', cultura_pop: 'concept' };
const sha = (b) => createHash('sha256').update(b).digest('hex');

// Imagens do próprio PopCrash (montagem, arte genérica do R2, ampliada) não entram: são derivadas ou de reserva.
// Exceção: cópia no R2 das fotos da reportagem original (fonte/), que é foto de terceiro com crédito.
const own = (u) => { if (FONTE_COPY.test(String(u))) return false; try { return /(^|\.)popcrash\.com\.br$/.test(new URL(u).hostname); } catch { return true; } };
// Nomes do assunto para a busca "Nosso banco" (Douglas 18/12: "GTA" não achava nada): tags curtas da matéria e,
// sem tags, o começo do título. Antes só entrava o nome da ficha ou o image_query, e a carga não passava nenhum.
function subjectNames(post) {
  const tags = (Array.isArray(post?.tags) ? post.tags : []).map((t) => String(t).trim()).filter((t) => t && t.length <= 60 && t.split(/\s+/).length <= 4);
  if (tags.length) return tags.slice(0, 6);
  const head = String(post?.title ?? '').split(/[:|–—]/)[0].trim();
  return head && head.split(/\s+/).length <= 5 ? [head] : [];
}

// Banco de prod sem colunas cover_credit/cover_license/cover_source_url: o crédito fica no fim do texto
// ("Imagem: crédito, licença"), mesma regra de src/lib/cover-credit.ts. Pega a última ocorrência.
export function creditFromContent(content = '') {
  const all = [...String(content).matchAll(/<p><em>Imagem: ([^<]*)<\/em><\/p>/g)];
  const m = all[all.length - 1];
  if (!m) return { credit: '', license: '' };
  const txt = m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim();
  const at = txt.lastIndexOf(', ');
  const lic = at > 0 ? txt.slice(at + 2) : '';
  return /cc|licen|dom[ií]nio|divulga|uso|copyright|©/i.test(lic) ? { credit: txt.slice(0, at), license: lic } : { credit: txt, license: '' };
}

const HOME = {
  tmdb: 'https://www.themoviedb.org', epic: 'https://store.epicgames.com', nintendo: 'https://www.nintendo.com',
  playstation: 'https://store.playstation.com', xbox: 'https://www.xbox.com', anilist: 'https://anilist.co',
  pexels: 'https://www.pexels.com', unsplash: 'https://unsplash.com',
};
// Página de origem deduzida do endereço da imagem quando o banco não guardou (Steam: página do jogo; Commons: página
// do arquivo; demais: site da fonte).
export function sourcePageFor(url, source) {
  if (source === 'steam') {
    const id = String(url).match(/\/apps\/(\d+)\//)?.[1];
    return id ? `https://store.steampowered.com/app/${id}` : 'https://store.steampowered.com';
  }
  if (source === 'commons') {
    const parts = new URL(url).pathname.split('/');
    const i = parts.indexOf('thumb');
    const file = i >= 0 ? parts[i + 3] : parts[parts.length - 1];
    return file ? `https://commons.wikimedia.org/wiki/File:${file}` : '';
  }
  return HOME[source] || '';
}

/** Capa gravada (formato do posts) como candidata, se a fonte tem direito conhecido. */
export function coverCandidate(post) {
  const url = post?.cover_url;
  if (!url || own(url)) return null;
  const source = sourceOfUrl(url);
  if (!source) return null;
  const fromText = post.cover_credit ? { credit: post.cover_credit, license: post.cover_license || '' } : creditFromContent(post.content);
  const sourcePage = post.cover_source_url || (source === 'fonte' ? post.source_url || '' : sourcePageFor(url, source));
  const c = candidate({ url, source, credit: fromText.credit, license: fromText.license, sourcePage });
  return canPublish(c) ? c : null;
}

/**
 * Imagens publicadas numa matéria: a capa (role cover) e as fotos do corpo (galeria, elenco, ficha; role inline).
 * names: nomes do assunto (ex.: image_query) para a busca por entidade; a ficha da matéria entra sozinha.
 */
export function postImages(post, { names = [] } = {}) {
  const { entity, candidates } = articleImages(post?.content || '', { sourcePage: post?.source_url });
  const kind = entity?.kind || KIND_BY_NICHE[post?.niche] || 'concept';
  const entities = [...new Set([entity?.name, ...names, ...subjectNames(post)].filter(Boolean))].map((name) => ({ kind, name }));
  const out = [];
  const cover = coverCandidate(post);
  if (cover) out.push({ cand: cover, role: 'cover', entities });
  for (const c of candidates) {
    if (cover && c.url === cover.url) continue;
    if (canPublish(c) && !own(c.url)) out.push({ cand: c, role: 'inline', entities });
  }
  return out;
}

async function usedAlready(db, assetId, postId, role) {
  const [r] = await db.unsafe('select 1 from visual_asset_uses where asset_id = $1 and post_id = $2 and role = $3 limit 1', [assetId, postId, role]);
  return Boolean(r);
}

/**
 * Baixa, calcula hash e guarda no banco (ou reaproveita a cópia que já existe). Registra o uso pela matéria.
 * Capa repetida (mesma imagem já é capa de outra matéria): não registra e devolve { repeated: postId }.
 * dry: só confere (não grava nada).
 */
export async function ingestImage(db, cand, { entities = [], postId = null, role = 'inline', store, fetch = fetchImage, dry = false } = {}) {
  const bytes = await fetch(cand.url);
  const sha256 = sha(bytes);
  const ph = await phash(bytes);
  if (role !== 'cover' || dry) return saveImage(db, cand, { bytes, sha256, ph, entities, postId, role, store, dry });
  // Capa: conferir e registrar o uso numa transação com trava (fill-news, posts-admin e /admin podem rodar juntos);
  // sem ela, duas matérias podiam passar na conferência ao mesmo tempo com a mesma imagem. A trava é pelo prefixo do
  // pHash (imagens iguais por pHash quase sempre dividem o prefixo, o mesmo pré-filtro do findDuplicate): imagens
  // diferentes não esperam umas pelas outras.
  return db.begin(async (tx) => {
    await tx.unsafe('select pg_advisory_xact_lock(hashtext($1))', [`popcrash-capa-${ph.slice(0, 4)}`]);
    return saveImage(tx, cand, { bytes, sha256, ph, entities, postId, role, store, dry });
  });
}

async function saveImage(db, cand, { bytes, sha256, ph, entities, postId, role, store, dry }) {
  const dup = await findDuplicate(db, { sha256, phash: ph });
  if (dup && role === 'cover') {
    const other = await coverUsedBy(db, dup.id, postId);
    if (other) return { repeated: other, asset: dup, created: false };
  }
  if (dry) return { asset: dup, created: !dup, dry: true };
  const { width, height, format } = await sharp(bytes).metadata();
  const verdict = { ok: true, phash: ph, width, height, mime: `image/${format === 'jpeg' ? 'jpeg' : format}`, method: 'bank' };
  const { asset, created } = await upsertAsset(db, cand, verdict, { bytes, sha256, entities, store });
  if (postId && !(await usedAlready(db, asset.id, postId, role))) {
    await db.unsafe('insert into visual_asset_uses (asset_id, post_id, role) values ($1,$2,$3)', [asset.id, postId, role]);
    await db.unsafe('update visual_assets set last_used_at = now() where id = $1', [asset.id]);
  }
  return { asset, created };
}

/** Guarda todas as imagens de uma matéria. Uma imagem com erro não derruba as outras. */
export async function ingestPost(db, post, { names, store, fetch, dry = false, log = () => {} } = {}) {
  const sum = { novas: 0, reaproveitadas: 0, repetidas: [], erros: 0 };
  for (const { cand, role, entities } of postImages(post, { names })) {
    try {
      const r = await ingestImage(db, cand, { entities, postId: post.id, role, store, fetch, dry });
      if (r.repeated) { sum.repetidas.push(r.repeated); log(`capa de ${post.id} repete a capa de ${r.repeated}: ${cand.url}`); } else if (r.created) sum.novas++;
      else sum.reaproveitadas++;
    } catch (e) { sum.erros++; log(`${post.id} ${cand.url.slice(0, 120)}: ${e.message}`); }
  }
  return sum;
}

/**
 * A capa escolhida (caminho antigo, sem o agente) já é capa de outra matéria? Confere URL e a imagem (pHash), para
 * pegar a mesma foto vinda de outro endereço. Montagem/arte do R2 é única por matéria: não confere.
 * @param {any} db
 * @param {{ cover_url?: string | null }} cover
 * @param {{ postId?: number | null, fetch?: (url: string) => Promise<Buffer> }} [opts]
 * @returns {Promise<number | string | null>}
 */
export async function coverTaken(db, cover, { postId = null, fetch = fetchImage } = {}) {
  const url = cover?.cover_url;
  if (!url || own(url)) return null;
  const [byUrl] = await db.unsafe('select id from posts where cover_url = $1 and id is distinct from $2 limit 1', [url, postId]);
  if (byUrl) return byUrl.id;
  // SSRF: só baixa https público. fetchImage (padrão) confere de novo o host resolvido (sem IP privado/localhost)
  // em cada redirecionamento, com limite de tamanho e de pixels.
  if (!isPublicHttps(url)) return null;
  try {
    const bytes = await fetch(url);
    const dup = await findDuplicate(db, { sha256: sha(bytes), phash: await phash(bytes) });
    return dup ? await coverUsedBy(db, dup.id, postId) : null;
  } catch { return null; }
}

/** Busca no banco por nome (entidade), crédito ou endereço: o que o /admin mostra em "Nosso banco". */
export async function searchBank(db, text, { limit = 24, freeOnly = false } = {}) {
  const key = nameKey(text);
  if (!key) return [];
  return db.unsafe(
    `select a.id, a.url, a.original_url, a.source, a.source_page, a.credit, a.license, a.width, a.height,
            exists (select 1 from visual_asset_uses u where u.asset_id = a.id and u.role = 'cover' and u.post_id is not null) as cover_used
       from visual_assets a
      where a.status = 'active' and a.rights not in ('unknown', 'revoked')
        and (exists (select 1 from visual_asset_entities e where e.asset_id = a.id and position($1 in e.name_key) > 0)
             or position($2 in lower(a.credit)) > 0)
        and ($3::boolean = false or not exists (select 1 from visual_asset_uses u where u.asset_id = a.id and u.role = 'cover' and u.post_id is not null))
      order by a.width desc limit $4`,
    [key, String(text).toLowerCase().slice(0, 100), freeOnly, limit],
  );
}
