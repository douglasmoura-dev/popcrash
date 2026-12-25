// Confere com um modelo de visão da NVIDIA se a capa corresponde ao assunto da matéria antes de usá-la.
// Variáveis: NVIDIA_API_KEY (obrigatória), NVIDIA_VISION_MODEL (opcional; senão escolhe um modelo de visão disponível).
// Se nenhum modelo de visão estiver disponível, a conferência é desligada e o log avisa.
const API = 'https://integrate.api.nvidia.com/v1';
const PREFERRED = [
  process.env.NVIDIA_VISION_MODEL,
  'nvidia/nemotron-nano-12b-v2-vl',
  'meta/llama-4-maverick-17b-128e-instruct',
  'google/gemma-4-31b-it',
  'mistralai/mistral-small-3.2-24b-instruct',
].filter(Boolean);
const VISION = /(-vl\b|-vl-|vision|gemma-4|llama-4-maverick|mistral-small-3)/i;
const MAX_INLINE = 180_000; // imagem embutida em base64 tem limite no endpoint hospedado
const MAX_CHECKS = 8; // por matéria, para não gastar demais
let model;
let models = [];
let checks = 0;
// Modelo que falhou por erro do servidor (5xx/429, ex.: 20/12 "content safety screening is temporarily unavailable")
// fica de fora por um tempo e a pergunta vai para o próximo modelo de visão disponível.
const DOWN_MS = Number(process.env.VISION_DOWN_MIN || 15) * 60_000;
const downUntil = new Map();
const isDown = (m) => (downUntil.get(m) || 0) > Date.now();
// Cota grátis da Cloudflare (~10 mil neurons/dia) acabava no meio do dia com rodada de hora em hora (24/12, Douglas:
// "limite as conferências"). Teto de chamadas por rodada; parte fica reservada para conferir a capa antes de publicar.
const inteiro = (v, padrao) => (/^\d{1,4}$/.test(String(v ?? '')) ? Number(v) : padrao); // env inválida = padrão
const CF_MAX = inteiro(process.env.CF_VISION_MAX_RODADA, 8);
const CF_RESERVA = Math.min(CF_MAX, inteiro(process.env.CF_VISION_RESERVA, 4));
let cfUsadas = 0;
let fase = 'coleta';
export const visionFase = (f) => { fase = f === 'aprovacao' ? 'aprovacao' : 'coleta'; };
const cfSemCota = (m) => isCf(m) && cfUsadas >= (fase === 'aprovacao' ? CF_MAX : CF_MAX - CF_RESERVA);
const indisponivel = (m) => isDown(m) || cfSemCota(m);
export const visionDown = () => models.length > 0 && models.every(indisponivel);
import { fetchWithRetry, RETRY_STATUS } from './retry.mjs';
const VISION_TRIES = Number(process.env.VISION_RETRIES || 2); // poucas tentativas: o próximo modelo é a reserva
import { bigEnough } from './image-size.mjs';
import { redact } from './llm.mjs';
import sharp from 'sharp';

let safeFetch = fetch;

// fetcher: fetch que só segue destinos https públicos (o do fill-news), usado para baixar a imagem.
export async function initVision(ids, fetcher) {
  if (fetcher) safeFetch = fetcher;
  models = [...new Set([...PREFERRED.filter((m) => ids.has(m)), ...[...ids].filter((m) => VISION.test(m))])].slice(0, 4);
  // 21/12: a visão da NVIDIA ficou horas em 503; a Cloudflare (Workers AI, grátis) entra como última reserva.
  if (cfPronto()) models.push(CF_VISION);
  model = models[0] || null;
  downUntil.clear();
  cfUsadas = 0;
  fase = 'coleta';
  console.log(model ? `Modelo de visão: ${model}` : 'Sem modelo de visão: capas não serão conferidas');
}

export const visionOn = () => Boolean(model);
// Capas recusadas só por serem pequenas (com o contexto da checagem): a maior pode ser ampliada no último recurso.
let small = [];
export const resetChecks = () => { checks = 0; small = []; };
export const smallCandidates = () => [...small].sort((a, b) => b.width - a.width);

const MAX_DOWNLOAD = 15_000_000;

