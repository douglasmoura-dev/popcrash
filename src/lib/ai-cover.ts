// Capa gerada por IA no /admin: a IA lê a matéria, escreve o pedido da imagem e a NVIDIA (FLUX) desenha.
// A imagem vai para o R2 (img.popcrash.com.br) e entra com crédito explícito de ilustração por IA.
// Variáveis na Vercel: NVIDIA_API_KEY e/ou CF_AI_TOKEN (Workers AI, reserva grátis; CF_ACCOUNT_ID opcional), R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY,
// R2_BUCKET (padrão popcrash), IMG_PUBLIC_URL (padrão https://img.popcrash.com.br), NVIDIA_IMAGE_MODEL, NVIDIA_MODEL.
import sharp from 'sharp';
import { r2Ready, uploadR2 } from './r2.ts';
import { withoutBrands } from './cover-editor.ts';

export const AI_CREDIT = 'Ilustração gerada por IA / PopCrash';
export const AI_LICENSE = 'ilustração, não é foto real';

// Sem gente famosa, rosto reconhecível, texto ou logo: ilustração não pode se passar por foto de quem está na notícia.
// Pessoa genérica (mão segurando celular, silhueta) pode; pedido "uma pessoa segurando..." não briga com o estilo.
const STYLE =
  'editorial news illustration, detailed digital painting, clear central subject that symbolizes the story, ' +
  'dramatic lighting with warm orange highlights, ' +
  'no text, no letters, no logos, no brand marks, no celebrities, no recognizable faces, no photorealism';

// 15/12: flux.1-schnell e flux.1-dev dão 410 (saíram do catálogo). Ordem: FLUX.2 Klein, FLUX.3 Klein,
// SD 3.5 Large e Cosmos 3 Nano (único com endpoint grátis no catálogo de 15/12). Cada um tem corpo e rota próprios.
type ImageModel = { url: string; body: (prompt: string) => object };
const GENAI = 'https://ai.api.nvidia.com/v1/genai/';
export const MODELS: Record<string, ImageModel> = {
  // A NVIDIA só aceita 1024x1024 no klein (outros tamanhos saem chapados); o editor recorta para 1200x630.
  'black-forest-labs/flux.2-klein-4b': { url: `${GENAI}black-forest-labs/flux.2-klein-4b`, body: (prompt) => ({ prompt, width: 1024, height: 1024, steps: 4 }) },
  'black-forest-labs/flux-3-image-klein': { url: `${GENAI}black-forest-labs/flux-3-image-klein`, body: (prompt) => ({ prompt, width: 1024, height: 1024, steps: 4 }) },
  'stabilityai/stable-diffusion-3_5-large': { url: `${GENAI}stabilityai/stable-diffusion-3_5-large`, body: (prompt) => ({ prompt, aspect_ratio: '16:9', steps: 30, cfg_scale: 5, seed: 0 }) },
  'nvidia/cosmos3-nano': { url: 'https://ai.api.nvidia.com/v1/cosmos/nvidia/cosmos3-nano', body: (prompt) => ({ model_mode: 'text2image', prompt, resolution: '720_16_9', num_frames: 1, num_inference_steps: 35 }) },
};
const IMAGE_MODELS = [process.env.NVIDIA_IMAGE_MODEL && process.env.NVIDIA_IMAGE_MODEL in MODELS ? process.env.NVIDIA_IMAGE_MODEL : '', ...Object.keys(MODELS)]
  .filter((m, i, all) => m && all.indexOf(m) === i) as string[];
// Limite de texto do FLUX na NVIDIA (passou disso, 422 em qualquer corpo).
export const PROMPT_MAX = 2000;
const CHAT_MODELS = [process.env.NVIDIA_MODEL, 'nvidia/nemotron-3.5-lightning-30b-a3b', 'meta/llama-4-maverick-17b-128e-instruct']
  .filter(Boolean) as string[];

