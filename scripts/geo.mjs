// Coordenadas dos lugares do bloco Mapa (#208, mapas). Só o código põe coordenada (a IA nunca manda lat/lon).
// Fonte: Wikidata (CC0), na geração, nunca por visita. Aceita o primeiro resultado da busca cujo rótulo é igual
// ao nome citado e que tem coordenada (P625); senão o lugar fica sem ponto. Mapa com menos de 2 pontos sai.
import { buildSurface, surfaceBlocks } from './a2ui.mjs';
import { mapLeaves } from './a2ui-catalog.mjs';

const UA = 'Mozilla/5.0 (compatible; PopCrashBot/1.0; +https://popcrash.com.br)';
const API = 'https://www.wikidata.org/w/api.php';
const norm = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const MIN_PONTOS = 2;

// Região citada como grupo (Douglas, 15/12: "Países europeus" ficou sem ponto): busca o continente/bloco no Wikidata.
// O rótulo do leitor continua o da matéria; só a busca muda.
const REGIOES = [
  [/^(os |as )?(demais |outros |outras |varios |diversos )?(paises|nacoes|mercados) (europeus|da europa)$|^europa( continental| ocidental)?$/, 'Europa'],
  [/^(a )?uniao europeia$|^(paises|estados[- ]membros) da (ue|uniao europeia)$|^ue$/, 'União Europeia'],
  [/^(os |as )?(demais |outros )?(paises )?(latino[- ]americanos|da america latina)$|^america latina$/, 'América Latina'],
  [/^(os |as )?(demais |outros )?paises (asiaticos|da asia)$|^asia$/, 'Ásia'],
  [/^(os |as )?(demais |outros )?paises (africanos|da africa)$|^africa$/, 'África'],
  [/^america do norte$/, 'América do Norte'],
  [/^america do sul$/, 'América do Sul'],
  [/^oriente medio$/, 'Oriente Médio'],
];
export const buscaDoLugar = (nome = '') => REGIOES.find(([re]) => re.test(norm(nome)))?.[1] || nome;