// O endpoint às vezes não consegue baixar a imagem (422 "media could not be downloaded", ex.: Wikimedia):
// baixamos aqui e mandamos em base64. Imagem grande é reduzida para 768px em JPEG, que cabe no limite.
async function inline(url) {
  const res = await safeFetch(url);
  if (!res.ok) throw new Error(`imagem ${res.status}`);
  if (Number(res.headers.get('content-length') || 0) > MAX_DOWNLOAD) return null;
  const type = (res.headers.get('content-type') || 'image/jpeg').split(';')[0];
  if (!type.startsWith('image/')) throw new Error(`não é imagem (${type})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_DOWNLOAD) return null;
  if (buf.length <= MAX_INLINE) return `data:${type};base64,${buf.toString('base64')}`;
  const small = await shrink(buf);
  return small ? `data:image/jpeg;base64,${small.toString('base64')}` : null;
}

export async function shrink(buf) {
  for (const [size, quality] of [[768, 80], [512, 70]]) {
    const out = await sharp(buf, { limitInputPixels: 80_000_000 }).rotate()
      .resize(size, size, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' }).jpeg({ quality }).toBuffer();
    if (out.length <= MAX_INLINE) return out;
  }
  return null;
}

// Pergunta ao primeiro modelo de visão que não está fora do ar; erro do servidor tira o modelo da vez.
async function ask(imageUrl, question) {
  let last;
  for (const m of models.filter((x) => !indisponivel(x))) {
    try {
      if (isCf(m)) cfUsadas++;
      return await askModel(m, imageUrl, question);
    } catch (e) {
      last = e;
      if (!e.transient) throw e;
      downUntil.set(m, Date.now() + DOWN_MS);
      console.error(`  visão ${m} fora do ar por ${DOWN_MS / 60_000} min (${e.message})`);
    }
  }
  throw last || Object.assign(new Error('visão fora do ar'), { transient: true });
}

const CF_VISION = process.env.CF_VISION_MODEL || '@cf/meta/llama-4-scout-17b-16e-instruct';
const cfConta = () => process.env.CF_ACCOUNT_ID || process.env.R2_ACCOUNT_ID || '';
const cfPronto = () => /^[a-f0-9]{32}$/i.test(cfConta()) && /^[\w-]{30,80}$/.test(process.env.CF_AI_TOKEN || '');
const isCf = (m) => m === CF_VISION && m.startsWith('@cf/');

async function askModel(model, imageUrl, question) {
  const cf = isCf(model);
  // A Cloudflare recebe a imagem embutida (base64): não depende de ela conseguir baixar da origem.
  if (cf && !String(imageUrl).startsWith('data:')) imageUrl = (await inline(imageUrl)) || imageUrl;
  const url = cf ? `https://api.cloudflare.com/client/v4/accounts/${cfConta()}/ai/v1/chat/completions` : `${API}/chat/completions`;
  const key = cf ? process.env.CF_AI_TOKEN : process.env.NVIDIA_API_KEY;
  const res = await fetchWithRetry(() => fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(60000),
    body: JSON.stringify({
      // Modelos que raciocinam antes de responder estouravam 400 tokens sem chegar ao SIM/NAO.
      model, temperature: 0, max_tokens: 2000,
      messages: [{ role: 'system', content: '/no_think' }, { role: 'user', content: [
        { type: 'text', text: question },
        { type: 'image_url', image_url: { url: imageUrl } },
      ] }],
    }),
  }), { tries: VISION_TRIES });
  if (!res.ok) {
    throw Object.assign(new Error(`visão ${res.status}: ${redact((await res.text()).slice(0, 200))}`), { transient: RETRY_STATUS.has(res.status) });
  }
  const text = ((await res.json()).choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
  return verdict(text);
}

// O modelo às vezes explica antes de responder ("não é um ícone... SIM"): vale a última palavra SIM/NAO do texto.
export function verdict(text) {
  const words = String(text).match(/\b(SIM|N[ÃA]O)\b/gi) || [];
  return /^sim$/i.test(words.at(-1) || '');
}

