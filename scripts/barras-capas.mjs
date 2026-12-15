// Capa oficial em cada item da comparação de tempo (Douglas, 15/12: "olha a comparação que eu queria", capa do jogo,
// número grande e barra). Só o código busca: loja/base oficial (Steam, TMDB...) pelo nome do item, com crédito.
// Sem capa certa, o item fica só com nome e número.
import { officialArt } from './official-art.mjs';
import { buildSurface, surfaceBlocks, leaves } from './a2ui.mjs';

export const TEMPO = new Set(['dias', 'semanas', 'meses', 'anos', 'horas']);
const MAX_ITENS = 4;
const NOME_SEGURO = /^[\p{L}\p{N}][\p{L}\p{N} :'’&.-]{1,39}$/u;

// Sigla comum -> nome oficial da loja ("GTA 5" -> "Grand Theft Auto V").
const ROMANO = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const SIGLAS = { GTA: 'Grand Theft Auto', RDR: 'Red Dead Redemption' };
export function nomeOficial(rotulo = '') {
  const m = String(rotulo).trim().match(/^(GTA|RDR)\s*(\d{1,2}|[IVX]+)?$/i);
  if (!m) return rotulo;
  const n = m[2] && /^\d+$/.test(m[2]) ? ROMANO[Number(m[2])] || m[2] : (m[2] || '').toUpperCase();
  return `${SIGLAS[m[1].toUpperCase()]}${n ? ` ${n}` : ''}`;
}

// Só https (o validador do bloco ainda confere o host da imagem na lista de hosts de imagem do a2ui).
const https = (u) => { try { return new URL(String(u)).protocol === 'https:' ? String(u) : ''; } catch { return ''; } };
const capa = (art) => {
  const url = https(art?.cover_url);
  const pagina = https(art?.cover_source_url);
  return url ? { url, credito: String(art.cover_credit || '').slice(0, 80), ...(pagina ? { pagina } : {}) } : null;
};

/** @param {any} surface @param {string} [niche] @param {(q: string, n: string) => Promise<any>} [buscar] @param {(nome: string, rotulo: string) => Promise<{url: string, credito?: string, pagina?: string}|null>} [reserva] */
// reserva(nome, rotulo): capa da biblioteca visual (#147) quando nenhuma loja achou (Douglas, 15/12: GTA 6 ficou só
// com o nome). Mesmo formato { url, credito, pagina? }.
export async function withBarrasCapas(surface, niche = 'games', buscar = officialArt, reserva = async () => null) {
  const blocks = surfaceBlocks(surface);
  const alvos = leaves(blocks).filter((b) => b.component === 'Barras' && TEMPO.has(b.unidade) && b.itens?.length >= 2 && b.itens.length <= MAX_ITENS);
  if (!alvos.length) return surface;
  for (const b of alvos) {
    for (const i of b.itens) {
      // Só nome de título (letras, números, espaço e pontuação comum) vira busca; a busca vai sempre para APIs fixas
      // (Steam, TMDB...) com o nome como parâmetro codificado, nunca como URL.
      if (i.imagem || !NOME_SEGURO.test(i.rotulo || '')) continue;
      const nome = nomeOficial(i.rotulo);
      const art = await buscar(nome, niche).catch(() => null) || (nome !== i.rotulo ? await buscar(i.rotulo, niche).catch(() => null) : null);
      const img = capa(art) || await reserva(nome, i.rotulo).catch(() => null);
      if (img?.url && https(img.url)) i.imagem = { url: img.url, credito: String(img.credito || '').slice(0, 80), ...(https(img.pagina) ? { pagina: img.pagina } : {}) };
      else console.log(`[a2ui] comparação sem capa: "${i.rotulo}"`);
    }
  }
  return buildSurface(blocks) ?? surface;
}
