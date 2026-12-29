// Validador editorial de consistência (pedido do Douglas, 15/12): pega o que a checagem do #95 não pega.
// 1) data de estreia/lançamento "prevista" que já passou na data da matéria;
// 2) a mesma estreia/lançamento com mês ou ano diferente em outra matéria publicada;
// 3) texto x blocos: quantos prêmios o texto diz e quantas vitórias o bloco Premiacao mostra;
// 4) nicho: notícia de games em Tech & IA, de anime fora de Animes, e o que não é anime em Animes;
// 5) escopo de ranking ("top 10" com 11 itens), números/unidades do bloco x texto, número do título sem apoio
//    no corpo e imagem de bloco sem crédito.
// Níveis: "bloqueia" só para contradição grave e determinística (o /admin não aprova e o agente não publica);
// "aviso" = revisão humana (o agente de aprovação deixa pendente). Nunca corrige fato sozinho: o editor confere
// na fonte. Funções puras; o banco fica com quem chama (#267).
import { splitContent } from './a2ui.mjs';
import { leaves } from './a2ui-catalog.mjs';
import { stripDoc } from './article-doc.mjs';

const partes = (content) => splitContent(stripDoc(String(content ?? '')));

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const NOME_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const NUM = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15 };

export const norm = (s = '') => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const plain = (html = '') => String(html).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const frases = (txt) => txt.split(/(?<=[.!?])\s+/).filter(Boolean);

// Datas escritas na frase: "16 de dezembro de 2026", "maio de 2026".
const DATA = new RegExp(`(?:(\\d{1,2})(?:º)? de )?(${MESES.join('|')}) de (\\d{4})`, 'g');
// Verbo de estreia/lançamento (o assunto da frase sai, estreia ou chega).
const LANCA = /\b(estreia|estrear|estreara|lanca|lancad[oa]|lancamento|chega|chegara|chegar|sai|saira|disponivel)\b/;
// Marca de futuro/previsão: só essas frases contam (passado "estreou em maio" não é aviso).
const FUTURO = /\b(previst[oa]s?|marcad[oa]s?|programad[oa]s?|agendad[oa]s?|tem estreia|vai (estrear|chegar|sair)|deve (estrear|chegar|sair)|chegara|estreara|saira|sera lancad[oa]|estreia (em|no dia|nos cinemas)|chega (em|aos|ao|as|no|na))\b/;

// Marca de passado no trecho da data: "lançado em abril de 2025, o jogo chega ao estádio..." (18/12, Clair Obscur:
// o "chega" da outra oração fazia a data de lançamento já passado virar previsão vencida).
const PASSADO = /\b(lancad[oa]s?|lancou|estreou|estreado|chegou|saiu|lancad[oa] originalmente|foi lancad[oa]|desde)\b/;

// Data só conta como previsão se o trecho dela (entre vírgulas, parênteses ou travessões) não está no passado
// e, quando o trecho tem verbo próprio de lançamento, ele está no futuro.
function datas(frase) {
  return [...frase.matchAll(DATA)].filter((m) => {
    const ini = Math.max(...[',', ';', '(', ')', ' - ', '—', '–'].map((c) => frase.lastIndexOf(c, m.index)));
    const fins = [',', ';', '(', ')', ' - ', '—', '–'].map((c) => frase.indexOf(c, m.index + m[0].length)).filter((i) => i >= 0);
    const trecho = frase.slice(ini + 1, fins.length ? Math.min(...fins) : frase.length);
    if (PASSADO.test(trecho)) return false;
    return !LANCA.test(trecho) || FUTURO.test(trecho);
  }).map((m) => ({ dia: m[1] ? Number(m[1]) : null, mes: MESES.indexOf(m[2]) + 1, ano: Number(m[3]) }));
}
const rotulo = (d) => `${d.dia ? `${d.dia} de ` : ''}${NOME_MES[d.mes - 1]} de ${d.ano}`;
// Último instante da data citada (mês inteiro quando não há dia), em UTC.
const fimDa = (d) => (d.dia ? Date.UTC(d.ano, d.mes - 1, d.dia, 23, 59) : Date.UTC(d.ano, d.mes, 0, 23, 59));

