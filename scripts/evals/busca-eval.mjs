// Eval da busca inteligente (#271) com as matérias reais (só leitura). Roda no container do worker:
//   node scripts/evals/busca-eval.mjs ["outra pergunta" ...]
// Para cada pergunta: intenção, tempo da consulta, matérias achadas, bloco montado e de quais matérias veio cada dado.
// Confere que todo item da resposta existe num bloco ou campo das matérias citadas (nada inventado).
import postgres from 'postgres';
import { buscar, interpretar, responder, norm } from '../busca.mjs';
import { splitContent, leaves } from '../a2ui.mjs';

export const PERGUNTAS = [
  'Quais filmes da Marvel estreiam em 2027?',
  'Compare os últimos jogos de Resident Evil',
  'Quais jogos gratuitos estão disponíveis?',
  'O que preciso assistir antes de Vingadores: Doomsday?',
  'História de Resident Evil',
  'GTA 6',
];

// Nome de cada item da resposta (linha da tabela, item da agenda/maratona, evento da cronologia).
const nomes = (b) => (b.component === 'Tabela' ? b.linhas.map((l) => l[0]) : b.component === 'Cronologia' ? b.eventos.map((e) => e.texto) : (b.itens || []).map((i) => i.nome || i.rotulo));

// Cada nome aparece no título, texto ou blocos de alguma matéria citada.
export function rastreavel(resposta, rows) {
  const fontes = rows.filter((r) => resposta.fontes.some((f) => f.slug === r.slug));
  const textos = fontes.map((r) => norm(`${r.title} ${JSON.stringify(leaves(splitContent(r.content || '').blocks))}`));
  return nomes(resposta.block).filter((n) => !textos.some((t) => t.includes(norm(n))));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!process.env.DATABASE_URL) throw new Error('falta DATABASE_URL');
  const db = postgres(process.env.DATABASE_URL, { max: 1 });
  const perguntas = process.argv.slice(2).length ? process.argv.slice(2) : PERGUNTAS;
  let falhas = 0;
  for (const q of perguntas) {
    const t0 = performance.now();
    const rows = await buscar(db, q);
    const ms = Math.round(performance.now() - t0);
    const p = interpretar(q);
    const r = responder(p, rows);
    const soltos = r ? rastreavel(r, rows) : [];
    falhas += soltos.length;
    console.log(JSON.stringify({ q, intencao: p.intencao, entidades: p.entidades, ano: p.ano, ms, achadas: rows.length,
      top: rows.slice(0, 5).map((x) => `${x.id} ${x.title}`), resposta: r ? { bloco: r.block.component, itens: nomes(r.block), fontes: r.fontes.map((f) => f.slug) } : null,
      ...(soltos.length ? { sem_fonte: soltos } : {}) }, null, 1));
  }
  await db.end();
  console.log(falhas ? `FALHOU: ${falhas} item(ns) sem matéria de origem` : 'OK: todo item da resposta vem das matérias citadas');
  process.exit(falhas ? 1 : 0);
}