// Reserva grátis fora da NVIDIA (Douglas 20/12): Workers AI da Cloudflare, FLUX.1 schnell, 10 mil neurons por dia
// (~170 imagens). Token com permissão Workers AI em CF_AI_TOKEN; a conta é a mesma do R2.
const CF_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const cfAccount = () => process.env.CF_ACCOUNT_ID || process.env.R2_ACCOUNT_ID || '';
// Token da API da Cloudflare: 40 caracteres de letras, números, _ e -; conta: 32 hex. Fora disso, não chama.
const cfToken = () => (/^[\w-]{30,80}$/.test(process.env.CF_AI_TOKEN || '') ? process.env.CF_AI_TOKEN : '');
export const cloudflareReady = () => Boolean(cfToken() && /^[a-f0-9]{32}$/i.test(cfAccount()));

export async function cloudflareImage(prompt: string): Promise<{ body: Buffer; type: string }> {
  if (!cloudflareReady()) throw new Error('cloudflare não configurada (CF_AI_TOKEN ou conta inválidos)');
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccount()}/ai/run/${CF_MODEL}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: prompt.slice(0, PROMPT_MAX), steps: 8 }),
    signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
  });
  if (!res.ok) {
    res.body?.cancel().catch(() => {});
    throw new Error(`cloudflare ${res.status}`);
  }
  const b64 = String((await res.json())?.result?.image ?? '');
  if (!b64) throw new Error('cloudflare não devolveu imagem');
  return { body: Buffer.from(b64, 'base64'), type: b64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg' };
}

export const aiCoverReady = () =>
  Boolean(process.env.NVIDIA_API_KEY || cloudflareReady()) && r2Ready();

