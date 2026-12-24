// Fotos do elenco (#75): só o código põe foto (a IA nunca escolhe imagem). Fonte: TMDB, perfil da pessoa
// com nome idêntico ao citado na matéria, com crédito e link para a página da pessoa no TMDB.
// Sem TMDB (Douglas, 15/12: "quais fontes eu posso pegar das pessoas?"): Wikidata (P18) -> Commons, só licença livre,
// pessoa (Q5) com o mesmo nome e profissão do entretenimento, única; autor e licença no crédito.
import { tmdbSearch } from './official-art.mjs';
import { buildSurface, surfaceBlocks, leaves } from './a2ui.mjs';
import { mapLeaves } from './a2ui-catalog.mjs';

const norm = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const MAX_FOTOS = 8;

// Foto de uma pessoa: resultado com o mesmo nome e foto de perfil. Com 2+ homônimos, vale só quem domina
// (popularidade 3x a do 2º, ex. Brad Pitt ator x homônimos desconhecidos); empate continua ambíguo (null).
const DOMINA = 3;
export function escolhePessoa(name, results = []) {
  const same = results.filter((r) => norm(r.name) === norm(name) && r.profile_path && /^\/[\w-]+\.(jpg|png)$/.test(r.profile_path));
  if (same.length === 1) return same[0];
  const [a, b] = [...same].sort((x, y) => (y.popularity || 0) - (x.popularity || 0));
  return a && b && (a.popularity || 0) > 0 && (a.popularity || 0) >= DOMINA * (b.popularity || 0) ? a : null;
}

// Erro de rede ou 429 do TMDB: tenta de novo uma vez, depois de uma pausa.
async function buscaComRetry(search, name, pausa = 2000) {
  try { return await search(name); } catch {
    await new Promise((r) => setTimeout(r, pausa));
    return search(name);
  }
}

export async function personPhoto(name, search = (q) => tmdbSearch('person', q), pausa) {
  const data = await buscaComRetry(search, name, pausa);
  const p = escolhePessoa(name, data?.results || []);
  if (!p) return null;
  return { url: `https://image.tmdb.org/t/p/w185${p.profile_path}`, credito: 'TMDB', pagina: `https://www.themoviedb.org/person/${p.id}` };
}

const UA = 'Mozilla/5.0 (compatible; PopCrashBot/1.0; +https://popcrash.com.br)';
// Aceita as grafias do LicenseShortName ("CC BY-SA 4.0", "CC-BY-4.0", "CC0 1.0", "CC0-1.0", "Public domain"); NC/ND não casam.
const LIVRE = /^(cc0|pdm?\b|public domain|dom[ií]nio p[uú]blico|(cc[- ]?)?by(-sa)?[- ]?\d)/i;
// Profissões aceitas (P106). Q33999 ator, Q10800557 ator de cinema, Q10798782 ator de TV, Q2259451 ator de teatro,
// Q2405480 dublador, Q177220 cantor, Q639669 músico, Q2526255 diretor de cinema, Q28389 roteirista, Q3282637 produtor
// de cinema, Q245068 comediante, Q947873 apresentador de TV, Q4610556 modelo, Q5716684 dançarino, Q17125263 youtuber,
// Q2066131 atleta, Q488205 cantor-compositor, Q1028181 pintor, Q36180 escritor. Revisar se aparecer quem falta.
const PROFISSOES = new Set(['Q33999', 'Q10800557', 'Q10798782', 'Q2259451', 'Q2405480', 'Q177220', 'Q639669', 'Q2526255', 'Q28389',
  'Q3282637', 'Q245068', 'Q947873', 'Q4610556', 'Q5716684', 'Q17125263', 'Q2066131', 'Q488205', 'Q1028181', 'Q36180']);
