// Publicação no Instagram (@popcrashbr) pelo backoffice, pela API oficial (Instagram API com login do Instagram).
// Tabelas próprias e pequenas (posts não muda), criadas por `node scripts/posts-admin.mjs instagram-tabelas`:
//   instagram_conta: app (id + segredo cifrado), token de longa duração cifrado, conta conectada.
//   instagram_posts: o que vai para o Instagram por matéria (fotos, enquadramento, legenda) e o resultado.
// Segredo e token são cifrados com AES-256-GCM; a chave vem de INSTAGRAM_KEY ou, sem ela, do ADMIN_PASSWORD_HASH
// (trocar a senha do admin obriga a reconectar). As imagens vão em JPEG 1080x1350 para o R2 (img.popcrash.com.br),
// que é público: a API do Instagram baixa de lá.
import sharp from 'sharp';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { db } from '@/lib/db';
import { uploadR2 } from '@/lib/r2';
import { downloadImage } from '@/lib/cover-montage';
import { isPublicHttps } from '@/lib/safe-url';
import { signingKey } from '@/lib/admin-auth';
import { creditFromContent } from '@/lib/cover-credit';
import { ehReel, IG_H, IG_W, legendaPadrao, lerSelecao, precisaRenovar, problemaDaSelecao, type Enquadrar, type Selecao } from './instagram-core.ts';

const GRAPH = 'https://graph.instagram.com';
const VERSION = process.env.INSTAGRAM_API_VERSION || 'v24.0';
export const SCOPES = 'instagram_business_basic,instagram_business_content_publish';

const missing = (e: unknown) => (e as { code?: string })?.code === '42P01';

// ---------- cifra ----------
function chave(): Buffer {
  const base = process.env.INSTAGRAM_KEY || signingKey();
  if (!base) throw new Error('backoffice sem chave para guardar o token');
  return createHash('sha256').update(`popcrash:instagram:${base}`).digest();
}
export function cifra(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chave(), iv);
  const dados = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), dados.toString('base64url')].join('.');
}
export function decifra(v: string | null): string | null {
  if (!v) return null;
  const [ver, iv, tag, dados] = v.split('.');
  if (ver !== 'v1' || !iv || !tag || !dados) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', chave(), Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(dados, 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null; // chave mudou (senha do admin trocada): pede para reconectar
  }
}

// ---------- conta ----------
export type Conta = {
  tabelas: boolean;
  appId: string | null;
  temSegredo: boolean;
  conectada: boolean;
  tokenIlegivel: boolean;
  username: string | null;
  userId: string | null;
  expira: Date | null;
};

type ContaRow = { app_id: string | null; app_secret_enc: string | null; token_enc: string | null; token_expira: Date | null; ig_user_id: string | null; username: string | null };

async function contaRow(): Promise<ContaRow | null> {
  const [r] = await db.unsafe('SELECT app_id, app_secret_enc, token_enc, token_expira, ig_user_id, username FROM instagram_conta WHERE id = 1');
  return (r as unknown as ContaRow | undefined) ?? null;
}

export async function conta(): Promise<Conta> {
  try {
    const r = await contaRow();
    const token = decifra(r?.token_enc ?? null);
    return {
      tabelas: true,
      appId: r?.app_id ?? null,
      temSegredo: !!decifra(r?.app_secret_enc ?? null),
      conectada: !!token && !!r?.ig_user_id,
      tokenIlegivel: !!r?.token_enc && !token,
      username: r?.username ?? null,
      userId: r?.ig_user_id ?? null,
      expira: r?.token_expira ? new Date(r.token_expira) : null,
    };
  } catch (e) {
    if (missing(e)) return { tabelas: false, appId: null, temSegredo: false, conectada: false, tokenIlegivel: false, username: null, userId: null, expira: null };
    throw e;
  }
}

