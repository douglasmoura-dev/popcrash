// Eval "Visual First" das matérias recentes. Duas camadas:
// 1) Sem IA (sempre): capa existe, é foto real (nunca arte genérica do R2), tem crédito, não se repete em outra matéria
//    dos últimos 30 dias, tem 1200px e proporção de capa (1,5 a 2,4:1), capa dupla/tripla quando o título cita 2-3 nomes
//    (com o número certo de fotos), trailer em matéria de trailer (vídeo carrega e é do título certo), blocos A2UI em
//    matéria de mais de um assunto e números dos blocos presentes no texto.
// 2) Visão da NVIDIA como juiz (com NVIDIA_API_KEY; EVAL_VISION=0 desliga): capa bate com o título, recorte não corta
//    rosto/assunto, sem marca d'água/logo de outro site, sem distorção ou artefato de ampliação; na capa montada, cada
//    foto é um item do título, na ordem, com recorte equilibrado.
//   node scripts/evals/visual-eval.mjs   (DATABASE_URL; EVAL_N padrão 20; EVAL_HOURS padrão 72; EVAL_OUT=arquivo.json)
import postgres from 'postgres';
import { writeFile } from 'node:fs/promises';
import { imageSize } from '../image-size.mjs';
import { coverMatches, resetChecks, askVision, visionOn, visionFailed } from '../cover-check.mjs';
import { titleSubject } from '../trailer.mjs';
import { splitContent } from '../a2ui.mjs';
import { visualChecks, MULTI_PATHS, montageCount } from './visual.mjs';
import { safeFetchUrl } from './safe-fetch.mjs';
import { setup } from './nvidia.mjs';

if (!process.env.DATABASE_URL) throw new Error('falta DATABASE_URL');
const useVision = process.env.EVAL_VISION !== '0' && Boolean(process.env.NVIDIA_API_KEY);
if (useVision) await setup();

const db = postgres(process.env.DATABASE_URL, { max: 2 });
const hours = Math.min(Math.max(Number(process.env.EVAL_HOURS) || 72, 1), 720);
const n = Math.min(Math.max(Number(process.env.EVAL_N) || 20, 1), 100);
const a2uiNiches = (process.env.A2UI_NICHES ?? 'games').split(',').map((s) => s.trim()).filter(Boolean);
const rows = await db.unsafe(
  `select id, title, niche, excerpt, content, cover_url, cover_credit, status::text as status from posts
   where created_at > now() - make_interval(hours => $1) and status::text in ('published', 'draft', 'pending')
   order by created_at desc limit $2`,
  [hours, n],
).catch(() => db.unsafe(
  // Banco sem coluna cover_credit: o crédito fica no fim do texto.
  `select id, title, niche, excerpt, content, cover_url, status::text as status from posts
   where created_at > now() - make_interval(hours => $1) and status::text in ('published', 'draft', 'pending')
   order by created_at desc limit $2`,
  [hours, n],
));
const recent = await db.unsafe(
  "select id, cover_url from posts where created_at > now() - interval '30 days' and coalesce(cover_url, '') <> ''",
);
await db.end();

async function trailerTitle(content) {
  const block = splitContent(content).blocks.find((b) => b.component === 'Trailer');
  if (!block?.videoId) return undefined;
  const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${block.videoId}`)}`,
    { signal: AbortSignal.timeout(10000) }).catch(() => null);
  return res?.ok ? String((await res.json()).title || '') : null;
}

const GOOD = 'Termine a resposta com SIM ou NAO.';
const clean = (s) => String(s).replace(/[\r\n<>"]/g, ' ').slice(0, 200);
async function visionChecks(post) {
  const url = post.cover_url;
  /** @type {Record<string, boolean | null>} */
  const out = {};
  // Erro do modelo (429 depois das tentativas, timeout) vira null = não medido, não conta como falha da capa.
  const ask = async (k, q) => { out[k] = await askVision(url, `${q} ${GOOD}`).catch(() => null); };
  if (MULTI_PATHS.test(url)) {
    const qtd = montageCount(url);
    await ask('visao_multipla_itens', `Esta capa de notícia tem ${qtd} fotos lado a lado. Título da notícia: "${clean(post.title)}". ` +
      'Da esquerda para a direita, cada foto mostra um item diferente citado no título, na mesma ordem em que aparecem no título? Responda SIM se sim.');
    await ask('visao_multipla_equilibrio', 'As fotos lado a lado têm recorte equilibrado: em cada parte o assunto aparece centralizado e inteiro, sem parte vazia ou só de fundo? Responda SIM se o recorte está bom.');
  } else {
    resetChecks();
    const ok = await coverMatches({ cover_url: url }, { title: post.title, subject: titleSubject(post.title) || post.title, niche: post.niche });
    out.visao_bate_titulo = visionFailed() ? null : ok;
  }
  await ask('visao_recorte', 'Esta imagem é capa de notícia (recorte 1200x630). O recorte está bom, sem rosto ou assunto principal cortado pela borda? Responda SIM se está bom.');
  await ask('visao_sem_marca', 'A imagem está livre de marca d\'água, logotipo de outro site de notícias ou texto sobreposto de outro veículo? Responda SIM se está livre.');
  await ask('visao_sem_distorcao', 'A imagem está nítida, sem esticar, sem deformação e sem artefatos de ampliação por IA (texturas estranhas, rostos deformados)? Responda SIM se está boa.');
  return out;
}

const totals = {};
const report = [];
for (const post of rows) {
  let size = { width: null, height: null };
  if (/^https:\/\//.test(post.cover_url || '')) size = await imageSize(post.cover_url, safeFetchUrl).catch(() => size);
  const usedBy = recent.filter((r) => r.cover_url === post.cover_url && String(r.id) !== String(post.id)).length;
  const checks = {
    ...visualChecks(post, { ...size, usedBy, trailerTitle: await trailerTitle(post.content || ''), a2uiNiches }),
    ...(useVision && visionOn() && post.cover_url && /^https:\/\//.test(post.cover_url) ? await visionChecks(post) : {}),
  };
  const fails = Object.entries(checks).filter(([, ok]) => ok === false).map(([k]) => k);
  for (const [k, ok] of Object.entries(checks)) {
    totals[k] ??= { ok: 0, total: 0, skipped: 0 };
    if (ok === null) { totals[k].skipped++; continue; }
    totals[k].total++;
    if (ok) totals[k].ok++;
  }
  report.push({ id: post.id, title: post.title, status: post.status, cover_url: post.cover_url, ...size, checks });
  console.log(`${fails.length ? 'ERR' : 'OK '} [${post.status}] ${post.id} "${post.title}"${fails.length ? `: falhou ${fails.join(', ')}` : ''}`);
}

console.log(`\nMatérias: ${rows.length}${useVision ? '' : ' (sem juiz de visão)'}`);
for (const [k, { ok, total, skipped }] of Object.entries(totals)) {
  const pct = total ? ` (${Math.round(ok / total * 100)}%)` : '';
  console.log(`  ${k.padEnd(28)} ${ok}/${total}${pct}${skipped ? ` · não medido ${skipped}` : ''}`);
}
if (process.env.EVAL_OUT) await writeFile(process.env.EVAL_OUT, JSON.stringify({ totals, report }, null, 1));
// Falha dura: matéria sem capa real ou sem crédito.
if (['capa', 'capa_real', 'capa_credito'].some((k) => totals[k] && totals[k].ok < totals[k].total)) process.exitCode = 1;