const getJson = async (url) => {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.json();
};
const wikidataApi = (params) => getJson(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ format: 'json', ...params })}`);
const commonsApi = (params) => getJson(`https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ format: 'json', ...params })}`);
const ids = (claims = []) => claims.map((c) => c?.mainsnak?.datavalue?.value?.id).filter(Boolean);
const limpa = (s = '') => String(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

// Única pessoa (Q5) com o nome igual e profissão do entretenimento; homônimo ou ninguém = null.
async function pessoaUnica(name, wd) {
  const busca = await wd({ action: 'wbsearchentities', search: name, language: 'en', uselang: 'en', type: 'item', limit: '7' });
  const iguais = (busca?.search || []).filter((r) => /^Q\d+$/.test(r?.id || '') && [r.label, r.match?.text].some((t) => norm(t) === norm(name)));
  if (!iguais.length) return null;
  const ent = await wd({ action: 'wbgetentities', ids: iguais.map((r) => r.id).join('|'), props: 'claims' });
  const pessoas = Object.values(ent?.entities || {}).filter((e) => ids(e?.claims?.P31).includes('Q5')
    && ids(e?.claims?.P106).some((o) => PROFISSOES.has(o)));
  return pessoas.length === 1 ? pessoas[0] : null;
}

async function pessoaPorId(qid, wd) {
  if (!/^Q\d{1,12}$/.test(qid)) return null;
  const ent = await wd({ action: 'wbgetentities', ids: qid, props: 'claims' });
  const e = ent?.entities?.[qid];
  return ids(e?.claims?.P31).includes('Q5') ? e : null;
}

const COMMONS_FILE = /^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^\s?#]+$/;
// Imagem do Commons só com licença livre, autor e URLs do próprio Commons.
function fotoLivre(ii) {
  const meta = ii?.extmetadata || {};
  const licenca = limpa(meta.LicenseShortName?.value || '').slice(0, 40);
  const autor = limpa(meta.Artist?.value || '').slice(0, 100);
  const pagina = String(ii?.descriptionurl || '').replace(/^http:/, 'https:');
  const ok = LIVRE.test(licenca) && autor && /^https:\/\/upload\.wikimedia\.org\//.test(ii?.thumburl || '') && COMMONS_FILE.test(pagina);
  return ok ? { url: ii.thumburl, credito: `${autor} / Wikimedia Commons`, licenca, pagina } : null;
}

export async function commonsPhoto(name, { wd = wikidataApi, cm = commonsApi, largura = 370, qid } = {}) {
  // qid: item do Wikidata escolhido pelo operador (homônimos deixam a busca por nome sem resposta).
  const pessoa = qid ? await pessoaPorId(qid, wd) : await pessoaUnica(name, wd);
  const arquivo = pessoa?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
  if (typeof arquivo !== 'string' || !arquivo) return null;
  const info = await cm({ action: 'query', titles: `File:${arquivo}`, prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: String(largura) });
  return fotoLivre(Object.values(info?.query?.pages || {})[0]?.imageinfo?.[0]);
}

// IA não manda foto: tira qualquer "foto" que vier dela antes da validação.
// Recursivo: foto mandada pela IA dentro de Secao ou Abas também sai.
// Também a capa dos itens das Barras (só o código põe, em barras-capas.mjs).
export const stripPhotos = (blocks) => mapLeaves(blocks, (b) => {
  if (b?.component === 'Elenco' && Array.isArray(b.pessoas)) {
    return { ...b, pessoas: b.pessoas.map((p) => (p && typeof p === 'object' ? { nome: p.nome, papel: p.papel } : p)) };
  }
  if (b?.component === 'Barras' && Array.isArray(b.itens)) {
    return { ...b, itens: b.itens.map((i) => (i && typeof i === 'object' ? (({ imagem, ...r }) => r)(i) : i)) };
  }
  return b;
});

// Foto certa de uma pessoa: TMDB (perfil único) e, sem ele, Wikidata/Commons com licença livre. Sem nenhuma = null.
export async function fotoDaPessoa(nome, search, wiki = {}) {
  const foto = await personPhoto(nome, search).catch((e) => {
    if (process.env.A2UI_DEBUG) console.log(`[a2ui] elenco: sem foto de ${nome} (${e?.message || e})`);
    return null;
  });
  const livre = foto ? null : await commonsPhoto(nome, wiki).catch(() => null);
  if (!foto && !livre && process.env.A2UI_DEBUG) console.log(`[a2ui] elenco: ${nome} sem perfil único no TMDB nem foto livre no Wikidata`);
  return foto || livre;
}

// Põe as fotos nas pessoas (lista do Elenco) que ainda não têm. Devolve quantas achou.
export async function fotosNasPessoas(pessoas, search, wiki = {}) {
  let achadas = 0;
  for (const p of (Array.isArray(pessoas) ? pessoas : []).slice(0, MAX_FOTOS)) {
    if (!p || typeof p !== 'object' || p.foto) continue;
    const foto = await fotoDaPessoa(p.nome, search, wiki);
    if (foto) { p.foto = foto; achadas += 1; }
  }
  return achadas;
}

// Põe as fotos no Elenco já validado. Sem TMDB ou sem foto certa, a pessoa fica só com nome (fallback seguro).
export async function withCastPhotos(surface, search, wiki = {}) {
  const blocks = surfaceBlocks(surface);
  const elenco = leaves(blocks).find((b) => b.component === 'Elenco');
  if (!elenco) return surface;
  await fotosNasPessoas(elenco.pessoas, search, wiki);
  return buildSurface(blocks) ?? surface;
}

// /admin (Douglas, 16/12: "tem que ter um botão de buscar imagem"): opções de foto para o editor escolher.
// Todos os perfis do TMDB com foto (homônimos com os títulos conhecidos, para o editor saber quem é) + a do Commons.
const MAX_OPCOES = 6;
export async function opcoesDeFoto(nome, search = (q) => tmdbSearch('person', q), wiki = {}) {
  const data = await buscaComRetry(search, nome).catch(() => null);
  const tmdb = (data?.results || [])
    .filter((r) => Number.isInteger(r?.id) && typeof r.profile_path === 'string' && /^\/[\w-]+\.(jpg|png)$/.test(r.profile_path))
    .slice(0, MAX_OPCOES)
    .map((r) => ({
      url: `https://image.tmdb.org/t/p/w185${r.profile_path}`, credito: 'TMDB', pagina: `https://www.themoviedb.org/person/${r.id}`,
      legenda: [r.name, (r.known_for || []).map((k) => k?.title || k?.name).filter(Boolean).slice(0, 2).join(', ')].filter(Boolean).join(' · ').slice(0, 120),
    }));
  const livre = await commonsPhoto(nome, wiki).catch(() => null);
  return livre ? [...tmdb, { ...livre, legenda: `${nome} · Wikimedia Commons (${livre.licenca})` }] : tmdb;
}
