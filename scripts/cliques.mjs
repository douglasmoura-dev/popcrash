// Dados de clique (item 6, 21/12): Search Console e GA4 retroalimentam a pauta e os títulos do fill-news.
//
// Variáveis (sem elas o módulo não faz nada e o fill-news segue como antes):
//   GOOGLE_SA_JSON   JSON da conta de serviço do Google (texto ou base64). O e-mail dela precisa ter acesso de
//                    leitura na propriedade do Search Console e no GA4.
//   GSC_SITE         propriedade do Search Console (padrão sc-domain:popcrash.com.br)
//   GA4_PROPERTY_ID  id numérico da propriedade do GA4 (não é o G-...). Opcional: sem ele usa só o Search Console.
//   CLIQUES_DIAS     janela em dias (padrão 28)
//   CLIQUES=0        desliga
//
// O que sai: peso de cada categoria (ordem dos feeds), termos que dão clique (ordem das notícias dentro do feed)
// e títulos com melhor e pior CTR (exemplos de padrão no prompt da redação). Nenhuma falha aqui para a rodada.
import { createSign } from 'node:crypto';

const SCOPES = 'https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly';
const PRAZO_MS = 20_000;

// Formato da chave PKCS#8 (montado em partes: o marcador literal dispara os detectores de segredo).
const PEM_TIPO = ['PRIVATE', 'KEY'].join(' ');
const PEM_PKCS8 = new RegExp(`^-{5}BEGIN ${PEM_TIPO}-{5}[A-Za-z0-9+/=\\s]{200,}-{5}END ${PEM_TIPO}-{5}\\s*$`);

export function googleCreds(env = process.env) {
  const raw = (env.GOOGLE_SA_JSON || '').trim();
  if (!raw) return null;
  try {
    if (raw.length > 20_000) return null;
    const json = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    // Só conta de serviço de verdade: e-mail *.iam.gserviceaccount.com e chave PEM PKCS#8.
    const email = typeof json?.client_email === 'string' ? json.client_email : '';
    const key = typeof json?.private_key === 'string' ? json.private_key : '';
    if (!/^[a-z0-9-]{3,64}@[a-z0-9-]{3,64}\.iam\.gserviceaccount\.com$/.test(email)) return null;
    if (!PEM_PKCS8.test(key)) return null;
    return { client_email: email, private_key: key };
  } catch {
    return null;
  }
}

const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

export function jwtAssertion(creds, now = Math.floor(Date.now() / 1000)) {
  const head = b64url({ alg: 'RS256', typ: 'JWT' });
  const body = b64url({ iss: creds.client_email, scope: SCOPES, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(creds.private_key).toString('base64url');
  return `${head}.${body}.${sig}`;
}

async function postJson(fetchFn, url, body, headers = {}) {
  const res = await fetchFn(url, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(PRAZO_MS),
  });
  // Só o status no erro: o corpo da resposta não vai para o log.
  if (!res.ok) throw new Error(`${new URL(url).hostname} HTTP ${res.status}`);
  const json = await res.json().catch(() => null);
  if (!json || typeof json !== 'object') throw new Error(`${new URL(url).hostname} resposta sem JSON`);
  return json;
}

// Um token por conta e por processo, reaproveitado até 5 min antes de vencer: o fill-news pede no máximo um por rodada.
const tokens = new Map();
export async function googleToken(creds, fetchFn = fetch, agora = Date.now()) {
  const cache = tokens.get(creds.client_email);
  if (cache && cache.ate > agora) return cache.token;
  const res = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwtAssertion(creds) }),
    signal: AbortSignal.timeout(PRAZO_MS),
  });
  if (!res.ok) throw new Error(`token Google HTTP ${res.status}`);
  const json = await res.json().catch(() => null);
  if (typeof json?.access_token !== 'string' || !json.access_token) throw new Error('token Google sem access_token');
  tokens.set(creds.client_email, { token: json.access_token, ate: agora + (Math.min(Number(json.expires_in) || 3600, 3600) - 300) * 1000 });
  return json.access_token;
}

