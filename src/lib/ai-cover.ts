// Capa gerada por IA no /admin: a IA lê a matéria, escreve o pedido da imagem e a NVIDIA (FLUX) desenha.
// A imagem vai para o R2 (img.popcrash.com.br) e entra com crédito explícito de ilustração por IA.
// Variáveis na Vercel: NVIDIA_API_KEY, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY,
// R2_BUCKET (padrão popcrash), IMG_PUBLIC_URL (padrão https://img.popcrash.com.br), NVIDIA_IMAGE_MODEL, NVIDIA_MODEL.
import sharp from 'sharp';
import { r2Ready, uploadR2 } from './r2.ts';

export const AI_CREDIT = 'Ilustração gerada por IA / PopCrash';
export const AI_LICENSE = 'ilustração, não é foto real';

// Sem gente real, rosto, texto ou logo: ilustração não pode se passar por foto de quem está na notícia.
const STYLE =
  'editorial news illustration, detailed digital painting, clear central subject that symbolizes the story, ' +
  'dramatic lighting with warm orange highlights, ' +
  'no text, no letters, no logos, no brand marks, no real people, no recognizable faces, no photorealism';

const IMAGE_MODELS = [process.env.NVIDIA_IMAGE_MODEL && process.env.NVIDIA_IMAGE_MODEL in { 'black-forest-labs/flux.2-klein-4b': 1, 'black-forest-labs/flux-3-image-klein': 1, 'black-forest-labs/flux.1-schnell': 1, 'black-forest-labs/flux.1-dev': 1 } ? process.env.NVIDIA_IMAGE_MODEL : '', 'black-forest-labs/flux.2-klein-4b', 'black-forest-labs/flux-3-image-klein', 'black-forest-labs/flux.1-schnell', 'black-forest-labs/flux.1-dev']
  .filter(Boolean) as string[];
const CHAT_MODELS = [process.env.NVIDIA_MODEL, 'nvidia/nemotron-3.5-lightning-30b-a3b', 'meta/llama-4-maverick-17b-128e-instruct']
  .filter(Boolean) as string[];

export const aiCoverReady = () =>
  Boolean(process.env.NVIDIA_API_KEY) && r2Ready();

const auth = () => ({ Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`, 'Content-Type': 'application/json', Accept: 'application/json' });
// Direção do editor: vai INTEIRA para o modelo de imagem (nunca resumida). Só tira marcação e espaço repetido.
export const HINT_MAX = 4000;
export const cleanHint = (h: string) => h.replace(/[<>"`{}\[\]\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, HINT_MAX);
const strip = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// A IA resume a matéria numa cena em inglês (o FLUX entende melhor). Se falhar, usa título e linha fina.
// Fluxo de dados: título, linha fina e o começo do texto (até 600 caracteres) vão para a API da NVIDIA, o mesmo
// provedor que já escreve as matérias no fill-news (o texto inteiro já passa por lá). Só roda quando o editor clica.
export async function promptFor(post: { title?: unknown; excerpt?: unknown; content?: unknown }, hint = ''): Promise<string> {
  // Com direção do editor: o texto dele é o pedido, sem passar por resumo. O tema da matéria entra só como contexto.
  if (cleanHint(hint)) return `${cleanHint(hint)}. Article topic: ${strip(String(post.title ?? '')).slice(0, 200)}. ${STYLE}`;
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
      if (out) return `${out.slice(0, 600)}, ${STYLE}`;
    } catch { /* tenta o próximo */ }
  }
  // Sem a IA de texto: o título (em português) vai como tema, para o desenho não virar paisagem genérica.
  return `Editorial illustration about: ${strip(String(post.title ?? '')).slice(0, 200)}, ${STYLE}`;
}

