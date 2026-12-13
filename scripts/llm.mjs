// Roteador de modelos (Free First). Toda chamada de IA do pipeline passa por aqui; nunca por visita do leitor.
// Provedores com API compatível com OpenAI: NVIDIA (grátis), OpenRouter (modelos :free e pagos), DeepSeek e Gemini (baratos).
// A ordem é sempre: grátis -> barato -> premium (premium só com LLM_PREMIUM=1 ou escalada explícita).
// Cai para o próximo modelo em 429 (com espera), 5xx, timeout, modelo fora de linha (404/410) e resposta inválida
// (o validador do chamador lança erro). Guarda telemetria por matéria (modelo, tokens, custo, latência, falhas)
// e cache por conteúdo (mesma entrada + mesma versão do prompt = mesma resposta, sem chamar a IA de novo).
//
// Variáveis (todas opcionais; provedor sem chave é pulado):
//   NVIDIA_API_KEY, OPENROUTER_API_KEY, DEEPSEEK_API_KEY, GEMINI_API_KEY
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
};

export const TIERS = ['free', 'cheap', 'premium'];

// Preços em US$ por 1M tokens: valores de referência; os do OpenRouter são lidos da API quando há chave
// (loadPrices). Ajustar por LLM_CHAIN quando o provedor mudar a tabela.
export const DEFAULT_CHAIN = [
  { provider: 'nvidia', model: 'nvidia/nemotron-3-super-120b-a12b', tier: 'free', in: 0, out: 0 },
  { provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b', tier: 'free', in: 0, out: 0 },
  { provider: 'nvidia', model: 'meta/llama-4-maverick-17b-128e-instruct', tier: 'free', in: 0, out: 0 },
  { provider: 'nvidia', model: 'qwen/qwen3-next-80b-a3b-instruct', tier: 'free', in: 0, out: 0 },
  { provider: 'openrouter', model: 'openrouter/free', tier: 'free', in: 0, out: 0 },
  { provider: 'deepseek', model: 'deepseek-chat', tier: 'cheap', in: 0.28, out: 0.42 },
  { provider: 'gemini', model: 'gemini-2.5-flash-lite', tier: 'cheap', in: 0.1, out: 0.4 },
  { provider: 'openrouter', model: 'google/gemini-2.5-flash', tier: 'premium', in: 0.3, out: 2.5 },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (s) => createHash('sha256').update(s).digest('hex');

export function chainFromEnv(env = process.env) {
  let chain = DEFAULT_CHAIN;
  if (env.LLM_CHAIN) {
    const parsed = JSON.parse(env.LLM_CHAIN);
    if (!Array.isArray(parsed)) throw new Error('LLM_CHAIN tem que ser uma lista');
    chain = parsed.filter((m) => PROVIDERS[m?.provider] && typeof m.model === 'string' && TIERS.includes(m.tier))
      .map((m) => ({ in: 0, out: 0, ...m }));
  }
  if (env.NVIDIA_MODEL && !chain.some((m) => m.model === env.NVIDIA_MODEL)) {
    chain = [{ provider: 'nvidia', model: env.NVIDIA_MODEL, tier: 'free', in: 0, out: 0 }, ...chain];
  }
  return chain.filter((m) => env[PROVIDERS[m.provider].key])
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
export function resetHealth() { health.clear(); }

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
  const doFetch = deps.fetch || fetch;
  const wait = deps.sleep || sleep;
  // preferTier: escalada por qualidade (ex.: a reescrita grátis copiou a fonte). Modelos desse nível ou acima vêm
  // primeiro; se não houver nenhum (sem chave paga), segue com os outros em vez de falhar.
  const base = deps.chain || chainFromEnv(env);
  const rank = (m) => TIERS.indexOf(m.tier);
  const chain = o.preferTier
    ? [...base.filter((m) => rank(m) >= rank({ tier: o.preferTier })), ...base.filter((m) => rank(m) < rank({ tier: o.preferTier }))]
    : base;
  const run = o.run || newRun();
  const validate = o.validate || ((t) => t);
  const maxUsd = Number(env.LLM_MAX_USD || 0.02);
  const key = o.cache === false ? null : sha(JSON.stringify([o.task, o.version || 1, o.preferTier || '', o.messages, o.maxTokens]));

  if (key) {
    const hit = await cacheGet(key, env);
    if (hit) {
      try {
        const value = validate(hit.text);
        run.calls.push({ task: o.task, provider: hit.provider, model: hit.model, tier: hit.tier, ok: true, cached: true, tokens_in: 0, tokens_out: 0, usd: 0, ms: 0 });
        return { value, text: hit.text, model: hit.model, provider: hit.provider, tier: hit.tier, cached: true };
      } catch { /* cache de versão antiga do validador: ignora */ }
    }
  }

  if (!chain.length) throw new Error('nenhum modelo disponível (faltam chaves de API ou LLM_CHAIN vazio)');
  const spent = () => run.calls.reduce((a, c) => a + (c.usd || 0), 0);
  const promptChars = o.messages.reduce((a, m) => a + String(m.content).length, 0);
  let lastErr;
  for (const m of chain) {
    if (isDown(m)) continue;
    // Não estoura o teto da matéria: estima o pior caso antes de chamar um modelo pago.
    const worst = costOf(m, Math.ceil(promptChars / 4), o.maxTokens || 2000);
    if (worst > 0 && spent() + worst > maxUsd) {
      run.note('orcamento', { model: m.model, estimado: worst });
      continue;
    }
    const p = PROVIDERS[m.provider];
    const t0 = Date.now();
    const call = { task: o.task, provider: m.provider, model: m.model, tier: m.tier, ok: false, tokens_in: 0, tokens_out: 0, usd: 0, ms: 0 };
    run.calls.push(call);
    try {
      const body = { model: m.model, messages: o.messages, max_tokens: o.maxTokens || 2000, temperature: o.temperature ?? 0 };
      if (o.json && p.json) body.response_format = { type: 'json_object' };
      const res = await doFetch(`${p.base}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env[p.key]}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(o.timeoutMs || 60_000 + Math.max(0, (o.maxTokens || 2000) - 2000) * 30),
        body: JSON.stringify(body),
      });
      call.ms = Date.now() - t0;
      if (!res.ok) {
        const retryAfter = Number(res.headers?.get?.('retry-after'));
        if (res.status === 404 || res.status === 410) health.set(m.model, { dead: true });
        if (res.status === 429) {
          const ms = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 120_000) : 60_000;
          health.set(m.model, { until: Date.now() + ms });
        }
        if (res.status === 401 || res.status === 403) health.set(m.model, { dead: true });
        await res.body?.cancel?.().catch(() => {});
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      const raw = (data.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
      call.tokens_in = data.usage?.prompt_tokens ?? Math.ceil(promptChars / 4);
      call.tokens_out = data.usage?.completion_tokens ?? roughTokens(raw);
      call.usd = costOf(m, call.tokens_in, call.tokens_out);
      call.finish = data.choices?.[0]?.finish_reason;
      let value;
      try {
        value = validate(raw);
      } catch (e) {
        throw new OutputError(`saída inválida: ${String(e.message).slice(0, 120)} (finish ${call.finish})`);
      }
      call.ok = true;
      if (key) await cachePut(key, { text: raw, provider: m.provider, model: m.model, tier: m.tier }, env);
      return { value, text: raw, model: m.model, provider: m.provider, tier: m.tier, cached: false };
    } catch (e) {
      call.ms ||= Date.now() - t0;
      call.error = String(e.message || e).slice(0, 160);
      lastErr = e;
      // Timeout ou erro de rede: dá uma folga curta antes do próximo provedor.
      if (!(e instanceof OutputError) && !/HTTP/.test(call.error)) await wait(500);
    }
  }
  const err = new Error(`todos os modelos falharam (${run.calls.filter((c) => c.task === o.task && !c.ok).map((c) => `${c.model}: ${c.error}`).slice(-4).join('; ')})`);
  err.cause = lastErr;
  throw err;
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