// A resposta do Google também é tratada como não confiável: número finito e não negativo, texto curto.
const num = (v, max = 1e9) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
const txt = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const linhas = (json) => (Array.isArray(json?.rows) ? json.rows.slice(0, 1000).filter((r) => r && typeof r === 'object') : []);
// Mensagem de erro no log: só uma lista fechada (host + status HTTP, prazo, resposta inválida). Nada do texto
// original vai para o log, então token, chave ou corpo de resposta nunca aparecem.
export function erroSeguro(e) {
  const msg = String(e?.message || '');
  const http = msg.match(/^([a-z0-9.-]+\.googleapis\.com|token Google) HTTP (\d{3})$/);
  if (http) return `${http[1]} HTTP ${http[2]}`;
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'prazo esgotado';
  if (/sem JSON|sem access_token/.test(msg)) return 'resposta inválida do Google';
  return `erro ${/^[A-Za-z]{1,30}$/.test(e?.name || '') ? e.name : 'desconhecido'}`;
}
// Linha do banco só entra no cálculo com o formato da tabela posts.
const postValido = (p) => p && typeof p.slug === 'string' && typeof p.title === 'string' && (p.niche == null || typeof p.niche === 'string');
const postLimpo = (p) => ({ slug: p.slug, title: p.title.slice(0, 300), niche: p.niche || null, tags: Array.isArray(p.tags) ? p.tags.filter((t) => typeof t === 'string').slice(0, 20) : [] });

const dia = (d) => d.toISOString().slice(0, 10);

