// Só leitura: simula o "Fundir em uma arte" do /admin numa matéria real, sem gravar nada no banco nem no R2.
// Mostra as fotos escolhidas (com crédito), se cada uma baixou e uma prévia pequena (base64) da arte fundida.
import sharp from 'sharp';
import { articleImages } from './visual/article-images.mjs';
import { composeCover } from './visual/cover-engine.mjs';
import { tmdbStills } from './official-art.mjs';

const UA = 'PopCrashBot/1.0 (+https://popcrash.com.br)';
const AI = /gerada por ia/i;

async function download(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok || !(res.headers.get('content-type') || '').startsWith('image/')) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

function candidates(post, stills) {
  const own = articleImages(String(post.content ?? '')).candidates.filter((c) => c.credit).map((c) => ({ u: c.url, c: c.credit, l: c.license, s: c.sourcePage, from: 'matéria' }));
  const cur = String(post.cover_url ?? '');
  const curOk = /^https:\/\//.test(cur) && !/\/(capas|ai|admin)\/|capa-montada/.test(cur) && post.cover_credit && !AI.test(post.cover_credit);
  const tm = stills.map((x) => ({ u: x.url, c: x.credito, l: x.licenca, s: x.pagina, from: 'TMDB' }));
  const out = [];
  for (const p of [...(curOk ? [{ u: cur, c: post.cover_credit, l: post.cover_license || '', s: post.cover_source_url || '', from: 'capa' }] : []), ...own, ...tm]) {
    if (out.length < 3 && !out.some((x) => x.u === p.u)) out.push(p);
  }
  return out;
}

export async function fuseCheck(db, id, name) {
  const [post] = await db.unsafe('select * from posts where id = $1', [id]);
  if (!post) return console.log(`post ${id}: não encontrado`);
  // Banco de produção não tem cover_credit: o crédito fica no fim do texto ("Imagem: crédito, licença").
  post.cover_credit ??= (String(post.content ?? '').match(/<p><em>Imagem: ([^<]*)<\/em><\/p>/g)?.pop() ?? '').replace(/<[^>]+>|^Imagem: /g, '').replace(/^Imagem: /, '');
  console.log(`post ${id}: ${post.title}\n  capa atual: ${post.cover_url} (${post.cover_credit || 'sem crédito'})`);
  const stills = name ? await tmdbStills(name).catch((e) => (console.log(`  TMDB falhou: ${e.message}`), [])) : [];
  const picks = candidates(post, stills);
  const assets = [];
  for (const p of picks) {
    try {
      assets.push({ buf: await download(p.u), credit: p.c, license: p.l, sourcePage: p.s, rights: /cc0|cc[- ]by|domínio público|public domain/i.test(p.l) ? 'licensed' : 'press_kit' });
      console.log(`  ok   [${p.from}] ${p.c} — ${p.u}`);
    } catch (e) {
      console.log(`  erro [${p.from}] ${p.c} — ${p.u}: ${e.message}`);
    }
  }
  if (assets.length < 2) return console.log('  RESULTADO: menos de 2 fotos, a fusão falharia');
  const { main, spec } = await composeCover({ direction: 'collage', assets, title: post.title, seed: 1, sizes: ['main'] });
  const g = await sharp(main).resize(256, 144, { fit: 'fill' }).greyscale().stats();
  const small = await sharp(main).resize(480).jpeg({ quality: 70 }).toBuffer();
  console.log(`  RESULTADO: arte ${spec.direction} com ${assets.length} fotos, entropia ${g.entropy.toFixed(2)}, avisos: ${spec.warnings.join('; ') || 'nenhum'}`);
  console.log(`  PREVIA_BASE64_INICIO\n${small.toString('base64')}\n  PREVIA_BASE64_FIM`);
}