// Frases que prometem estreia/lançamento numa data futura.
export function previsoes(html) {
  return frases(norm(plain(html))).filter((f) => LANCA.test(f) && FUTURO.test(f)).flatMap((f) => datas(f).map((d) => ({ frase: f, ...d })));
}

// 1) "estreia prevista para maio de 2026" numa matéria de dezembro de 2026.
export function datasVencidas(html, criadoEm) {
  const t = new Date(criadoEm ?? Date.now()).getTime();
  if (!Number.isFinite(t)) return [];
  const vistas = new Set();
  return previsoes(html).filter((d) => fimDa(d) < t).filter((d) => !vistas.has(rotulo(d)) && vistas.add(rotulo(d))).map((d) => ({
    tipo: 'data', level: 'bloqueia',
    msg: `Data já passou: o texto diz que algo ainda vai estrear/lançar em ${rotulo(d)}, antes da data da matéria. Confira na fonte.`,
  }));
}

// Assuntos de uma frase: tags que aparecem nela e o nome da franquia (antes dos ":"), para casar
// "Vingadores: Doomsday" com "Vingadores: Doutor Destino" na mesma estreia.
function assuntos(frase, tags) {
  const out = new Set();
  for (const tag of tags) {
    const t = norm(tag).trim();
    if (t.length >= 4 && frase.includes(t)) out.add(t);
    const franquia = t.includes(':') ? t.split(':')[0].trim() : '';
    if (franquia.length >= 5 && frase.includes(`${franquia}:`)) out.add(`${franquia}:`);
  }
  return out;
}

// 2) mesma estreia com datas diferentes entre matérias. outras: [{ id, title, content, tags }].
export function datasEntreMaterias(post, outras = []) {
  const tagsDe = (p) => (Array.isArray(p?.tags) ? p.tags.map(String) : []);
  const minhas = previsoes(stripSurface(post?.content));
  if (!minhas.length) return [];
  const avisos = [];
  const vistos = new Set();
  for (const outra of outras) {
    if (!outra || outra.id === post.id) continue;
    const tags = [...tagsDe(post), ...tagsDe(outra)];
    const delas = previsoes(stripSurface(outra.content));
    for (const a of minhas) {
      const sa = assuntos(a.frase, tags);
      if (!sa.size) continue;
      const b = delas.find((d) => [...assuntos(d.frase, tags)].some((s) => sa.has(s)) && (d.ano !== a.ano || d.mes !== a.mes));
      const chave = `${outra.id}:${a.ano}-${a.mes}`;
      if (!b || vistos.has(chave)) continue;
      vistos.add(chave);
      avisos.push({
        tipo: 'data-entre-materias', level: 'aviso', outra: Number(outra.id),
        msg: `Data diferente de outra matéria: aqui a estreia/lançamento é ${rotulo(a)}; a matéria #${outra.id} ("${plain(outra.title).slice(0, 80)}") diz ${rotulo(b)}. Confira na fonte e corrija a errada.`,
      });
    }
  }
  return avisos;
}

// 3) "oito estatuetas" no texto x vitórias no bloco Premiacao.
const PREMIO = /\b(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze) (estatuetas|trofeus|premios|vitorias)\b/g;
export function premiosNoTexto(texto) {
  return [...norm(texto).matchAll(PREMIO)].map((m) => (/^\d+$/.test(m[1]) ? Number(m[1]) : NUM[m[1]]));
}
const mesmo = (a, b) => { const x = norm(a).trim(); const y = norm(b).trim(); return Boolean(x && y) && (x.includes(y) || y.includes(x)); };

