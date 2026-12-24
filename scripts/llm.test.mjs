import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chat, chainFromEnv, newRun, resetHealth, costOf, parseJsonObject, maxUsdFrom, redact } from './llm.mjs';

const free = { provider: 'nvidia', model: 'free-a', tier: 'free', in: 0, out: 0 };
const free2 = { provider: 'openrouter', model: 'free-b', tier: 'free', in: 0, out: 0 };
const cheap = { provider: 'deepseek', model: 'cheap-a', tier: 'cheap', in: 0.3, out: 0.5 };
const env = { NVIDIA_API_KEY: 'x', OPENROUTER_API_KEY: 'x', DEEPSEEK_API_KEY: 'x', LLM_CACHE: '0' };

const reply = (content, status = 200, usage = { prompt_tokens: 100, completion_tokens: 50 }) => ({
  ok: status < 400, status, headers: new Map(), body: null,
  json: async () => ({ choices: [{ message: { content }, finish_reason: 'stop' }], usage }),
});
const scripted = (byModel) => async (url, init) => {
  const { model } = JSON.parse(init.body);
  const next = byModel[model].shift();
  return typeof next === 'number' ? reply('', next) : reply(next);
};
const msgs = [{ role: 'user', content: 'oi' }];

test('cai para o próximo modelo em 429 e marca espera', async () => {
  resetHealth();
  const run = newRun();
  const r = await chat({ task: 't', messages: msgs, run }, { env, chain: [free, free2], fetch: scripted({ 'free-a': [429], 'free-b': ['ok'] }), sleep: async () => {} });
  assert.equal(r.model, 'free-b');
  const s = run.summary();
  assert.equal(s.failures, 1);
  assert.equal(s.model, 'free-b');
  // Segunda chamada pula o modelo em espera.
  const r2 = await chat({ task: 't', messages: msgs, run }, { env, chain: [free, free2], fetch: scripted({ 'free-a': ['nunca'], 'free-b': ['ok2'] }) });
  assert.equal(r2.text, 'ok2');
});

test('resposta inválida (validador) tenta o próximo modelo', async () => {
  resetHealth();
  const r = await chat({ task: 't', messages: msgs, validate: (t) => parseJsonObject(t) },
    { env, chain: [free, cheap], fetch: scripted({ 'free-a': ['sem json'], 'cheap-a': ['{"a":1}'] }) });
  assert.deepEqual(r.value, { a: 1 });
  assert.equal(r.tier, 'cheap');
});

test('preferTier põe o nível pedido primeiro e cai para os outros', async () => {
  resetHealth();
  const r = await chat({ task: 't', messages: msgs, preferTier: 'cheap' },
    { env, chain: [free, cheap], fetch: scripted({ 'free-a': ['grátis'], 'cheap-a': ['barato'] }) });
  assert.equal(r.text, 'barato');
  const r2 = await chat({ task: 't', messages: msgs, preferTier: 'premium' },
    { env, chain: [free], fetch: scripted({ 'free-a': ['grátis'] }) });
  assert.equal(r2.text, 'grátis');
});

test('teto de custo pula modelo pago caro', async () => {
  resetHealth();
  const run = newRun();
  await assert.rejects(chat({ task: 't', messages: msgs, maxTokens: 100000, run },
    { env: { ...env, LLM_MAX_USD: '0.001' }, chain: [cheap], fetch: scripted({ 'cheap-a': ['x'] }) }));
  assert.equal(run.events[0].kind, 'orcamento');
});

test('modelo fora de linha (410) não é chamado de novo', async () => {
  resetHealth();
  let calls = 0;
  const f = async (url, init) => { if (JSON.parse(init.body).model === 'free-a') calls++; return JSON.parse(init.body).model === 'free-a' ? reply('', 410) : reply('ok'); };
  await chat({ task: 't', messages: msgs }, { env, chain: [free, free2], fetch: f });
  await chat({ task: 't', messages: msgs }, { env, chain: [free, free2], fetch: f });
  assert.equal(calls, 1);
});

test('cache por conteúdo evita segunda chamada e registra custo zero', async () => {
  resetHealth();
  const dir = await mkdtemp(join(tmpdir(), 'llm-cache-'));
  const e = { ...env, LLM_CACHE: '1', LLM_CACHE_DIR: dir };
  let calls = 0;
  const f = async () => { calls++; return reply('{"x":1}'); };
  await chat({ task: 't', version: 'v1', messages: msgs }, { env: e, chain: [free], fetch: f });
  const run = newRun();
  const r = await chat({ task: 't', version: 'v1', messages: msgs, run }, { env: e, chain: [free], fetch: f });
  assert.equal(calls, 1);
  assert.equal(r.cached, true);
  assert.equal(run.summary().cached, 1);
  // Versão nova do prompt invalida o cache.
  await chat({ task: 't', version: 'v2', messages: msgs }, { env: e, chain: [free], fetch: f });
  assert.equal(calls, 2);
});

