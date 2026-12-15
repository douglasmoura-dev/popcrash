// Busca inteligente (#271): entende a pergunta (estreias, comparação, grátis, ordem para assistir) e responde com um
// bloco A2UI montado SÓ com dados já publicados nas matérias (blocos validados na gravação + campos do post).
// Nada de IA na visita (diretriz Free First): a intenção sai de regras, a recuperação é full-text do Postgres
// e a composição é código. Toda resposta cita as matérias de onde veio cada dado.
import { splitContent, leaves } from './a2ui.mjs';
import { analiseTabela } from './quant.mjs';

// Mesmo escape do ILIKE da busca convencional (src/lib/search.ts).
export const likePattern = (q) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;


// Limites da resposta (cabem no bloco sem rolagem longa) e da consulta.
const MAX_TERMOS = 8;
const MAX_DATAS = 10;
const MAX_COMPARADOS = 5;
const MAX_GRATIS = 8;
const MAX_FONTES = 8;
const MAX_LINHAS_SQL = 30;
const FUSO = 'America/Sao_Paulo'; // datas no horário de Brasília, como o resto do site

export const norm = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const STOP = new Set(('a o as os um uma uns umas de da do das dos e em no na nos nas por para pra com sem que qual quais quem quando ' +
  'como onde ja eu voce voces me meu minha se ao aos sobre entre ate the of vs versus sao ser esta estao estarao vai vao tem ter ha ' +
  'preciso precisa devo posso antes depois ultimos ultimas ultimo ultima novos novas mais todos todas lista listar mostre mostra ' +
  'compare comparar comparacao compara diferenca diferencas disponiveis disponivel agora hoje ano').split(' '));
// Palavras de tipo/intenção: ajudam a recuperar, mas não identificam o assunto.
const GENERICO = /^(historia|cronologia|linha|tempo|trajetoria|evolucao|filme|filmes|serie|series|jogo|jogos|game|games|anime|animes|estrei\w*|lanc\w*|chega\w*|sai|saem|saira|sairao|gratis|gratuit\w*|graca|free|assistir|ver|jogar|ordem|maratona|data|datas|calendario|novidade\w*)$/;
const SINONIMOS = { mcu: ['marvel'], gratis: ['gratis', 'gratuito', 'free'], gratuitos: ['gratis', 'gratuito', 'free'], gratuito: ['gratis', 'gratuito', 'free'] };
// Títulos com nome diferente no Brasil: a entidade casa com qualquer um dos nomes.
const ALIASES = { doomsday: ['doomsday', 'doutor destino'] };
const nomesDe = (e) => ALIASES[e] ?? [e];
// "jogos" na pergunta = só matérias de games (evita app grátis ou Wi-Fi grátis numa pergunta sobre jogos).
const NICHO_GAMES = /\b(jogo|jogos|game|games)\b/;

export function interpretar(q) {
  const n = norm(q);
  const intencao =
    /\b(assistir|ver|jogar) antes\b|\bordem (para|pra|de|cronologica)\b|\bmaratona\b|\bpreciso (ver|assistir)\b/.test(n) ? 'maratona'
      : /\b(historia|cronologia|linha do tempo|trajetoria|evolucao)\b/.test(n) ? 'cronologia'
      : /\b(compar\w*|versus|vs\.?|diferenc\w* entre)\b/.test(n) ? 'comparar'
        : /\b(gratis|gratuit\w*|de graca|free)\b/.test(n) ? 'gratis'
          : /\b(estrei\w*|lanc\w*|chega\w*|saem|saira|sairao|calendario|quando sai)\b|\b20\d\d\b/.test(n) ? 'estreias'
            : 'lista';
  const ano = n.match(/\b(20\d\d)\b/)?.[1];
  const palavras = [...new Set((n.match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w.length >= 2 && !STOP.has(w) && w !== ano))];
  const termos = [...new Set(palavras.flatMap((w) => SINONIMOS[w] ?? [w]))].slice(0, MAX_TERMOS);
  const entidades = termos.filter((w) => !GENERICO.test(w));
  return { intencao, termos, entidades, ...(ano ? { ano } : {}), ...(NICHO_GAMES.test(n) ? { nicho: 'games' } : {}) };
}

// tsquery seguro: só letras/números (vindos de interpretar) com prefixo; "&" exige todos, "|" aceita qualquer um.
const lexema = (w) => `${w.replace(/[^\p{L}\p{N}]/gu, '')}:*`;
// Entidade com apelido vira grupo: (doomsday:* | doutor:* & destino:*).
const grupo = (e) => { const ns = nomesDe(e); return ns.length > 1 ? `(${ns.map((n) => n.split(' ').map(lexema).join(' & ')).join(' | ')})` : lexema(e); };
export function tsQueries(p) {
  const base = p.entidades.length ? p.entidades : p.termos;
  if (!base.length) return null;
  const todos = [...base.map(grupo), ...(p.ano ? [lexema(p.ano)] : [])];
  const ou = [...new Set([...p.termos.flatMap((t) => nomesDe(t).flatMap((n) => n.split(' '))), ...(p.ano ? [p.ano] : [])])].map(lexema);
  return { e: todos.join(' & '), ou: ou.join(' | ') };
}