export function premiacaoVsTexto(post) {
  const { html, blocks } = partes(post?.content);
  const texto = `${post?.title ?? ''}. ${post?.excerpt ?? ''}. ${plain(html)}`;
  const ditos = premiosNoTexto(texto);
  if (!ditos.length) return [];
  const n = Math.max(...ditos);
  return leaves(blocks).filter((b) => b.component === 'Premiacao' && b.destaque && Array.isArray(b.categorias)).flatMap((b) => {
    const vitorias = b.categorias.filter((c) => c?.vencedor && mesmo(c.vencedor, b.destaque)).length;
    if (!vitorias || vitorias === n) return [];
    // Título do bloco já explica o recorte ("5 das 8 vitórias"): ok.
    if (premiosNoTexto(String(b.titulo ?? '')).includes(n) || new RegExp(`\\b${n}\\b`).test(norm(b.titulo ?? ''))) return [];
    return [{
      tipo: 'texto-blocos', level: 'aviso',
      msg: `Prêmios: o bloco "${plain(b.titulo || 'Premiação').slice(0, 60)}" mostra ${vitorias} vitória(s) de ${plain(b.destaque)} em ${b.categorias.length} categoria(s), mas o texto fala em ${n}. Deixe claro o escopo (ex.: título "${vitorias} das ${n} vitórias") ou complete as categorias com a fonte.`,
    }];
  });
}

// 4) Nicho pelo vocabulário. Só sugere quando o sinal é claro; o forte (forte: true) o fill-news aplica sozinho.
const SINAIS = {
  games: /\b(jogo|jogos|game|games|gameplay|jogador(es)?|steam|playstation|ps5|ps4|xbox|nintendo|switch 2|epic games store|rpg|dlc|consoles?|e-?sports|the game awards|multiplayer|battle royale|roguelike|soulslike|metacritic)\b/g,
  animes: /\b(anime|animes|manga|mangas|crunchyroll|light novel|shonen|shounen|isekai|simulcast|toei animation|mappa|ufotable)\b/g,
  tech_ai: /\b(inteligencia artificial|smartphones?|celular(es)?|android|iphone|windows|aplicativo|app|chips?|gpu|processador(es)?|internet|software|carro eletrico|operadora|banco digital|ia)\b/g,
};
// 29/12 (Douglas, posts 1198 e 1201): série da Marvel e agenda de k-pop saíram em Animes. Para onde vai a notícia que o
// modelo pôs em Animes sem falar de anime.
const FORA_DE_ANIME = {
  filmes: /\b(series?|temporadas?|filmes?|cinemas?|live-action|bilheteria|elenco|episodios?|netflix|hbo|disney\+?|marvel|minisseries?)\b/g,
  cultura_pop: /\b(shows?|turnes?|k-?pop|k-?dramas?|j-rock|fan ?meetings?|fan ?events?|bandas?|albu(m|ns)|cantor(a|es)?|festival|quadrinhos)\b/g,
  games: SINAIS.games,
};
// Nome de evento não faz a notícia ser de anime ("LiSA canta no Anime Friends, maior evento de anime da América Latina").
const EVENTO_ANIME = /\banime (friends|festival|expo|fest)\b|\beventos? de animes?\b/g;
// Fonte só de anime: a notícia pode não trazer a palavra "anime" (ex.: "Dragon Ball Super chega dublado").
const FONTE_ANIME = /^https?:\/\/(www\.)?((jbox|animeunited|animenew)\.com\.br|(intoxianime|animenewsnetwork|crunchyroll)\.com)\/|^https?:\/\/[^/]+\/animes?\//i;
const LABEL = { games: 'Games', animes: 'Animes', tech_ai: 'Tech & IA', filmes: 'Filmes & Séries', cultura_pop: 'Cultura Pop' };

function textoDoNicho(post) {
  const tags = Array.isArray(post?.tags) ? post.tags.join(' ') : '';
  const { html } = partes(post?.content);
  return norm(`${post?.title ?? ''} ${post?.excerpt ?? ''} ${tags} ${plain(html).slice(0, 2000)}`).replace(EVENTO_ANIME, ' ');
}
const conta = (t, sinais) => Object.fromEntries(Object.entries(sinais).map(([k, re]) => [k, (t.match(re) || []).length]));
export const contaSinais = (post) => conta(textoDoNicho(post), SINAIS);