const auth = () => ({ Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`, 'Content-Type': 'application/json', Accept: 'application/json' });
// Direção do editor: vai INTEIRA para o modelo de imagem (nunca resumida). Só tira marcação e espaço repetido.
// O FLUX aceita até 2000 caracteres no total; sobra espaço para o tema da matéria e o estilo.
export const HINT_MAX = 1600;
export const cleanHint = (h: string) => h.replace(/[<>"`{}\[\]\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, HINT_MAX);
// Cena + estilo, sempre dentro do limite do modelo (o estilo nunca é cortado).
const fit = (scene: string) => `${scene.slice(0, PROMPT_MAX - STYLE.length - 2)}, ${STYLE}`;
const strip = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// A IA resume a matéria numa cena em inglês (o FLUX entende melhor). Se falhar, usa título e linha fina.
// Fluxo de dados: título, linha fina e o começo do texto (até 600 caracteres) vão para a API da NVIDIA, o mesmo
// provedor que já escreve as matérias no fill-news (o texto inteiro já passa por lá). Só roda quando o editor clica.
export async function promptFor(post: { title?: unknown; excerpt?: unknown; content?: unknown }, hint = ''): Promise<string> {
  // Com direção do editor: o texto dele é o pedido, sem passar por resumo. O tema da matéria entra só como contexto.
  // Marcas reais saem do pedido (o filtro da NVIDIA recusa e logo inventado não serve): viram "generic app".
  if (cleanHint(hint)) return fit(`${withoutBrands(cleanHint(hint))}. Article topic: ${withoutBrands(strip(String(post.title ?? '')).slice(0, 200))}`);
  const text = `${strip(String(post.title ?? ''))}. ${strip(String(post.excerpt ?? ''))} ${strip(String(post.content ?? '')).slice(0, 600)}`;
  const ask = 'Write ONE English sentence (max 60 words) describing a striking editorial illustration for this news article cover. ' +
    'Show concrete objects that symbolize THIS story (e.g. tax story: coins, scales, documents, server racks; not a generic landscape). ' +
    'Describe objects, setting and mood only; never real people, faces, names, brands, logos or text.' + `\n\nArticle: ${text}`;
  for (const model of CHAT_MODELS) {
    try {
      const res = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
        method: 'POST', headers: auth(), signal: AbortSignal.timeout(8_000),
        body: JSON.stringify({ model, messages: [{ role: 'user', content: ask }], max_tokens: 160, temperature: 0.7 }),
      });
      if (!res.ok) continue;
      const out = strip(String((await res.json()).choices?.[0]?.message?.content ?? '')).replace(/^["']|["']$/g, '');
      if (out) return fit(withoutBrands(out.slice(0, 600)));
    } catch { /* tenta o próximo */ }
  }
  // Sem a IA de texto: o título (em português) vai como tema, para o desenho não virar paisagem genérica.
  return fit(`Editorial illustration about: ${withoutBrands(strip(String(post.title ?? '')).slice(0, 200))}`);
}

// Geração assíncrona: a NVIDIA segura a resposta até NVCF-POLL-SECONDS e depois devolve 202 + NVCF-REQID.
// Sem esse cabeçalho a espera padrão é longa e a função da Vercel morria no timeout. Agora o /admin dispara,
// recebe o reqId e o navegador pergunta de novo a cada poucos segundos (cada chamada cabe folgada no limite).
const WAIT_S = 15; // quanto a NVIDIA segura cada chamada antes de devolver 202
const CALL_TIMEOUT_MS = (WAIT_S + 10) * 1000;
const pollHeaders = () => ({ ...auth(), 'NVCF-POLL-SECONDS': String(WAIT_S) });
export type Step = { img: { body: Buffer; type: string } } | { reqId: string };

// Recusa do filtro de conteúdo: não adianta tentar de novo com o mesmo pedido em outro modelo parecido.
export class FilteredError extends Error {}
const FILTERED = 'o filtro de conteúdo da NVIDIA recusou o pedido';
const TIP = 'Tire nomes de marcas, pessoas reais ou personagens e descreva a cena de forma genérica.';

// Lê qualquer um dos formatos da NVIDIA: FLUX (artifacts[0].base64 + finishReason), SD 3.5 (image + finish_reason)
// e Cosmos (b64_image). finishReason CONTENT_FILTERED vira erro claro, separado de "não devolveu".
export function parseImage(json: unknown): { body: Buffer; type: string } {
  const j = (json ?? {}) as Record<string, unknown>;
  const art = (Array.isArray(j.artifacts) ? j.artifacts[0] : undefined) as Record<string, unknown> | undefined;
  const reason = String(art?.finishReason ?? j.finish_reason ?? j.finishReason ?? '').toUpperCase();
  if (reason.includes('FILTER') || reason.includes('MODERAT')) throw new FilteredError(FILTERED);
  if (reason && reason !== 'SUCCESS') throw new Error(`a IA não terminou a imagem (${reason.toLowerCase().slice(0, 30)})`);
  const b64 = String(art?.base64 ?? j.image ?? j.b64_image ?? '');
  if (!b64) throw new Error('a IA não devolveu imagem');
  return { body: Buffer.from(b64, 'base64'), type: b64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg' };
}

async function read(res: Response): Promise<Step> {
  if (res.status === 202) {
    const reqId = res.headers.get('nvcf-reqid') ?? '';
    res.body?.cancel().catch(() => {});
    if (!/^[\w-]{8,80}$/.test(reqId)) throw new Error('a NVIDIA não devolveu o número do pedido');
    return { reqId };
  }
  if (!res.ok) throw new Error(`NVIDIA imagem ${res.status}`);
  return { img: parseImage(await res.json()) };
}

async function call(model: ImageModel, body: object): Promise<Response> {
  return fetch(model.url, {
    method: 'POST', headers: pollHeaders(), body: JSON.stringify(body), signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
  });
}

// 401/403: chave sem acesso àquele modelo (ex.: sem endpoint grátis); 404/410: saiu do catálogo; 5xx: fora do ar.
const SKIP = (st: number) => st === 401 || st === 403 || st === 404 || st === 410 || st === 422 || st === 429 || st >= 500;

// 422 de recusa de segurança (Cosmos) também é filtro, não erro de parâmetro.
async function refused(res: Response): Promise<boolean> {
  const t = await res.text().catch(() => '');
  return /safety|content.?filter|moderat|guardrail|not allowed/i.test(t);
}

// Tenta cada modelo; 422 (parâmetro recusado) tenta de novo só com o prompt (padrões do modelo).
// Filtro de conteúdo tenta o próximo (cada modelo tem seu filtro), mas o erro final diz que foi recusa.
// O erro final lista o que cada modelo respondeu, para dar para ver qual caiu.
type Attempt = { tried: string[]; filtered: number };

// Um modelo da NVIDIA: devolve o passo (imagem ou reqId) ou null para tentar o próximo (anotando o motivo).
async function tryNvidiaModel(id: string, prompt: string, log: Attempt): Promise<Step | null> {
  const model = MODELS[id];
  const name = id.split('/')[1];
  try {
    let res = await call(model, model.body(prompt));
    if (res.status === 422) {
      if (await refused(res)) { log.filtered++; log.tried.push(`${name} recusou`); return null; }
      res = await call(model, id.includes('cosmos') ? { model_mode: 'text2image', prompt } : { prompt });
    }
    if (SKIP(res.status)) { res.body?.cancel().catch(() => {}); log.tried.push(`${name} ${res.status}`); return null; }
    return await read(res);
  } catch (e) {
    if (e instanceof FilteredError) log.filtered++;
    log.tried.push(`${name} ${e instanceof FilteredError ? 'recusou' : e instanceof Error ? e.message.slice(0, 60) : 'falhou'}`);
    return null;
  }
}

// NVIDIA toda fora ou recusando: a Cloudflare é a última tentativa antes de desistir.
async function tryCloudflare(prompt: string, log: Attempt): Promise<Step | null> {
  if (!cloudflareReady()) return null;
  try {
    return { img: await cloudflareImage(prompt) };
  } catch (e) {
    log.tried.push(e instanceof Error ? e.message.slice(0, 60) : 'cloudflare falhou');
    return null;
  }
}

export async function startImage(prompt: string): Promise<Step> {
  const log: Attempt = { tried: [], filtered: 0 };
  for (const id of process.env.NVIDIA_API_KEY ? IMAGE_MODELS : []) {
    const step = await tryNvidiaModel(id, prompt, log);
    if (step) return step;
  }
  const cf = await tryCloudflare(prompt, log);
  if (cf) return cf;
  const tried = log.tried.join(', ');
  if (log.filtered) throw new Error(`${FILTERED} (${tried}). ${TIP}`);
  throw new Error(`nenhum modelo de imagem respondeu, nem NVIDIA nem Cloudflare (${tried || 'nenhum configurado'})`);
}

export async function pollImage(reqId: string): Promise<Step> {
  if (!/^[\w-]{8,80}$/.test(reqId)) throw new Error('pedido inválido');
  const res = await fetch(`https://api.nvcf.nvidia.com/v2/nvcf/pex/status/${reqId}`, {
    headers: pollHeaders(), signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
  });
  try {
    return await read(res);
  } catch (e) {
    if (e instanceof FilteredError) throw new Error(`${FILTERED}. ${TIP}`);
    throw e;
  }
}

export async function saveAiImage(postId: number, img: { body: Buffer; type: string }): Promise<string> {
  if (!aiCoverReady()) throw new Error('geração por IA não configurada na Vercel (falta NVIDIA_API_KEY ou CF_AI_TOKEN, ou as chaves do R2)');
  return uploadR2(`ai/${postId}-${Date.now()}.${img.type === 'image/png' ? 'png' : 'jpg'}`, img.body, img.type);
}

// Trava antes de salvar: modelo rápido às vezes devolve um borrão (fundo liso com uma mancha). Imagem com pouca
// informação (entropia baixa em tons de cinza) ou quase toda de uma cor só não vira capa.
export async function aiImageProblem(body: Buffer): Promise<string | null> {
  const img = sharp(body).resize(256, 144, { fit: 'fill' });
  const [{ entropy }, color] = await Promise.all([img.clone().greyscale().stats(), img.clone().removeAlpha().stats()]);
  const spread = color.channels.reduce((a, c) => a + c.stdev, 0) / color.channels.length;
  if (entropy < 4) return `imagem quase vazia (entropia ${entropy.toFixed(1)})`;
  if (spread < 18) return `imagem chapada (variação ${spread.toFixed(0)})`;
  return null;
}
