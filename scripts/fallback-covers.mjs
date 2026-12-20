// Banco de artes de reserva por categoria, guardado no bucket R2 do PopCrash.
// Quando o Commons não acha foto, a matéria usa uma dessas artes. O próprio serviço gera as que faltam
// (uma vez, com FLUX na NVIDIA) e sobe no R2; depois só reaproveita.
//
// Variáveis: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY (sem elas, não há reserva),
// R2_BUCKET (padrão popcrash), IMG_PUBLIC_URL (padrão https://img.popcrash.com.br),
// FALLBACK_PER_NICHE (padrão 6), NVIDIA_API_KEY, NVIDIA_IMAGE_MODEL; CF_AI_TOKEN (Workers AI, reserva grátis).
import { AwsClient } from 'aws4fetch';

const BUCKET = process.env.R2_BUCKET || 'popcrash';
const PUBLIC_URL = (process.env.IMG_PUBLIC_URL || 'https://img.popcrash.com.br').replace(/\/$/, '');
const PER_NICHE = Math.min(20, Math.max(1, Number(process.env.FALLBACK_PER_NICHE || 6)));
// Modelos de imagem saem de linha (HTTP 404/410): tenta na ordem e fica com o primeiro que responder.
const IMAGE_MODELS = [
  process.env.NVIDIA_IMAGE_MODEL,
  // 14/12: os três antigos dão 410 no backoffice; FLUX.2 Klein está no catálogo atual da NVIDIA.
  'black-forest-labs/flux.2-klein-4b',
  'black-forest-labs/flux-3-image-klein',
  'black-forest-labs/flux.1-dev',
  'black-forest-labs/flux.1-schnell',
].filter(Boolean);
// Cada modelo aceita um corpo diferente (o Klein recusa campos extras, como seed).
const BODIES = {
  'black-forest-labs/flux.2-klein-4b': (prompt) => ({ prompt, width: 1344, height: 768, steps: 4 }),
  'black-forest-labs/flux-3-image-klein': (prompt) => ({ prompt, width: 1344, height: 768, steps: 20 }),
  'black-forest-labs/flux.1-dev': (prompt) => ({ prompt, width: 1344, height: 768, steps: 30, seed: 0 }),
};
const bodyFor = (model, prompt) => (BODIES[model] || ((p) => ({ prompt: p, width: 1344, height: 768, steps: 4, seed: 0 })))(prompt);

const STYLE =
  'flat editorial illustration, bold shapes, orange (#FF6A00) and amber (#FFB000) accents on a near-black background, ' +
  'dynamic composition, no text, no letters, no logos, no brand marks, no real people, no faces';
// Um tema por arte, para o lote não sair repetido.
const THEMES = {
  games: ['game controller', 'arcade cabinet', 'handheld console', 'pixel art adventure scene', 'esports arena lights',
    'fantasy sword and shield', 'retro cartridge', 'racing game cockpit', 'virtual reality headset', 'boss battle silhouette'],
  cultura_pop: ['movie clapperboard and film reel', 'cinema seats and popcorn', 'comic book panels explosion',
    'streaming screen with play button', 'concert stage lights', 'superhero cape silhouette', 'anime style cityscape',
    'vinyl record and headphones', 'red carpet and spotlights', 'TV series binge on a couch'],
  animes: ['anime style cityscape at night', 'manga pages and ink brushes', 'japanese street with neon signs', 'cherry blossoms and train station',
    'mecha robot silhouette', 'shonen battle energy burst', 'tokyo skyline at sunset', 'anime convention crowd lights',
    'katana and lanterns', 'magical girl sparkles'],
  tech_ai: ['abstract neural network', 'microchip circuit board', 'smartphone with glowing interface', 'robot hand',
    'data center servers', 'satellite orbiting earth', 'laptop with code windows', 'smart home devices',
    'futuristic city with drones', 'cloud computing network'],
};

const enabled = () =>
  Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY);

let client;
const r2 = () =>
  (client ??= new AwsClient({
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    service: 's3',
    region: 'auto',
  }));
const objectUrl = (key) => `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${BUCKET}/${key}`;
const keyFor = (niche, n) => `fallback/${niche}-${n}`;

async function exists(key) {
  const res = await r2().fetch(objectUrl(key), { method: 'HEAD' });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`R2 HEAD ${res.status}`);
  return true;
}

