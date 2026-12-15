// Eval da home generativa (#268) com matérias reais: lê as publicadas dos últimos 30 dias no banco (DATABASE_URL,
// só leitura), monta os módulos com o MESMO código da home (src/lib/home-radar.ts) e confere:
//   - quais módulos aparecem e com quantos itens (módulo sem dado tem que sumir);
//   - agenda: toda data é de hoje em diante, vem de um bloco gravado na matéria linkada e o título aparece nela;
//   - radar: contagem confere com as tags das matérias da janela;
//   - resumo: só matérias das últimas 24 h, sem repetir;
//   - enquete: existe na matéria linkada.
// Nada de IA: roda em milissegundos e pode ir no CI ou no Coolify.
//   DATABASE_URL=... node scripts/evals/home-eval.mjs   (EVAL_NOW=ISO para fixar a data; EVAL_OUT=arquivo.json)
import { writeFile } from 'node:fs/promises';
import postgres from 'postgres';
import { NICHES } from '../a2ui-catalog.mjs';
import { modulosHome, modulosVisiveis, blocosDe, hojeBrasilia } from '../../src/lib/home-radar.ts';

const now = process.env.EVAL_NOW ? Date.parse(process.env.EVAL_NOW) : Date.now();
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const rows = await sql`
  SELECT id, title, slug, niche, tags, excerpt, cover_url, created_at, content
  FROM posts WHERE status = 'published' AND created_at > ${new Date(now - 30 * 864e5)} AND created_at <= ${new Date(now)}
  ORDER BY created_at DESC LIMIT 150`;
await sql.end();
const posts = rows.map((r) => ({ ...r, id: Number(r.id), tags: r.tags ?? [] }));
const t0 = performance.now();
const m = modulosHome(posts, NICHES, { now });
const ms = performance.now() - t0;

const falhas = [];
const bySlug = new Map(posts.map((p) => [p.slug, p]));
const n = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const hoje = hojeBrasilia(now);
for (const i of m.agenda) {
  const p = bySlug.get(i.href.replace('/posts/', ''));
  if (!p) falhas.push(`agenda: matéria ${i.href} não existe`);
  else if (!JSON.stringify(blocosDe(p)).includes(JSON.stringify(i.nome).slice(1, -1))) falhas.push(`agenda: "${i.nome}" não está nos blocos de ${p.id}`);
  if (i.iso < hoje) falhas.push(`agenda: "${i.nome}" já passou (${i.iso})`);
}
for (const painel of m.radar) {
  for (const a of painel.assuntos) {
    const real = posts.filter((p) => now - new Date(p.created_at).getTime() <= 7 * 864e5 && (!painel.niche || p.niche === painel.niche)
      && p.tags.some((t) => n(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') === a.slug)).length;
    if (real !== a.materias) falhas.push(`radar: ${a.nome} diz ${a.materias}, banco tem ${real}`);
  }
}
const vistos = new Set();
for (const r of m.resumo) {
  if (vistos.has(r.href)) falhas.push(`resumo: repetido ${r.href}`);
  vistos.add(r.href);
  if (now - Date.parse(r.created_at) > 24 * 36e5) falhas.push(`resumo: ${r.href} tem mais de 24 h`);
}
if (m.enquete && !blocosDe(bySlug.get(m.enquete.slug) ?? {}).some((b) => b.component === 'Enquete' && b.pergunta === m.enquete.pergunta)) falhas.push('enquete: não está na matéria');

const comBlocos = posts.filter((p) => blocosDe(p).length).length;
const relatorio = {
  quando: new Date(now).toISOString(),
  materias: posts.length,
  materiasComBlocos: comBlocos,
  msParaMontar: Math.round(ms * 10) / 10,
  modulos: modulosVisiveis(m),
  resumo: m.resumo.map((r) => `${r.created_at.slice(11, 16)} [${r.niche}] ${r.titulo}`),
  radar: m.radar.map((p) => ({ aba: p.niche ?? 'tudo', assuntos: p.assuntos.map((a) => `${a.nome} (${a.materias})`) })),
  agenda: m.agenda.map((i) => `${i.iso} ${i.nome} <- ${i.href}`),
  enquete: m.enquete ? `${m.enquete.pergunta} <- /posts/${m.enquete.slug}` : null,
  falhas,
};
console.log(JSON.stringify(relatorio, null, 2));
if (process.env.EVAL_OUT) await writeFile(process.env.EVAL_OUT, JSON.stringify(relatorio, null, 2));
process.exitCode = falhas.length ? 1 : 0;
