// Categorias que faltam na premiação (Douglas, 15/12: "o agente vai atrás e busca todas as categorias que o GTA
// ganhou ... poderia preencher infos faltantes"). A matéria diz "oito estatuetas" e cita 5: o código lê a tabela de
// vencedores da página do evento na Wikipedia e completa as vitórias do destaque, até o total que a matéria deu.
// Sem total maior que as citadas, sem página ou sem tabela, nada muda. A IA não escolhe categoria nem vencedor.
import { surfaceBlocks, buildSurface } from './a2ui.mjs';
import { paginaWikipedia } from './referencia.mjs';
import { nomeOficial } from './barras-capas.mjs';

const sem = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Texto da célula: sem <style> (a Wikipedia põe CSS dentro do <th>), sem notas e com entidades (&#160; etc.).
const limpa = (h) => String(h).replace(/<style[\s\S]*?<\/style>|<sup[\s\S]*?<\/sup>/g, '').replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/[\s\u00a0]+/g, ' ').trim();

// Nomes das categorias do The Game Awards como a imprensa brasileira escreve.
const PT = {
  'game of the year': 'Jogo do Ano', 'best game direction': 'Melhor Direção', 'best narrative': 'Melhor Narrativa',
  'best art direction': 'Melhor Direção de Arte', 'best score and music': 'Melhor Trilha Sonora', 'best audio design': 'Melhor Design de Áudio',
  'best performance': 'Melhor Atuação', 'innovation in accessibility': 'Inovação em Acessibilidade', 'games for impact': 'Jogos de Impacto',
  'best ongoing game': 'Melhor Jogo Contínuo', 'best community support': 'Melhor Suporte à Comunidade', 'best independent game': 'Melhor Jogo Independente',
  'best debut indie game': 'Melhor Estreia Indie', 'best mobile game': 'Melhor Jogo Mobile', 'best vr ar game': 'Melhor Jogo de VR/AR',
  'best action game': 'Melhor Jogo de Ação', 'best action adventure game': 'Melhor Jogo de Ação e Aventura', 'best role playing game': 'Melhor RPG',
  'best rpg': 'Melhor RPG', 'best fighting game': 'Melhor Jogo de Luta', 'best family game': 'Melhor Jogo para a Família',
  'best sim strategy game': 'Melhor Jogo de Simulação/Estratégia', 'best sports racing game': 'Melhor Jogo de Esporte/Corrida',
  'best multiplayer game': 'Melhor Jogo Multiplayer', 'best adaptation': 'Melhor Adaptação', 'most anticipated game': 'Jogo Mais Aguardado',
  'players voice': 'Voz dos Jogadores',
};

/** Vencedores da tabela da página. Dois formatos: categoria no cabeçalho (<th>) e a lista na célula de baixo, na
 * mesma coluna (página do The Game Awards), ou categoria e lista na mesma célula. O 1º item da lista, em negrito
 * ou com ‡, é o vencedor. */
export function vencedoresDaPagina(html, lang = 'en') {
  const out = [];
  for (const tabela of String(html).match(/<table[^>]*class="[^"]*wikitable[\s\S]*?<\/table>/g) || []) {
    let cabecalho = [];
    for (const linha of tabela.split(/<tr[^>]*>/).slice(1)) {
      const ths = [...linha.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => limpa(m[1]));
      if (ths.length) { cabecalho = ths; continue; }
      [...linha.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].forEach((m, i) => {
        const td = m[1];
        const ul = td.indexOf('<ul');
        if (ul < 0) return;
        const nomeCat = limpa(td.slice(0, ul)) || cabecalho[i] || '';
        const li = td.slice(ul).match(/<li[^>]*>([\s\S]*?)(?:<ul|<\/li>)/);
        if (!nomeCat || nomeCat.length > 60 || !li || !/<b>|‡/.test(li[1])) return;
        // Em inglês, só categoria com nome conhecido em PT (sem tradução, podia repetir uma já citada com outro nome).
        const categoria = lang === 'en' ? PT[sem(nomeCat)] : nomeCat;
        if (categoria) out.push({ categoria, vencedor: limpa(li[1]).replace(/\s*‡\s*$/, '') });
      });
    }
  }
  return out;
}

const debug = (msg) => process.env.A2UI_DEBUG === '1' && console.log(`[a2ui-debug] prêmios ${msg}`);
const mesmoNome = (texto, nome) => {
  const t = ` ${sem(texto)} `;
  return [nome, nomeOficial(nome)].some((n) => sem(n) && t.includes(` ${sem(n)} `));
};

// Uma premiação: completa as vitórias do destaque com as da página (até o total), vitórias primeiro.
export async function completaPremiacao(b, buscar = paginaWikipedia) {
  const cats = b.categorias || [];
  const ganhou = cats.filter((k) => k.vencedor === b.destaque).length;
  if (!b.destaque || !(b.total > ganhou)) return null;
  const evento = b.evento || b.titulo;
  for (const lang of ['en', 'pt']) {
    const pag = await buscar(evento, lang).catch(() => null);
    if (!pag?.html) { debug(`"${evento}" (${lang}): página não encontrada`); continue; }
    debug(`"${evento}" (${lang}): ${vencedoresDaPagina(pag.html, lang).length} categoria(s) com vencedor na tabela`);
    const tem = new Set(cats.map((k) => sem(k.categoria)));
    const novas = vencedoresDaPagina(pag.html, lang)
      .filter((v) => mesmoNome(v.vencedor, b.destaque) && !tem.has(sem(v.categoria)))
      .filter((v, i, a) => a.findIndex((x) => sem(x.categoria) === sem(v.categoria)) === i)
      .slice(0, b.total - ganhou)
      .map((v) => ({ categoria: v.categoria, indicados: [], vencedor: b.destaque }));
    if (!novas.length) continue;
    const todas = [...cats, ...novas];
    const ordem = (k) => (k.vencedor !== b.destaque ? 2 : sem(k.categoria) === 'jogo do ano' ? 0 : 1);
    return {
      ...b, categorias: todas.map((k, i) => [k, i]).sort((x, y) => ordem(x[0]) - ordem(y[0]) || x[1] - y[1]).map(([k]) => k),
      referencia: { url: pag.pagina || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(evento.replace(/ /g, '_'))}`, fonte: `Wikipedia (${evento})` },
    };
  }
  return null;
}

async function troca(lista, buscar, feito) {
  const out = [];
  for (const b of lista) {
    if (Array.isArray(b?.filhos)) { out.push({ ...b, filhos: await troca(b.filhos, buscar, feito) }); continue; }
    const novo = b?.component === 'Premiacao' && !feito.n ? await completaPremiacao(b, buscar) : null;
    if (novo) feito.n++;
    out.push(novo || b);
  }
  return out;
}

/** Etapa do enrichSurface: completa a premiação do destaque com a tabela de vencedores da Wikipedia. */
export async function withPremios(surface, buscar = paginaWikipedia) {
  const blocks = surfaceBlocks(surface);
  if (!blocks.length) return surface;
  const feito = { n: 0 };
  const novos = await troca(blocks, buscar, feito);
  return feito.n ? buildSurface(novos) ?? surface : surface;
}
