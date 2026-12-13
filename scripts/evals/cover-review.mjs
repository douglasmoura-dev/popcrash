// Avaliação humana da estética das capas (#150), às cegas.
//   node scripts/evals/cover-review.mjs gerar atual.json [agente.json]
//     -> cover-review.html (página estática: nota 1-5 e defeitos por capa, salva no navegador, botão "Exportar")
//        e cover-review.key.json (qual capa é de qual rodada; NÃO abrir antes de avaliar)
//        Com duas rodadas, cada matéria mostra as duas capas em ordem sorteada, sem dizer qual é qual.
//   node scripts/evals/cover-review.mjs resumir respostas.json [cover-review.key.json]
//     -> humano-<rodada>.json por rodada ({ resumo, porId }), para usar em EVAL_HUMANO do visual-pipeline-eval.
// Entrada = EVAL_OUT do visual-pipeline-eval.mjs (itens com id, url, niche) + títulos do corpus.
import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes, randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const FLAGS = {
  entidade_errada: 'Não é o assunto da matéria',
  generica: 'Genérica / banco de imagens',
  cara_de_ia: 'Cara de IA',
  recorte_ruim: 'Recorte ruim (corta rosto/assunto)',
  baixa_qualidade: 'Borrada, pixelada ou esticada',
  texto_ou_marca: 'Texto, marca d\'água ou logo de outro site',
  repetitiva: 'Igual a outras capas do site',
};
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Monta as fichas às cegas. runs: [{ modo, itens: [{ id, url, niche, title? }] }] */
export function buildSheet(runs) {
  const key = {};
  const posts = new Map();
  for (const run of runs) {
    for (const it of run.itens || []) {
      if (!/^https:\/\//.test(it.url || '')) continue;
      const ficha = randomBytes(6).toString('hex');
      key[ficha] = { rodada: run.modo, id: String(it.id) };
      const p = posts.get(String(it.id)) || { id: String(it.id), niche: it.niche, title: it.title || '', capas: [] };
      p.title ||= it.title || '';
      p.capas.push({ ficha, url: it.url });
      posts.set(String(it.id), p);
    }
  }
  const list = [...posts.values()];
  for (const p of list) for (let i = p.capas.length - 1; i > 0; i--) { const j = randomInt(i + 1); [p.capas[i], p.capas[j]] = [p.capas[j], p.capas[i]]; }
  return { list, key };
}

export function renderHtml(list) {
  const flags = Object.entries(FLAGS).map(([k, v]) => `<label><input type="checkbox" data-flag="${k}"> ${esc(v)}</label>`).join('');
  const cards = list.map((p) => `<section><h2>${esc(p.title || `Matéria ${p.id}`)} <small>${esc(p.niche)}</small></h2>${p.capas.map((c) => `
<div class="capa" data-ficha="${esc(c.ficha)}"><img loading="lazy" src="${esc(c.url)}" alt="">
<div class="nota">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}">${n}</button>`).join('')}</div>
<div class="flags">${flags}</div></div>`).join('')}</section>`).join('\n');
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Avaliação de capas PopCrash</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<style>body{font:15px system-ui;margin:0 auto;max-width:1300px;padding:16px;background:#111;color:#eee}
section{border-bottom:1px solid #333;padding:12px 0;display:flex;flex-wrap:wrap;gap:16px}h2{width:100%;font-size:16px;margin:0}
small{color:#999;font-weight:normal}.capa{flex:1 1 560px;max-width:620px}img{width:100%;aspect-ratio:1200/630;object-fit:cover;background:#222}
.nota button{width:40px;height:32px;margin:4px 4px 4px 0;background:#333;color:#eee;border:1px solid #555;cursor:pointer}
.nota button.on{background:#e63;border-color:#e63}.flags{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:13px}
header{position:sticky;top:0;background:#111;padding:8px 0;z-index:1}</style></head><body>
<header><b>Notas 1 a 5</b> (5 = capa de revista profissional; 3 = aceitável; 1 = não publicaria). Às cegas: não sabemos qual sistema fez cada capa.
<button id="exp" type="button">Exportar respostas</button> <span id="cnt"></span></header>
${cards}
<script>
const K='popcrash-cover-review';const st=JSON.parse(localStorage.getItem(K)||'{}');
const save=()=>{localStorage.setItem(K,JSON.stringify(st));document.getElementById('cnt').textContent=Object.values(st).filter(v=>v.nota).length+' avaliadas';};
document.querySelectorAll('.capa').forEach(el=>{const f=el.dataset.ficha;const s=st[f]||(st[f]={flags:[]});
el.querySelectorAll('.nota button').forEach(b=>{if(+b.dataset.n===s.nota)b.classList.add('on');
b.onclick=()=>{s.nota=+b.dataset.n;el.querySelectorAll('.nota button').forEach(x=>x.classList.toggle('on',x===b));save();};});
el.querySelectorAll('[data-flag]').forEach(c=>{c.checked=s.flags.includes(c.dataset.flag);
c.onchange=()=>{s.flags=s.flags.filter(x=>x!==c.dataset.flag);if(c.checked)s.flags.push(c.dataset.flag);save();};});});
document.getElementById('exp').onclick=()=>{const a=document.createElement('a');
a.href=URL.createObjectURL(new Blob([JSON.stringify(st,null,1)],{type:'application/json'}));a.download='respostas-capas.json';a.click();};
save();
</script></body></html>`;
}

/** Junta respostas e chave: por rodada, média, % de notas ≥ 4, defeitos e notas por matéria. */
export function summarize(answers, key) {
  const out = {};
  for (const [ficha, a] of Object.entries(answers)) {
    const k = key[ficha];
    const nota = Number(a?.nota);
    if (!k || !Number.isInteger(nota) || nota < 1 || nota > 5) continue;
    const flags = (Array.isArray(a.flags) ? a.flags : []).filter((f) => Object.hasOwn(FLAGS, f));
    const r = (out[k.rodada] ??= { porId: {}, notas: [], flags: {} });
    r.porId[k.id] = { nota, flags };
    r.notas.push(nota);
    for (const f of flags) r.flags[f] = (r.flags[f] || 0) + 1;
  }
  for (const r of Object.values(out)) {
    const n = r.notas.length;
    r.resumo = { avaliadas: n, media: Math.round(r.notas.reduce((s, x) => s + x, 0) / n * 100) / 100,
      boas_pct: Math.round(r.notas.filter((x) => x >= 4).length / n * 1000) / 10, ruins_pct: Math.round(r.notas.filter((x) => x <= 2).length / n * 1000) / 10, flags: r.flags };
    delete r.notas;
    delete r.flags;
  }
  return out;
}

const main = process.argv[1] === fileURLToPath(import.meta.url);
const [cmd, ...args] = main ? process.argv.slice(2) : [];
if (cmd === 'gerar') {
  if (!args.length) throw new Error('uso: gerar rodada.json [outra.json]');
  const runs = await Promise.all(args.map((f) => readFile(f, 'utf8').then(JSON.parse)));
  const { list, key } = buildSheet(runs);
  await writeFile('cover-review.html', renderHtml(list));
  await writeFile('cover-review.key.json', JSON.stringify(key, null, 1));
  console.log(`cover-review.html: ${list.length} matérias, ${Object.keys(key).length} capas. Chave em cover-review.key.json.`);
} else if (cmd === 'resumir') {
  const answers = JSON.parse(await readFile(args[0], 'utf8'));
  const key = JSON.parse(await readFile(args[1] || 'cover-review.key.json', 'utf8'));
  for (const [rodada, r] of Object.entries(summarize(answers, key))) {
    await writeFile(`humano-${rodada}.json`, JSON.stringify(r, null, 1));
    console.log(`${rodada}: ${r.resumo.avaliadas} capas, média ${r.resumo.media}, boas (≥4) ${r.resumo.boas_pct}%, ruins (≤2) ${r.resumo.ruins_pct}% -> humano-${rodada}.json`);
  }
} else if (cmd) {
  throw new Error(`comando desconhecido: ${cmd}`);
}
