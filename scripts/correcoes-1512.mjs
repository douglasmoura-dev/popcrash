// Correções da auditoria editorial de 15/12 (#267), conferidas na fonte antes de gravar.
// Roda no container do fill-news. Sem WRITE=1 só simula (mostra o que mudaria).
//   node scripts/correcoes-1512.mjs          -> simulação
//   WRITE=1 node scripts/correcoes-1512.mjs  -> grava
// - 167 (Robert Downey Jr.): dizia "estreia prevista para maio de 2026". Data certa no Brasil: 16/12/2026
//   (spacemoney.com.br/cultura-e-entretenimento/filmes/vingadores-doutor-destino-estreia-brasil; post 201 do PopCrash).
// - 303 e 270: notícias de games (lançamentos da semana; Horn grátis na Epic Games Store) que estavam em Tech & IA.
// - 308 (GTA 6, prêmios): fica com o PR 263, que refaz os blocos da matéria.
import postgres from 'postgres';
import { bodyForEdit, editText } from './editorial.mjs';

const WRITE = process.env.WRITE === '1';
const db = postgres(process.env.DATABASE_URL);

const TEXTO = [{
  id: 167,
  de: '<strong>Vingadores: Doomsday</strong> tem estreia prevista para maio de 2026 e marca o início da nova fase dos Vingadores nos cinemas.',
  para: '<strong>Vingadores: Doutor Destino</strong> (Avengers: Doomsday, no original) estreia nos cinemas brasileiros em 16 de dezembro de 2026.',
}];
const NICHO = [{ id: 303, de: 'tech_ai', para: 'games' }, { id: 270, de: 'tech_ai', para: 'games' }];

try {
  for (const c of TEXTO) {
    const [p] = await db.unsafe('select content, md5(content) as v from posts where id = $1', [c.id]);
    const body = p ? bodyForEdit(p.content) : '';
    if (!body.includes(c.de)) { console.log(`= post ${c.id}: trecho não encontrado (já corrigido?)`); continue; }
    const content = editText(p.content, body.replace(c.de, c.para), (s) => s);
    if (!WRITE) { console.log(`~ post ${c.id}: trocaria\n  - ${c.de}\n  + ${c.para}`); continue; }
    const r = await db.unsafe('update posts set content = $1 where id = $2 and md5(content) = $3', [content, c.id, p.v]);
    console.log(r.count ? `+ post ${c.id}: texto corrigido` : `x post ${c.id}: mudou no meio, rode de novo`);
  }
  for (const c of NICHO) {
    if (!WRITE) {
      const [p] = await db.unsafe('select niche from posts where id = $1', [c.id]);
      console.log(`~ post ${c.id}: categoria ${p?.niche} -> ${p?.niche === c.de ? c.para : '(sem mudança)'}`);
      continue;
    }
    const r = await db.unsafe('update posts set niche = $1 where id = $2 and niche = $3', [c.para, c.id, c.de]);
    console.log(r.count ? `+ post ${c.id}: categoria ${c.de} -> ${c.para}` : `= post ${c.id}: categoria já não era ${c.de}`);
  }
  if (!WRITE) console.log('Simulação: nada gravado (WRITE=1 grava).');
} finally {
  await db.end({ timeout: 5 });
}