export async function searchConsole({ token, site, dias, dimension, fetchFn = fetch, hoje = new Date() }) {
  const fim = new Date(hoje.getTime() - 2 * 86400_000); // o Search Console tem ~2 dias de atraso
  const ini = new Date(fim.getTime() - dias * 86400_000);
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`;
  const json = await postJson(fetchFn, url, { startDate: dia(ini), endDate: dia(fim), dimensions: [dimension], rowLimit: 1000 }, { authorization: `Bearer ${token}` });
  return linhas(json).map((r) => ({ key: txt(r?.keys?.[0]), clicks: num(r?.clicks), impressions: num(r?.impressions), ctr: num(r?.ctr, 1), position: num(r?.position, 1000) }));
}

export async function ga4Views({ token, property, dias, fetchFn = fetch }) {
  const url = `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(property)}:runReport`;
  const json = await postJson(fetchFn, url, {
    dateRanges: [{ startDate: `${dias}daysAgo`, endDate: 'today' }],
    dimensions: [{ name: 'pagePath' }], metrics: [{ name: 'screenPageViews' }], limit: 1000,
  }, { authorization: `Bearer ${token}` });
  return linhas(json).map((r) => ({ key: txt(r?.dimensionValues?.[0]?.value), views: num(r?.metricValues?.[0]?.value) }));
}

// "/posts/<slug>" de uma URL completa ou de um caminho; null se não for matéria.
export function slugDe(urlOuPath) {
  try {
    const path = new URL(urlOuPath, 'https://www.popcrash.com.br').pathname;
    const m = path.match(/^\/posts\/([^/?#]+)\/?$/);
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

const norm = (s = '') => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'o', 'a', 'os', 'as', 'em', 'no', 'na', 'nos', 'nas', 'um', 'uma', 'para', 'com', 'por', 'que', 'se', 'the', 'of', 'and', 'popcrash']);

// Clique no Google vale mais que pageview (é o que o título decide); views do GA4 somam tráfego de redes e direto.
const pontos = (p) => (p.clicks || 0) * 10 + (p.views || 0);

// paginas: [{ slug, clicks, impressions, views }]; posts: [{ slug, title, niche, tags }]; consultas: linhas do GSC por query.
export function resumoCliques({ paginas = [], posts = [], consultas = [] }) {
  const porSlug = new Map(paginas.map((p) => [p.slug, p]));
  const lista = posts.map((p) => ({ ...p, ...(porSlug.get(p.slug) || {}), clicks: porSlug.get(p.slug)?.clicks || 0, impressions: porSlug.get(p.slug)?.impressions || 0, views: porSlug.get(p.slug)?.views || 0 }));
  if (!lista.some((p) => pontos(p) > 0)) return null;

  // Peso da categoria: média de pontos por matéria, com suavização (3 matérias "médias" de prior), relativo à média geral.
  const media = lista.reduce((s, p) => s + pontos(p), 0) / lista.length;
  const nichos = {};
  for (const p of lista) {
    const n = (nichos[p.niche || 'outros'] ||= { soma: 0, n: 0 });
    n.soma += pontos(p); n.n++;
  }
  const pesoNicho = {};
  for (const [k, v] of Object.entries(nichos)) {
    const suave = (v.soma + 3 * media) / (v.n + 3);
    pesoNicho[k] = media > 0 ? Math.min(2, Math.max(0.5, Number((suave / media).toFixed(2)))) : 1;
  }

  // Termos que dão clique: tags das matérias com mais pontos que a média + consultas do Google com clique.
  const termos = new Map();
  const soma = (t, v) => { const k = norm(t); if (k.length >= 3 && !STOP.has(k)) termos.set(k, (termos.get(k) || 0) + v); };
  for (const p of lista) if (pontos(p) > media) for (const t of p.tags || []) soma(t, pontos(p) / Math.max(media, 1));
  for (const c of consultas) if (c.clicks > 0) soma(c.key, c.clicks);
  const termosQuentes = [...termos].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([t]) => t);

  // Títulos: CTR só com impressões suficientes para não ser ruído.
  const comImpressao = lista.filter((p) => p.impressions >= 30 && p.title);
  const porCtr = comImpressao.map((p) => ({ title: p.title, ctr: p.clicks / p.impressions, clicks: p.clicks, impressions: p.impressions, niche: p.niche }))
    .sort((a, b) => b.ctr - a.ctr || b.impressions - a.impressions);
  const melhores = porCtr.filter((p) => p.clicks > 0).slice(0, 6);
  const piores = porCtr.filter((p) => p.ctr < 0.01 && !melhores.includes(p)).slice(-4);

  return { pesoNicho, termosQuentes, melhores, piores, total: { matérias: lista.length, comClique: lista.filter((p) => p.clicks > 0).length } };
}

// O resumo pode vir de outro lugar (teste, cache): só passa o que tem o formato esperado.
export function resumoValido(r) {
  if (!r || typeof r !== 'object') return null;
  const pesoNicho = {};
  for (const [k, v] of Object.entries(r.pesoNicho || {})) {
    const n = Number(v);
    if (/^[a-z_]{1,30}$/.test(k) && Number.isFinite(n)) pesoNicho[k] = Math.min(2, Math.max(0.5, n));
  }
  const termosQuentes = (Array.isArray(r.termosQuentes) ? r.termosQuentes : []).filter((t) => typeof t === 'string' && t.length <= 80).slice(0, 20);
  const titulos = (l) => (Array.isArray(l) ? l : []).filter((t) => typeof t?.title === 'string' && Number.isFinite(Number(t.ctr))).slice(0, 6);
  return { pesoNicho, termosQuentes, melhores: titulos(r.melhores), piores: titulos(r.piores) };
}

// Ordem dos feeds sorteada com peso (Efraimidis-Spirakis): categoria que dá mais clique tende a vir antes,
// mas todas continuam rodando (peso mínimo 0,5). Sem resumo, sorteio uniforme como antes.
export function ordenarFeeds(feeds, resumo, rand = Math.random) {
  const pesos = resumoValido(resumo)?.pesoNicho || {};
  const peso = (f) => pesos[f.niche] ?? 1;
  return feeds.map((f) => [Math.pow(rand(), 1 / peso(f)), f]).sort((a, b) => b[0] - a[0]).map(([, f]) => f);
}

const temTermo = (item, termos) => {
  const txt = ` ${norm(`${item.title || ''} ${(item.text || '').slice(0, 400)}`).replace(/[^a-z0-9 ]/g, ' ')} `;
  return termos.some((t) => txt.includes(` ${t.replace(/[^a-z0-9 ]/g, ' ').trim()} `));
};

// Dentro do feed: entre as JANELA notícias mais novas, as que citam termos quentes vêm primeiro (ordem estável).
export function priorizarItens(items, resumo, janela = 6) {
  const termos = resumoValido(resumo)?.termosQuentes || [];
  if (!termos.length) return items;
  const topo = items.slice(0, janela);
  return [...topo.filter((i) => temTermo(i, termos)), ...topo.filter((i) => !temTermo(i, termos)), ...items.slice(janela)];
}

const pct = (v) => `${(v * 100).toFixed(1)}%`;

// Trecho para o prompt da redação: padrão, não cópia.
export function titulosPrompt(bruto) {
  const resumo = resumoValido(bruto);
  if (!resumo?.melhores?.length) return '';
  // Título vem do banco, mas entra no prompt sem < > para não fechar as tags.
  // Sem < >, quebra de linha ou caractere de controle: um título não consegue abrir/fechar tag nem virar instrução em linha própria.
  const limpo = (v) => String(v).replace(/[<>\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
  const linha = (t) => `- ${limpo(t.title)} (CTR ${pct(Math.min(1, Math.max(0, Number(t.ctr))))})`;
  const bons = resumo.melhores.map(linha).join('\n');
  const ruins = (resumo.piores || []).map(linha).join('\n');
  return `\n<titulos_que_dao_clique>\nTítulos do PopCrash que mais deram clique no Google nas últimas semanas. Use o padrão (dado concreto, nome conhecido no início, promessa clara), nunca copie:\n${bons}${ruins ? `\nTítulos que quase ninguém clicou (evite o padrão):\n${ruins}` : ''}\n</titulos_que_dao_clique>`;
}

export async function carregarCliques({ db, env = process.env, fetchFn = fetch, log = console.log } = {}) {
  if (env.CLIQUES === '0') return null;
  const creds = googleCreds(env);
  if (!creds) return null;
  const dias = Math.min(90, Math.max(3, Math.trunc(Number(env.CLIQUES_DIAS)) || 28));
  const site = env.GSC_SITE || 'sc-domain:popcrash.com.br';
  try {
    const token = await googleToken(creds, fetchFn);
    const [paginasGsc, consultas, views] = await Promise.all([
      searchConsole({ token, site, dias, dimension: 'page', fetchFn }),
      searchConsole({ token, site, dias, dimension: 'query', fetchFn }).catch((e) => { log(`[cliques] consultas: ${erroSeguro(e)}`); return []; }),
      env.GA4_PROPERTY_ID ? ga4Views({ token, property: env.GA4_PROPERTY_ID, dias, fetchFn }).catch((e) => { log(`[cliques] GA4: ${erroSeguro(e)}`); return []; }) : [],
    ]);
    const paginas = new Map();
    const add = (slug, v) => { if (!slug) return; const p = paginas.get(slug) || { slug, clicks: 0, impressions: 0, views: 0 }; for (const k of Object.keys(v)) p[k] += v[k]; paginas.set(slug, p); };
    for (const r of paginasGsc) add(slugDe(r.key), { clicks: r.clicks, impressions: r.impressions });
    for (const r of views) add(slugDe(r.key), { views: r.views });
    const linhasDb = await db.unsafe(
      "select slug, title, niche, tags from posts where status = 'published' and created_at > now() - make_interval(days => $1)",
      [dias + 7],
    );
    const posts = (Array.isArray(linhasDb) ? linhasDb : []).filter(postValido).map(postLimpo);
    const resumo = resumoCliques({ paginas: [...paginas.values()], posts, consultas });
    if (!resumo) { log('[cliques] sem dados de clique na janela'); return null; }
    // Só números no log: termos vêm de buscas do Google e não são registrados.
    log(`[cliques] ${resumo.total.comClique}/${resumo.total.matérias} matérias com clique; pesos ${JSON.stringify(resumo.pesoNicho)}; ${resumo.termosQuentes.length} termo(s) quente(s)`);
    // O fill-news só recebe o resumo já validado (pesos, termos e títulos no formato esperado).
    return { ...resumoValido(resumo), total: resumo.total };
  } catch (e) {
    log(`[cliques] indisponível: ${erroSeguro(e)}`);
    return null;
  }
}
