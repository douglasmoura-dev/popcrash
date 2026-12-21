// Jogos que vêm por aí, direto das lojas oficiais (sem chave): Steam, Xbox/Microsoft Store e Nintendo eShop.
// Mesmo jogo em várias lojas vira um item só, com as plataformas somadas. Só entra data completa (dia/mês/ano);
// "em breve", trimestre, ano sozinho e 31/12 (data provisória) ficam de fora.
// PlayStation Store e Epic não têm lista pública que funcione fora do navegador (ver official-art.mjs).
import { dataExtenso, type ItemLancamento } from './lancamentos.ts';

type Get = (url: string, init?: RequestInit) => Promise<unknown>;
type Jogo = { nome: string; iso: string; loja: string; plataforma: string; url: string };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[™®©]/g, '').replace(/\b(nintendo switch 2 edition|standard edition|edicao padrao)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// Link "Fonte" só para página das próprias lojas (o caminho vem da resposta da loja).
const LOJAS = /^(store\.steampowered\.com|www\.xbox\.com|www\.nintendo\.com)$/;
export const linkLoja = (u: string, reserva: string) => {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && LOJAS.test(url.hostname) ? url.href : reserva;
  } catch {
    return reserva;
  }
};
const valida = (iso: string | null | undefined, hoje: string, fim: string): iso is string =>
  !!iso && ISO.test(iso) && iso >= hoje && iso <= fim && !iso.endsWith('-12-31');

// ---------- Steam ----------
const MES: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
// Steam em inglês: "Feb 4, 2027" ou "4 Feb, 2027". Qualquer outra coisa ("Q1 2027", "Coming soon") = null.
export function dataSteam(txt: unknown): string | null {
  const s = String(txt ?? '').trim();
  const a = s.match(/^([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})$/) ?? null;
  const b = s.match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]*\.?,? (\d{4})$/) ?? null;
  const [mes, dia, ano] = a ? [a[1], a[2], a[3]] : b ? [b[2], b[1], b[3]] : [];
  const m = mes ? MES[mes.toLowerCase()] : undefined;
  return m ? `${ano}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}` : null;
}
export const idsSteam = (json: unknown, limite = 15): { id: number; nome: string }[] => {
  const itens = (json as { coming_soon?: { items?: { id?: number; name?: string }[] } })?.coming_soon?.items;
  return (Array.isArray(itens) ? itens : []).filter((i) => typeof i.id === 'number' && typeof i.name === 'string')
    .slice(0, limite).map((i) => ({ id: i.id!, nome: i.name!.trim() }));
};
export function jogoSteam(id: number, nome: string, detalhes: unknown): Jogo | null {
  const d = (detalhes as Record<string, { success?: boolean; data?: { type?: string; name?: string; release_date?: { date?: string } } }>)?.[id];
  if (!d?.success || (d.data?.type && d.data.type !== 'game')) return null;
  const iso = dataSteam(d.data?.release_date?.date);
  return iso ? { nome: d.data?.name?.trim() || nome, iso, loja: 'Steam', plataforma: 'PC', url: `https://store.steampowered.com/app/${id}/` } : null;
}
async function steam(get: Get): Promise<Jogo[]> {
  const ids = idsSteam(await get('https://store.steampowered.com/api/featuredcategories?cc=br&l=english'));
  const det = await Promise.all(ids.map((i) => get(`https://store.steampowered.com/api/appdetails?appids=${i.id}&cc=br&l=english`).catch(() => null)));
  return ids.map((i, k) => jogoSteam(i.id, i.nome, det[k])).filter((j): j is Jogo => j !== null);
}