// O post fala do assunto: todas as entidades aparecem no título, resumo ou texto.
const falaDe = (p, post) => {
  const t = norm(`${post.title} ${post.excerpt || ''} ${splitContent(post.content || '').html}`);
  return p.entidades.every((e) => nomesDe(e).some((n) => t.includes(n)));
};
const blocosDe = (post) => leaves(splitContent(post.content || '').blocks);
const anoDe = (t) => Number(String(t ?? '').match(/\b(19|20)\d\d\b/)?.[0] || 0);
const fonte = (post) => ({ slug: post.slug, title: post.title });
const unicas = (fs) => fs.filter((f, i, a) => a.findIndex((x) => x.slug === f.slug) === i).slice(0, MAX_FONTES);

function estreias(p, posts) {
  const itens = [];
  for (const post of posts) {
    for (const b of blocosDe(post)) {
      const add = (nome, data, extra = {}) => {
        if (typeof nome === 'string' && nome && typeof data === 'string' && data) itens.push({ nome, data, ...extra, _f: fonte(post) });
      };
      if (b.component === 'Calendario') b.itens.forEach((i) => add(i.nome, i.data, { ...(i.iso ? { iso: i.iso } : {}), ...(i.onde ? { onde: i.onde } : {}), ...(i.status ? { status: i.status } : {}) }));
      if (b.component === 'Contagem') add(b.nome, b.data, b.iso ? { iso: b.iso } : {});
      if (b.component === 'FichaTitulo') add(b.nome, b.estreia);
      if (b.component === 'FichaJogo') add(b.nome, b.lancamento);
    }
  }
  const ok = itens
    .filter((i) => !p.ano || String(i.iso || i.data).includes(p.ano))
    .filter((i, k, a) => a.findIndex((x) => norm(x.nome) === norm(i.nome)) === k)
    .sort((a, b) => String(a.iso || '9999').localeCompare(String(b.iso || '9999')))
    .slice(0, MAX_DATAS);
  if (!ok.length) return null;
  const titulo = p.ano ? `Datas em ${p.ano} citadas nas matérias` : 'Datas citadas nas matérias';
  return { titulo, block: { component: 'Calendario', titulo, itens: ok.map(({ _f, ...i }) => i) }, fontes: unicas(ok.map((i) => i._f)) };
}

function comparar(p, posts) {
  const fichas = [];
  for (const post of posts) for (const b of blocosDe(post)) {
    if ((b.component === 'FichaJogo' || b.component === 'FichaTitulo') && p.entidades.every((e) => norm(b.nome).includes(e) || norm(post.title).includes(e))) fichas.push({ b, f: fonte(post) });
  }
  const unicos = fichas.filter((x, i, a) => a.findIndex((y) => norm(y.b.nome) === norm(x.b.nome)) === i);
  const jogos = unicos.filter((x) => x.b.component === 'FichaJogo');
  const escolhidos = (jogos.length >= 2 ? jogos : unicos.filter((x) => x.b.component === 'FichaTitulo'))
    .sort((a, b) => anoDe(b.b.lancamento || b.b.estreia) - anoDe(a.b.lancamento || a.b.estreia)).slice(0, MAX_COMPARADOS);
  if (escolhidos.length >= 2) {
    const jogo = escolhidos[0].b.component === 'FichaJogo';
    const cols = jogo
      ? [['Lançamento', (b) => b.lancamento], ['Plataformas', (b) => b.plataformas?.join(', ')], ['Desenvolvedora', (b) => b.desenvolvedora]]
      : [['Estreia', (b) => b.estreia], ['Onde ver', (b) => b.onde], ['Direção', (b) => b.direcao]];
    const linhas = escolhidos.map(({ b }) => [String(b.nome), ...cols.map(([, f]) => (f(b) ? String(f(b)) : '—'))]);
    const titulo = 'Comparação com dados das matérias';
    return { titulo, block: { component: 'Tabela', titulo, colunas: [jogo ? 'Jogo' : 'Título', ...cols.map(([c]) => c)], linhas, analise: analiseTabela(linhas, -1) }, fontes: unicas(escolhidos.map((x) => x.f)) };
  }
  // Sem fichas suficientes: a comparação já publicada numa matéria do assunto.
  for (const post of posts) {
    const c = blocosDe(post).find((b) => b.component === 'Comparacao' || b.component === 'Tabela');
    if (c) return { titulo: c.titulo || 'Comparação', block: c, fontes: [fonte(post)] };
  }
  return null;
}