const wikidata = async (params) => {
  const res = await fetch(`${API}?${new URLSearchParams({ format: 'json', ...params })}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`wikidata ${res.status}`);
  return res.json();
};

// Busca pelo nome (pt) e lê a coordenada do primeiro item com rótulo igual.
export async function geocode(nome, api = wikidata) {
  const busca = await api({ action: 'wbsearchentities', search: nome, language: 'pt', uselang: 'pt', type: 'item', limit: '5' });
  const iguais = (busca?.search || []).filter((r) => /^Q\d+$/.test(r?.id || '') && [r.label, r.match?.text].some((t) => norm(t) === norm(nome)));
  if (!iguais.length) return null;
  const ent = await api({ action: 'wbgetentities', ids: iguais[0].id, props: 'claims' });
  const v = ent?.entities?.[iguais[0].id]?.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
  const lat = Number(v?.latitude), lon = Number(v?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (v?.globe && !/Q2$/.test(v.globe))) return null;
  return { lat, lon, fonte: 'Wikidata', pagina: `https://www.wikidata.org/wiki/${iguais[0].id}` };
}

// IA não manda coordenada: tira "geo" de todo lugar antes da validação (também dentro de Secao/Abas).
export const stripGeo = (blocks) => mapLeaves(blocks, (b) => (b?.component === 'Mapa' && Array.isArray(b.locais)
  ? { ...b, locais: b.locais.map((l) => (l && typeof l === 'object' ? { nome: l.nome, descricao: l.descricao, camada: l.camada } : l)) }
  : b));

// Põe as coordenadas no Mapa já validado. Sem Wikidata ou com menos de 2 pontos, o Mapa sai (os outros blocos ficam).
export async function withGeo(surface, api) {
  if (!surface) return surface;
  const blocks = surfaceBlocks(surface);
  let mudou = false;
  const out = [];
  for (const b of blocks) out.push(await geoBloco(b, api, () => { mudou = true; }));
  if (!mudou) return surface;
  return buildSurface(dropVazios(out)) ?? null;
}

async function geoBloco(b, api, marca) {
  if (b?.filhos) {
    const filhos = [];
    for (const f of b.filhos) filhos.push(await geoBloco(f, api, marca));
    return { ...b, filhos };
  }
  if (b?.component !== 'Mapa') return b;
  marca();
  const locais = [];
  for (const l of b.locais) {
    const geo = l.geo || (await geocode(buscaDoLugar(l.nome), api).catch(() => null));
    locais.push(geo ? { ...l, geo } : l);
  }
  return locais.filter((l) => l.geo).length >= MIN_PONTOS ? { ...b, locais } : null;
}
const dropVazios = (list) => list.filter(Boolean).map((b) => (b.filhos ? { ...b, filhos: dropVazios(b.filhos) } : b));

// Mapa pelo código (Douglas, 15/12: "aqui era pra ter um mapinha"; diretriz UI First): quando a IA não propõe Mapa e
// a matéria cita 2+ países ou regiões além do Brasil (ângulo Brasil sempre cita o Brasil), o código monta o Mapa com
// os nomes como estão no texto; withGeo põe as coordenadas e tira o bloco se não achar 2 pontos.
// Nome com maiúscula, como no texto ("Peru" país, não "peru"); acento ignorado.
const PAISES = ['Reino Unido', 'Inglaterra', 'Escocia', 'Estados Unidos', 'EUA', 'Canada', 'Mexico', 'Argentina', 'Chile', 'Colombia',
  'Peru', 'Uruguai', 'Paraguai', 'Portugal', 'Espanha', 'Franca', 'Alemanha', 'Italia', 'Holanda', 'Paises Baixos', 'Belgica', 'Suica',
  'Suecia', 'Noruega', 'Dinamarca', 'Finlandia', 'Polonia', 'Irlanda', 'Austria', 'Russia', 'Ucrania', 'Turquia', 'China', 'Japao',
  'Coreia do Sul', 'India', 'Australia', 'Nova Zelandia', 'Arabia Saudita', 'Emirados Arabes Unidos', 'Israel', 'Egito', 'Africa do Sul',
  'Nigeria', 'Singapura', 'Indonesia', 'Tailandia', 'Vietna', 'Filipinas', 'Taiwan', 'Hong Kong', 'Brasil',
  'Europa', 'Uniao Europeia', 'America Latina', 'America do Norte', 'America do Sul', 'Oriente Medio', 'Asia', 'Africa'];
const GRUPOS = /\b(?:(?:demais |outros |outras )?(?:paises|mercados) (?:europeus|asiaticos|africanos|latino-americanos|da Europa|da Asia|da Africa|da America Latina))\b/gi;
const POR_TAMANHO = [...PAISES].sort((a, b) => b.length - a.length);
const semAcento = (s = '') => String(s).normalize('NFD').replace(/\p{M}/gu, '');
const MAX_LUGARES = 12;

// Lugares citados no texto, na ordem da 1ª citação, com o nome como o leitor leu e o índice do parágrafo.
export function lugaresDoTexto(paras = []) {
  const achados = [];
  paras.forEach((orig, k) => {
    const p = semAcento(orig);
    const usados = [];
    const add = (i, len) => {
      if (usados.some(([a, b]) => i < b && i + len > a)) return;
      usados.push([i, i + len]);
      const nome = orig.slice(i, i + len).trim();
      if (!achados.some((a) => norm(buscaDoLugar(a.nome)) === norm(buscaDoLugar(nome)))) achados.push({ nome, k, i });
    };
    for (const m of p.matchAll(GRUPOS)) add(m.index, m[0].length);
    for (const nome of POR_TAMANHO) for (const m of p.matchAll(new RegExp(`(?<![\\p{L}])${nome}(?![\\p{L}])`, 'gu'))) add(m.index, nome.length);
  });
  // "Estados Unidos" e "EUA" são o mesmo lugar; o 1º citado fica.
  const eua = achados.filter((a) => /^(EUA|Estados Unidos)$/.test(semAcento(a.nome)));
  return achados.filter((a) => !eua.slice(1).includes(a)).sort((a, b) => a.k - b.k || a.i - b.i).slice(0, MAX_LUGARES);
}

const temMapa = (blocks) => blocks.some((b) => b?.component === 'Mapa' || (b?.filhos && temMapa(b.filhos)));
const paragrafos = (html = '') => [...String(html).matchAll(/<(p|ul|ol|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)]
  .map((m) => m[2].replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim());

export function withMapaDoTexto(surface, content = '') {
  if (!surface || !content) return surface;
  const blocks = surfaceBlocks(surface);
  if (temMapa(blocks)) return surface;
  const lugares = lugaresDoTexto(paragrafos(content));
  const fora = lugares.filter((l) => semAcento(l.nome) !== 'Brasil');
  if (fora.length < MIN_PONTOS) return surface;
  // Vai depois do parágrafo em que o 2º lugar de fora aparece (ali o leitor já tem os dois).
  const apos = fora[MIN_PONTOS - 1].k + 1;
  const mapa = { component: 'Mapa', titulo: 'Onde a notícia acontece', locais: lugares.map((l) => ({ nome: l.nome })), '@metadata': { apos } };
  return buildSurface([...blocks, mapa]) ?? surface;
}