// Está em Animes sem nenhum termo de anime: sugere a categoria com mais sinais (forte com 2+).
function foraDeAnime(post) {
  const t = textoDoNicho(post);
  if (FONTE_ANIME.test(String(post?.source_url ?? '')) && !/\blive-action\b/.test(t)) return null;
  const sinais = conta(t, FORA_DE_ANIME);
  const [niche, n] = Object.entries(sinais).sort((a, b) => b[1] - a[1])[0];
  return n ? { niche, forte: n >= 2, sinais } : null;
}

export function nichoSugerido(post) {
  const atual = String(post?.niche ?? '');
  const s = contaSinais(post);
  if (atual === 'animes' && !s.animes) return foraDeAnime(post);
  if (atual !== 'animes' && s.animes >= 3 && s.animes > s.games) return { niche: 'animes', forte: s.animes >= 4 && atual !== 'filmes', sinais: s };
  if (atual === 'tech_ai' && s.games >= 3 && s.games > s.tech_ai) return { niche: 'games', forte: s.games >= 4 && s.games >= 2 * s.tech_ai, sinais: s };
  return null;
}

export function nichoErrado(post) {
  const sug = nichoSugerido(post);
  if (!sug) return [];
  return [{
    tipo: 'nicho', level: 'aviso', sugerido: sug.niche,
    msg: `Categoria: está em ${LABEL[post.niche] ?? post.niche}, mas o assunto parece ${LABEL[sug.niche]} (${sug.sinais[sug.niche]} termos de ${LABEL[sug.niche]}). Confira e troque a categoria.`,
  }];
}

function stripSurface(content) {
  return partes(content).html;
}

// 5a) Escopo do ranking: título promete "top N"/"N mais" e a lista tem outro tamanho.
const TOP = /\btop (\d{1,2})\b|\b(\d{1,2}) (?:jogos|filmes|series|animes|titulos|itens)? ?mais\b/;
export function rankingEscopo(blocks) {
  return leaves(blocks).filter((b) => b.component === 'Ranking' && Array.isArray(b.itens)).flatMap((b) => {
    const m = norm(b.titulo ?? '').match(TOP);
    const n = m ? Number(m[1] ?? m[2]) : null;
    if (!n || n === b.itens.length) return [];
    return [{ tipo: 'ranking', level: 'bloqueia', msg: `Ranking: o título "${plain(b.titulo).slice(0, 60)}" promete ${n} itens, mas a lista tem ${b.itens.length}. Ajuste o título ou a lista.` }];
  });
}

// 5b) Números com unidade: mesmo número no bloco e no texto com moeda ou escala diferente.
const MULT = { mil: 'mil', milhao: 'milhoes', milhoes: 'milhoes', mi: 'milhoes', bilhao: 'bilhoes', bilhoes: 'bilhoes', bi: 'bilhoes', trilhao: 'trilhoes', trilhoes: 'trilhoes', '%': '%' };
const QTD = /(us\$|r\$|€|£)?\s?(\d+(?:[.,]\d+)*)\s?(mil|milhoes|milhao|bilhoes|bilhao|trilhoes|trilhao|bi|mi|%)?(?![\w])/g;
export function quantidades(txt) {
  return [...norm(txt).matchAll(QTD)].filter((m) => m[1] || m[3]).map((m) => ({ num: m[2].replace(/\.(?=\d{3}\b)/g, ''), moeda: m[1] ?? '', escala: MULT[m[3]] ?? '' }));
}
const valoresDoBloco = (b) => [
  ...(Array.isArray(b.itens) ? b.itens.map((i) => (typeof i === 'object' ? `${i?.valor ?? ''} ${b.unidade ?? ''}` : '')) : []),
];
export function unidadesBlocoTexto(html, blocks) {
  const doTexto = quantidades(plain(html));
  const avisos = [];
  const vistos = new Set();
  for (const b of leaves(blocks).filter((x) => ['Numeros', 'Ranking'].includes(x.component))) {
    for (const v of valoresDoBloco(b).flatMap(quantidades)) {
      const mesmos = doTexto.filter((t) => t.num === v.num);
      if (!mesmos.length || mesmos.some((t) => t.moeda === v.moeda && t.escala === v.escala)) continue;
      const t = mesmos.find((x) => (x.moeda && v.moeda && x.moeda !== v.moeda) || (x.escala && v.escala && x.escala !== v.escala));
      const chave = `${v.num}${v.moeda}${v.escala}`;
      if (!t || vistos.has(chave)) continue;
      vistos.add(chave);
      avisos.push({ tipo: 'unidade', level: 'aviso', msg: `Unidade: o bloco ${b.component} traz ${v.moeda.toUpperCase()} ${v.num} ${v.escala}, mas o texto traz ${t.moeda.toUpperCase()} ${t.num} ${t.escala}. Confira qual está certo.`.replace(/\s+/g, ' ') });
    }
  }
  return avisos;
}