export async function salvarApp(appId: string, segredo: string | null) {
  await db.unsafe(
    `INSERT INTO instagram_conta (id, app_id, app_secret_enc, atualizado_em) VALUES (1, $1, $2, now())
     ON CONFLICT (id) DO UPDATE SET app_id = $1, app_secret_enc = COALESCE($2, instagram_conta.app_secret_enc), atualizado_em = now()`,
    [appId, segredo ? cifra(segredo) : null],
  );
}

async function salvarToken(token: string, expiraEmSeg: number, userId: string, username: string) {
  const expira = new Date(Date.now() + Math.max(0, expiraEmSeg) * 1000);
  await db.unsafe(
    `INSERT INTO instagram_conta (id, token_enc, token_expira, ig_user_id, username, atualizado_em) VALUES (1, $1, $2, $3, $4, now())
     ON CONFLICT (id) DO UPDATE SET token_enc = $1, token_expira = $2, ig_user_id = $3, username = $4, atualizado_em = now()`,
    [cifra(token), expira, userId, username],
  );
}

export async function desconectar() {
  await db.unsafe('UPDATE instagram_conta SET token_enc = NULL, token_expira = NULL, ig_user_id = NULL, username = NULL, atualizado_em = now() WHERE id = 1');
}

// ---------- chamadas à API ----------
type Json = Record<string, any>;
async function lerResposta(res: Response): Promise<Json> {
  const j = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok || j?.error) {
    const msg = j?.error?.error_user_msg || j?.error?.message || j?.error_message || `HTTP ${res.status}`;
    throw new Error(`Instagram: ${String(msg).slice(0, 180)}`);
  }
  return j;
}

// Token sempre no cabeçalho (nunca na URL, que vai para logs).
async function graph(caminho: string, token: string, opts: { method?: 'GET' | 'POST'; form?: Record<string, string> } = {}) {
  const init: RequestInit = {
    method: opts.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  };
  if (opts.form) init.body = new URLSearchParams(opts.form);
  return lerResposta(await fetch(`${GRAPH}/${VERSION}/${caminho}`, init));
}

// Endpoints de token pedem os segredos como parâmetros: vão no corpo de um POST (method=GET, recurso da Graph API),
// para não ficarem na URL.
async function tokenPost(caminho: string, form: Record<string, string>) {
  return lerResposta(await fetch(`${GRAPH}/${caminho}`, {
    method: 'POST', body: new URLSearchParams({ method: 'GET', ...form }), cache: 'no-store', signal: AbortSignal.timeout(20_000),
  }));
}

async function perfil(token: string) {
  const me = await graph('me?fields=user_id,username', token);
  if (!me.user_id) throw new Error('Instagram: não achei a conta (ela é profissional?)');
  return { userId: String(me.user_id), username: String(me.username ?? '') };
}

export function urlDeAutorizacao(appId: string, redirectUri: string, state: string) {
  const q = new URLSearchParams({ client_id: appId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPES, state, enable_fb_login: '0', force_authentication: '1' });
  return `https://www.instagram.com/oauth/authorize?${q}`;
}

async function appComSegredo() {
  const r = await contaRow();
  const segredo = decifra(r?.app_secret_enc ?? null);
  if (!r?.app_id || !segredo) throw new Error('falta o App ID ou a chave secreta do app');
  return { appId: r.app_id, segredo };
}

// Código do OAuth -> token curto -> token de 60 dias -> conta.
export async function trocarCodigo(code: string, redirectUri: string) {
  const { appId, segredo } = await appComSegredo();
  const curto = await lerResposta(await fetch('https://api.instagram.com/oauth/access_token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: appId, client_secret: segredo, grant_type: 'authorization_code', redirect_uri: redirectUri, code }),
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  }));
  const tokenCurto = String(curto.access_token ?? curto.data?.[0]?.access_token ?? '');
  if (!tokenCurto) throw new Error('Instagram não devolveu o token');
  const longo = await tokenPost('access_token', { grant_type: 'ig_exchange_token', client_secret: segredo, access_token: tokenCurto });
  return guardarToken(String(longo.access_token), Number(longo.expires_in ?? 0));
}

