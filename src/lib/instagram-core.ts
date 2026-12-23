// Regras puras do post no Instagram (@popcrashbr): legenda, escolha de fotos e enquadramento.
// Sem banco nem rede, para testar com node --test (src/lib/instagram.test.ts).

// Limites da API de publicação (Instagram API com login do Instagram).
export const MAX_FOTOS = 10; // carrossel: até 10 itens
export const MAX_LEGENDA = 2200;
export const MAX_HASHTAGS = 30;
export const IG_W = 1080;
export const IG_H = 1350; // 4:5, o formato que mais ocupa a tela no feed

export type Enquadrar = 'preencher' | 'inteira';
export type FotoIG = { url: string; credito: string };
export type Selecao = { ativo: boolean; fotos: FotoIG[]; enquadrar: Enquadrar; legenda: string };

// Reel: um vídeo .mp4 nosso (R2, pasta reels/) no lugar das fotos. Só o endereço público do nosso bucket vale,
// porque a API do Instagram baixa o arquivo de lá.
export const REEL_URL = /^https:\/\/img\.popcrash\.com\.br\/reels\/[\w-]+\.mp4$/;
// O gerador entrega o vídeo sem narração (a voz Aria é posta no Muse): esse arquivo nunca é publicado.
export const semVoz = (url: string) => /-sem-voz\.mp4$/.test(url);
export const ehVideo = (url: string) => /\.mp4(\?|$)/i.test(url);
export const ehReel = (s: { fotos: FotoIG[] }) => s.fotos.length === 1 && ehVideo(s.fotos[0].url);

const NICHE_TAGS: Record<string, string[]> = {
  games: ['games', 'videogame', 'gamer'],
  filmes: ['filmes', 'series', 'cinema'],
  animes: ['anime', 'animes', 'manga'],
  cultura_pop: ['culturapop', 'geek'],
  tech_ai: ['tecnologia', 'inteligenciaartificial', 'tech'],
};

const limpa = (s: unknown) => String(s ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

// Créditos únicos, na ordem das fotos ("Foto: A, B e C").
export function creditos(fotos: FotoIG[]): string {
  const vals = [...new Set(fotos.map((f) => limpa(f.credito)).filter(Boolean))];
  if (!vals.length) return '';
  return vals.length === 1 ? vals[0] : `${vals.slice(0, -1).join(', ')} e ${vals.at(-1)}`;
}

// Legenda padrão: título, linha fina, chamada para o link da bio, crédito e hashtags do nicho.
// No Instagram link na legenda não é clicável: a chamada aponta para a bio.
export function legendaPadrao(post: { title?: unknown; excerpt?: unknown; niche?: unknown }, fotos: FotoIG[]): string {
  const tags = ['popcrash', ...(NICHE_TAGS[String(post.niche ?? '')] ?? [])].map((t) => `#${t}`).join(' ');
  const cred = creditos(fotos);
  const partes = [
    limpa(post.title),
    limpa(post.excerpt),
    '👉 Matéria completa no link da bio (popcrash.com.br)',
    cred ? `📸 ${cred}` : '',
    tags,
  ].filter(Boolean);
  return ajustaLegenda(partes.join('\n\n'));
}

// Corta no limite do Instagram (2200 caracteres, 30 hashtags) sem quebrar palavra.
export function ajustaLegenda(texto: string): string {
  let t = String(texto ?? '').replace(/\r\n/g, '\n').trim();
  let n = 0;
  t = t.replace(/#[\p{L}\p{N}_]+/gu, (h) => (++n > MAX_HASHTAGS ? '' : h)).replace(/[ \t]+\n/g, '\n').trim();
  if (t.length <= MAX_LEGENDA) return t;
  const corte = t.slice(0, MAX_LEGENDA - 1);
  const espaco = corte.lastIndexOf(' ');
  return `${(espaco > MAX_LEGENDA * 0.8 ? corte.slice(0, espaco) : corte).trimEnd()}…`;
}

// Só https; sem duplicadas; no máximo 10.
export function limpaFotos(v: unknown): FotoIG[] {
  const lista = Array.isArray(v) ? v : [];
  const vistos = new Set<string>();
  const out: FotoIG[] = [];
  for (const f of lista) {
    const url = String((f as FotoIG)?.url ?? '').trim();
    if (!/^https:\/\/[^\s"'<>]+$/i.test(url) || vistos.has(url)) continue;
    vistos.add(url);
    out.push({ url, credito: limpa((f as FotoIG)?.credito).slice(0, 200) });
    if (out.length >= MAX_FOTOS) break;
  }
  return out;
}

export function lerSelecao(v: unknown): Selecao {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    ativo: o.ativo === true,
    fotos: limpaFotos(o.fotos),
    enquadrar: o.enquadrar === 'inteira' ? 'inteira' : 'preencher',
    legenda: ajustaLegenda(String(o.legenda ?? '')),
  };
}

// Por que não dá para publicar (ou null se dá).
export function problemaDaSelecao(s: Selecao): string | null {
  if (!s.fotos.length) return 'escolha pelo menos uma foto';
  if (s.fotos.length > MAX_FOTOS) return `no máximo ${MAX_FOTOS} fotos`;
  const videos = s.fotos.filter((f) => ehVideo(f.url));
  if (videos.length && s.fotos.length > 1) return 'o Reel vai sozinho: tire as fotos ou o vídeo';
  if (videos.some((f) => !REEL_URL.test(f.url))) return 'vídeo fora do nosso armazenamento';
  if (videos.some((f) => semVoz(f.url))) return 'este vídeo ainda está sem a voz Aria';
  if (!s.legenda.trim()) return 'falta a legenda';
  return null;
}

// Token de longa duração vale 60 dias; renova quando faltar menos de 50 (a API só renova token com mais de 24 h).
export const RENOVA_ANTES_MS = 50 * 24 * 3600 * 1000;
export const precisaRenovar = (expira: Date | null, agora = Date.now()) => !!expira && expira.getTime() - agora < RENOVA_ANTES_MS;