// Geração assíncrona: a NVIDIA segura a resposta até NVCF-POLL-SECONDS e depois devolve 202 + NVCF-REQID.
// Sem esse cabeçalho a espera padrão é longa e a função da Vercel morria no timeout. Agora o /admin dispara,
// recebe o reqId e o navegador pergunta de novo a cada poucos segundos (cada chamada cabe folgada no limite).
const BODY: Record<string, (p: string) => object> = {
  // A NVIDIA só aceita 1024x1024 no klein (outros tamanhos saem chapados); o editor recorta para 1200x630.
  'black-forest-labs/flux.2-klein-4b': (prompt) => ({ prompt, width: 1024, height: 1024, steps: 4 }),
  'black-forest-labs/flux-3-image-klein': (prompt) => ({ prompt, width: 1024, height: 1024, steps: 4 }),
  'black-forest-labs/flux.1-schnell': (prompt) => ({ prompt, width: 1344, height: 768, steps: 4, seed: 0 }),
  'black-forest-labs/flux.1-dev': (prompt) => ({ prompt, width: 1344, height: 768, steps: 20, seed: 0 }),
};
const WAIT_S = 15; // quanto a NVIDIA segura cada chamada antes de devolver 202
const CALL_TIMEOUT_MS = (WAIT_S + 10) * 1000;
const pollHeaders = () => ({ ...auth(), 'NVCF-POLL-SECONDS': String(WAIT_S) });
export type Step = { img: { body: Buffer; type: string } } | { reqId: string };

async function read(res: Response): Promise<Step> {
  if (res.status === 202) {
    const reqId = res.headers.get('nvcf-reqid') ?? '';
    res.body?.cancel().catch(() => {});
    if (!/^[\w-]{8,80}$/.test(reqId)) throw new Error('a NVIDIA não devolveu o número do pedido');
    return { reqId };
  }
  if (!res.ok) throw new Error(`NVIDIA imagem ${res.status}`);
  const art = (await res.json()).artifacts?.[0];
  if (!art?.base64 || (art.finishReason && art.finishReason !== 'SUCCESS')) throw new Error('a IA recusou ou não devolveu imagem');
  return { img: { body: Buffer.from(art.base64, 'base64'), type: art.base64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg' } };
}

async function call(model: string, body: object): Promise<Response> {
  return fetch(`https://ai.api.nvidia.com/v1/genai/${model}`, {
    method: 'POST', headers: pollHeaders(), body: JSON.stringify(body), signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
  });
}

const SKIP = (st: number) => st === 404 || st === 410 || st === 422 || st >= 500;

// Tenta cada modelo; 422 (parâmetro recusado) tenta de novo só com o prompt (padrões do modelo).
// O erro final lista o que cada modelo respondeu, para dar para ver qual caiu.
export async function startImage(prompt: string): Promise<Step> {
  const tried: string[] = [];
  for (const model of IMAGE_MODELS) {
    const body = BODY[model];
    if (!body) continue; // modelo sem corpo conhecido não é chamado às cegas
    const name = model.split('/')[1];
    try {
      let res = await call(model, body(prompt));
      if (res.status === 422) { res.body?.cancel().catch(() => {}); res = await call(model, { prompt }); }
      if (SKIP(res.status)) { res.body?.cancel().catch(() => {}); tried.push(`${name} ${res.status}`); continue; }
      return await read(res);
    } catch (e) {
      tried.push(`${name} ${e instanceof Error ? e.message.slice(0, 60) : 'falhou'}`);
    }
  }
  throw new Error(`nenhum modelo de imagem da NVIDIA respondeu (${tried.join(', ') || 'nenhum configurado'})`);
}

export async function pollImage(reqId: string): Promise<Step> {
  if (!/^[\w-]{8,80}$/.test(reqId)) throw new Error('pedido inválido');
  const res = await fetch(`https://api.nvcf.nvidia.com/v2/nvcf/pex/status/${reqId}`, {
    headers: pollHeaders(), signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
  });
  return read(res);
}

export async function saveAiImage(postId: number, img: { body: Buffer; type: string }): Promise<string> {
  if (!aiCoverReady()) throw new Error('geração por IA não configurada na Vercel (faltam chaves da NVIDIA/R2)');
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