async function callModel(model, prompt) {
  return fetch(`https://ai.api.nvidia.com/v1/genai/${model}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(bodyFor(model, prompt)),
    signal: AbortSignal.timeout(120_000),
  });
}

// Reserva grátis fora da NVIDIA: Workers AI da Cloudflare (FLUX.1 schnell, 1024x1024), mesmo token do /admin.
const cfAccount = () => process.env.CF_ACCOUNT_ID || process.env.R2_ACCOUNT_ID || '';
// Token da API da Cloudflare: 40 caracteres de letras, números, _ e -; conta: 32 hex. Fora disso, não chama.
const cfToken = () => (/^[\w-]{30,80}$/.test(process.env.CF_AI_TOKEN || '') ? process.env.CF_AI_TOKEN : '');
export const cloudflareReady = () => Boolean(cfToken() && /^[a-f0-9]{32}$/i.test(cfAccount()));

export async function cloudflareImage(prompt, doFetch = fetch) {
  if (!cloudflareReady()) throw new Error('Cloudflare não configurada (CF_AI_TOKEN ou conta inválidos)');
  const res = await doFetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccount()}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: prompt.slice(0, 2000), steps: 8 }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    await res.body?.cancel?.().catch(() => {});
    throw new Error(`Cloudflare imagem ${res.status}`);
  }
  const b64 = String((await res.json())?.result?.image || '');
  if (!b64) throw new Error('Cloudflare imagem sem conteúdo');
  return { body: Buffer.from(b64, 'base64'), type: b64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg' };
}

async function generate(prompt) {
  try {
    return await generateNvidia(prompt);
  } catch (e) {
    if (!cloudflareReady()) throw e;
    console.error(`[capas] NVIDIA falhou (${e.message}); usando a Cloudflare`);
    return cloudflareImage(prompt);
  }
}

async function generateNvidia(prompt) {
  if (!process.env.NVIDIA_API_KEY) throw new Error('sem NVIDIA_API_KEY');
  let res;
  while (IMAGE_MODELS.length > 0) {
    res = await callModel(IMAGE_MODELS[0], prompt);
    if (![404, 410, 422].includes(res.status)) break; // 422: corpo que o modelo não aceita, tenta o próximo
    console.error(`[capas] modelo ${IMAGE_MODELS[0]} indisponível (${res.status}), tentando o próximo`);
    IMAGE_MODELS.shift();
  }
  if (!res || IMAGE_MODELS.length === 0) throw new Error('nenhum modelo de imagem disponível na NVIDIA');
  if (!res.ok) throw new Error(`NVIDIA imagem ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const art = (await res.json()).artifacts?.[0];
  if (!art?.base64 || (art.finishReason && art.finishReason !== 'SUCCESS')) throw new Error(`NVIDIA imagem sem conteúdo (${art?.finishReason})`);
  return {
    body: Buffer.from(art.base64, 'base64'),
    type: art.base64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg',
  };
}

async function upload(key, { body, type }) {
  const res = await r2().fetch(objectUrl(key), {
    method: 'PUT',
    body,
    headers: { 'Content-Type': type },
  });
  if (!res.ok) throw new Error(`R2 PUT ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

// Sobe uma imagem pronta (ex.: capa dupla) e devolve a URL pública; só quando o domínio público serve o bucket.
// Upload direto (sem depender do lote de artes carregado): usado pelo banco de imagens no posts-admin.
export async function uploadStored(key, file) {
  if (!enabled()) return null;
  await upload(key, file);
  return `${PUBLIC_URL}/${key}`;
}

export async function uploadPublic(key, file) {
  if (!enabled() || available.size === 0) return null;
  await upload(key, file);
  return `${PUBLIC_URL}/${key}`;
}

// Artes disponíveis por categoria, preenchida por ensureLibrary().
const available = new Map();

// Garante o lote de cada categoria no R2: confere o que já existe e gera só o que falta.
export async function ensureLibrary() {
  if (!enabled()) {
    console.log('[capas] R2 não configurado: sem artes de reserva');
    return;
  }
  for (const [niche, themes] of Object.entries(THEMES)) {
    const keys = [];
    for (let n = 1; n <= PER_NICHE; n++) {
      const key = keyFor(niche, n);
      try {
        if (!(await exists(key))) {
          await upload(key, await generate(`${themes[(n - 1) % themes.length]}, ${STYLE}`));
          console.log(`[capas] gerada ${key}`);
        }
        keys.push(key);
      } catch (e) {
        console.error(`[capas] ${key}: ${e.message}`);
      }
    }
    available.set(niche, keys);
  }
  // Só usa as artes se o domínio público do bucket já serve as imagens; senão a capa sairia quebrada no site.
  const sample = [...available.values()].flat()[0];
  if (!sample) return;
  try {
    const res = await fetch(`${PUBLIC_URL}/${sample}`, { method: 'HEAD', signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (e) {
    console.error(`[capas] ${PUBLIC_URL} ainda não serve as artes (${e.message}): reserva do R2 desligada nesta rodada`);
    available.clear();
  }
}

// true quando as artes do R2 estão servindo no domínio público (conferido em ensureLibrary).
export const fallbackLive = () => available.size > 0;
export const FALLBACK_PREFIX = `${PUBLIC_URL}/fallback/`;

// Arte de reserva para a categoria (sorteada), ou null se não houver.
export function pickFallback(niche) {
  // Filmes usa as artes de Cultura Pop (cinema, pipoca, claquete); categoria sem lote próprio ainda também.
  const own = niche === 'filmes' ? [] : available.get(niche) || [];
  const keys = own.length ? own : available.get('cultura_pop') || [];
  if (!keys.length) return null;
  const key = keys[Math.floor(Math.random() * keys.length)];
  return {
    cover_url: `${PUBLIC_URL}/${key}`,
    cover_credit: 'Ilustração PopCrash (gerada por IA)',
    cover_license: null,
    cover_source_url: null,
  };
}
