// Jogos que vêm por aí, direto das lojas oficiais (sem chave): Steam (populares em breve) e Nintendo eShop.
// Mesmo jogo em várias lojas vira um item só, com as plataformas somadas. Só entra data completa (dia/mês/ano);
// "em breve", trimestre, ano sozinho e 31/12 (data provisória) ficam de fora.
// Xbox, PlayStation Store e Epic não têm lista pública que funcione fora do navegador (ver official-art.mjs).
import { dataExtenso, type ItemLancamento } from './lancamentos.ts';

type Get = (url: string, init?: RequestInit) => Promise<unknown>;
type Jogo = { nome: string; iso: string; loja: string; plataforma: string; url: string };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[™®©]/g, '').replace(/\b(nintendo switch 2 edition|standard edition|edicao padrao)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// Link "Fonte" só para página das próprias lojas (o caminho vem da resposta da loja).
const LOJAS = /^(store\.steampowered\.com|www\.nintendo\.com)$/;
export const linkLoja = (u: string, reserva: string) => {
  try {
    const url = new URL(u);
    const limpa = url.protocol === 'https:' && !url.username && !url.password && !url.port && LOJAS.test(url.hostname);
    return limpa ? url.href : reserva;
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
// Busca "Populares em breve" da Steam (json=1): só nome e logo; o id do app sai do caminho do logo (/apps/<id>/).
// A lista "coming_soon" do featuredcategories trazia jogo indie de ninguém (21/12), por isso não é usada.
// O logo só vale se for https num CDN da Steam; o id é só dígitos (até 10) e o nome é texto curto.
const CDN_STEAM = /^([a-z0-9-]+\.)*(steamstatic\.com|steampowered\.com)$/;
export function appIdDoLogo(logo: unknown): number | null {
  if (typeof logo !== 'string') return null;
  try {
    const u = new URL(logo);
    if (u.protocol !== 'https:' || !CDN_STEAM.test(u.hostname)) return null;
    const id = Number(u.pathname.match(/\/apps\/(\d{1,10})\//)?.[1]);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}
export const idsSteam = (json: unknown, limite = 15): { id: number; nome: string }[] => {
  const itens = (json as { items?: { name?: string; logo?: string }[] })?.items;
  return (Array.isArray(itens) ? itens : []).flatMap((i) => {
    const id = appIdDoLogo(i?.logo);
    const nome = typeof i?.name === 'string' ? i.name.trim().slice(0, 120) : '';
    return id && nome ? [{ id, nome }] : [];
  }).slice(0, limite);
};
export function jogoSteam(id: number, nome: string, detalhes: unknown): Jogo | null {
  const d = (detalhes as Record<string, { success?: boolean; data?: { type?: string; name?: string; release_date?: { date?: string } } }>)?.[id];
  if (!d?.success || (d.data?.type && d.data.type !== 'game')) return null;
  const iso = dataSteam(d.data?.release_date?.date);
  return iso ? { nome: d.data?.name?.trim() || nome, iso, loja: 'Steam', plataforma: 'PC', url: `https://store.steampowered.com/app/${id}/` } : null;
}
async function steam(get: Get): Promise<Jogo[]> {
  const ids = idsSteam(await get('https://store.steampowered.com/search/results/?filter=popularcomingsoon&json=1&count=25&cc=br&l=english'));
  const det = await Promise.all(ids.map((i) => get(`https://store.steampowered.com/api/appdetails?appids=${i.id}&cc=br&l=english`).catch(() => null)));
  return ids.map((i, k) => jogoSteam(i.id, i.nome, det[k])).filter((j): j is Jogo => j !== null);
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
// depois a posição dentro da própria loja, intercalando as lojas (1º da Steam, 1º da Nintendo, 2º da Steam...).
// Antes a Steam vinha inteira na frente e a Nintendo nunca entrava no corte (21/12). juntaAgenda ordena por data.
export function juntaLojas(listas: Jogo[][], { hoje, fim }: { hoje: string; fim: string }): ItemLancamento[] {
  const por = new Map<string, { j: Jogo; lojas: Set<string>; onde: Set<string>; pos: number; loja: number }>();
  listas.forEach((lista, loja) => {
    let pos = 0;
    for (const j of lista) {
      if (!valida(j.iso, hoje, fim)) continue;
      const k = norm(j.nome);
      if (!k) continue;
      const atual = por.get(k);
      if (!atual) { por.set(k, { j, lojas: new Set([j.loja]), onde: new Set([j.plataforma]), pos: pos++, loja }); continue; }
      atual.lojas.add(j.loja);
      atual.onde.add(j.plataforma);
      if (j.iso < atual.j.iso) atual.j = { ...atual.j, iso: j.iso };
    }
  });
  return [...por.values()]
    .sort((a, b) => b.lojas.size - a.lojas.size || a.pos - b.pos || a.loja - b.loja)
    .map(({ j, onde }) => ({ nome: j.nome, data: dataExtenso(j.iso), iso: j.iso, onde: [...onde], niche: 'games', fonte: { nome: j.loja, url: linkLoja(j.url, 'https://popcrash.com.br/') } }));
}

export async function buscaJogosLojas(hoje: string, fim: string, dias: number, get: Get): Promise<ItemLancamento[]> {
  const tenta = (p: Promise<Jogo[]>, nome: string) => p.catch((e) => (console.error(`[lancamentos] ${nome}`, e), [] as Jogo[]));
  // Xbox saiu: o host da lista "em breve" (reco-public.rec.mp.microsoft.com) não responde na Vercel (21/12, ECONNREFUSED).
  const listas = await Promise.all([tenta(steam(get), 'steam'), tenta(nintendo(get, dias), 'nintendo')]);
  // Quantos jogos cada loja devolveu (sai a cada 6 h, com o cache): mostra loja que parou de responder ou veio vazia.
  console.info(`[lancamentos] lojas steam=${listas[0].length} nintendo=${listas[1].length}`);
  return juntaLojas(listas, { hoje, fim });
}