test('chainFromEnv: sem chave o provedor sai; premium só com LLM_PREMIUM=1', () => {
  const c = chainFromEnv({ NVIDIA_API_KEY: 'x' });
  assert.ok(c.length > 0 && c.every((m) => m.provider === 'nvidia'));
  const all = chainFromEnv({ NVIDIA_API_KEY: 'x', OPENROUTER_API_KEY: 'x', DEEPSEEK_API_KEY: 'x', GEMINI_API_KEY: 'x' });
  assert.ok(!all.some((m) => m.tier === 'premium'));
  const tiers = all.map((m) => m.tier);
  assert.deepEqual(tiers, [...tiers].sort((a, b) => ['free', 'cheap', 'premium'].indexOf(a) - ['free', 'cheap', 'premium'].indexOf(b)));
  assert.ok(chainFromEnv({ DEEPSEEK_API_KEY: 'x', LLM_PREMIUM: '1' }).some((m) => m.tier === 'premium'));
  // Gemini cobra: fora da cadeia padrão mesmo com chave.
  assert.ok(!chainFromEnv({ GEMINI_API_KEY: 'x', NVIDIA_API_KEY: 'x', LLM_PREMIUM: '1' }).some((m) => m.provider === 'gemini'));
});

test('custo estimado por 1M tokens', () => {
  assert.equal(costOf(cheap, 1_000_000, 1_000_000), 0.8);
});

test('5xx e timeout caem para o próximo; erro de rede espera, saída inválida não', async () => {
  resetHealth();
  const waits = [];
  const f = async (url, init) => {
    const m = JSON.parse(init.body).model;
    if (m === 'free-a') return reply('', 503);
    if (m === 'free-b') throw new Error('The operation was aborted due to timeout');
    return reply('ok');
  };
  const r = await chat({ task: 't', messages: msgs }, { env, chain: [free, free2, cheap], fetch: f, sleep: async (ms) => waits.push(ms) });
  assert.equal(r.model, 'cheap-a');
  assert.deepEqual(waits, [500]);
  waits.length = 0;
  resetHealth();
  await chat({ task: 't', messages: msgs, validate: parseJsonObject },
    { env, chain: [free, cheap], fetch: scripted({ 'free-a': ['sem json'], 'cheap-a': ['{"a":1}'] }), sleep: async (ms) => waits.push(ms) });
  assert.deepEqual(waits, []);
});

test('Retry-After do 429 define a espera do modelo', async () => {
  resetHealth();
  const f = async (url, init) => (JSON.parse(init.body).model === 'free-a'
    ? { ok: false, status: 429, headers: new Map([['retry-after', '1']]), body: null }
    : reply('ok'));
  await chat({ task: 't', messages: msgs }, { env, chain: [free, free2], fetch: f });
  let calledA = false;
  const g = async (url, init) => { if (JSON.parse(init.body).model === 'free-a') calledA = true; return reply('ok'); };
  await chat({ task: 't', messages: msgs }, { env, chain: [free, free2], fetch: g });
  assert.equal(calledA, false);
  await new Promise((r) => setTimeout(r, 1100));
  await chat({ task: 't', messages: msgs }, { env, chain: [free, free2], fetch: g });
  assert.equal(calledA, true);
});

test('teto pula o modelo caro e usa o próximo grátis', async () => {
  resetHealth();
  const run = newRun();
  const r = await chat({ task: 't', messages: msgs, maxTokens: 100000, run },
    { env: { ...env, LLM_MAX_USD: '0.001' }, chain: [free, cheap, free2], fetch: scripted({ 'free-a': [429], 'cheap-a': ['caro'], 'free-b': ['ok'] }) });
  assert.equal(r.model, 'free-b');
  assert.equal(run.events.filter((e) => e.kind === 'orcamento').length, 1);
});

test('preferTier: nível preferido falha e cai para o grátis', async () => {
  resetHealth();
  const r = await chat({ task: 't', messages: msgs, preferTier: 'cheap', validate: parseJsonObject },
    { env, chain: [free, cheap], fetch: scripted({ 'cheap-a': ['inválido'], 'free-a': ['{"ok":true}'] }) });
  assert.equal(r.model, 'free-a');
});