// Token colado à mão (gerado no painel da Meta). Se for curto, troca pelo de 60 dias quando houver segredo.
export async function usarTokenColado(token: string) {
  const r = await contaRow();
  const segredo = decifra(r?.app_secret_enc ?? null);
  if (!segredo) return guardarToken(token, 0); // sem segredo não dá para trocar: guarda como veio (a tela mostra o vencimento)
  try {
    const longo = await tokenPost('access_token', { grant_type: 'ig_exchange_token', client_secret: segredo, access_token: token });
    return guardarToken(String(longo.access_token), Number(longo.expires_in ?? 0));
  } catch (e) {
    // Token já de longa duração não troca de novo: confere que ele funciona e renova para saber o vencimento real.
    console.warn('[instagram] troca por token longo falhou:', (e as Error).message);
    const novo = await tokenPost('refresh_access_token', { grant_type: 'ig_refresh_token', access_token: token }).catch(() => null);
    if (!novo?.access_token) throw new Error('não consegui validar esse token (ele é de longa duração e da conta profissional?)');
    return guardarToken(String(novo.access_token), Number(novo.expires_in ?? 0));
  }
}

async function guardarToken(token: string, expiraEmSeg: number) {
  const p = await perfil(token);
  await salvarToken(token, expiraEmSeg || 60 * 24 * 3600, p.userId, p.username);
  return p;
}

// Token válido para publicar; renova sozinho quando faltar menos de 50 dias (ou se já venceu, tenta renovar antes de desistir).
async function tokenAtual() {
  const r = await contaRow();
  const token = decifra(r?.token_enc ?? null);
  if (!token || !r?.ig_user_id) throw new Error('Instagram não conectado');
  const expira = r.token_expira ? new Date(r.token_expira) : null;
  const vencido = !!expira && expira.getTime() < Date.now();
  if (!vencido && !precisaRenovar(expira)) return { token, userId: r.ig_user_id };
  try {
    const novo = await tokenPost('refresh_access_token', { grant_type: 'ig_refresh_token', access_token: token });
    await salvarToken(String(novo.access_token), Number(novo.expires_in ?? 0), r.ig_user_id, r.username ?? '');
    return { token: String(novo.access_token), userId: r.ig_user_id };
  } catch (e) {
    console.warn('[instagram] não renovei o token:', (e as Error).message);
    if (vencido) throw new Error('o acesso ao Instagram venceu: conecte de novo');
    return { token, userId: r.ig_user_id };
  }
}

export async function limiteDoDia(): Promise<{ usados: number; total: number } | null> {
  try {
    const { token, userId } = await tokenAtual();
    const j = await graph(`${userId}/content_publishing_limit?fields=quota_usage,config`, token);
    const d = j.data?.[0];
    return d ? { usados: Number(d.quota_usage ?? 0), total: Number(d.config?.quota_total ?? 100) } : null;
  } catch {
    return null;
  }
}

// ---------- seleção por matéria ----------
export type Registro = Selecao & { estado: string; permalink: string | null; erro: string | null; publicadoEm: Date | null };
const VAZIO: Registro = { ativo: false, fotos: [], enquadrar: 'preencher', legenda: '', estado: 'rascunho', permalink: null, erro: null, publicadoEm: null };

const registroDe = (r: Json): Registro => ({
  ...lerSelecao({ ativo: r.ativo, fotos: r.fotos, enquadrar: r.enquadrar, legenda: r.legenda }),
  estado: String(r.estado ?? 'rascunho'),
  permalink: r.permalink ?? null,
  erro: r.erro ?? null,
  publicadoEm: r.publicado_em ? new Date(r.publicado_em) : null,
});

export async function registro(postId: number): Promise<Registro | null> {
  try {
    const [r] = await db.unsafe('SELECT * FROM instagram_posts WHERE post_id = $1', [postId]);
    return r ? registroDe(r) : { ...VAZIO };
  } catch (e) {
    if (missing(e)) return null;
    throw e;
  }
}

