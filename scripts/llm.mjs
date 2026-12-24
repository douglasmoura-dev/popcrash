// Roteador de modelos (Free First). Toda chamada de IA do pipeline passa por aqui; nunca por visita do leitor.
// Provedores com API compatível com OpenAI: NVIDIA (grátis), OpenRouter (modelos :free) e DeepSeek (barato).
// Gemini fica fora da cadeia padrão (cobra; decisão do Douglas 13/12); só entra via LLM_CHAIN explícito.
// A ordem é sempre: grátis -> barato -> premium (premium só com LLM_PREMIUM=1 ou escalada explícita).
// Cai para o próximo modelo em 429 (com espera), 5xx, timeout, modelo fora de linha (404/410) e resposta inválida
// (o validador do chamador lança erro). Guarda telemetria por matéria (modelo, tokens, custo, latência, falhas)
// e cache por conteúdo (mesma entrada + mesma versão do prompt = mesma resposta, sem chamar a IA de novo).
//
// Variáveis (todas opcionais; provedor sem chave é pulado):
//   NVIDIA_API_KEY, OPENROUTER_API_KEY, DEEPSEEK_API_KEY (GEMINI_API_KEY só com LLM_CHAIN)
//   NVIDIA_MODEL       modelo NVIDIA preferido (vai para o topo da cadeia grátis)
//   LLM_CHAIN          JSON [{provider, model, tier, in, out}] substitui a cadeia padrão (in/out = US$ por 1M tokens)
//   LLM_PREMIUM=1      libera modelos premium da cadeia
//   LLM_MAX_USD        teto de custo estimado por matéria (padrão 0.02)
//   LLM_CACHE_DIR      pasta do cache (padrão tmpdir/popcrash-llm-cache); LLM_CACHE=0 desliga
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const PROVIDERS = {
  nvidia: { base: 'https://integrate.api.nvidia.com/v1', key: 'NVIDIA_API_KEY', json: false },
  openrouter: { base: 'https://openrouter.ai/api/v1', key: 'OPENROUTER_API_KEY', json: true },
  deepseek: { base: 'https://api.deepseek.com/v1', key: 'DEEPSEEK_API_KEY', json: true },
  gemini: { base: 'https://generativelanguage.googleapis.com/v1beta/openai', key: 'GEMINI_API_KEY', json: true },
  // 21/12: reserva grátis fora da NVIDIA (Workers AI, endpoint compatível com OpenAI). Mesmo CF_AI_TOKEN da geração
  // de imagem (PR 338); a conta é a do R2 quando não há CF_ACCOUNT_ID.
  cloudflare: {
    base: (env) => `https://api.cloudflare.com/client/v4/accounts/${cfConta(env)}/ai/v1`,
    key: 'CF_AI_TOKEN',
    json: false,
    pronto: (env) => /^[a-f0-9]{32}$/i.test(cfConta(env)) && /^[\w-]{30,80}$/.test(env.CF_AI_TOKEN || ''),
  },
};
function cfConta(env) {
  return env.CF_ACCOUNT_ID || env.R2_ACCOUNT_ID || '';
}

export const TIERS = ['free', 'cheap', 'premium'];

