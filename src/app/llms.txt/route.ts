import { db } from '@/lib/db';
import { NICHES } from '@/components/niches';
import { AUTHOR, AUTHOR_BIO, CONTACT_EMAIL, EDITOR, SITE_NAME, SITE_URL } from '@/lib/seo';

export const dynamic = 'force-dynamic';

const oneLine = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();

// llms.txt (llmstxt.org): mapa do site em Markdown para assistentes de IA citarem as páginas certas.
export async function GET() {
  const posts = await db`
    SELECT slug, title, excerpt FROM posts WHERE status = 'published'
    ORDER BY created_at DESC LIMIT 50
  `;
  const body = `# ${SITE_NAME}

> Site brasileiro de notícias de games, filmes e séries, animes, cultura pop e tecnologia, em português (pt-BR), atualizado todo dia.

${AUTHOR_BIO} Cada matéria abre com um bloco "Em resumo", cita e linka a fonte original e traz o crédito da imagem.

## Editorias

${NICHES.map((n) => `- [${n.label}](${SITE_URL}/categoria/${n.slug}): ${n.description}`).join('\n')}

## Sobre

- [Sobre](${SITE_URL}/sobre): o que é o PopCrash e quem publica
- [Política editorial](${SITE_URL}/politica-editorial): uso de IA, checagem, fontes, correções e publicidade
- [${AUTHOR.name}](${SITE_URL}${AUTHOR.path}): quem escreve e como as matérias são feitas
- [${EDITOR.name}](${SITE_URL}${EDITOR.path}): ${EDITOR.role}
- [Contato](${SITE_URL}/contato): ${CONTACT_EMAIL}
- [Sitemap](${SITE_URL}/sitemap.xml)
- [Últimas 48 horas (Google News)](${SITE_URL}/news-sitemap.xml)
- [RSS das matérias](${SITE_URL}/feed.xml)

## Matérias recentes

${posts.map((p) => `- [${oneLine(p.title)}](${SITE_URL}/posts/${encodeURIComponent(p.slug)})${p.excerpt ? `: ${oneLine(p.excerpt)}` : ''}`).join('\n')}
`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