// Estado do Instagram de várias matérias (lista do backoffice). Tabela ausente = mapa vazio.
export async function registros(ids: number[]): Promise<Map<number, Registro>> {
  if (!ids.length) return new Map();
  try {
    const rows = await db.unsafe('SELECT * FROM instagram_posts WHERE post_id = ANY($1::bigint[])', [ids]);
    return new Map(rows.map((r) => [Number(r.post_id), registroDe(r)]));
  } catch (e) {
    if (missing(e)) return new Map();
    throw e;
  }
}

// Ids por situação no Instagram, para o filtro da lista. 'fora' devolve quem está dentro (o filtro nega).
export async function idsPorSituacao(situacao: string): Promise<number[]> {
  try {
    const rows = await db`
      SELECT post_id FROM instagram_posts WHERE CASE ${situacao}::text
        WHEN 'marcada' THEN ativo AND estado NOT IN ('publicado', 'erro')
        WHEN 'publicada' THEN estado = 'publicado'
        WHEN 'erro' THEN estado = 'erro'
        WHEN 'fora' THEN ativo OR estado = 'publicado'
        ELSE false END`;
    return rows.map((r) => Number(r.post_id));
  } catch (e) {
    if (missing(e)) return [];
    throw e;
  }
}

export async function salvarSelecao(postId: number, s: Selecao) {
  await db.unsafe(
    `INSERT INTO instagram_posts (post_id, ativo, fotos, enquadrar, legenda, atualizado_em) VALUES ($1, $2, $3::jsonb, $4, $5, now())
     ON CONFLICT (post_id) DO UPDATE SET ativo = $2, fotos = $3::jsonb, enquadrar = $4, legenda = $5, atualizado_em = now(),
       erro = CASE WHEN instagram_posts.estado = 'publicado' THEN instagram_posts.erro ELSE NULL END`,
    [postId, s.ativo, JSON.stringify(s.fotos), s.enquadrar, s.legenda],
  );
}

export async function marcar(postId: number, ativo: boolean) {
  await db.unsafe(
    `INSERT INTO instagram_posts (post_id, ativo, atualizado_em) VALUES ($1, $2, now())
     ON CONFLICT (post_id) DO UPDATE SET ativo = $2, atualizado_em = now()`,
    [postId, ativo],
  );
}