test('saída inválida não vai para o cache', async () => {
  resetHealth();
  const dir = await mkdtemp(join(tmpdir(), 'llm-cache-'));
  const e = { ...env, LLM_CACHE: '1', LLM_CACHE_DIR: dir };
  await assert.rejects(chat({ task: 't', messages: msgs, validate: parseJsonObject }, { env: e, chain: [free], fetch: async () => reply('sem json') }));
  let calls = 0;
  await chat({ task: 't', messages: msgs, validate: parseJsonObject }, { env: e, chain: [free], fetch: async () => { calls++; return reply('{"a":1}'); } });
  assert.equal(calls, 1);
});

test('LLM_MAX_USD inválido usa o padrão; erros não vazam chave', () => {
  assert.equal(maxUsdFrom({ LLM_MAX_USD: 'abc' }), 0.02);
  assert.equal(maxUsdFrom({ LLM_MAX_USD: '-1' }), 0.02);
  assert.equal(maxUsdFrom({ LLM_MAX_USD: '0.5' }), 0.5);
  assert.ok(!redact('falhou Bearer nvapi-abcdefghijkl123 e sk-or-v1-abcdef123456').includes('abcdef'));
});

test('Nemotron vai sem raciocínio (senão gasta o max_tokens pensando); outros modelos não mudam', async () => {
  resetHealth();
  const bodies = [];
  const f = async (url, init) => { bodies.push(JSON.parse(init.body)); return reply('ok'); };
  const nemo = { provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b', tier: 'free', in: 0, out: 0 };
  await chat({ task: 't', messages: msgs }, { env, chain: [nemo], fetch: f });
  await chat({ task: 't', messages: msgs, think: true }, { env, chain: [nemo], fetch: f });
  await chat({ task: 't', messages: msgs }, { env, chain: [free2], fetch: f });
  assert.deepEqual(bodies[0].chat_template_kwargs, { enable_thinking: false });
  assert.equal(bodies[1].chat_template_kwargs, undefined);
  assert.equal(bodies[2].chat_template_kwargs, undefined);
});

test('todos os modelos em espera (429): espera o primeiro voltar em vez de perder a matéria', async () => {
  resetHealth();
  const f = scripted({ 'free-a': [429, 'voltou'] });
  await assert.rejects(chat({ task: 't', messages: msgs }, { env, chain: [free], fetch: f, sleep: async () => {} }));
  const waits = [];
  // O relógio não anda no teste: a espera "passa" limpando o estado de saúde.
  const r = await chat({ task: 't', messages: msgs }, { env, chain: [free], fetch: f, sleep: async (ms) => { waits.push(ms); resetHealth(); } });
  assert.equal(r.text, 'voltou');
  assert.ok(waits[0] > 50_000 && waits[0] <= 120_050);
});

test('modelo morto (410) não faz esperar', async () => {
  resetHealth();
  const f = scripted({ 'free-a': [410] });
  const waits = [];
  const deps = { env, chain: [free], fetch: f, sleep: async (ms) => { waits.push(ms); } };
  await assert.rejects(chat({ task: 't', messages: msgs }, deps));
  await assert.rejects(chat({ task: 't', messages: msgs }, deps), /nenhum modelo chamado/);
  assert.deepEqual(waits, []);
});

test('nemotron que recusa chat_template_kwargs (400) é chamado de novo sem ele', async () => {
  resetHealth();
  const nemo = { provider: 'nvidia', model: 'nvidia/nemotron-x', tier: 'free', in: 0, out: 0 };
  const bodies = [];
  const fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    bodies.push(body);
    return body.chat_template_kwargs ? { ...reply('', 400), text: async () => '{"error":"unknown field"}' } : reply('ok');
  };
  const r = await chat({ task: 't', messages: msgs }, { env, chain: [nemo], fetch });
  assert.equal(r.text, 'ok');
  assert.equal(bodies.length, 2);
  await chat({ task: 't', messages: msgs }, { env, chain: [nemo], fetch });
  assert.equal(bodies.length, 3, 'depois disso já vai sem o kwargs');
  assert.equal(bodies[2].chat_template_kwargs, undefined);
});

test('modelo com 400 seguidos sai da execução', async () => {
  resetHealth();
  let calls = 0;
  const fetch = async (url, init) => {
    const { model } = JSON.parse(init.body);
    if (model === 'free-a') { calls++; return reply('', 400); }
    return reply('ok');
  };
  for (let i = 0; i < 5; i++) await chat({ task: 't', messages: msgs }, { env, chain: [free, free2], fetch });
  assert.equal(calls, 3);
});

