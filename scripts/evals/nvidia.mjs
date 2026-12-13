// Cliente mínimo da NVIDIA para os evals (mesma API do fill-news). Precisa de NVIDIA_API_KEY.
import { fetchWithRetry } from '../retry.mjs';
import { initVision } from '../cover-check.mjs';
import { safeFetchUrl } from './safe-fetch.mjs';

const URL_CHAT = 'https://integrate.api.nvidia.com/v1/chat/completions';
const headers = () => ({ Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`, 'Content-Type': 'application/json' });
let model;

export async function setup() {
  if (!process.env.NVIDIA_API_KEY) throw new Error('falta NVIDIA_API_KEY');
  const res = await fetch('https://integrate.api.nvidia.com/v1/models', { headers: headers(), signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`NVIDIA /v1/models ${res.status}`);
  const ids = new Set(((await res.json()).data || []).map((m) => m.id));
  await initVision(ids, safeFetchUrl);
  model = [process.env.NVIDIA_MODEL, 'nvidia/nemotron-3-super-120b-a12b', 'nvidia/nemotron-3-ultra-550b-a55b']
    .find((m) => m && ids.has(m)) || [...ids].find((m) => /instruct/i.test(m));
  if (!model) throw new Error('nenhum modelo de chat disponível');
  console.log(`Modelo de texto: ${model}`);
  return model;
}

export async function ask(prompt) {
  const res = await fetchWithRetry(() => fetch(URL_CHAT, {
    method: 'POST', headers: headers(), signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({ model, temperature: 0, max_tokens: 2000, messages: [{ role: 'system', content: '/no_think' }, { role: 'user', content: prompt }] }),
  }));
  if (!res.ok) throw new Error(`NVIDIA ${res.status}`);
  return ((await res.json()).choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
}