// Preços em US$ por 1M tokens: valores de referência; os do OpenRouter são lidos da API quando há chave
// (loadPrices). Ajustar por LLM_CHAIN quando o provedor mudar a tabela.
export const DEFAULT_CHAIN = [
  // 13/12: nemotron-3-super-120b, llama-4-maverick e qwen3-next respondem HTTP 410 (aposentados na NVIDIA).
  { provider: 'nvidia', model: 'nvidia/nemotron-3-ultra-550b-a55b', tier: 'free', in: 0, out: 0 },
  { provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b', tier: 'free', in: 0, out: 0 },
  { provider: 'cloudflare', model: '@cf/openai/gpt-oss-120b', tier: 'free', in: 0, out: 0 },
  { provider: 'openrouter', model: 'openrouter/free', tier: 'free', in: 0, out: 0 },
  { provider: 'deepseek', model: 'deepseek-chat', tier: 'cheap', in: 0.28, out: 0.42 },
  { provider: 'deepseek', model: 'deepseek-reasoner', tier: 'premium', in: 0.28, out: 0.42 },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (s) => createHash('sha256').update(s).digest('hex');

const nonNeg = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : 0);

export function chainFromEnv(env = process.env) {
  let chain = DEFAULT_CHAIN;
  if (env.LLM_CHAIN) {
    const parsed = JSON.parse(env.LLM_CHAIN);
    if (!Array.isArray(parsed)) throw new Error('LLM_CHAIN tem que ser uma lista');
    chain = parsed.filter((m) => PROVIDERS[m?.provider] && typeof m.model === 'string' && TIERS.includes(m.tier))
      .map((m) => ({ ...m, in: nonNeg(m.in), out: nonNeg(m.out) }));
  }
  if (env.NVIDIA_MODEL && !chain.some((m) => m.model === env.NVIDIA_MODEL)) {
    chain = [{ provider: 'nvidia', model: env.NVIDIA_MODEL, tier: 'free', in: 0, out: 0 }, ...chain];
  }
  // 24/12: o texto na Cloudflare (gpt-oss-120b) gastava ~1.000 neurons por matéria quando o lightning devolvia JSON
  // quebrado e esgotava a cota grátis diária (10 mil) que a visão (@cf llama-4-scout) usa para conferir capa; sem visão
  // nada publica. Texto na Cloudflare só com LLM_CF_TEXTO=1 (ou LLM_CHAIN explícito).
  const cfTexto = env.LLM_CF_TEXTO === '1' || Boolean(env.LLM_CHAIN);
  return chain.filter((m) => env[PROVIDERS[m.provider].key] && (PROVIDERS[m.provider].pronto?.(env) ?? true))
    .filter((m) => m.provider !== 'cloudflare' || cfTexto)
    .filter((m) => m.tier !== 'premium' || env.LLM_PREMIUM === '1');
}

// Custo estimado em US$.
export const costOf = (m, tin = 0, tout = 0) => ((m.in || 0) * tin + (m.out || 0) * tout) / 1e6;
// Estimativa grosseira de tokens (4 caracteres por token) para quando o provedor não devolve usage.
export const roughTokens = (s = '') => Math.ceil(String(s).length / 4);

// Telemetria de uma matéria (ou de uma rodada de backfill). Vai para o log e, se houver tabela, para o banco.
export function newRun(meta = {}) {
  const calls = [];
  const events = [];
  return {
    meta, calls, events,
    note(kind, data) { events.push({ kind, ...data }); },
    summary() {
      const ok = calls.filter((c) => c.ok);
      const sum = (k) => calls.reduce((a, c) => a + (c[k] || 0), 0);
      const last = ok.at(-1);
      return {
        ...meta,
        provider: last?.provider || null,
        model: last?.model || null,
        tier: last?.tier || null,
        calls: calls.length,
        failures: calls.filter((c) => !c.ok && !c.cached).length,
        cached: calls.filter((c) => c.cached).length,
        tokens_in: sum('tokens_in'),
        tokens_out: sum('tokens_out'),
        usd: Number(sum('usd').toFixed(6)),
        ms: sum('ms'),
        models: [...new Set(ok.map((c) => `${c.provider}:${c.model}`))],
        errors: calls.filter((c) => !c.ok && c.error).map((c) => `${c.model}: ${c.error}`).slice(0, 10),
        events,
      };
    },
  };
}

// Estado de saúde por modelo durante a execução: fora de linha (404/410) e espera por 429.
const health = new Map();
const isDown = (m, now = Date.now()) => {
  const h = health.get(m.model);
  return h && (h.dead || h.until > now);
};
export function resetHealth() { health.clear(); bad400.clear(); noKwargs.clear(); slow.clear(); }
// 20/12: nemotron-3-ultra respondia 400 em toda chamada e cada matéria gastava 2-8 chamadas nele.
// Modelo com 400 seguidos sai da execução; modelo que recusa chat_template_kwargs passa a ir sem ele.
const MAX_400 = 3;
const bad400 = new Map();
// 23/12: nemotron-3-ultra deu timeout/503 em quase toda chamada e cada uma custava 1-2 min; a rodada passou de 110 min
// e o agente de aprovação nunca rodou. 3 falhas lentas seguidas (timeout, 5xx, 429) deixam o modelo de fora por SLOW_PAUSE_MIN.
const MAX_SLOW = 3;
const SLOW_PAUSE_MS = 30 * 60_000;
const slow = new Map();
function isSlow(e) { return e?.name === 'TimeoutError' || e?.name === 'AbortError' || e?.status === 429 || e?.status >= 500; }
function countSlow(m, e) {
  if (!isSlow(e)) return;
  const n = (slow.get(m.model) || 0) + 1;
  slow.set(m.model, n);
  if (n < MAX_SLOW) return;
  slow.delete(m.model);
  health.set(m.model, { until: Date.now() + SLOW_PAUSE_MS });
  console.error(`  modelo ${m.model} fora por ${SLOW_PAUSE_MS / 60_000} min: ${n} falhas seguidas (${e.message})`);
}
const noKwargs = new Set();

function cacheDir(env = process.env) {
  return env.LLM_CACHE === '0' ? null : (env.LLM_CACHE_DIR || join(tmpdir(), 'popcrash-llm-cache'));
}
async function cacheGet(key, env) {
  const dir = cacheDir(env);
  if (!dir) return null;
  try {
    const hit = JSON.parse(await readFile(join(dir, `${key}.json`), 'utf8'));
    if (Date.now() - hit.at > 7 * 86400_000) return null;
    return hit;
  } catch { return null; }
}
async function cachePut(key, value, env) {
  const dir = cacheDir(env);
  if (!dir) return;
  await mkdir(dir, { recursive: true }).catch(() => {});
  await writeFile(join(dir, `${key}.json`), JSON.stringify({ at: Date.now(), ...value })).catch(() => {});
}

export class OutputError extends Error {}

// Erros vão para log/telemetria: sem nada que pareça chave ou token, e curtos.
// Chaves dos provedores nunca saem em log: o valor de cada env de chave (inclui CF_AI_TOKEN, sem prefixo fixo) vira ***.
const SEGREDOS = () => Object.values(PROVIDERS).map((p) => process.env[p.key]).filter((v) => v && v.length >= 8);
export const redact = (msg) => SEGREDOS().reduce((t, v) => t.split(v).join('***'), String(msg))
  .replace(/Bearer\s+\S+/gi, 'Bearer ***')
  .replace(/\b(sk|nvapi|AIza)[-_A-Za-z0-9]{8,}/g, '***')
  .slice(0, 160);

// preferTier: escalada por qualidade (ex.: a reescrita grátis copiou a fonte). Modelos desse nível ou acima vêm
// primeiro; se não houver nenhum (sem chave paga), segue com os outros em vez de falhar.
function orderChain(base, preferTier) {
  if (!preferTier) return base;
  const rank = (t) => TIERS.indexOf(t);
  const up = base.filter((m) => rank(m.tier) >= rank(preferTier));
  return [...up, ...base.filter((m) => rank(m.tier) < rank(preferTier))];
}

const cacheKey = (o) => (o.cache === false ? null
  : sha(JSON.stringify([o.task, o.version || 1, o.preferTier || '', o.messages, o.maxTokens])));

// Resposta do cache que o validador atual ainda aceita (validador mudou = ignora o cache).
async function fromCache(key, o, run, validate, env) {
  const hit = key && await cacheGet(key, env);
  if (!hit) return null;
  try {
    const value = validate(hit.text);
    run.calls.push({ task: o.task, provider: hit.provider, model: hit.model, tier: hit.tier, ok: true, cached: true, tokens_in: 0, tokens_out: 0, usd: 0, ms: 0 });
    return { value, text: hit.text, model: hit.model, provider: hit.provider, tier: hit.tier, cached: true };
  } catch { return null; }
}

// 404/410/401/403: modelo fora para esta execução; 429: espera pelo Retry-After (padrão 60 s).
function markHealth(m, res) {
  if ([401, 403, 404, 410].includes(res.status)) health.set(m.model, { dead: true });
  if (res.status !== 429) return;
  const retryAfter = Number(res.headers?.get?.('retry-after'));
  const ms = retryAfter > 0 ? Math.min(retryAfter * 1000, 120_000) : 60_000;
  health.set(m.model, { until: Date.now() + ms });
}

async function callModel(m, o, env, doFetch) {
  try {
    const data = await postModel(m, o, env, doFetch, !noKwargs.has(m.model));
    bad400.delete(m.model);
    slow.delete(m.model);
    return data;
  } catch (e) {
    countSlow(m, e);
    if (e.status !== 400) throw e;
    if (e.kwargs) {
      // Alguns modelos recusam o chat_template_kwargs (enable_thinking): tenta de novo sem ele.
      const data = await postModel(m, o, env, doFetch, false).catch((e2) => { throw count400(m, e2); });
      noKwargs.add(m.model);
      bad400.delete(m.model);
      return data;
    }
    throw count400(m, e);
  }
}

function count400(m, e) {
  if (e.status !== 400) return e;
  const n = (bad400.get(m.model) || 0) + 1;
  bad400.set(m.model, n);
  if (n >= MAX_400) {
    health.set(m.model, { dead: true });
    console.error(`  modelo ${m.model} fora desta execução: ${n} respostas 400 seguidas (${e.message})`);
  }
  return e;
}

async function postModel(m, o, env, doFetch, kwargs) {
  const p = PROVIDERS[m.provider];
  const body = { model: m.model, messages: o.messages, max_tokens: o.maxTokens || 2000, temperature: o.temperature ?? 0 };
  if (o.json && p.json) body.response_format = { type: 'json_object' };
  // Nemotron raciocina por padrão e gasta o max_tokens pensando (finish length, sem JSON). Redação não precisa disso.
  const useKwargs = kwargs && m.provider === 'nvidia' && /nemotron/i.test(m.model) && !o.think;
  if (useKwargs) body.chat_template_kwargs = { enable_thinking: false };
  const base = typeof p.base === 'function' ? p.base(env) : p.base;
  const res = await doFetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env[p.key]}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(o.timeoutMs || 60_000 + Math.max(0, (o.maxTokens || 2000) - 2000) * 30),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    markHealth(m, res);
    await res.body?.cancel?.().catch(() => {});
    throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, kwargs: Boolean(useKwargs) });
  }
  return res.json();
}

