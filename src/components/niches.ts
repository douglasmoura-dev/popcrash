// slug = caminho público (/categoria/<slug>); key = valor gravado em posts.niche.
export const NICHES = [
  { key: 'games', slug: 'games', label: 'Games', description: 'Notícias de games: lançamentos, consoles, PC, mobile e e-sports.' },
  { key: 'filmes', slug: 'filmes', label: 'Filmes & Séries', description: 'Notícias de filmes e séries: estreias, trailers, bilheteria e streaming.' },
  { key: 'animes', slug: 'animes', label: 'Animes', description: 'Notícias de animes e mangás: estreias, novas temporadas, trailers, dublagem e simulcast no Brasil.' },
  { key: 'cultura_pop', slug: 'cultura-pop', label: 'Cultura Pop', description: 'Notícias de cultura pop: quadrinhos, música, celebridades e colecionáveis.' },
  { key: 'tech_ai', slug: 'tech-ia', label: 'Tech & IA', description: 'Notícias de tecnologia e inteligência artificial.' },
] as const;

export type Niche = (typeof NICHES)[number];

export const nicheByKey = (key: unknown) => NICHES.find((n) => n.key === key) ?? null;
export const nicheBySlug = (slug: unknown) => NICHES.find((n) => n.slug === slug) ?? null;
export const nichePath = (key: string | null | undefined) => {
  const n = nicheByKey(key);
  return n ? `/categoria/${n.slug}` : '/';
};

export const nicheLabel = (key: string | null | undefined) =>
  nicheByKey(key)?.label ?? (key ? key.replace(/_/g, ' ') : '');

// Datas sempre no fuso de Brasília (o servidor roda em UTC).
export const formatDate = (d: string | Date, long = false) => {
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: long ? 'long' : 'short',
    year: 'numeric',
  });
};

export const isoDate = (d: unknown) => {
  const date = new Date(d as string);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};

// Data e hora no fuso de Brasília, para a assinatura da matéria ("15 de dezembro de 2026, 21h35").
export const formatDateTime = (d: string | Date) => {
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  const hora = date.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
  return `${formatDate(date, true)}, ${hora}`;
};
