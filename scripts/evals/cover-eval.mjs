// Eval da checagem de capa (modelo de visão em scripts/cover-check.mjs), com as capas reais do banco.
// Positivos: capa publicada com o título da própria matéria (deve aceitar).
// Negativos: a mesma capa com o título de outra matéria de outra categoria (deve recusar).
// Capas genéricas do R2 e montadas (2 ou 3 fotos) ficam de fora. Precisa de DATABASE_URL e NVIDIA_API_KEY. EVAL_N (padrão 10).
//   node scripts/evals/cover-eval.mjs
import postgres from 'postgres';
import { coverMatches, resetChecks, visionOn } from '../cover-check.mjs';
import { setup } from './nvidia.mjs';

if (!process.env.DATABASE_URL) throw new Error('falta DATABASE_URL');
await setup();
if (!visionOn()) throw new Error('sem modelo de visão disponível: nada a avaliar');
const db = postgres(process.env.DATABASE_URL, { max: 2 });
const n = Math.max(2, Number(process.env.EVAL_N || 10));
const rows = await db.unsafe(
  `select id, title, niche, cover_url from posts where status::text = 'published' and cover_url like 'https://%'
   and cover_url not like '%/fallback/%' and cover_url not like '%/duplas/%' and cover_url not like '%/triplas/%'
   and cover_url not like '%/capa-montada%' order by created_at desc limit $1`,
  [n],
);
await db.end();

const cases = [];
for (const r of rows) {
  cases.push({ cover: r, title: r.title, niche: r.niche, esperado: true });
  const other = rows.find((o) => o.niche !== r.niche && o.id !== r.id);
  if (other) cases.push({ cover: r, title: other.title, niche: other.niche, esperado: false });
}

// Capas ruins reais (13/12): passavam porque "mostram o tema" (marca/ícone/objeto avulso). Devem ser recusadas.
const CW = 'https://upload.wikimedia.org/wikipedia/commons';
for (const [url, title, niche] of [
  [`${CW}/a/a6/Netflix_Wii_Disc.jpg`, 'Netflix fecha acordo de US$ 4 bilhões por direitos da Copa do Mundo 2030 e 2034 nos EUA', 'filmes'],
  [`${CW}/e/e3/WhatsApp_Red.png`, 'WhatsApp testa criptografia pós-quântica no Android', 'tech_ai'],
  [`${CW}/thumb/0/0f/Samsung_galaxy_young.jpg/1280px-Samsung_galaxy_young.jpg`, 'Samsung patenteia estrutura híbrida de titânio e alumínio para Galaxy', 'tech_ai'],
]) cases.push({ cover: { cover_url: url }, title, niche, esperado: false });

let ok = 0, falseAccept = 0, falseReject = 0;
for (const c of cases) {
  resetChecks();
  const got = await coverMatches({ cover_url: c.cover.cover_url }, { title: c.title, subject: c.title, niche: c.niche });
  if (got === c.esperado) ok++; else if (got) falseAccept++; else falseReject++;
  console.log(`${got === c.esperado ? 'OK ' : 'ERR'} ${c.esperado ? 'própria' : 'trocada'} "${c.title}" <- ${c.cover.cover_url}`);
}
console.log(`\nCasos: ${cases.length} | acerto: ${Math.round(ok / Math.max(cases.length, 1) * 100)}% | ` +
  `capa errada aceita: ${falseAccept} | capa certa recusada: ${falseReject}`);
if (falseAccept > 0) process.exitCode = 1;