const strip = (s = '', max = 200) => String(s).replace(/[\r\n<>"]/g, ' ').slice(0, max);
// Nome do produto como veio da loja: o crédito é "Nome (divulgação / Loja)".
const productName = (cover) => String(cover.cover_credit || '').replace(/\s*\(divulgação[^)]*\)\s*$/, '');

// true = pode usar a capa. Sem modelo de visão, aceita (comportamento antigo).
// generic = foto genérica da categoria (última opção): só precisa ser neutra e adequada.
// upscaled = imagem ampliada por IA: além do tema, não pode ter rosto nem texto em destaque (a ampliação inventa detalhe).
// Última conferência terminou em erro (ex.: 429 depois das tentativas)? Os evals contam como "não medido".
let failed = false;
export const visionFailed = () => failed;

export async function coverMatches(cover, { title, subject, niche, generic = false, official = false, upscaled = false }) {
  failed = false;
  if (!cover?.cover_url) return false;
  // Antes da visão: imagem abaixo da largura mínima sai borrada no site.
  const onSmall = (width) => { if (!generic && !upscaled) small.push({ cover, width, ctx: { title, subject, niche, official } }); };
  if (!(await bigEnough(cover.cover_url, safeFetch, onSmall))) return false;
  if (!model) return true;
  // Toda a visão fora do ar (5xx/429): arte oficial (já casou pelo nome na loja) e a genérica do nosso banco
  // passam sem conferência, para a matéria não ficar sem capa (19-20/12 nada foi publicado por isso).
  // Foto de outras fontes continua recusada: sem visão não dá para saber se é do assunto.
  if (visionDown()) return acceptBlind(cover, { official, generic, upscaled });
  if (checks >= MAX_CHECKS) return false;
  checks++;
  const question = generic
    ? `Esta imagem vai ser capa genérica de uma notícia da categoria "${strip(niche, 30)}" de um site de games, filmes e tecnologia. ` +
      `A notícia é: "${strip(title)}". ` +
      'Ela é uma foto neutra e adequada ao tema da categoria, sem pessoas em destaque, sem política e sem texto, ' +
      'e NÃO destoa do assunto da notícia (ex.: foto de gibis numa notícia de show de música destoa)? Termine a resposta com SIM ou NAO.'
    : official
      // Arte de loja/catálogo já casou pelo nome: só confirma que é da mesma franquia (remake, edição ou versão antiga valem).
      // A arte não costuma ter o nome escrito, então o modelo recebe o nome que a loja deu ao produto.
      ? `Notícia: "${strip(title)}". Tema: "${strip(subject, 80)}". A loja oficial diz que esta imagem é a arte de ` +
        `"${strip(productName(cover), 100)}". Esse produto é exatamente o jogo, filme ou série da notícia (remake, remaster ou ` +
        'outra edição do MESMO título valem; outro jogo ou filme da mesma franquia NÃO vale, ex.: GTA V não serve para GTA 6) ' +
        'e a imagem é uma arte de divulgação legível (não um ícone minúsculo nem o logo da loja)? ' +
        'Termine a resposta com SIM ou NAO.'
      : `Notícia: "${strip(title)}". Tema principal: "${strip(subject, 80)}". ` +
        'Esta imagem mostra claramente esse tema (o próprio jogo, filme, série, produto, empresa ou pessoa, não outro parecido, ' +
        'nem um brinquedo, chaveiro, cosplay ou objeto relacionado) e serve como capa da notícia? ' +
        'Responda NAO se a imagem for: ícone ou logo de app/empresa sozinho; gráfico, diagrama, mapa ou linha do tempo; ' +
        'captura de tela de outro assunto; um produto antigo ou de outro modelo (ex.: celular velho numa notícia de celular novo); ' +
        'ou um objeto avulso da marca que não tem relação com o fato (ex.: disco da Netflix para Wii numa notícia da Netflix ' +
        'comprando direitos da Copa). Termine a resposta com SIM ou NAO.';
  const asked = upscaled
    ? question.replace(/Termine a resposta com SIM ou NAO\.$/, 'Além disso, a imagem NÃO pode ter rosto de pessoa nem texto em destaque. Termine a resposta com SIM ou NAO.')
    : question;
  try {
    let ok;
    try {
      ok = await ask(cover.cover_url, asked);
    } catch (e) {
      if (e.transient) throw e; // servidor fora do ar: base64 não resolve
      // Alguns modelos hospedados só aceitam a imagem embutida (base64).
      const data = await inline(cover.cover_url);
      if (!data) throw e;
      ok = await ask(data, asked);
    }
    console.log(`  capa ${ok ? 'aprovada' : 'recusada'} pela visão: ${cover.cover_url}`);
    return ok;
  } catch (e) {
    failed = true;
    if (visionDown()) return acceptBlind(cover, { official, generic, upscaled });
    console.error(`  conferência de capa falhou (${e.message}); capa recusada`);
    return false;
  }
}

function acceptBlind(cover, { official, generic, upscaled }) {
  failed = true; // não medido: quem troca capa já gravada não deve trocar às cegas
  const ok = (official || generic) && !upscaled;
  console.error(`  visão fora do ar: ${ok ? `${official ? 'arte oficial' : 'arte genérica'} aceita sem conferência` : 'capa recusada'}: ${cover.cover_url}`);
  return ok;
}

// Pergunta SIM/NAO livre sobre uma imagem (usada pelos evals). Sem modelo de visão, lança erro.
export async function askVision(imageUrl, question) {
  if (!model) throw new Error('sem modelo de visão');
  try {
    return await ask(imageUrl, question);
  } catch (e) {
    const data = await inline(imageUrl);
    if (!data) throw e;
    return ask(data, question);
  }
}