// Tokens e custo da chamada (estimados por tamanho quando o provedor não devolve usage).
function recordUsage(call, m, data, raw, promptChars) {
  call.tokens_in = data.usage?.prompt_tokens ?? Math.ceil(promptChars / 4);
  call.tokens_out = data.usage?.completion_tokens ?? roughTokens(raw);
  call.usd = costOf(m, call.tokens_in, call.tokens_out);
  call.finish = data.choices?.[0]?.finish_reason;
}

// Uma tentativa num modelo: chama, mede, valida. Lança erro para o laço tentar o próximo.
async function attempt(m, o, ctx) {
  const t0 = Date.now();
  const call = { task: o.task, provider: m.provider, model: m.model, tier: m.tier, ok: false, tokens_in: 0, tokens_out: 0, usd: 0, ms: 0 };
  ctx.run.calls.push(call);
  try {
    const data = await callModel(m, o, ctx.env, ctx.doFetch);
    const raw = (data.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
    recordUsage(call, m, data, raw, ctx.promptChars);
    let value;
    try {
      value = ctx.validate(raw);
    } catch (e) {
      throw new OutputError(`saída inválida: ${String(e.message).slice(0, 120)} (finish ${call.finish})`);
    }
    call.ok = true;
    return { value, text: raw, model: m.model, provider: m.provider, tier: m.tier, cached: false };
  } catch (e) {
    call.error = redact(e.message || e);
    throw e;
  } finally {
    call.ms = Date.now() - t0;
  }
}

/**
 * Chama a cadeia até um modelo devolver uma resposta que o validador aceita.
 * @param {object} o
 * @param {string} o.task           nome da tarefa (redacao, blocos, curta...) para telemetria e cache
 * @param {string} o.version        versão do prompt (muda a chave do cache quando o prompt muda)
 * @param {Array}  o.messages       mensagens no formato OpenAI
 * @param {number} [o.maxTokens]
 * @param {number} [o.temperature]
 * @param {boolean}[o.json]         pede JSON (response_format) quando o provedor aceita
 * @param {(text:string)=>any} [o.validate] converte/valida a resposta; erro = tenta o próximo modelo
 * @param {string} [o.preferTier]   tenta primeiro este nível ou acima (escalada por qualidade)
 * @param {object} [o.run]          telemetria (newRun)
 * @param {boolean}[o.cache]        padrão true
 */
export async function chat(o, deps = {}) {
  const env = deps.env || process.env;
  const ctx = {
    env, doFetch: deps.fetch || fetch, wait: deps.sleep || sleep, run: o.run || newRun(), validate: o.validate || ((t) => t),
    promptChars: o.messages.reduce((a, msg) => a + String(msg.content).length, 0), maxUsd: maxUsdFrom(env),
  };
  const key = cacheKey(o);
  const cached = await fromCache(key, o, ctx.run, ctx.validate, env);
  if (cached) return cached;
  const chain = orderChain(deps.chain || chainFromEnv(env), o.preferTier);
  if (!chain.length) throw new Error('nenhum modelo disponível (faltam chaves de API ou LLM_CHAIN vazio)');
  const out = await tryChain(chain, o, ctx);
  if (key) await cachePut(key, { text: out.text, provider: out.provider, model: out.model, tier: out.tier }, env);
  return out;
}

// Teto por matéria: número finito e não negativo; qualquer outra coisa vira o padrão (US$ 0,02).
export function maxUsdFrom(env) {
  const v = Number(env.LLM_MAX_USD);
  return env.LLM_MAX_USD !== undefined && Number.isFinite(v) && v >= 0 ? v : 0.02;
}

// Não estoura o teto da matéria: estima o pior caso antes de chamar um modelo pago.
function overBudget(m, o, ctx) {
  const worst = costOf(m, Math.ceil(ctx.promptChars / 4), o.maxTokens || 2000);
  if (worst === 0) return false;
  const spent = ctx.run.calls.reduce((a, c) => a + (c.usd || 0), 0);
  if (spent + worst <= ctx.maxUsd) return false;
  ctx.run.note('orcamento', { model: m.model, estimado: worst });
  return true;
}

// Quanto falta para o primeiro modelo em espera (429) voltar; null se nenhum está só esperando.
function cooldownLeft(chain, now = Date.now()) {
  const waits = chain.map((m) => health.get(m.model)).filter((h) => h && !h.dead && h.until > now).map((h) => h.until - now);
  return waits.length ? Math.min(...waits) : null;
}

async function tryChain(chain, o, ctx) {
  for (let round = 0; round < 2; round++) {
    let called = false;
    for (const m of chain) {
      if (isDown(m) || overBudget(m, o, ctx)) continue;
      called = true;
      try {
        return await attempt(m, o, ctx);
      } catch (e) {
        // Timeout ou erro de rede: folga curta antes do próximo provedor.
        if (!(e instanceof OutputError) && !/HTTP/.test(e.message)) await ctx.wait(500);
      }
    }
    // Todos em espera por 429 e nenhum chamado: espera o primeiro voltar (até 2 min) em vez de perder a matéria.
    const left = called ? null : cooldownLeft(chain);
    if (left == null) break;
    await ctx.wait(Math.min(left, 120_000) + 50);
  }
  const fails = ctx.run.calls.filter((c) => c.task === o.task && !c.ok).map((c) => `${c.model}: ${c.error}`);
  throw new Error(`todos os modelos falharam (${fails.slice(-4).join('; ') || 'nenhum modelo chamado'})`);
}

// Extrai o objeto JSON de uma resposta (modelos às vezes mandam texto antes/depois).
export function parseJsonObject(raw) {
  const json = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
  if (!json) throw new SyntaxError('resposta sem JSON');
  return JSON.parse(json);
}

// Preços do OpenRouter lidos da API (US$ por token -> por 1M). Sem chave ou sem rede, fica a tabela padrão.
export async function loadPrices(chain, deps = {}) {
  const env = deps.env || process.env;
  if (!env.OPENROUTER_API_KEY) return chain;
  try {
    const res = await (deps.fetch || fetch)('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return chain;
    const byId = new Map(((await res.json()).data || []).map((m) => [m.id, m.pricing]));
    return chain.map((m) => {
      const pr = m.provider === 'openrouter' && byId.get(m.model);
      return pr ? { ...m, in: Number(pr.prompt) * 1e6 || 0, out: Number(pr.completion) * 1e6 || 0 } : m;
    });
  } catch { return chain; }
}

// Linha de log estruturada (Coolify guarda o stdout); o painel lê do banco quando a tabela existe.
export const telemetryLine = (summary) => `[telemetria] ${JSON.stringify(summary)}`;
