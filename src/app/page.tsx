import { permanentRedirect } from 'next/navigation';
import { db } from '@/lib/db';
import { toCard } from '@/components/PostCard';
import { NewsFeed } from '@/components/NewsFeed';
import { JsonLd } from '@/components/JsonLd';
import { NICHES, nicheByKey, nichePath } from '@/components/niches';
import { mergeFeatured, rankFeatured, topTopics } from '@/lib/featured';
import { pinnedIds } from '@/lib/home-pins';
import { HomeModulos } from '@/components/HomeModulos';
import { modulosHomeCache } from '@/lib/home-modulos';
import { hojeBrasilia } from '@/lib/home-radar';
import { juntaAgenda } from '@/lib/lancamentos';
import { lancamentosExternosCache } from '@/lib/lancamentos-cache';
import { SITE_NAME, SITE_URL, publisher } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export const metadata = { alternates: { canonical: '/' } };

const MIN_SECTION = 2;

export default async function HomePage(props: { searchParams: Promise<{ niche?: string }> }) {
  const searchParams = await props.searchParams;
  // URLs antigas (/?niche=games) passam para a página de categoria indexável.
  if (nicheByKey(searchParams.niche)) permanentRedirect(nichePath(searchParams.niche));

  // Últimas 40 publicadas (com tags): base do carrossel de destaques, dos assuntos e da lista de últimas.
  const hoje = hojeBrasilia();
  const [rows, bySection, modulosMaterias, pinnedRows, externos] = await Promise.all([
    db`
      SELECT id, title, slug, excerpt, cover_url, niche, created_at, tags
      FROM posts WHERE status = 'published'
      ORDER BY created_at DESC LIMIT 40
    `,
    // Até 8 mais recentes por editoria, dos últimos 30 dias.
    db`
      SELECT id, title, slug, excerpt, cover_url, niche, created_at FROM (
        SELECT id, title, slug, excerpt, cover_url, niche, created_at,
          row_number() OVER (PARTITION BY niche ORDER BY created_at DESC) AS rn
        FROM posts
        WHERE status = 'published' AND niche = ANY(${NICHES.map((n) => n.key)})
          AND created_at > now() - interval '30 days'
      ) x WHERE rn <= 8
      ORDER BY created_at DESC
    `,
    // Resumo, agenda, radar e enquete (#268): calculados dos blocos gravados, com cache (sem IA nem query pesada por visita).
    modulosHomeCache(),
    // Fixadas no /admin (home_pins): só as publicadas, mesmo fora das últimas 40.
    pinnedIds().then((ids) => ids.length
      ? db`
          SELECT id, title, slug, excerpt, cover_url, niche, created_at, tags
          FROM posts WHERE status = 'published' AND id = ANY(${ids})
        `.then((r) => ids.map((id) => r.find((x) => Number(x.id) === id)).filter((x) => x !== undefined))
      : []),
    // Lançamentos de fato (TMDB, lojas de jogos, AniList), com cache de 6 h.
    lancamentosExternosCache(hoje),
  ]);
  const modulos = { ...modulosMaterias, agenda: juntaAgenda(modulosMaterias.agenda, externos, { hoje }) };

  const cards = rows.map(toCard);
  const trendInput = rows.map((r) => ({
    id: Number(r.id),
    title: String(r.title ?? ''),
    tags: Array.isArray(r.tags) ? r.tags.map(String) : [],
    created_at: r.created_at as string | Date,
    has_cover: Boolean(r.cover_url),
  }));
  const pinnedCards = pinnedRows.map(toCard);
  const ranked = rankFeatured(trendInput, { limit: 6 }).map((x) => x.post.id);
  const featuredIds = mergeFeatured(pinnedCards.map((c) => c.id), ranked, 6);
  const featured = featuredIds.map((id) => pinnedCards.find((c) => c.id === id) ?? cards.find((c) => c.id === id)!).filter(Boolean);
  const since = Date.now() - 48 * 36e5;
  const topics = topTopics(trendInput.filter((p) => new Date(p.created_at).getTime() >= since));

  const sectionCards = bySection.map(toCard);
  // Toda editoria com 2+ matérias no mês ganha seção própria (#267: Animes sumia da home com poucas matérias).
  // Se tirar os destaques deixar a seção com menos de 2, ela mostra também os que estão no carrossel.
  const sections = NICHES.map((n) => {
    const all = sectionCards.filter((p) => p.niche === n.key);
    const rest = all.filter((p) => !featuredIds.includes(p.id));
    return { niche: n.key as string, posts: rest.length >= MIN_SECTION ? rest : all };
  }).filter((s) => s.posts.length >= MIN_SECTION);

  const site = {
    '@context': 'https://schema.org',
    '@graph': [
      publisher,
      { '@type': 'WebSite', '@id': `${SITE_URL}/#site`, name: SITE_NAME, url: SITE_URL, inLanguage: 'pt-BR', publisher: { '@id': `${SITE_URL}/#org` },
        // A busca funciona por URL (/busca?q=), então o SearchAction é verdadeiro.
        potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/busca?q={search_term_string}` }, 'query-input': 'required name=search_term_string' } },
    ],
  };

  return (
    <>
      <JsonLd data={site} />
      <NewsFeed posts={cards} niche={null} home={{ featured, topics, sections, modulos: <HomeModulos m={modulos} />, radar: <HomeModulos m={modulos} parte="radar" /> }} />
    </>
  );
}