test('400 intercalado com sucesso não tira o modelo', async () => {
  resetHealth();
  const seq = [400, 400, 'ok', 400, 400, 'ok'];
  let calls = 0;
  const fetch = async (url, init) => {
    const { model } = JSON.parse(init.body);
    if (model !== 'free-a') return reply('b');
    calls++;
    const next = seq.shift();
    return typeof next === 'number' ? { ...reply('', next), text: async () => 'Bearer abc123segredo' } : reply(next);
  };
  const run = newRun();
  for (let i = 0; i < 6; i++) await chat({ task: 't', messages: msgs, run }, { env, chain: [free, free2], fetch });
  assert.equal(calls, 6);
  assert.ok(!JSON.stringify(run.calls).includes('abc123segredo'), 'corpo do erro não vai para a telemetria');
});

test('reserva Cloudflare: entra com token e conta válidos e chama o endpoint da conta', async () => {
  resetHealth();
  const conta = 'a'.repeat(32);
  const token = 'T'.repeat(40);
  assert.ok(!chainFromEnv({ NVIDIA_API_KEY: 'x', CF_AI_TOKEN: token, LLM_CF_TEXTO: '1' }).some((m) => m.provider === 'cloudflare'), 'sem conta não entra');
  assert.ok(!chainFromEnv({ NVIDIA_API_KEY: 'x', CF_AI_TOKEN: 'curto', R2_ACCOUNT_ID: conta, LLM_CF_TEXTO: '1' }).some((m) => m.provider === 'cloudflare'), 'token inválido não entra');
  assert.ok(!chainFromEnv({ NVIDIA_API_KEY: 'x', CF_AI_TOKEN: token, R2_ACCOUNT_ID: conta }).some((m) => m.provider === 'cloudflare'), 'sem LLM_CF_TEXTO a cota fica para a visão');
  const chain = chainFromEnv({ NVIDIA_API_KEY: 'x', CF_AI_TOKEN: token, R2_ACCOUNT_ID: conta, LLM_CF_TEXTO: '1' });
  const cf = chain.find((m) => m.provider === 'cloudflare');
  assert.ok(cf && cf.tier === 'free');
  assert.ok(chain.findIndex((m) => m.provider === 'cloudflare') > chain.findIndex((m) => m.provider === 'nvidia'), 'NVIDIA continua primeiro');
  let url = '';
  let auth = '';
  const f = async (u, init) => { url = u; auth = init.headers.Authorization; return reply('{"ok":true}'); };
  await chat({ task: 'cf', messages: [{ role: 'user', content: `oi ${Math.random()}` }] }, { env: { CF_AI_TOKEN: token, R2_ACCOUNT_ID: conta }, chain: [cf], fetch: f });
  assert.equal(url, `https://api.cloudflare.com/client/v4/accounts/${conta}/ai/v1/chat/completions`);
  assert.equal(auth, `Bearer ${token}`);
});

test('redact esconde o valor do CF_AI_TOKEN em mensagens de erro', () => {
  const antes = process.env.CF_AI_TOKEN;
  process.env.CF_AI_TOKEN = 'tokenSecreto_' + 'x'.repeat(30);
  try {
    assert.ok(!redact(`erro com ${process.env.CF_AI_TOKEN} no corpo`).includes('tokenSecreto_'));
  } finally {
    if (antes === undefined) delete process.env.CF_AI_TOKEN; else process.env.CF_AI_TOKEN = antes;
  }
});

test('3 timeouts seguidos deixam o modelo de fora por um tempo', async () => {
  resetHealth();
  const timeout = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  let callsA = 0;
  const doFetch = async (url, init) => {
    const { model } = JSON.parse(init.body);
    if (model === 'free-a') { callsA++; throw timeout(); }
    return reply('ok');
  };
  for (let i = 0; i < 4; i++) {
    const r = await chat({ task: 't' + i, messages: msgs }, { env, chain: [free, free2], fetch: doFetch, sleep: async () => {} });
    assert.equal(r.model, 'free-b');
  }
  assert.equal(callsA, 3);
});

test('timeout isolado entre acertos não tira o modelo', async () => {
  resetHealth();
  const seq = ['t', 'ok', 't', 'ok', 't', 'ok'];
  let callsA = 0;
  const doFetch = async (url, init) => {
    const { model } = JSON.parse(init.body);
    if (model !== 'free-a') return reply('ok-b');
    callsA++;
    const s = seq.shift();
    if (s === 't') throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    return reply('ok-a');
  };
  for (let i = 0; i < 6; i++) await chat({ task: 'x' + i, messages: msgs }, { env, chain: [free, free2], fetch: doFetch, sleep: async () => {} });
  assert.equal(callsA, 6);
});
