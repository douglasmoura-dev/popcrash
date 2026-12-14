// Ajuste único das matérias já gravadas (Douglas, 14/12): bloco Numeros que mistura números de assuntos diferentes
// fica só com o grupo do assunto principal, logo depois do parágrafo dele (mesma regra de porAssunto no plano).
// Mexe só nos componentes Numeros da superfície gravada; o resto do content não muda.
// Padrão é simulação; WRITE=1 grava. Uso: node scripts/numeros-assunto.mjs
import postgres from 'postgres';
import { readSurface, withSurface, stripSurface } from './a2ui.mjs';
import { porAssunto, paragraphs } from './visual-plan.mjs';

export function ajusta(content = '') {
  const surface = readSurface(content);
  const comps = surface?.createSurface?.components;
  if (!Array.isArray(comps)) return content;
  const paras = paragraphs(stripSurface(content));
  const topo = new Set(comps.find((c) => c.id === 'root')?.children || []);
  let mudou = false;
  const novos = comps.map((c) => {
    if (c?.component !== 'Numeros' || !Array.isArray(c.itens)) return c;
    const apos = c['@metadata']?.apos;
    const b = porAssunto({ component: 'Numeros', itens: c.itens, ...(apos === undefined ? {} : { apos }) }, paras);
    // Dentro de container (Secao, Abas) o lugar é do container: só tira os números de outro assunto.
    const novoApos = topo.has(c.id) ? b.apos : apos;
    if (b.itens.length === c.itens.length && novoApos === apos) return c;
    mudou = true;
    const meta = { ...(c['@metadata'] || {}), ...(novoApos === undefined ? {} : { apos: novoApos }) };
    return { ...c, itens: b.itens, ...(b.porAssunto ? { porAssunto: true } : {}), ...(Object.keys(meta).length ? { '@metadata': meta } : {}) };
  });
  return mudou ? withSurface(content, { ...surface, createSurface: { ...surface.createSurface, components: novos } }) : content;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sql = postgres(process.env.DATABASE_URL);
  const posts = await sql`select id, slug, content from posts where content like '<!--a2ui:%'`;
  let n = 0;
  for (const p of posts) {
    const novo = ajusta(p.content || '');
    if (novo === p.content) continue;
    n++;
    console.log('[numeros-assunto]', p.id, p.slug);
    if (process.env.WRITE === '1') await sql`update posts set content = ${novo} where id = ${p.id} and content = ${p.content}`;
  }
  console.log(`[numeros-assunto] ${n} post(s) ${process.env.WRITE === '1' ? 'ajustados' : 'a ajustar (simulação)'} de ${posts.length}`);
  await sql.end();
}
