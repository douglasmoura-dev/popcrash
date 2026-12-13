// Limpeza única: tira dos blocos já gravados os itens que citam o veículo de origem ou a publicação da matéria
// (a regra nova de scripts/a2ui.mjs). Reconstrói a superfície A2UI e o documento só dos posts afetados.
// Padrão é simulação; WRITE=1 grava. Uso: node scripts/limpa-fonte.mjs
import postgres from 'postgres';
import { splitContent, buildSurface, withSurface, citaFonte } from './a2ui.mjs';
import { readDoc, withDoc } from './article-doc.mjs';

const unb64 = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.entries(v).filter(([k]) => !['imagem', 'evidencias', '@metadata', 'url', 'src', 'slug'].includes(k)).flatMap(([, x]) => strings(x)) : []);
const sujo = (comps) => comps.some((c) => strings(c).some((t) => citaFonte(t, c?.component === 'Notas')));

export function limpa(content) {
  let out = content;
  const a = /^\s*<!--a2ui:([A-Za-z0-9_-]+)-->/.exec(out);
  if (a && sujo(unb64(a[1])?.createSurface?.components || [])) out = withSurface(out, buildSurface(splitContent(out).blocks));
  const d = /<!--pcdoc:([A-Za-z0-9_-]+)-->\s*$/.exec(out);
  if (d && sujo((unb64(d[1])?.secoes || []).flatMap((s) => (s.blocos || []).filter((b) => b.tipo === 'a2ui').map((b) => b.bloco)))) {
    const { doc, origem } = readDoc(out);
    if (origem === 'documento') out = withDoc(out, doc);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sql = postgres(process.env.DATABASE_URL);
  const posts = await sql`select id, slug, content from posts`;
  let n = 0;
  for (const p of posts) {
    const novo = limpa(p.content || '');
    if (novo === p.content) continue;
    n++;
    console.log('[limpa-fonte]', p.id, p.slug);
    if (process.env.WRITE === '1') await sql`update posts set content = ${novo} where id = ${p.id}`;
  }
  console.log(`[limpa-fonte] ${n} post(s) ${process.env.WRITE === '1' ? 'limpos' : 'a limpar (simulação)'} de ${posts.length}`);
  await sql.end();
}