// 5c) Número com escala/moeda no título que não aparece no corpo nem nos blocos (título sem apoio no texto).
export function numerosDoTitulo(post) {
  const { html, blocks } = partes(post?.content);
  const corpo = `${plain(html)} ${JSON.stringify(leaves(blocks))}`;
  const nums = new Set(quantidades(corpo).map((q) => q.num));
  return quantidades(post?.title ?? '').filter((q) => !nums.has(q.num)).slice(0, 2).map((q) => ({
    tipo: 'titulo', level: 'aviso', msg: `Título: o número ${q.moeda.toUpperCase()} ${q.num} ${q.escala} não aparece no texto nem nos blocos. Confira na fonte.`.replace(/\s+/g, ' '),
  }));
}

// 5d) Imagem dentro de bloco sem crédito (licença exige crédito visível).
export function imagensSemCredito(blocks) {
  const imgs = leaves(blocks).flatMap((b) => [
    ...(Array.isArray(b.imagens) ? b.imagens : []), b.imagem,
    ...(Array.isArray(b.pessoas) ? b.pessoas.map((p) => p?.foto) : []),
  ]).filter((i) => i && typeof i === 'object' && i.url);
  const sem = imgs.filter((i) => !String(i.credito ?? '').trim()).length;
  return sem ? [{ tipo: 'imagem', level: 'aviso', msg: `Imagens: ${sem} imagem(ns) de bloco sem crédito. Ponha o crédito ou tire a imagem.` }] : [];
}

// Tudo junto. outras = matérias publicadas que podem falar da mesma estreia (quem chama busca no banco).
export function consistencyChecks(post, { outras = [] } = {}) {
  const { html, blocks } = partes(post?.content);
  return [
    ...datasVencidas(html, post?.created_at),
    ...rankingEscopo(blocks),
    ...unidadesBlocoTexto(html, blocks),
    ...numerosDoTitulo(post),
    ...imagensSemCredito(blocks),
    ...datasEntreMaterias(post, outras),
    ...premiacaoVsTexto(post),
    ...nichoErrado(post),
  ];
}

// Termos para buscar no banco as matérias que podem citar a mesma estreia: tags e franquias (antes dos ":").
export function termosRelacionados(post) {
  const tags = Array.isArray(post?.tags) ? post.tags.map(String) : [];
  const out = new Set();
  for (const t of tags) {
    const base = t.trim();
    if (base.length >= 4) out.add(base);
    const franquia = base.includes(':') ? base.split(':')[0].trim() : '';
    if (franquia.length >= 5) out.add(franquia);
  }
  return [...out].slice(0, 8);
}

// Matérias publicadas que podem citar a mesma estreia (mesma tag ou franquia), últimos 180 dias, até 20.
// db = cliente postgres (fill-news e site). Só leitura, consulta fixa e parametrizada.
export async function materiasRelacionadas(db, post) {
  const termos = termosRelacionados(post);
  if (!termos.length) return [];
  const like = termos.map((t) => `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  return db.unsafe(
    `select id, title, content, tags from posts
     where status::text = 'published' and id <> $1 and created_at > now() - interval '180 days'
       and (tags && $2::text[] or title ilike any($3::text[]) or content ilike any($3::text[]))
     order by created_at desc limit 20`,
    [Number(post?.id) || 0, termos, like],
  );
}
