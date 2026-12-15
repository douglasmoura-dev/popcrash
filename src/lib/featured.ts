// Ordem do carrossel de destaques da home, sem contador de views (sem mudar o schema).
// Sinais: repercussão (várias matérias recentes sobre o mesmo tema), recência e apelo da matéria.
import { tagSlug } from './tags.ts';

export type TrendPost = {
  id: number;
  title: string;
  tags: string[];
  created_at: string | Date;
  has_cover?: boolean;
};

const norm = (s: string) => ' ' + tagSlug(s).replace(/-/g, ' ') + ' ';

// Franquias, marcas e pessoas que puxam clique no público do PopCrash.
const BIG_NAMES = [
  'gta', 'rockstar', 'playstation', 'ps5', 'ps6', 'xbox', 'nintendo', 'switch 2', 'zelda', 'mario', 'pokemon',
  'call of duty', 'fortnite', 'minecraft', 'resident evil', 'the last of us', 'god of war', 'elden ring', 'fromsoftware',
  'hollow knight', 'silksong', 'the witcher', 'cyberpunk', 'half life', 'valve', 'steam', 'final fantasy', 'kojima',
  'marvel', 'vingadores', 'homem aranha', 'batman', 'superman', 'dc', 'star wars', 'harry potter', 'netflix', 'disney',
  'hbo', 'stranger things', 'one piece', 'naruto', 'boruto', 'dragon ball', 'demon slayer', 'jujutsu kaisen', 'chainsaw man',
  'apple', 'iphone', 'samsung', 'galaxy', 'openai', 'chatgpt', 'gpt', 'gemini', 'nvidia', 'rtx', 'tesla', 'elon musk',
  'the game awards', 'tga', 'oscar', 'avatar', 'tarantino', 'nolan',
];

// Fatos que fazem a matéria ser manchete (anúncio, trailer, data, polêmica, números grandes).
const HOOKS = [
  'trailer', 'teaser', 'anuncia', 'anunciado', 'anunciada', 'revela', 'revelado', 'revelada', 'vaza', 'vazou', 'vazamento',
  'data de lancamento', 'ganha data', 'chega', 'estreia', 'confirmado', 'confirmada', 'confirma', 'oficial',
  'cancelado', 'cancelada', 'adiado', 'adiada', 'demite', 'demissoes', 'processo', 'polemica', 'morre', 'morreu',
  'recorde', 'bilhao', 'bilhoes', 'milhoes', 'gratis', 'gratuito', 'remake', 'sequencia', 'nova temporada', 'final',
  'vencedores', 'ganha', 'primeira imagem', 'gameplay', 'preco',
];

// Pautas de serviço/menores que raramente seguram a capa.
const LOW = ['patch', 'atualizacao', 'hotfix', 'manutencao', 'guia', 'como fazer', 'dicas', 'lista de', 'review'];

const hits = (text: string, words: string[]) => words.filter((w) => text.includes(' ' + w + ' ')).length;

// Apelo de 0 a 2: nome forte + gancho de manchete; pauta de serviço tira pontos.
export function appeal(p: Pick<TrendPost, 'title' | 'tags'>): number {
  const title = norm(p.title);
  const all = title + norm(p.tags.join(' '));
  let a = 0;
  if (hits(all, BIG_NAMES) > 0) a += 1;
  a += Math.min(hits(title, HOOKS), 2) * 0.5;
  if (/\d/.test(p.title)) a += 0.2;
  if (hits(title, LOW) > 0) a -= 0.8;
  return Math.max(0, Math.min(2, a));
}

export type Topic = { name: string; slug: string; count: number };

const hoursSince = (d: string | Date, now: number) => Math.max(0, (now - new Date(d).getTime()) / 36e5);

// Pontuação: (1 + repercussão) * (1 + apelo) / (horas + 2)^1.3; sem capa vale 30%. Repercussão = outras matérias da janela com tag em comum.
export function rankFeatured(posts: TrendPost[], { now = Date.now(), limit = 6 } = {}) {
  const bySlug = new Map<string, Set<number>>();
  for (const p of posts) {
    for (const tag of p.tags) {
      const s = tagSlug(tag);
      if (s.length < 2) continue;
      if (!bySlug.has(s)) bySlug.set(s, new Set());
      bySlug.get(s)!.add(p.id);
    }
  }

  const scored = posts.map((p) => {
    const others = new Set<number>();
    for (const tag of p.tags) for (const id of bySlug.get(tagSlug(tag)) ?? []) if (id !== p.id) others.add(id);
    const buzz = Math.min(others.size, 6);
    const hook = appeal(p);
    const cover = p.has_cover === false ? 0.3 : 1;
    const score = (cover * (1 + buzz) * (1 + hook)) / Math.pow(hoursSince(p.created_at, now) + 2, 1.3);
    return { post: p, score, buzz, appeal: hook };
  });

  return scored.sort((a, b) => b.score - a.score || b.post.id - a.post.id).slice(0, limit);
}

// Assuntos do momento: tags com 2+ matérias na janela, mais citadas primeiro.
export function topTopics(posts: TrendPost[], limit = 8): Topic[] {
  const map = new Map<string, Topic>();
  for (const p of posts) {
    const seen = new Set<string>();
    for (const tag of p.tags) {
      const slug = tagSlug(tag);
      if (slug.length < 2 || seen.has(slug)) continue;
      seen.add(slug);
      const t = map.get(slug) ?? { name: tag.trim(), slug, count: 0 };
      t.count++;
      map.set(slug, t);
    }
  }
  return [...map.values()]
    .filter((t) => t.count >= 2)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit);
}

// Ordem do carrossel com as fixadas no /admin (home_pins): fixadas primeiro, depois o ranking sem repetir, até `limit`.
export function mergeFeatured(pinned: number[], ranked: number[], limit = 6): number[] {
  const out = [...new Set(pinned)].slice(0, limit);
  for (const id of ranked) {
    if (out.length >= limit) break;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}