// ---------- Xbox / Microsoft Store ----------
export const idsXbox = (json: unknown): string[] => {
  const itens = (json as { Items?: { Id?: string }[] })?.Items;
  return (Array.isArray(itens) ? itens : []).map((i) => i.Id ?? '').filter((id) => /^[A-Z0-9]{12}$/.test(id));
};
type MsProduto = { ProductId?: string; LocalizedProperties?: { ProductTitle?: string }[]; MarketProperties?: { OriginalReleaseDate?: string }[] };
export function jogosXbox(json: unknown): Jogo[] {
  const ps = (json as { Products?: MsProduto[] })?.Products;
  return (Array.isArray(ps) ? ps : []).flatMap((p) => {
    const nome = p.LocalizedProperties?.[0]?.ProductTitle?.trim();
    const iso = String(p.MarketProperties?.[0]?.OriginalReleaseDate ?? '').slice(0, 10);
    return nome && p.ProductId && ISO.test(iso)
      ? [{ nome, iso, loja: 'Xbox', plataforma: 'Xbox', url: `https://www.xbox.com/pt-BR/games/store/x/${p.ProductId}` }]
      : [];
  });
}
async function xbox(get: Get): Promise<Jogo[]> {
  const ids = idsXbox(await get('https://reco-public.rec.mp.microsoft.com/channels/Reco/V8.0/Lists/Computed/ComingSoon?Market=BR&Language=PT&ItemTypes=Game&deviceFamily=Windows.Xbox&count=25')).slice(0, 25);
  if (!ids.length) return [];
  return jogosXbox(await get(`https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${ids.join(',')}&market=BR&languages=pt-br`));
}

// ---------- Nintendo (eShop europeia, busca Solr pública) ----------
type NinDoc = { title?: string; dates_released_dts?: string[]; url?: string; system_names_txt?: string[] };
export function jogosNintendo(json: unknown): Jogo[] {
  const docs = (json as { response?: { docs?: NinDoc[] } })?.response?.docs;
  return (Array.isArray(docs) ? docs : []).flatMap((d) => {
    const iso = String(d.dates_released_dts?.[0] ?? '').slice(0, 10);
    if (typeof d.title !== 'string' || !ISO.test(iso)) return [];
    const sistema = d.system_names_txt?.find((s) => /switch/i.test(s)) ?? 'Switch';
    return [{ nome: d.title.trim(), iso, loja: 'Nintendo', plataforma: sistema.replace(/^Nintendo /, ''), url: linkLoja(`https://www.nintendo.com/${String(d.url ?? '').replace(/^\/+/, '')}`, 'https://www.nintendo.com/') }];
  });
}
async function nintendo(get: Get, dias: number): Promise<Jogo[]> {
  const q = new URLSearchParams({ q: '*', fq: `type:GAME AND dates_released_dts:[NOW/DAY TO NOW/DAY+${dias}DAYS]`, sort: 'popularity asc', rows: '30', wt: 'json' });
  return jogosNintendo(await get(`https://searching.nintendo-europe.com/pt/select?${q}`));
}

// ---------- Junta as lojas ----------
// Mesmo nome = um jogo; plataformas somadas, data mais cedo. Ordem: em mais lojas primeiro (sinal de jogo grande),
// depois a ordem de cada loja (destaque/popularidade). juntaAgenda depois ordena por data.
export function juntaLojas(listas: Jogo[][], { hoje, fim }: { hoje: string; fim: string }): ItemLancamento[] {
  const por = new Map<string, { j: Jogo; lojas: Set<string>; onde: Set<string>; ordem: number }>();
  let ordem = 0;
  for (const lista of listas) for (const j of lista) {
    if (!valida(j.iso, hoje, fim)) continue;
    const k = norm(j.nome);
    if (!k) continue;
    const atual = por.get(k);
    if (!atual) { por.set(k, { j, lojas: new Set([j.loja]), onde: new Set([j.plataforma]), ordem: ordem++ }); continue; }
    atual.lojas.add(j.loja);
    atual.onde.add(j.plataforma);
    if (j.iso < atual.j.iso) atual.j = { ...atual.j, iso: j.iso };
  }
  return [...por.values()]
    .sort((a, b) => b.lojas.size - a.lojas.size || a.ordem - b.ordem)
    .map(({ j, onde }) => ({ nome: j.nome, data: dataExtenso(j.iso), iso: j.iso, onde: [...onde], niche: 'games', fonte: { nome: j.loja, url: linkLoja(j.url, 'https://popcrash.com.br/') } }));
}

export async function buscaJogosLojas(hoje: string, fim: string, dias: number, get: Get): Promise<ItemLancamento[]> {
  const tenta = (p: Promise<Jogo[]>, nome: string) => p.catch((e) => (console.error(`[lancamentos] ${nome}`, e), [] as Jogo[]));
  const listas = await Promise.all([tenta(xbox(get), 'xbox'), tenta(steam(get), 'steam'), tenta(nintendo(get, dias), 'nintendo')]);
  return juntaLojas(listas, { hoje, fim });
}