// ---------- imagens ----------
// JPEG 1080x1350 (4:5). "preencher" recorta no ponto de interesse; "inteira" mostra a foto toda sobre ela mesma desfocada.
export async function prepararFoto(buf: Buffer, modo: Enquadrar): Promise<Buffer> {
  const base = sharp(buf, { failOn: 'none', limitInputPixels: 50_000_000 }).rotate();
  if (modo === 'preencher') {
    return base.resize(IG_W, IG_H, { fit: 'cover', position: sharp.strategy.attention }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  }
  const fundo = await base.clone().resize(Math.round(IG_W / 4), Math.round(IG_H / 4), { fit: 'cover' }).blur(12).modulate({ brightness: 0.6 }).resize(IG_W, IG_H).toBuffer();
  const frente = await base.clone().resize(IG_W, IG_H, { fit: 'inside', withoutEnlargement: false }).toBuffer();
  return sharp(fundo).composite([{ input: frente, gravity: 'center' }]).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
}

const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

// Contêiner só pode ser publicado com status FINISHED (a API baixa e processa a imagem antes).
async function esperarPronto(id: string, token: string, limiteMs = 30_000) {
  const passo = limiteMs > 30_000 ? 5000 : 2000;
  for (const fim = Date.now() + limiteMs; Date.now() < fim;) {
    const j = await graph(`${id}?fields=status_code,status`, token);
    if (j.status_code === 'FINISHED') return;
    if (j.status_code === 'ERROR' || j.status_code === 'EXPIRED') throw new Error(`Instagram recusou a mídia (${String(j.status ?? j.status_code).slice(0, 120)})`);
    await espera(passo);
  }
  throw new Error('Instagram demorou para processar a mídia; tente de novo');
}

// Reserva a matéria para publicar (estado 'publicando'): nunca sai duas vezes. A função da Vercel morre em 60 s,
// então uma reserva com mais de 3 min é de uma execução que caiu e pode ser retomada.
async function reservar(postId: number, forcar: boolean): Promise<Registro> {
  const [r] = await db.unsafe(
    `UPDATE instagram_posts SET estado = 'publicando', erro = NULL, atualizado_em = now()
     WHERE post_id = $1 AND ativo AND (estado NOT IN ('publicando', 'publicado') OR (estado = 'publicando' AND atualizado_em < now() - interval '3 minutes')
       OR ($2 AND estado = 'publicado'))
     RETURNING *`,
    [postId, forcar],
  );
  if (!r) throw new Error('nada para publicar (não marcada, já publicada ou publicando agora)');
  return registroDe(r);
}

// Marcada só pela lista (sem abrir a aba): vai a capa com a legenda automática.
async function completar(postId: number, sel: Registro): Promise<Registro> {
  if (sel.fotos.length && sel.legenda.trim()) return sel;
  const [post] = await db.unsafe('SELECT title, excerpt, niche, cover_url, content FROM posts WHERE id = $1', [postId]);
  const capa = typeof post?.cover_url === 'string' && post.cover_url.startsWith('https://') ? post.cover_url : null;
  const fotos = sel.fotos.length || !capa ? sel.fotos : [{ url: capa, credito: creditFromContent(String(post?.content ?? '')).credit }];
  const legenda = sel.legenda.trim() ? sel.legenda : legendaPadrao({ title: post?.title, excerpt: post?.excerpt, niche: post?.niche }, fotos);
  return { ...sel, fotos, legenda };
}

// Baixa, põe em 4:5 e sobe no R2; devolve os endereços públicos. Contra SSRF: só https de host público aqui, e
// downloadImage usa safeFetch (DNS conferido contra IP privado a cada redirecionamento, 8 s, tamanho máximo).
async function subirFotos(postId: number, sel: Registro): Promise<string[]> {
  return Promise.all(sel.fotos.map(async (f, i) => {
    if (!isPublicHttps(f.url)) throw new Error('foto com endereço não permitido');
    const jpg = await prepararFoto(await downloadImage(f.url), sel.enquadrar);
    return uploadR2(`instagram/${postId}-${Date.now()}-${i}-${randomBytes(3).toString('hex')}.jpg`, jpg, 'image/jpeg');
  }));
}

const criar = async (userId: string, token: string, form: Record<string, string>) =>
  String((await graph(`${userId}/media`, token, { method: 'POST', form })).id);

// Foto única ou carrossel: devolve o contêiner pronto para publicar.
async function criarConteiner(userId: string, token: string, urls: string[], legenda: string): Promise<string> {
  if (urls.length === 1) return criar(userId, token, { image_url: urls[0], caption: legenda });
  const filhos = await Promise.all(urls.map((u) => criar(userId, token, { image_url: u, is_carousel_item: 'true' })));
  await Promise.all(filhos.map((f) => esperarPronto(f, token)));
  return criar(userId, token, { media_type: 'CAROUSEL', children: filhos.join(','), caption: legenda });
}

// Reel: a API baixa o .mp4 do nosso R2 e processa (leva mais que foto); também aparece no feed.
const criarReel = (userId: string, token: string, url: string, legenda: string) =>
  criar(userId, token, { media_type: 'REELS', video_url: url, caption: legenda, share_to_feed: 'true' });

// Uma publicação por vez no site todo (trava do Postgres) e respeitando a cota diária do Instagram.
async function umaPorVez<T>(fn: () => Promise<T>): Promise<T> {
  return (await db.begin(async (tx) => {
    const [{ got }] = await tx.unsafe('SELECT pg_try_advisory_xact_lock(hashtext($1), hashtext($2)) AS got', ['popcrash', 'instagram-publicar']);
    if (!got) throw new Error('outra publicação no Instagram está em andamento; tente em alguns segundos');
    return fn();
  })) as T;
}

// Publica a matéria no Instagram e grava o resultado (ou o erro) na linha dela.
export async function publicar(postId: number, opts: { forcar?: boolean; esperaMs?: number } = {}): Promise<{ permalink: string | null }> {
  return umaPorVez(async () => {
    const sel = await completar(postId, await reservar(postId, !!opts.forcar));
    try {
      const problema = problemaDaSelecao(sel);
      if (problema) throw new Error(problema);
      const { token, userId } = await tokenAtual();
      const cota = await limiteDoDia();
      if (cota && cota.usados >= cota.total) throw new Error(`cota do dia do Instagram esgotada (${cota.usados}/${cota.total})`);
      const reel = ehReel(sel);
      const criacao = reel
        ? await criarReel(userId, token, sel.fotos[0].url, sel.legenda)
        : await criarConteiner(userId, token, await subirFotos(postId, sel), sel.legenda);
      await esperarPronto(criacao, token, opts.esperaMs ?? (reel ? 45_000 : 30_000));
      const mediaId = String((await graph(`${userId}/media_publish`, token, { method: 'POST', form: { creation_id: criacao } })).id);
      const link = await graph(`${mediaId}?fields=permalink`, token).then((j) => (j.permalink ? String(j.permalink) : null)).catch(() => null);
      await db.unsafe(
        `UPDATE instagram_posts SET estado = 'publicado', media_id = $2, permalink = $3, erro = NULL, publicado_em = now(), atualizado_em = now() WHERE post_id = $1`,
        [postId, mediaId, link],
      );
      console.info(`[instagram] post ${postId} publicado: ${link ?? mediaId}`);
      return { permalink: link };
    } catch (e) {
      const msg = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      await db.unsafe(`UPDATE instagram_posts SET estado = 'erro', erro = $2, atualizado_em = now() WHERE post_id = $1`, [postId, msg]);
      console.warn(`[instagram] post ${postId} falhou: ${msg}`);
      throw new Error(msg);
    }
  });
}

// Ao aprovar no /admin: publica se a matéria estiver marcada e ainda não saiu. Nunca derruba a aprovação.
export async function publicarSeMarcada(postId: number) {
  const r = await registro(postId).catch(() => null);
  if (!r?.ativo || r.estado === 'publicado') return;
  const c = await conta().catch(() => null);
  if (!c?.conectada) return;
  await publicar(postId).catch(() => undefined);
}

// Próximo Reel: o marcado há mais tempo, de matéria no ar, que ainda não saiu; quem já falhou vai para o fim da fila.
// O popcrash-news grava o vídeo e a linha.
// Só tenta os das últimas 36 h (vídeo de notícia velha não sai atrasado) e para na primeira falha: o erro fica na aba.
// Como a falha renova atualizado_em, a idade da matéria é o que encerra as tentativas.
export async function publicarReelDoDia(): Promise<{ postId: number; permalink: string | null } | null> {
  const [r] = await db`
    SELECT i.post_id FROM instagram_posts i JOIN posts p ON p.id = i.post_id
    WHERE i.ativo AND i.estado NOT IN ('publicado', 'publicando') AND p.status = 'published'
      AND i.fotos->0->>'url' LIKE 'https://img.popcrash.com.br/reels/%' AND i.fotos->0->>'url' NOT LIKE '%-sem-voz.mp4'
      AND i.atualizado_em > now() - interval '36 hours' AND p.created_at > now() - interval '4 days'
    ORDER BY (i.estado = 'erro'), i.atualizado_em LIMIT 1`;
  if (!r) return null;
  const postId = Number(r.post_id);
  return { postId, ...(await publicar(postId, { esperaMs: 150_000 })) }; // abaixo dos 3 min da reserva
}