const GRATIS = /\b(gratis|gratuit\w*|de graca|free to play|sem custo)\b/;
function gratis(p, posts) {
  const achados = posts.filter((post) => GRATIS.test(norm(`${post.title} ${post.excerpt || ''}`)) && (!p.entidades.length || falaDe(p, post)))
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  if (!achados.length) return null;
  const linhas = achados.slice(0, MAX_GRATIS).map((post) => {
    const ficha = blocosDe(post).find((b) => b.component === 'FichaJogo');
    return [String(ficha?.nome || post.title), ficha?.plataformas?.length ? ficha.plataformas.join(', ') : '—', post.created_at ? new Date(post.created_at).toLocaleDateString('pt-BR', { timeZone: FUSO }) : '—'];
  });
  const titulo = 'Jogos grátis citados nas matérias';
  return { titulo, block: { component: 'Tabela', titulo, colunas: ['Jogo', 'Plataformas', 'Notícia de'], linhas, analise: analiseTabela(linhas, -1) }, fontes: unicas(achados.map(fonte)) };
}

function maratona(p, posts) {
  for (const post of posts) {
    const m = blocosDe(post).find((b) => b.component === 'Maratona');
    if (m && (!p.entidades.length || falaDe(p, post))) return { titulo: m.titulo || 'Ordem para assistir', block: m, fontes: [fonte(post)] };
  }
  return null;
}

function cronologia(p, posts) {
  for (const post of posts) {
    const c = blocosDe(post).find((b) => b.component === 'Cronologia');
    if (c) return { titulo: c.titulo || 'Cronologia', block: c, fontes: [fonte(post)] };
  }
  return null;
}

// Monta a resposta para a pergunta com os posts já ordenados por relevância; null = só a lista de matérias.
export function responder(p, todos) {
  const posts = p.nicho ? todos.filter((post) => post.niche === p.nicho) : todos;
  const doAssunto = p.entidades.length ? posts.filter((post) => falaDe(p, post)) : posts;
  if (p.intencao === 'estreias') return estreias(p, doAssunto);
  if (p.intencao === 'comparar') return comparar(p, doAssunto);
  if (p.intencao === 'gratis') return gratis(p, posts);
  if (p.intencao === 'maratona') return maratona(p, doAssunto);
  if (p.intencao === 'cronologia') return cronologia(p, doAssunto);
  return null;
}


// Full-text em português (título > resumo/tags > texto sem o bloco A2UI); quem tem todos os termos vem primeiro.
// O ILIKE do termo inteiro continua valendo para nomes que o dicionário não separa bem (busca convencional).
export async function buscar(sql, q, p = interpretar(q)) {
  const tsq = tsQueries(p);
  const pattern = likePattern(q);
  // Pergunta só com palavras vazias: sem full-text, só a busca convencional.
  if (!tsq) {
    return sql`
      SELECT id, title, slug, excerpt, cover_url, niche, created_at, content
      FROM posts
      WHERE status = 'published' AND (title ILIKE ${pattern} ESCAPE '\\' OR excerpt ILIKE ${pattern} ESCAPE '\\')
      ORDER BY (title ILIKE ${pattern} ESCAPE '\\') DESC, created_at DESC
      LIMIT ${MAX_LINHAS_SQL}
    `;
  }
  return sql`
    WITH q AS (SELECT to_tsquery('portuguese', ${tsq.e}) AS e, to_tsquery('portuguese', ${tsq.ou}) AS ou),
    d AS (
      SELECT p.id, p.title, p.slug, p.excerpt, p.cover_url, p.niche, p.created_at, p.content,
        setweight(to_tsvector('portuguese', p.title), 'A')
          || setweight(to_tsvector('portuguese', coalesce(p.excerpt, '') || ' ' || array_to_string(p.tags, ' ')), 'B')
          || setweight(to_tsvector('portuguese', regexp_replace(p.content, '<!--a2ui:[^>]*-->|<[^>]+>', ' ', 'g')), 'C') AS doc
      FROM posts p
      WHERE p.status = 'published'
    )
    SELECT d.id, d.title, d.slug, d.excerpt, d.cover_url, d.niche, d.created_at, d.content
    FROM d, q
    WHERE d.doc @@ q.ou OR d.title ILIKE ${pattern} ESCAPE '\\' OR d.excerpt ILIKE ${pattern} ESCAPE '\\'
    ORDER BY (d.doc @@ q.e) DESC, (d.title ILIKE ${pattern} ESCAPE '\\') DESC, ts_rank(d.doc, q.ou) DESC, d.created_at DESC
    LIMIT ${MAX_LINHAS_SQL}
  `;
}
