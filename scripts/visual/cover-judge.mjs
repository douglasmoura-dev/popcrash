// Juiz da capa pronta (meta do Douglas, 14/12: 99% de capas adequadas). A mesma régua da visual-eval, issue #150, roda
// no pipeline antes de gravar: identidade (o assunto aparece?) e relevância (serve de capa?). Sem rede aqui: o
// modelo de visão entra por injeção (ask). Resposta do modelo que falhou = null (não medido), nunca reprovação.

const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Identidade comprovada pelos metadados da fonte: o nome do assunto aparece no crédito, na página de origem ou no
 * endereço da imagem (mesma regra de 2 provas do agente; o modelo de visão não reconhece rosto).
 */
export function identityByMetadata(subject, item = {}) {
  const name = norm(subject);
  if (name.length < 4 || (!name.includes(' ') && name.length < 6)) return false;
  let page = item.cover_source_url || '';
  try { page = decodeURIComponent(page); } catch { /* mantém */ }
  let file = '';
  try { file = decodeURIComponent(new URL(item.cover_url || '').pathname); } catch { file = ''; }
  return [item.cover_credit, page, file].some((t) => ` ${norm(t)} `.includes(` ${name} `));
}

const clean = (s, n = 200) => String(s || '').replace(/[\r\n<>"]/g, ' ').slice(0, n);
const YES = ' Termine a resposta com SIM ou NAO.';

/** Pergunta de identidade e de relevância (as mesmas da visual-eval). */
export const identityQuestion = (title, subject) => `Notícia: "${clean(title)}". Tema: "${clean(subject, 80)}". Esta imagem mostra exatamente esse ` +
  'jogo, filme, série, produto, empresa ou pessoa (não outro parecido, outra versão ou outro modelo)?' + YES;
export const relevanceQuestion = (title) => `Notícia: "${clean(title)}". Esta imagem serve como capa desta notícia? Responda NAO ` +
  'se for ícone ou logo sozinho, gráfico, mapa, linha do tempo, objeto avulso da marca ou captura de tela de outro assunto.' + YES;

/**
 * judge(post, cover) -> { identidade, relevancia, ok }. ask(url, pergunta) devolve true/false/null.
 * subjectOf(title) dá o assunto (titleSubject do trailer.mjs). ok = nenhuma das duas reprovou.
 */
export function makeCoverJudge({ ask, subjectOf = (t) => t }) {
  const safe = (url, q) => Promise.resolve().then(() => ask(url, q)).catch(() => null);
  return async (post, cover) => {
    const url = cover?.cover_url;
    if (!url) return { identidade: null, relevancia: null, ok: false };
    const subject = subjectOf(post.title) || post.title;
    const identidade = identityByMetadata(subject, cover) ? true : await safe(url, identityQuestion(post.title, subject));
    const relevancia = await safe(url, relevanceQuestion(post.title));
    return { identidade, relevancia, ok: identidade !== false && relevancia !== false };
  };
}

/**
 * Segunda passada, em série e com pausa, para as notas que ficaram null (429 da NVIDIA com as perguntas em paralelo).
 * results[i] é a nota de jobs[i]; redo(i) julga de novo. Só troca o campo que estava null.
 */
export async function fillMissing(results, redo, { pause = 1500, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const out = [...results];
  for (const [i, v] of results.entries()) {
    if (!v || (v.identidade !== null && v.relevancia !== null)) continue;
    await wait(pause);
    const again = await redo(i).catch(() => null);
    if (again) out[i] = { ...v, identidade: v.identidade ?? again.identidade, relevancia: v.relevancia ?? again.relevancia };
  }
  return out;
}
