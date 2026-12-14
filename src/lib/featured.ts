// Ordem do carrossel de destaques da home, sem contador de views (sem mudar o schema).
// Sinais: repercussão (várias matérias recentes sobre o mesmo tema) e recência.
import { tagSlug } from './tags.ts';

export type TrendPost = {
  id: number;
  title: string;
  tags: string[];
  created_at: string | Date;
};

export type Topic = { name: string; slug: string; count: number };

const hoursSince = (d: string | Date, now: number) => Math.max(0, (now - new Date(d).getTime()) / 36e5);

// Pontuação: (1 + repercussão) / (horas + 2)^1.3. Repercussão = outras matérias da janela com tag em comum.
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
    const score = (1 + buzz) / Math.pow(hoursSince(p.created_at, now) + 2, 1.3);
    return { post: p, score, buzz };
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
