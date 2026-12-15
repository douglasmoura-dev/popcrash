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
