// Blocos A2UI das matérias (formato A2UI v1.0, catálogo próprio do PopCrash).
// Usado pelo fill-news (gerar e gravar) e pelo site (ler e renderizar no servidor).
// A superfície vai no começo do content como comentário HTML <!--a2ui:BASE64URL-->:
// sem mudança de schema, invisível para cleanHtml/stripTags e para o crédito no fim do texto.

// Catálogo versionado: v2 = v1 + Elenco, Cronologia, Calendario, FichaTitulo, Galeria, Quiz e Enquete; posição e evidências
// em "@metadata" (campo da spec A2UI v1.0). Superfícies v1 já gravadas continuam válidas.
// Registro do catálogo (primitivos, intenções, nichos, limites): scripts/a2ui-catalog.mjs (#82).
import { SOCIAL_MIDIA } from './social.mjs';
import { totalDePremios } from './ui-first.mjs';
import { evidenceSource, tempoPorExtenso, supports, numberWithUnit, together, roleOf, sameSentenceNumbers } from './evidence.mjs';
import { RELACAO_TIPOS, tipoRelacao, ehArvore, vencedorNaFrase, placarNaFrase, placarOrientado, estadoPartida, regrasChave, faseDaFrase, VETO, ordemDraft, temNome } from './grafos.mjs';
import { parseFormula, idsOf, evalFormula } from './formula.mjs';
import { variacao as calcVariacao, proporcoes, tipoUnidade, tendencia, analiseTabela, AUSENTE, niveis, escalaNota, mediaPonderada } from './quant.mjs';
import { parseDataBr, fusoOk } from './datas.mjs';
import { escalaRadar, niveisCalor, correlacao, cascata, histograma } from './quant-charts.mjs';
import { CATALOG_V1, CATALOG_ID, V1_COMPONENTS, CODE_ONLY, CONTAINERS, LIMITS, itemCount, MEDIA_SLOT, FIGURA_BLOCKS, figurasOf, abaRotulo, containerOf, podeConter, isNav, leaves, visibleLeaves, painelVisivel, LAYOUTS, QUEBRAS, ALINHAMENTOS, normLayout, ajustaLayout } from './a2ui-catalog.mjs';
import { visualRequest, resolvedImage } from './visual/contracts.mjs';
import { comEstado, ligaEstado, VAR_ID } from './a2ui-state.mjs';
import { diffLinhas, medidasTela, espacoDe, usoMemoria, tokensIlustrativos, MAX_LINHAS_CODIGO } from './a2ui-tecnico.mjs';

export { CATALOG_V1, CATALOG_ID, CODE_ONLY, leaves, visibleLeaves };

const MARK = /^\s*<!--a2ui:([A-Za-z0-9_-]+)-->/;
const MAX_BLOCKS = LIMITS.maxBlocks;

// Corta no fim de uma palavra com reticências (antes saía "(ferram"); parêntese aberto no corte sai junto.
function clip(t, max) {
  if (t.length <= max) return t;
  let cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  if (space > max / 2) cut = cut.slice(0, space);
  const open = cut.lastIndexOf('(');
  if (open > cut.lastIndexOf(')') && open > max / 2) cut = cut.slice(0, open);
  return `${cut.replace(/[\s,;:–-]+$/, '')}…`;
}
const str = (v, max) => (typeof v === 'string' ? clip(v.replace(/<[^>]*>/g, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim(), max) : '');
// Lista sem repetidos (a IA às vezes repete item).
const uniq = (arr) => { const seen = new Set(); return arr.filter((x) => { const k = norm(JSON.stringify(x)); return seen.has(k) ? false : seen.add(k); }); };
const firstOf = (x, i, a) => a.findIndex((y) => norm(JSON.stringify(y)) === norm(JSON.stringify(x))) === i;
const list = (v, max, len) => (Array.isArray(v) ? uniq(v.map((x) => str(x, len)).filter(Boolean)).slice(0, max) : []);
const norm = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Confere que o texto aparece na fonte (fatos da ficha e números não podem ser inventados).
const inSource = (v, source) => !source || norm(source).includes(norm(v));
// Número inteiro na fonte, não pedaço de outro ("1" não vale por causa de "12%", nem "40" por "1.400").
const numberIn = (n, source) => new RegExp(`(?<![\\d.,])${n.replace(/[.,]/g, '[.,]')}(?![\\d]|[.,]\\d)`).test(source);
const digitsInSource = (v, source) => {
  if (!source) return true;
  const nums = v.match(/\d+(?:[.,]\d+)*/g);
  return !!nums && nums.every((n) => numberIn(n, source));
};

// Validadores por componente: só props conhecidas e texto puro. Inválido vira null.
function fichaJogo(c, source) {
  const nome = str(c.nome, 80);
  if (!nome || !inSource(nome, source)) return null;
  const keep = (v) => v && inSource(v, source);
  const out = { component: 'FichaJogo', nome };
  const plataformas = list(c.plataformas, 8, 30).filter(keep);
  if (plataformas.length) out.plataformas = plataformas;
  for (const k of ['lancamento', 'desenvolvedora', 'publicadora', 'genero']) {
    const v = str(c[k], 60);
    if (keep(v)) out[k] = v;
  }
  return Object.keys(out).length > 2 ? out : null;
}

// outros (14/12): trailers oficiais dos outros títulos da matéria (achados pelo código, nunca pela IA); o site
// mostra todos num bloco só, em abas com o nome de cada título (rotulo).
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
function trailer(c) {
  const videoId = str(c.videoId, 11);
  if (!YT_ID.test(videoId)) return null;
  const rotulo = str(c.rotulo, 40);
  const outros = (Array.isArray(c.outros) ? c.outros : [])
    // quem/data (#266): anúncio de evento lido do texto da matéria pelo código ("a Capcom ... previsto para 2027").
    .map((o) => ({ videoId: str(o?.videoId, 11), titulo: str(o?.titulo, 100) || 'Trailer', rotulo: str(o?.rotulo, 40), ...(str(o?.canal, 60) ? { canal: str(o?.canal, 60) } : {}),
      ...(str(o?.quem, 40) ? { quem: str(o?.quem, 40) } : {}), ...(str(o?.data, 40) ? { data: str(o?.data, 40) } : {}) }))
    .filter((o, i, a) => YT_ID.test(o.videoId) && o.rotulo && o.videoId !== videoId && a.findIndex((x) => x.videoId === o.videoId) === i)
    .slice(0, 5);
  const canal = str(c.canal, 60);
  return { component: 'Trailer', videoId, titulo: str(c.titulo, 100) || 'Trailer', ...(rotulo ? { rotulo } : {}), ...(canal ? { canal } : {}), ...(outros.length ? { outros } : {}) };
}

const lado = (l) => ({ rotulo: str(l?.rotulo, 40), itens: list(l?.itens, 6, 120) });
const ladoOk = (l) => l.rotulo && l.itens.length > 0;
// #140: o que aparece nos dois lados (mesmo texto) vai para "comum", calculado pelo código; o filtro "só diferenças"
// esconde isso. Lado que fica vazio depois de tirar o comum não compara nada.
function comparacao(c) {
  const esquerda = lado(c.esquerda);
  const direita = lado(c.direita);
  if (!ladoOk(esquerda) || !ladoOk(direita)) return null;
  const dir = new Set(direita.itens.map(norm));
  // Na leitura, o comum gravado volta (já tinha saído dos dois lados).
  const comum = uniq([...esquerda.itens.filter((t) => dir.has(norm(t))), ...list(c.comum, 6, 120)]).slice(0, 6);
  const so = (l) => ({ ...l, itens: l.itens.filter((t) => !comum.some((x) => norm(x) === norm(t))) });
  const e = so(esquerda);
  const d = so(direita);
  if (!e.itens.length && !d.itens.length) return null;
  return { component: 'Comparacao', titulo: str(c.titulo, 80), esquerda: e, direita: d, ...(comum.length ? { comum } : {}) };
}

// Destaques: resumo (itens) e, opcional, impacto prático por público (#138, ImpactSummary): o que muda, para quem,
// limitações. Cada impacto precisa de uma frase da fonte que cite o público e sustente a mudança; a dimensão
// (preço, acesso, data, desempenho, conteúdo) é decidida pelo código. Impacto que repete um item do resumo cai.
const LIMITE = /\b(apenas|somente|so|exceto|menos|nao (inclui|incluira|tera|chega|funciona|vale|esta)|ainda nao|a partir d[eo]|limitad\w*|restrit\w*|sem suporte|exclusiv\w*)\b/;
const DIMENSOES = [
  ['preco', /\b(preco|r\$|us\$|gratis|gratuit\w*|assinatura|desconto|reembolso|pago|paga|cobr\w*|aumento|reajust\w*|mais car\w*|mais barat\w*)/],
  ['data', /\b(data|adiad\w*|lanca\w*|estreia|chega (em|no|na)|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|\d{4})\b/],
  ['desempenho', /\b(fps|desempenho|performance|velocidade|rapid\w*|lent\w*|resolucao|4k|bateria)/],
  ['acesso', /\b(plataforma|console|pc|ps5|xbox|switch|streaming|catalogo|disponivel|regiao|brasil|conta|download|acesso)/],
];
const GENERICO = /^(jogad|assin|usuar|espec|leito|publi|donos|dono|desen|crian|famil|clien|compr|todos|pesso)/;
const DIM_KEYS = new Set(['preco', 'data', 'desempenho', 'acesso', 'conteudo']);
const dimensaoOf = (t) => DIMENSOES.find(([, re]) => re.test(t))?.[0] ?? 'conteudo';
const stems = (t) => rumorKeys(t);
const overlap = (a, b) => { const kb = new Set(stems(b)); const ka = stems(a); return ka.length ? ka.filter((k) => kb.has(k)).length / ka.length : 0; };
// A frase cita o público: todas as palavras que o distinguem (PlayStation, Series S), ou, se ele é só genérico
// ("jogadores"), essa palavra.
function publicoNaFrase(publico, t) {
  const all = stems(publico);
  const pub = all.filter((k) => !GENERICO.test(k));
  const need = pub.length ? pub : all;
  const ws = words(t);
  return need.length > 0 && need.every((k) => ws.some((w) => w.startsWith(k)));
}
const trecho = (ev, s) => ev.src.raw.slice(s.start, s.end).trim().slice(0, 200);
// Limitação só com palavra de restrição nela e na frase da fonte que a sustenta.
function limitacaoOk(ev, limitacao) {
  const lim = limitacao && rumorSentence(ev, limitacao);
  return lim && LIMITE.test(lim.t) && LIMITE.test(norm(limitacao)) ? ev.keep(trecho(ev, lim.s)) : false;
}
function impactoItem(i, ev) {
  const base = { publico: i.publico, muda: i.muda };
  // Na leitura (sem fonte) a dimensão gravada é mantida se for conhecida.
  if (!ev) return { ...base, ...(i.limitacao ? { limitacao: i.limitacao } : {}), dimensao: DIM_KEYS.has(i.gravada) ? i.gravada : dimensaoOf(norm(i.muda)) };
  const best = rumorSentence(ev, i.muda);
  if (!best || !publicoNaFrase(i.publico, best.t)) return null;
  ev.keep(trecho(ev, best.s));
  return { ...base, ...(limitacaoOk(ev, i.limitacao) ? { limitacao: i.limitacao } : {}), dimensao: dimensaoOf(best.t) };
}
function impactos(c, source, ev, itens) {
  return (Array.isArray(c.impactos) ? c.impactos : [])
    .map((i) => ({ publico: str(i?.publico, 50), muda: str(i?.muda, 140), limitacao: str(i?.limitacao, 140), gravada: i?.dimensao }))
    .filter((i) => i.publico && i.muda && !itens.some((t) => overlap(i.muda, t) >= 0.8))
    .map((i) => impactoItem(i, ev))
    .filter(Boolean)
    .filter((i, k, a) => a.findIndex((x) => norm(x.publico) === norm(i.publico) && x.dimensao === i.dimensao) === k)
    .slice(0, 4);
}
function destaques(c, source, ev) {
  const itens = list(c.itens, 5, 160);
  const imp = impactos(c, source, ev, itens);
  if (itens.length < 2 && imp.length < 2) return null;
  const titulo = str(c.titulo, 60) || (itens.length >= 2 ? 'Em resumo' : 'O que muda');
  return { component: 'Destaques', titulo, itens: itens.length >= 2 ? itens : [], ...(imp.length ? { impactos: imp } : {}) };
}

// Contexto de evidência por bloco (só na gravação, com a fonte): guarda os trechos que sustentam o bloco.
function proofCtx(source) {
  if (!source) return null;
  const src = evidenceSource(source);
  const got = [];
  const keep = (snip) => (snip ? (got.includes(snip) || got.push(snip), true) : false);
  return { src, got, keep };
}

// Número da fonte em qualquer grafia comum (12.5, 12,5, 1.234, 1234).
const numInSource = (n, source) => {
  if (!source) return true;
  const forms = [String(n), n.toLocaleString('pt-BR'), n.toLocaleString('en-US')];
  return forms.some((f) => numberIn(f, source));
};

// Maratona (#80, Watchlist): guia de franquia na ordem que a notícia dá (lançamento ou cronológica).
// Nome citado na fonte; ano só se ligado ao item. Link para matéria do PopCrash ("slug") só posto pelo código.
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+){0,30}$/;
function maratona(c, source, ev) {
  const ordem = c.ordem === 'cronologica' ? 'cronologica' : 'lancamento';
  const raw = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ nome: str(i?.nome, 80), ano: str(String(i?.ano ?? ''), 4), onde: str(i?.onde, 40), slug: typeof i?.slug === 'string' && SLUG.test(i.slug) ? i.slug : '' }))
    .filter((i) => i.nome && inSource(i.nome, source))
    .filter(firstOf)
    .slice(0, 15);
  const names = raw.map((i) => i.nome);
  const anoOk = (i) => /^\d{4}$/.test(i.ano) && digitsInSource(i.ano, source) && (!ev || ev.keep(supports(ev.src, i.nome, i.ano, names)));
  const itens = raw.map((i) => ({ nome: i.nome, ...(anoOk(i) ? { ano: i.ano } : {}), ...(i.onde && inSource(i.onde, source) ? { onde: i.onde } : {}), ...(i.slug ? { slug: i.slug } : {}) }));
  return itens.length >= 3 ? { component: 'Maratona', titulo: str(c.titulo, 80) || 'Ordem para assistir', ordem, itens } : null;
}

// Fonte dos dados (#79): instituto/empresa citado na notícia ("segundo a Comscore"); período, se citado.
const fonteOf = (c, source) => {
  const fonte = str(c.fonte, 40);
  const periodo = str(c.periodo, 40);
  return { ...(fonte && inSource(fonte, source) ? { fonte } : {}), ...(periodo && (inSource(periodo, source) || digitsInSource(periodo, source)) ? { periodo } : {}) };
};

// Série (#79): evolução de um número no tempo (bilheteria por fim de semana, vendas por mês, audiência por episódio).
// Cada valor ligado ao seu período na fonte; 3 a 12 pontos, na ordem dada.
// #139: ponto com "valor": null é lacuna (período citado sem dado); fica só entre pontos com valor e até 1/3 da série.
// Tendência (direção, variação do primeiro ao último, pico, vale) calculada pelo código (quant.mjs).
const serieValor = (v) => (v === null ? null : typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.')));
function seriePontoOk(p, source, ev, names) {
  if (!p.rotulo) return false;
  if (p.valor === null) return inSource(p.rotulo, source);
  if (!(Number.isFinite(p.valor) && p.valor >= 0 && numInSource(p.valor, source))) return false;
  return !ev || !!ev.keep(supports(ev.src, p.rotulo, String(p.valor), names));
}
// Lacunas só no meio: as das pontas caem (sem dado no começo/fim não é lacuna, é série menor).
function semLacunaNasPontas(pontos) {
  const first = pontos.findIndex((p) => p.valor !== null);
  const last = pontos.findLastIndex((p) => p.valor !== null);
  return first < 0 ? [] : pontos.slice(first, last + 1);
}
function serie(c, source, ev) {
  const raw = (Array.isArray(c.pontos) ? c.pontos : []).map((p) => ({ rotulo: str(p?.rotulo, 30), valor: serieValor(p?.valor) }));
  const names = raw.map((p) => p.rotulo);
  const pontos = semLacunaNasPontas(raw.filter((p) => seriePontoOk(p, source, ev, names)).filter(firstOf).slice(0, 12));
  const comValor = pontos.filter((p) => p.valor !== null);
  if (comValor.length < 3 || (pontos.length - comValor.length) * 3 > pontos.length) return null;
  let unidade = str(c.unidade, 16);
  if (ev && unidade && !comValor.some((p) => numberWithUnit(ev.src, `${p.valor} ${unidade}`))) unidade = '';
  const t = tendencia(pontos.map((p) => p.valor), unidade);
  return { component: 'Serie', titulo: str(c.titulo, 80), unidade, pontos, ...(t ? { tendencia: t } : {}), ...fonteOf(c, source) };
}

// Capa oficial de cada item da comparação (Douglas, 15/12): só o código põe (barras-capas.mjs; a IA tem a imagem
// tirada em stripPhotos), com crédito e página da loja/base.
const capaBarra = (f) => {
  const url = imageUrl(f?.url);
  const pagina = typeof f?.pagina === 'string' && /^https:\/\//.test(f.pagina) ? f.pagina.slice(0, 300) : '';
  return url && typeof f?.credito === 'string' && f.credito.trim() ? { url, credito: f.credito.trim().slice(0, 80), ...(pagina ? { pagina } : {}) } : null;
};

// Barras: compara um número entre vários itens (ex.: demissões por publisher). Valores precisam estar na fonte.
// Referência externa de um item (scripts/referencia.mjs): só o código põe, depois da validação contra a fonte; na
// geração (com fonte) a da IA cai. Página https e nome do veículo citado; o valor escrito (texto) vem junto.
const referenciaBarra = (r) => (typeof r?.url === 'string' && /^https:\/\//.test(r.url) && typeof r?.fonte === 'string' && r.fonte.trim()
  ? { url: r.url.slice(0, 300), fonte: r.fonte.trim().slice(0, 80) } : null);
function barras(c, source, ev) {
  const raw = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ rotulo: str(i?.rotulo, 40), valor: typeof i?.valor === 'number' ? i.valor : Number(String(i?.valor ?? '').replace(',', '.')), imagem: capaBarra(i?.imagem), referencia: source ? null : referenciaBarra(i?.referencia), texto: source ? '' : str(i?.texto, 30) }))
    .map(({ imagem, referencia, texto, ...i }, k) => ({ ...i, ...(imagem ? { imagem } : {}), ...(referencia ? { referencia } : {}), ...(texto ? { texto } : {}), ...(c.itens[k]?.estimado === true ? { estimado: true } : {}) }))
    .filter((i) => i.rotulo && Number.isFinite(i.valor) && i.valor >= 0 && numInSource(i.valor, source));
  // Cada valor tem que ser da entidade certa na fonte (não basta o número existir).
  const names = raw.map((i) => i.rotulo);
  const itens = raw.filter((i) => !ev || ev.keep(supports(ev.src, i.rotulo, String(i.valor), names))).filter(firstOf).slice(0, 8);
  if (itens.length < 2 || !itens.some((i) => i.valor > 0)) return null;
  // Unidade só se a fonte usa essa unidade junto do número.
  let unidade = str(c.unidade, 16);
  // Fonte em inglês: "869 dias" confere como "869 days" (unidades de tempo).
  const UNIDADE_EN = { dias: 'days', semanas: 'weeks', meses: 'months', anos: 'years', horas: 'hours' };
  const comUnidade = (i) => numberWithUnit(ev.src, `${i.valor} ${unidade}`) || (UNIDADE_EN[unidade] && numberWithUnit(ev.src, `${i.valor} ${UNIDADE_EN[unidade]}`));
  if (ev && unidade && !itens.some(comUnidade)) unidade = '';
  return { component: 'Barras', titulo: str(c.titulo, 80), unidade, itens, ...fonteOf(c, source) };
}

// Tabela: itens em linhas e atributos em colunas (2 a 4 colunas, 2 a 8 linhas). Números das células na fonte.
// #140: célula sem dado ("—", "n/d") vira "—" (dado ausente, nunca preenchido); "baseline" = item de referência
// (nome de uma linha); a análise (colunas iguais, maior/menor por coluna, variação contra a referência, com unidades
// convertidas: MB/GB, MHz/GHz, ms/s) é do código. A tabela diz maior/menor, nunca "melhor" (sem critério na fonte).
const celula = (x) => { const t = str(typeof x === 'number' ? String(x) : x, 60); return AUSENTE.test(t) ? '—' : t; };
function tabela(c, source, ev) {
  const colunas = list(c.colunas, 4, 30);
  if (colunas.length < 2) return null;
  const raw = (Array.isArray(c.linhas) ? c.linhas : [])
    .map((l) => (Array.isArray(l) ? l.slice(0, colunas.length).map(celula) : []))
    .filter((l) => l.length === colunas.length && l[0] && l[0] !== '—');
  // Célula com número: o número é do item da linha. Célula de texto: está na fonte. Célula sem prova vira "—"
  // (dado ausente): a tabela nunca mostra o que a fonte não sustenta, e o resto da linha continua.
  const names = raw.map((l) => l[0]);
  const cellOk = (l, x) => (/\d/.test(x) ? digitsInSource(x, source) && (!ev || ev.keep(supports(ev.src, l[0], x, names))) : inSource(x, source));
  const linhas = raw.map((l) => l.map((x, j) => (j === 0 || x === '—' || cellOk(l, x) ? x : '—')))
    .filter((l, i, a) => a.findIndex((m) => norm(m[0]) === norm(l[0])) === i).slice(0, 8);
  // Linha só com ausentes não compara nada (sai); menos de 2 linhas, sem tabela.
  const comDado = linhas.filter((l) => l.slice(1).some((x) => x !== '—'));
  if (comDado.length < 2) return null;
  const base = comDado.findIndex((l) => norm(l[0]) === norm(str(c.baseline, 60)));
  return { component: 'Tabela', titulo: str(c.titulo, 80), colunas, linhas: comDado, ...(base >= 0 ? { baseline: comDado[base][0] } : {}), analise: analiseTabela(comDado, base) };
}

const TIPOS = new Set(['filme', 'serie', 'anime', 'documentario']);
function fichaTitulo(c, source) {
  const nome = str(c.nome, 80);
  if (!nome || !inSource(nome, source)) return null;
  const tipo = norm(str(c.tipo, 20));
  const out = { component: 'FichaTitulo', nome, tipo: TIPOS.has(tipo) ? tipo : 'filme' };
  for (const k of ['estreia', 'onde', 'direcao', 'criacao', 'genero', 'classificacao']) {
    const v = str(c[k], 60);
    if (v && inSource(v, source)) out[k] = v;
  }
  // Onde assistir em mais de um lugar (#75): cada plataforma citada na fonte.
  const plataformas = list(c.plataformas, 6, 40).filter((v) => inSource(v, source));
  if (plataformas.length) out.plataformas = plataformas;
  for (const k of ['temporadas', 'episodios']) {
    const v = str(String(c[k] ?? ''), 10);
    if (/^\d+$/.test(v) && digitsInSource(v, source)) out[k] = v;
  }
  return Object.keys(out).length > 4 ? out : null;
}

// Elenco: pessoas citadas na fonte (2 a 12), papel opcional.
// Foto do elenco (#75): só TMDB, com crédito e página da pessoa (posta pelo código, ver cast-photos.mjs).
// Sem perfil no TMDB, foto do Wikidata/Commons com licença livre, autor no crédito e página do arquivo (cast-photos.mjs).
const LICENCA_LIVRE = /^(cc0|pdm?\b|public domain|dom[ií]nio p[uú]blico|(cc[- ]?)?by(-sa)?[- ]?\d)/i;
const fotoOk = (f) => {
  const url = imageUrl(f?.url);
  const pg = typeof f?.pagina === 'string' ? f.pagina : '';
  if (url.startsWith('https://image.tmdb.org/') && f?.credito === 'TMDB' && /^https:\/\/www\.themoviedb\.org\/person\/\d+$/.test(pg)) return { url, credito: 'TMDB', pagina: pg };
  const credito = str(f?.credito, 140);
  const licenca = str(f?.licenca, 40);
  return url.startsWith('https://upload.wikimedia.org/') && /^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^\s?#]+$/.test(pg)
    && /\/ Wikimedia Commons$/.test(credito) && LICENCA_LIVRE.test(licenca) ? { url, credito, licenca, pagina: pg } : null;
};
function elenco(c, source, ev) {
  const pessoas = (Array.isArray(c.pessoas) ? c.pessoas : [])
    .map((p) => ({ nome: str(p?.nome, 60), papel: str(p?.papel, 60), foto: fotoOk(p?.foto) }))
    .filter((p) => p.nome && inSource(p.nome, source))
    .map((p) => (p.papel && (ev ? ev.keep(roleOf(ev.src, p.nome, p.papel)) : inSource(p.papel, source)) ? p : { nome: p.nome, foto: p.foto }))
    .map(({ foto, ...p }) => (foto ? { ...p, foto } : p))
    .filter(firstOf)
    .slice(0, 12);
  return pessoas.length >= 2 ? { component: 'Elenco', titulo: str(c.titulo, 60) || 'Elenco', pessoas } : null;
}

// Personagens (#75, CharacterTree): quem é quem na história. Nome na fonte; relação ("filho de", "irmã de")
// só quando a fonte cita os dois personagens e a relação na mesma frase.
function personagens(c, source, ev) {
  const raw = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ nome: str(i?.nome, 50), descricao: str(i?.descricao, 140), com: str(i?.relacao?.com, 50), tipo: str(i?.relacao?.tipo, 30) }))
    .filter((i) => i.nome && inSource(i.nome, source))
    .filter(firstOf)
    .slice(0, 10);
  const names = new Set(raw.map((i) => norm(i.nome)));
  // Relação ("filho de") escrita entre os dois nomes, na mesma frase e perto: "Leto II é filho de Paul".
  const between = (t, i) => {
    const a = t.indexOf(norm(i.nome));
    const b = t.indexOf(norm(i.com));
    const r = t.indexOf(norm(i.tipo), Math.min(a, b));
    return a >= 0 && b >= 0 && r > Math.min(a, b) && r < Math.max(a, b) && Math.abs(b - a) <= 80;
  };
  const relSentence = (i) => ev.src.sentences.find((st) => between(ev.src.text.slice(st.start, st.end), i));
  const relOk = (i) => {
    if (!i.com || !i.tipo || !names.has(norm(i.com)) || norm(i.com) === norm(i.nome)) return false;
    if (!ev) return inSource(i.tipo, source);
    const st = relSentence(i);
    return st ? ev.keep(ev.src.raw.slice(st.start, st.end).trim().slice(0, 200)) : false;
  };
  const itens = raw.map((i) => ({ nome: i.nome, ...(i.descricao ? { descricao: i.descricao } : {}), ...(relOk(i) ? { relacao: { com: i.com, tipo: i.tipo } } : {}) }));
  return itens.length >= 2 ? { component: 'Personagens', titulo: str(c.titulo, 60) || 'Personagens', itens } : null;
}

// Data da fonte: os números dela precisam estar na fonte (ou o texto inteiro, como "2027").
const dateOk = (d, source) => d && (inSource(d, source) || digitsInSource(d, source));

// Cronologia: eventos em ordem (2 a 8), cada um com data da fonte.
// #206: data ISO (para <time datetime>) calculada pelo código; modo "narrativa" (leitura por rolagem) só com 5+ eventos (mesmo limite do plano visual),
// e quem decide é o plano visual (visual-plan.mjs), que liga ou desliga o modo pelo tamanho da matéria.
const comIso = (data) => { const iso = parseDataBr(data); return iso ? { iso } : {}; };
function cronologia(c, source) {
  const eventos = (Array.isArray(c.eventos) ? c.eventos : [])
    .map((e) => ({ data: str(e?.data, 30), texto: str(e?.texto, 140) }))
    .filter((e) => e.texto && dateOk(e.data, source))
    .filter(firstOf)
    .slice(0, 8)
    .map((e) => ({ ...e, ...comIso(e.data) }));
  if (eventos.length < 2) return null;
  return { component: 'Cronologia', titulo: str(c.titulo, 60) || 'Linha do tempo', ...(c.modo === 'narrativa' && eventos.length >= 5 ? { modo: 'narrativa' } : {}), eventos };
}

// Calendário de lançamentos/estreias: nome e data da fonte (2 a 10), plataformas opcionais.
// Status de lançamento (#76): "adiado" só quando a fonte diz adiado/adiamento na frase do item.
const ADIADO = /\badiad[oa]s?\b|\badiamento\b|\bpostergad[oa]\b/;
const statusOf = (ev, nome) => ev.src.sentences.some((s) => {
  const t = ev.src.text.slice(s.start, s.end);
  return t.includes(norm(nome)) && ADIADO.test(t);
});
// Horário só com fuso explícito citado na fonte (ex.: "21h", "horário de Brasília").
// Com a fonte, título, horário e fuso precisam estar na mesma frase.
const sameSentence = (ev, parts) => ev.src.sentences.some((s) => {
  const t = ev.src.text.slice(s.start, s.end);
  return parts.every((p) => t.includes(norm(p)));
});
const horarioOf = (i, source, ev) => {
  const horario = str(i?.horario, 12);
  const fuso = str(i?.fuso, 30);
  const nome = str(i?.nome, 80);
  const ok = horario && fuso && fusoOk(fuso) && inSource(horario, source) && (!ev || sameSentence(ev, [nome, horario, fuso]));
  return ok ? { horario, fuso } : {};
};

function calendario(c, source, ev) {
  const itens = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ nome: str(i?.nome, 80), data: str(i?.data, 30), onde: list(i?.onde, 6, 30).filter((o) => inSource(o, source)), ...horarioOf(i, source, ev), gravado: i?.status === 'adiado' }))
    .filter((i) => i.nome && inSource(i.nome, source) && dateOk(i.data, source))
    .filter((i, _, all) => !ev || ev.keep(/\d/.test(i.data) ? supports(ev.src, i.nome, i.data, all.map((x) => x.nome)) : together(ev.src, i.nome, i.data)))
    // Com fonte, o status vem dela; na releitura (sem fonte), fica o que foi gravado.
    .map(({ onde, gravado, ...i }) => ({ ...i, ...comIso(i.data), ...(onde.length ? { onde } : {}), ...((ev ? statusOf(ev, i.nome) : gravado) ? { status: 'adiado' } : {}) }))
    .filter(firstOf)
    .slice(0, 10);
  return itens.length >= 2 ? { component: 'Calendario', titulo: str(c.titulo, 60) || 'Calendário', itens } : null;
}

// Contagem (#76, Countdown): data completa escrita na fonte, ligada ao título; ISO calculada pelo código.
function contagem(c, source, ev) {
  const nome = str(c.nome, 80);
  const data = str(c.data, 30);
  const iso = parseDataBr(data);
  if (!nome || !iso || !inSource(nome, source) || !inSource(data, source)) return null;
  if (ev && !ev.keep(supports(ev.src, nome, data, [nome]))) return null;
  return { component: 'Contagem', titulo: str(c.titulo, 60) || 'Contagem regressiva', nome, data, iso, ...horarioOf(c, source, ev) };
}

// Galeria: só imagens com crédito e licença, em https de hosts conhecidos (montada pelo código, nunca pela IA).
const IMAGE_HOSTS = /^(upload\.wikimedia\.org|thumb\.wikimedia\.org|img\.popcrash\.com\.br|image\.tmdb\.org|(shared|cdn)\.(akamai|cloudflare)\.steamstatic\.com|images\.pexels\.com|images\.unsplash\.com|i\.ytimg\.com)$/;
const imageUrl = (u) => {
  try {
    const url = new URL(String(u));
    // Sem usuário/senha na URL (nunca repassa credencial embutida).
    return url.protocol === 'https:' && IMAGE_HOSTS.test(url.hostname) ? `${url.origin}${url.pathname}${url.search}` : '';
  } catch {
    return '';
  }
};
// Página de origem da imagem (crédito com link): só https da loja Steam ou do TMDB, caminho fixo e sem usuário,
// query ou fragmento (link público, nada de dado da sessão).
// youtu.be/<id>: página do trailer oficial (imagem de capa do vídeo, 14/12).
const PAGINA_PATH = { 'store.steampowered.com': /^\/app\/\d+\/$/, 'www.themoviedb.org': /^\/(movie|tv)\/\d+$/, 'youtu.be': /^\/[A-Za-z0-9_-]{11}$/ };
const paginaOk = (u) => {
  try {
    const url = new URL(String(u));
    const path = PAGINA_PATH[url.hostname];
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && !url.port && !!path && path.test(url.pathname)
      ? `${url.origin}${url.pathname}` : '';
  } catch {
    return '';
  }
};
function galeria(c) {
  const imagens = (Array.isArray(c.imagens) ? c.imagens : [])
    .map((i) => ({ url: imageUrl(i?.url), alt: str(i?.alt, 120), credito: str(i?.credito, 120), licenca: str(i?.licenca, 40), pagina: paginaOk(i?.pagina), legenda: str(i?.legenda, 80) }))
    .filter((i) => i.url && i.alt && i.credito && i.licenca)
    .map(({ pagina, legenda, ...i }) => ({ ...i, ...(pagina ? { pagina } : {}), ...(legenda ? { legenda } : {}) }))
    .filter(firstOf)
    .slice(0, 8);
  return imagens.length >= 2 ? { component: 'Galeria', titulo: str(c.titulo, 60), imagens } : null;
}

// Ilustração: uma imagem do assunto no meio do texto (mesmas regras de host, crédito e licença da Galeria).
function ilustracao(c) {
  const i = c?.imagem;
  const url = imageUrl(i?.url);
  const imagem = { url, alt: str(i?.alt, 120), credito: str(i?.credito, 120), licenca: str(i?.licenca, 40) };
  if (!url || !imagem.alt || !imagem.credito || !imagem.licenca) return null;
  const pagina = paginaOk(i?.pagina);
  const legenda = str(c.legenda ?? i?.legenda, 80);
  return { component: 'Ilustracao', imagem: { ...imagem, ...(pagina ? { pagina } : {}) }, ...(legenda ? { legenda } : {}) };
}

// Sparkline do número (Douglas, 15/12): 3 a 12 valores do mesmo número no tempo, todos na fonte, o último igual ao
// valor do cartão (posto pelo motor a partir de uma Serie ou pela IA). Fora disso o cartão fica sem a linha.
function serieDoNumero(i, source) {
  const serie = Array.isArray(i?.serie) ? i.serie.slice(0, 12).map(numOuNaN) : [];
  const ultimo = numOuNaN(String(i?.valor ?? '').match(/\d+(?:[.,]\d+)?/)?.[0]);
  const ok = serie.length >= 3 && serie.every((v) => Number.isFinite(v) && numInSource(v, source)) && Math.abs(serie.at(-1) - ultimo) < 1e-6;
  return ok ? { serie } : {};
}
function numeros(c, source, ev) {
  const itens = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ valor: str(i?.valor, 24), rotulo: str(i?.rotulo, 90), ...serieDoNumero(i, source) }))
    .filter((i) => i.valor && i.rotulo && digitsInSource(i.valor, source))
    // Número com a mesma unidade da fonte ("R$ 1 trilhão" não passa se a fonte fala em milhões).
    .filter((i) => !ev || ev.keep(numberWithUnit(ev.src, i.valor)))
    .filter(firstOf)
    .slice(0, 4);
  // porAssunto: o plano separou os números por assunto e sobrou 1 (scripts/visual-plan.mjs porAssunto).
  if (c.porAssunto === true && itens.length === 1) return { component: 'Numeros', itens, porAssunto: true };
  return itens.length >= 2 ? { component: 'Numeros', itens } : null;
}

// Quiz (#53): 1 a 3 perguntas sobre a notícia; a resposta certa tem que estar na fonte.
// Sem JS a resposta fica num <details>; com JS a pessoa clica na opção e vê se acertou.
// Resposta conferida (#81): na fonte, numa frase que também tem uma palavra-chave da pergunta.
const QUIZ_STOP = new Set(['quando', 'quantos', 'quantas', 'qual', 'quais', 'onde', 'quem', 'sobre', 'segundo', 'noticia', 'materia', 'ganhou', 'tera']);
// Radical de 3 letras no começo de palavra ("dirige" casa com "Direção"): sinal de que a frase fala do assunto da pergunta.
// Comparação de texto puro (sem montar regex com texto da IA).
const words = (t) => norm(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const keywords = (q) => words(q).filter((w) => w.length >= 5 && !QUIZ_STOP.has(w)).map((w) => w.slice(0, 3));
const answerBacked = (ev, pergunta, resposta) => {
  const r = norm(resposta);
  const keys = keywords(pergunta);
  const hit = ev.src.sentences.find((s) => {
    const t = ev.src.text.slice(s.start, s.end);
    return t.includes(r) && words(t).some((w) => keys.some((k) => w.startsWith(k)));
  });
  return hit ? ev.keep(ev.src.raw.slice(hit.start, hit.end).trim().slice(0, 200)) : false;
};

function quizItem(q) {
  const raw = Array.isArray(q?.opcoes) ? q.opcoes : [];
  // A certa é pelo texto (antes de tirar repetidas), para o índice não apontar outra opção.
  const certa = Number.isInteger(q?.correta) ? str(raw[q.correta], 80) : '';
  const opcoes = list(raw, 4, 80);
  const correta = opcoes.findIndex((o) => norm(o) === norm(certa));
  return { pergunta: str(q?.pergunta, 160), opcoes, correta, explicacao: str(q?.explicacao, 200) };
}

function quiz(c, source, ev) {
  const perguntas = (Array.isArray(c.perguntas) ? c.perguntas : [])
    .map(quizItem)
    .filter((q) => q.pergunta && q.opcoes.length >= 2 && q.correta >= 0)
    .filter((q) => inSource(q.opcoes[q.correta], source) || (/\d/.test(q.opcoes[q.correta]) && digitsInSource(q.opcoes[q.correta], source)))
    .filter((q) => !ev || answerBacked(ev, q.pergunta, q.opcoes[q.correta]))
    .map((q) => (q.explicacao ? q : { pergunta: q.pergunta, opcoes: q.opcoes, correta: q.correta }))
    .filter(firstOf)
    .slice(0, 3);
  return perguntas.length ? { component: 'Quiz', titulo: str(c.titulo, 60) || 'Teste rápido', perguntas } : null;
}

// Enquete (#53): pergunta de opinião com 2 a 4 opções; votos ficam em poll_votes (sem fato a conferir).
function enquete(c) {
  const pergunta = str(c.pergunta, 140);
  const opcoes = list(c.opcoes, 4, 60);
  if (!pergunta || opcoes.length < 2) return null;
  // #205 (PollBattle): 2 opções viram duelo (frente a frente). Decisão do código, não da IA.
  return { component: 'Enquete', pergunta, opcoes, ...(opcoes.length === 2 ? { formato: 'duelo' } : {}) };
}

// Citação: fala curta entre aspas, copiada exatamente da fonte, com quem disse (nome também na fonte).
// Única exceção à regra anti-cópia (citação curta com crédito); fica fora do surfaceText.
// Fala em outra língua (Douglas, 14/12: citação em inglês no meio da matéria): "texto" é a tradução e "original" a
// fala exata, que tem que estar na fonte; sem tradução, fala em inglês não entra.
const semAspas = (t) => t.replace(/^["“'”]+|["“'”]+$/g, '').trim();
const EN = /\b(the|and|is|are|of|to|that|this|with|for|we|it|very|much|there|have|has|will)\b/gi;
const PT = /\b(o|os|a|as|de|do|da|que|e|é|um|uma|para|com|não|muito|isso|está)\b/gi;
export const emIngles = (t) => (t.match(EN) || []).length >= 3 && (t.match(EN) || []).length > (t.match(PT) || []).length;
function citacao(c, source) {
  const original = semAspas(str(c.original, 300));
  const traduzida = original && original !== semAspas(str(c.texto, 220)) && inSource(original, source);
  const texto = semAspas(str(c.texto, 220));
  const autor = str(c.autor, 60);
  const cargo = str(c.cargo, 60);
  if (texto.split(' ').length < 4 || !autor || !inSource(autor, source)) return null;
  if (traduzida ? emIngles(texto) : (!inSource(texto, source) || emIngles(texto))) return null;
  // #206 (CitationPopover): ocasião e data só na mesma frase do autor na fonte; na releitura ficam como foram gravadas.
  const ev = proofCtx(source);
  const junto = (v) => v && inSource(v, source) && (!ev || together(ev.src, autor, v));
  const contexto = str(c.contexto, 120);
  const data = str(c.data, 30);
  return { component: 'Citacao', texto, ...(traduzida ? { original } : {}), autor, ...(cargo && inSource(cargo, source) ? { cargo } : {}), ...(junto(contexto) ? { contexto } : {}), ...(junto(data) ? { data, ...comIso(data) } : {}) };
}

// Ranking: lista ordenada (mais vendidos, bilheteria, notas). Nome na fonte; valor, se houver, ligado ao item na fonte.
function ranking(c, source, ev) {
  const raw = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ nome: str(i?.nome, 60), valor: str(typeof i?.valor === 'number' ? String(i.valor) : i?.valor, 30) }))
    .filter((i) => i.nome && inSource(i.nome, source) && (!i.valor || digitsInSource(i.valor, source)));
  const names = raw.map((i) => i.nome);
  const itens = raw
    .filter((i) => !i.valor || !ev || ev.keep(supports(ev.src, i.nome, i.valor, names)))
    .map((i) => (i.valor ? i : { nome: i.nome }))
    .filter(firstOf)
    .slice(0, 12);
  if (itens.length < 3) return null;
  // Unidade (o que o número conta: cópias, US$...): pedida à IA; sem ela, "mais vendidos" no título = cópias.
  // Assunto abaixo do último (rankingComAssunto): aparece no fim, sem posição, e não conta no "top N".
  const fora = Boolean(c.foraDoTop) && itens.length > 3 && itens[itens.length - 1].nome === str(c.destaque, 60);
  const titulo = tituloDoRanking(str(c.titulo, 80), itens.length - (fora ? 1 : 0));
  const unidade = str(c.unidade, 40) || (itens.some((i) => i.valor) && /vendid/i.test(titulo) && !itens.some((i) => MOEDA.test(i.valor)) ? 'cópias vendidas' : '');
  // Destaque (código, rankingComAssunto): o assunto da matéria, só se ficou na lista.
  const destaque = itens.find((i) => i.nome === str(c.destaque, 60))?.nome;
  return { component: 'Ranking', titulo, itens, ...(unidade ? { unidade } : {}), ...(destaque ? { destaque } : {}), ...(fora ? { foraDoTop: true } : {}) };
}
// O título nunca promete mais do que o bloco mostra (Douglas, 14/12: "Top 12" com 8 itens): "top N" vira o total.
export const tituloDoRanking = (t, n) => t.replace(/\b(top)\s*\d+/gi, (_, top) => `${top} ${n}`);

// Notas (#78): notas atribuídas a veículos/agregadores citados na fonte (nunca nota própria inventada).
// Notas (#78/#143): nota de cada veículo como a fonte escreve, com a escala e a posição nela (código). Agregadores
// (Metacritic, OpenCritic...) são marcados como agregação externa, separados da crítica de um veículo; o PopCrash
// não dá nota. Dimensões (gráficos, jogabilidade) só de um avaliador citado, cada nota na frase da dimensão; pesos só se
// a fonte dá todos (em %), e então a média ponderada é calculada pelo código.
const AGREGADORES = /^(metacritic|opencritic|rotten tomatoes|imdb|letterboxd|steam|myanimelist|anilist|google|cinemascore|tomatometro|metascore)/;
const comEscala = (nota) => { const e = escalaNota(nota); return e ? { escala: e.escala, pct: e.pct } : {}; };
function notaDimensao(d, source, ev, names) {
  const x = { nome: str(d?.nome, 40), nota: str(typeof d?.nota === 'number' ? String(d.nota) : d?.nota, 12), peso: toNum(d?.peso) };
  if (!x.nome || !/\d/.test(x.nota) || !inSource(x.nome, source) || !digitsInSource(x.nota, source) || !escalaNota(x.nota)) return null;
  if (ev && !ev.keep(supports(ev.src, x.nome, x.nota, names))) return null;
  const pesoOk = x.peso > 0 && x.peso <= 100 && (!ev || (numberWithUnit(ev.src, `${x.peso}%`) && supports(ev.src, x.nome, String(x.peso), names)));
  return { nome: x.nome, nota: x.nota, ...comEscala(x.nota), ...(pesoOk ? { peso: x.peso } : {}) };
}
function notas(c, source, ev) {
  const raw = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ veiculo: str(i?.veiculo, 40), nota: str(typeof i?.nota === 'number' ? String(i.nota) : i?.nota, 12) }))
    .filter((i) => i.veiculo && /\d/.test(i.nota) && inSource(i.veiculo, source) && digitsInSource(i.nota, source));
  const names = raw.map((i) => i.veiculo);
  const itens = raw.filter((i) => !ev || ev.keep(supports(ev.src, i.veiculo, i.nota, names))).filter(firstOf).slice(0, 8)
    .map((i) => ({ ...i, ...comEscala(i.nota), tipo: AGREGADORES.test(norm(i.veiculo)) ? 'agregador' : 'veiculo' }));
  const avaliador = str(c.avaliador, 40);
  const rawDims = Array.isArray(c.dimensoes) ? c.dimensoes.slice(0, 8) : [];
  const dimNames = rawDims.map((d) => str(d?.nome, 40)).filter(Boolean);
  let dimensoes = avaliador && inSource(avaliador, source) ? rawDims.map((d) => notaDimensao(d, source, ev, dimNames)).filter(Boolean).filter((d, i, a) => a.findIndex((x) => norm(x.nome) === norm(d.nome)) === i) : [];
  if (dimensoes.length < 2) dimensoes = [];
  // Peso de uma dimensão sem peso das outras não vale: sem média inventada.
  if (dimensoes.some((d) => !d.peso)) dimensoes = dimensoes.map(({ peso, ...d }) => d);
  const media = dimensoes.length ? mediaPonderada(dimensoes) : null;
  if (!itens.length && !dimensoes.length) return null;
  return {
    component: 'Notas', titulo: str(c.titulo, 80), itens,
    ...(dimensoes.length ? { avaliador, dimensoes } : {}), ...(media !== null ? { media } : {}),
  };
}

// Preços (#78): valor com moeda como está na fonte, ligado à edição/plataforma/loja do item.
const MOEDA = /^(R\$|US\$|\$|€|£|¥)\s?\d/;
function precos(c, source, ev) {
  const raw = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ rotulo: str(i?.rotulo, 50), valor: str(i?.valor, 20) }))
    .filter((i) => i.rotulo && MOEDA.test(i.valor) && inSource(i.rotulo, source) && digitsInSource(i.valor, source));
  const names = raw.map((i) => i.rotulo);
  const itens = raw.filter((i) => !ev || ev.keep(supports(ev.src, i.rotulo, i.valor, names))).filter(firstOf).slice(0, 8);
  return itens.length >= 1 ? { component: 'Precos', titulo: str(c.titulo, 80) || 'Preços', itens } : null;
}

// Rumores (#85, RumorTracker): afirmações com o status que a FONTE dá (confirmado, rumor, especulação, desmentido).
// A IA escreve a afirmação com suas palavras; o código acha a frase da fonte que a sustenta e decide o status
// pelas palavras dessa frase (a IA não escolhe o status). Sem percentual de confiança. Fonte e data só se estão na frase.
const RUMOR_STATUS = ['confirmado', 'rumor', 'especulacao', 'desmentido'];
const RUMOR_CUES = [
  ['desmentido', /\b(desment\w*|neg(ou|am|aram|a)\b|nao e verdade|e falso|boato falso)/],
  ['rumor', /\b(nao (foi |foram |ha )?confirm\w*|sem confirmacao|rumor\w*|vazament\w*|vazad\w*|insider\w*|segundo fontes|fontes (proximas|anonimas)|supost\w*|teria[mn]?\b|leak\w*)/],
  ['especulacao', /\b(teoria\w*|especula\w*|fas (acreditam|suspeitam|apostam)|pode(ria)? ser|possivelmente)/],
  ['confirmado', /\b(confirm\w*|anunci\w*|oficializ\w*|oficialmente|revelou|divulgou)/],
];
const rumorKeys = (t) => [...new Set(words(t).filter((w) => w.length >= 4 && !QUIZ_STOP.has(w)).map((w) => w.slice(0, 5)))];
// Frase da fonte que mais cobre as palavras da afirmação (pelo menos 2 e metade delas); números da afirmação nela.
function rumorSentence(ev, afirmacao) {
  const keys = rumorKeys(afirmacao);
  if (keys.length < 2) return null;
  let best = null;
  for (const s of ev.src.sentences) {
    const t = ev.src.text.slice(s.start, s.end);
    const ws = words(t);
    const hit = keys.filter((k) => ws.some((w) => w.startsWith(k))).length;
    const nums = afirmacao.match(/\d+(?:[.,]\d+)*/g) || [];
    if (hit >= 2 && hit * 2 >= keys.length && nums.every((n) => numberIn(n, t)) && (!best || hit > best.hit)) best = { s, t, hit };
  }
  return best;
}
const rumorStatusOf = (t) => RUMOR_CUES.find(([, re]) => re.test(t))?.[0] ?? '';
function rumores(c, source, ev) {
  const itens = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ afirmacao: str(i?.afirmacao, 160), status: str(i?.status, 12), fonte: str(i?.fonte, 60), data: str(i?.data, 30) }))
    .filter((i) => i.afirmacao && !/%/.test(i.afirmacao))
    .map((i) => {
      if (!ev) return RUMOR_STATUS.includes(i.status) ? i : null;
      const hit = rumorSentence(ev, i.afirmacao);
      const status = hit && rumorStatusOf(hit.t);
      if (!status) return null;
      ev.keep(ev.src.raw.slice(hit.s.start, hit.s.end).trim().slice(0, 200));
      const inHit = (v) => v && hit.t.includes(norm(v));
      return { afirmacao: i.afirmacao, status, fonte: inHit(i.fonte) ? i.fonte : '', data: inHit(i.data) ? i.data : '' };
    })
    .filter(Boolean)
    .map(({ fonte, data, ...i }) => ({ ...i, ...(fonte ? { fonte } : {}), ...(data ? { data } : {}) }))
    .filter(firstOf)
    .slice(0, 6);
  return itens.length ? { component: 'Rumores', titulo: str(c.titulo, 80) || 'O que é fato e o que é rumor', itens } : null;
}

// Requisitos (#86, SystemRequirements): requisitos oficiais de PC por nível (mínimo, recomendado...).
// Cada valor tem que estar no trecho da fonte daquele nível (entre o nome do nível e o próximo nível).
// FPS e resolução só se a fonte diz; nada de benchmark estimado.
const REQ_CAMPOS = ['so', 'cpu', 'gpu', 'ram', 'vram', 'armazenamento', 'resolucao', 'fps'];
const NIVEL_OK = /^(minim|recomend|alt|ultra|medi|baix|maxim|ideal|4k|1080|1440)/;
// Fonte em inglês: "Mínimos" acha "minimum", "Recomendados" acha "recommended" (a matéria é traduzida).
const NIVEL_ALIAS = [[/^minim/, ['minim']], [/^recomend/, ['recomend', 'recommend']], [/^(alt|high)/, ['alt', 'high']],
  [/^ultra/, ['ultra']], [/^(medi)/, ['medi']], [/^(baix|low)/, ['baix', 'low']], [/^(maxim|max)/, ['maxim', 'max ']]];
function nivelPos(text, nome) {
  const n = norm(nome);
  const alts = [n, ...(NIVEL_ALIAS.find(([re]) => re.test(n))?.[1] || [])];
  const ps = alts.map((a) => text.indexOf(a)).filter((p) => p >= 0);
  return ps.length ? Math.min(...ps) : -1;
}
function nivelTrechos(text, nomes) {
  const at = nomes.map((n) => ({ n, p: nivelPos(text, n) })).filter((x) => x.p >= 0).sort((a, b) => a.p - b.p);
  return Object.fromEntries(at.map((x, i) => [norm(x.n), text.slice(x.p, at[i + 1]?.p ?? x.p + 600)]));
}
// "NVIDIA GeForce RTX 2060, AMD Radeon RX 6600 ou Intel Arc A580": cada opção tem que estar no trecho
// (a fonte em inglês usa "or" ou "/"). "16 GB de RAM" confere como "16 GB".
const opcoesReq = (v) => norm(v).replace(/\b(de ram|de vram|livres?|em ssd|ssd)\b/g, ' ').split(/\s*(?:,|\/|\bou\b|\bor\b)\s*/).map((x) => x.trim()).filter(Boolean);
function requisitos(c, source) {
  const raw = (Array.isArray(c.niveis) ? c.niveis : []).slice(0, 4)
    .map((l) => ({ nome: str(l?.nome, 30), ...Object.fromEntries(REQ_CAMPOS.map((k) => [k, str(l?.[k], 80)])) }))
    .filter((l) => l.nome && NIVEL_OK.test(norm(l.nome)));
  if (source && !/requisit|requirement|especifica/.test(norm(source))) return null;
  const trechos = source ? nivelTrechos(norm(source), raw.map((l) => l.nome)) : null;
  const niveis = raw
    .map((l) => {
      const t = trechos ? trechos[norm(l.nome)] : null;
      if (trechos && !t) return null;
      const ok = (v) => v && (!t || (opcoesReq(v).length > 0 && opcoesReq(v).every((o) => t.includes(o)) && (!/\d/.test(v) || digitsInSource(v, t))));
      return Object.fromEntries([['nome', l.nome], ...REQ_CAMPOS.filter((k) => ok(l[k])).map((k) => [k, l[k]])]);
    })
    .filter((l) => l && (l.cpu || l.gpu) && Object.keys(l).length >= 3)
    .filter((l, i, a) => a.findIndex((x) => norm(x.nome) === norm(l.nome)) === i);
  if (!niveis.length) return null;
  const jogo = str(c.jogo, 80);
  return { component: 'Requisitos', titulo: str(c.titulo, 80) || 'Requisitos para PC', ...(jogo && inSource(jogo, source) ? { jogo } : {}), niveis };
}

// Recomendacoes (#89, RecommendationFinder): títulos citados na fonte com o motivo (palavras da IA) e atributos
// para filtrar (gênero, plataformas, duração), cada atributo na mesma frase do título. Sem nota própria.
function recomendacoes(c, source, ev) {
  const raw = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ nome: str(i?.nome, 80), motivo: str(i?.motivo, 140), genero: str(i?.genero, 40), duracao: str(i?.duracao, 30), plataformas: list(i?.plataformas, 6, 30) }))
    .filter((i) => i.nome && i.motivo && inSource(i.nome, source));
  const near = (nome, v) => v && (!ev ? inSource(v, source) : ev.keep(together(ev.src, nome, v)));
  const itens = raw
    .map((i) => {
      if (ev) ev.keep(together(ev.src, i.nome, i.nome));
      const plataformas = i.plataformas.filter((p) => near(i.nome, p));
      return { nome: i.nome, motivo: i.motivo, ...(near(i.nome, i.genero) ? { genero: i.genero } : {}), ...(near(i.nome, i.duracao) ? { duracao: i.duracao } : {}), ...(plataformas.length ? { plataformas } : {}) };
    })
    .filter((i, idx, a) => a.findIndex((x) => norm(x.nome) === norm(i.nome)) === idx)
    .slice(0, 8);
  const base = str(c.base, 80);
  return itens.length >= 2 ? { component: 'Recomendacoes', titulo: str(c.titulo, 80) || 'Para jogar ou assistir depois', ...(base && inSource(base, source) ? { base } : {}), itens } : null;
}

// Episodios (#88, EpisodeGuide + StreamingAvailability + SpoilerReveal): guia de episódios de série/anime
// com data ligada ao episódio na fonte, onde assistir (serviço e região citados) e resumo com spoiler opt-in
// (fica fechado num <details>). Resumo é texto da IA e entra na checagem anti-cópia.
function episodios(c, source, ev) {
  const raw = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ numero: str(String(i?.numero ?? ''), 12), titulo: str(i?.titulo, 80), data: str(i?.data, 30), resumo: str(i?.resumo, 200), spoiler: i?.spoiler === true }))
    .filter((i) => i.titulo && inSource(i.titulo, source));
  const names = raw.map((i) => i.titulo);
  const dataOk = (i) => i.data && inSource(i.data, source) && (!ev || ev.keep(/\d/.test(i.data) ? supports(ev.src, i.titulo, i.data, names) : together(ev.src, i.titulo, i.data)));
  const itens = raw
    .map((i) => {
      if (ev) ev.keep(together(ev.src, i.titulo, i.titulo));
      return { ...(/^\d{1,4}$|^[sS]?\d{1,2}[eExX]\d{1,3}$/.test(i.numero) ? { numero: i.numero } : {}), titulo: i.titulo, ...(dataOk(i) ? { data: i.data } : {}), ...(i.resumo ? { resumo: i.resumo, spoiler: i.spoiler } : {}) };
    })
    .filter(firstOf)
    .slice(0, 12);
  const serieNome = str(c.serie, 80);
  const onde = (Array.isArray(c.onde) ? c.onde : [])
    .map((o) => ({ servico: str(o?.servico, 40), regiao: str(o?.regiao, 30), data: str(o?.data, 30) }))
    .filter((o) => o.servico && inSource(o.servico, source))
    .map((o) => ({ servico: o.servico, ...(o.regiao && inSource(o.regiao, source) ? { regiao: o.regiao } : {}), ...(o.data && inSource(o.data, source) && (!ev || ev.keep(together(ev.src, o.servico, o.data))) ? { data: o.data } : {}) }))
    .filter(firstOf)
    .slice(0, 6);
  if (itens.length < 2 && !onde.length) return null;
  return { component: 'Episodios', titulo: str(c.titulo, 80) || 'Guia de episódios', ...(serieNome && inSource(serieNome, source) ? { serie: serieNome } : {}), ...(onde.length ? { onde } : {}), itens: itens.length >= 2 ? itens : [] };
}

// Premiacao (#91, AwardsTracker): categorias com indicados e vencedor. Indicados no trecho da categoria na fonte
// (do nome dela até a próxima); vencedor só se a fonte diz que ganhou, na mesma frase. Sem palpite de vencedor.
const VENCEU = /\b(venc\w*|ganh(ou|aram|ador\w*)|levou|levaram|eleit\w*|premiad\w*|conquist\w*|ficou com|ficaram com)/;
// Lista de prêmios (Douglas, 14/12: o bloco só mostrava 1 de 8): "X levou o GOTY. Além dele, a produção venceu em
// categorias como A, B e C." A categoria vale para X se aparece na frase que diz que X venceu ou numa das 3 seguintes
// que também diz que venceu, como termo inteiro ("Melhor Direção" não casa com "Melhor Direção de Arte"), e a frase
// dela não a dá a outro ("ficou com", "perdeu", "não venceu").
const DE_OUTRO = /\b(ficou com|ficaram com|perdeu|perderam|nao (venceu|levou|ganhou)|vencid[ao] por|derrot)/;
function naListaDoVencedor(src, v, cat) {
  const termo = new RegExp(`(?<![\\p{L}])${cat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}]|\\s+d[aeo]s?\\s)`, 'u');
  const frases = src.sentences;
  for (let i = 0; i < frases.length; i++) {
    const t = src.text.slice(frases[i].start, frases[i].end);
    if (!t.includes(v) || !VENCEU.test(t)) continue;
    // A lista pode vir até 3 frases depois, com o vencedor citado de outro jeito ("a produção da Rockstar venceu em
    // categorias como A, B e C"): a partir da 2ª frase depois, a da lista também precisa dizer que venceu.
    const alvo = frases.slice(i, i + 4).find((f, k) => {
      const u = src.text.slice(f.start, f.end);
      return termo.test(u) && !DE_OUTRO.test(u) && (k <= 1 || VENCEU.test(u));
    });
    if (alvo) return alvo;
  }
  return null;
}
// Destaque (código): quem venceu 2+ categorias; o site marca o troféu dele e as que ele perdeu (UI First, 14/12).
function destaqueDaPremiacao(categorias) {
  const vitorias = new Map();
  categorias.forEach((k) => k.vencedor && vitorias.set(norm(k.vencedor), (vitorias.get(norm(k.vencedor)) || 0) + 1));
  const max = Math.max(0, ...vitorias.values());
  const top = max >= 2 ? categorias.find((k) => k.vencedor && vitorias.get(norm(k.vencedor)) === max) : null;
  return { top, ganhou: max };
}
// Total de vitórias do destaque ("oito estatuetas"): só se a fonte diz esse total, e maior que as listadas.
function totalDaPremiacao(total, ganhou, source) {
  // Igual às listadas só na leitura (completada pelo código, premios.mjs): "8 vitórias, todas listadas aqui".
  if (!Number.isInteger(total) || total < ganhou || total > 50 || (total === ganhou && source)) return 0;
  return !source || totalDePremios(source) === total || frasesComTotal(source, total) ? total : 0;
}
// Votação em pódio (PlayStation Blog, 21/12): a fonte não diz "venceu", dá platina, ouro, prata e bronze. Vencedor da
// categoria = quem está rotulado com platina no trecho dela; sem rótulo no trecho, o 1º da lista, só quando a fonte
// explica a ordem (platina, ouro, prata e bronze na mesma passagem) e há 3+ colocados. Fora disso, ninguém é marcado.
const PLATINA = /\bplatin(a|um)\b/;
const PLATINA_ANTES = /\bplatin(a|um)\b(\s+(trophy|winner|vencedor))*\s*[:–—-]?\s*$/;
const PLATINA_DEPOIS = /^\s*[(–—:,-]?\s*(trofeu\s+(de\s+)?)?platin(a|um)\b(?!\s*[:–—-])/;
const ORDEM_PODIO = /\bplatin(a|um)\b[^]{0,80}\b(ouro|gold)\b[^]{0,80}\b(prata|silver)\b[^]{0,80}\bbronze\b/;
function vencedorDoPodio(trecho, indicados, fonte) {
  if (!trecho || indicados.length < 2) return '';
  const pos = indicados.map((n) => ({ n, i: trecho.indexOf(norm(n)) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i);
  if (PLATINA.test(trecho)) {
    const rotulado = pos.find((x) => PLATINA_ANTES.test(trecho.slice(Math.max(0, x.i - 60), x.i)))
      || pos.find((x) => PLATINA_DEPOIS.test(trecho.slice(x.i + norm(x.n).length)));
    return rotulado?.n || '';
  }
  return pos.length >= 3 && ORDEM_PODIO.test(norm(fonte)) ? pos[0].n : '';
}
const frasesComTotal = (source, n) => String(source).split(/(?<=[.!?])\s+/).some((f) => totalDePremios(f) === n);
function premiacao(c, source, ev) {
  const raw = (Array.isArray(c.categorias) ? c.categorias : [])
    .map((k) => ({ categoria: str(k?.categoria, 60), indicados: list(k?.indicados, 8, 60), vencedor: str(k?.vencedor, 60) }))
    .filter((k) => k.categoria && inSource(k.categoria, source))
    .slice(0, source ? 8 : 12); // 12 só com categorias completadas pelo código (premios.mjs)
  const trechos = source ? nivelTrechos(norm(source), raw.map((k) => k.categoria)) : null;
  const venceu = (k) => {
    if (!k.vencedor) return false;
    if (!ev) return true;
    const v = norm(k.vencedor);
    const s = ev.src.sentences.find((x) => { const t = ev.src.text.slice(x.start, x.end); return t.includes(v) && t.includes(norm(k.categoria)) && VENCEU.test(t); });
    if (s) return ev.keep(ev.src.raw.slice(s.start, s.end).trim().slice(0, 200));
    const lista = naListaDoVencedor(ev.src, v, norm(k.categoria));
    return lista ? ev.keep(ev.src.raw.slice(lista.start, lista.end).trim().slice(0, 200)) : false;
  };
  const categorias = raw
    .map((k) => {
      const t = trechos?.[norm(k.categoria)];
      const indicados = k.indicados.filter((n) => !trechos || (t && t.includes(norm(n))));
      const vencedor = venceu(k) ? k.vencedor : vencedorDoPodio(t, indicados, source);
      return { categoria: k.categoria, indicados, ...(vencedor ? { vencedor } : {}) };
    })
    .filter((k) => k.indicados.length >= 2 || k.vencedor)
    .filter((k, i, a) => a.findIndex((x) => norm(x.categoria) === norm(k.categoria)) === i);
  if (!categorias.length) return null;
  const evento = str(c.evento, 80);
  const data = str(c.data, 30);
  const { top, ganhou } = destaqueDaPremiacao(categorias);
  const total = top ? totalDaPremiacao(c.total, ganhou, source) : 0;
  const referencia = source ? null : referenciaBarra(c.referencia);
  return { component: 'Premiacao', titulo: str(c.titulo, 80) || 'Indicados e vencedores', ...(top ? { destaque: top.vencedor } : {}), ...(total ? { total } : {}), ...(evento && inSource(evento, source) ? { evento } : {}), ...(data && inSource(data, source) ? { data } : {}), categorias, ...(referencia ? { referencia } : {}) };
}

// HistoricoPrecos (#92, PriceHistory): preço de um produto em datas diferentes, como a fonte publicou.
// Cada ponto: valor com moeda e data na MESMA frase da fonte (loja também, se dada). O menor preço é calculado
// pelo código. Mesma moeda em todos os pontos. Não é oferta ativa: o bloco diz a data de cada preço.
const moedaDe = (v) => v.match(MOEDA)?.[1] ?? '';
const precoNum = (v) => Number(v.replace(/^[^\d]+/, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
function historicoPrecos(c, source, ev) {
  const raw = (Array.isArray(c.pontos) ? c.pontos : [])
    .map((p) => ({ data: str(p?.data, 30), valor: str(p?.valor, 20), loja: str(p?.loja, 40) }))
    .filter((p) => p.data && MOEDA.test(p.valor) && inSource(p.data, source) && digitsInSource(p.valor, source));
  const frase = (p) => {
    if (!ev) return true;
    const nums = p.valor.match(/\d+(?:[.,]\d+)*/g) || [];
    const s = ev.src.sentences.find((x) => { const t = ev.src.text.slice(x.start, x.end); return t.includes(norm(p.data)) && nums.every((n) => numberIn(n, t)) && (!p.loja || t.includes(norm(p.loja))); });
    return s ? ev.keep(ev.src.raw.slice(s.start, s.end).trim().slice(0, 200)) : false;
  };
  const pontos = raw
    .map((p) => (p.loja && !inSource(p.loja, source) ? { data: p.data, valor: p.valor } : p))
    .filter(frase)
    .map(({ loja, ...p }) => (loja ? { ...p, loja } : p))
    .filter(firstOf)
    .slice(0, 12);
  const moeda = moedaDe(pontos[0]?.valor ?? '');
  if (pontos.length < 2 || !pontos.every((p) => moedaDe(p.valor) === moeda) || !pontos.every((p) => Number.isFinite(precoNum(p.valor)))) return null;
  const produto = str(c.produto, 80);
  const menor = pontos.reduce((m, p) => (precoNum(p.valor) < precoNum(m.valor) ? p : m), pontos[0]);
  // #139: variação do primeiro ao último preço citado, calculada pelo código.
  const variacao = calcVariacao(precoNum(pontos[0].valor), precoNum(pontos.at(-1).valor), moeda);
  return { component: 'HistoricoPrecos', titulo: str(c.titulo, 80) || 'Histórico de preço', ...(produto && inSource(produto, source) ? { produto } : {}), pontos, menor: menor.valor, ...(variacao ? { variacao } : {}) };
}

// Guia (#87, GameWalkthrough): passos de um guia/missões/conquistas. Nome de cada passo citado na fonte; dica com as
// palavras da IA (anti-cópia) e spoiler opt-in. Progresso salvo só no navegador. Versão/plataforma só se citadas.
function guia(c, source, ev) {
  const passos = (Array.isArray(c.passos) ? c.passos : [])
    .map((p) => ({ nome: str(p?.nome, 80), dica: str(p?.dica, 200), spoiler: p?.spoiler === true }))
    .filter((p) => p.nome && inSource(p.nome, source))
    .map((p) => { if (ev) ev.keep(together(ev.src, p.nome, p.nome)); return p.dica ? p : { nome: p.nome, spoiler: p.spoiler }; })
    .filter((p, i, a) => a.findIndex((x) => norm(x.nome) === norm(p.nome)) === i)
    .slice(0, 15);
  if (passos.length < 3) return null;
  const jogo = str(c.jogo, 80);
  const versao = str(c.versao, 30);
  const plataforma = str(c.plataforma, 30);
  return { component: 'Guia', titulo: str(c.titulo, 80) || 'Guia passo a passo', ...(jogo && inSource(jogo, source) ? { jogo } : {}), ...(versao && inSource(versao, source) ? { versao } : {}), ...(plataforma && inSource(plataforma, source) ? { plataforma } : {}), passos };
}

// Patches (#87, ReleaseHistory): atualizações e DLCs. Versão citada; data ligada à versão na fonte; mudanças com
// as palavras da IA, só se a frase da versão fala daquilo (2+ palavras em comum).
function patches(c, source, ev) {
  const raw = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ versao: str(i?.versao, 40), data: str(i?.data, 30), mudancas: list(i?.mudancas, 5, 120) }))
    .filter((i) => i.versao && inSource(i.versao, source));
  const names = raw.map((i) => i.versao);
  const itens = raw
    .map((i) => {
      const dataOk = i.data && inSource(i.data, source) && (!ev || ev.keep(/\d/.test(i.data) ? supports(ev.src, i.versao, i.data, names) : together(ev.src, i.versao, i.data)));
      const mudancas = !ev ? i.mudancas : i.mudancas.filter((m) => {
        const keys = rumorKeys(m);
        const s = ev.src.sentences.find((x) => { const t = ev.src.text.slice(x.start, x.end); const ws = words(t); return t.includes(norm(i.versao)) && keys.filter((k) => ws.some((w) => w.startsWith(k))).length >= Math.min(2, keys.length); });
        return s ? ev.keep(ev.src.raw.slice(s.start, s.end).trim().slice(0, 200)) : false;
      });
      return { versao: i.versao, ...(dataOk ? { data: i.data } : {}), ...(mudancas.length ? { mudancas } : {}) };
    })
    .filter((i) => i.data || i.mudancas)
    .filter((i, k, a) => a.findIndex((x) => norm(x.versao) === norm(i.versao)) === k)
    .slice(0, 8);
  return itens.length ? { component: 'Patches', titulo: str(c.titulo, 80) || 'Atualizações e DLCs', itens } : null;
}

// TierList (#90, InteractiveRanking): o leitor monta a própria tier list com itens citados na notícia.
// Nada é gravado no servidor (sem moderação/abuso a tratar); compartilhar = link com a escolha no #hash.
function tierList(c, source) {
  const itens = list(c.itens, 12, 60).filter((n) => inSource(n, source));
  return itens.length >= 3 ? { component: 'TierList', titulo: str(c.titulo, 80) || 'Monte sua tier list', itens } : null;
}

// Objetos (#83, ObjectExplorer): armaduras, naves, armas, equipamentos e lugares de um universo. Nome citado;
// tipo da lista; dono e onde aparece só se estão na mesma frase do nome; descrição com as palavras da IA.
const OBJ_TIPOS = new Set(['armadura', 'nave', 'arma', 'veiculo', 'equipamento', 'artefato', 'lugar', 'traje', 'colecionavel', 'figura', 'carta', 'skin']);
function objetos(c, source, ev) {
  const raw = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ nome: str(i?.nome, 60), tipo: norm(str(i?.tipo, 20)), descricao: str(i?.descricao, 160), dono: str(i?.dono, 60), aparece: str(i?.aparece, 80) }))
    .filter((i) => i.nome && i.descricao && inSource(i.nome, source));
  const near = (nome, v) => v && (!ev ? inSource(v, source) : ev.keep(together(ev.src, nome, v)));
  const itens = raw
    .map((i) => {
      if (ev) ev.keep(together(ev.src, i.nome, i.nome));
      return { nome: i.nome, ...(OBJ_TIPOS.has(i.tipo) ? { tipo: i.tipo } : {}), descricao: i.descricao, ...(near(i.nome, i.dono) ? { dono: i.dono } : {}), ...(near(i.nome, i.aparece) ? { aparece: i.aparece } : {}) };
    })
    .filter((i, k, a) => a.findIndex((x) => norm(x.nome) === norm(i.nome)) === k)
    .slice(0, c.colecao === true ? 12 : 8);
  const universo = str(c.universo, 60);
  // #205: coleção (CollectibleTracker) só com 3+ itens; o progresso do leitor fica no navegador.
  const colecao = c.colecao === true && itens.length >= 3;
  return itens.length >= 2 ? { component: 'Objetos', titulo: str(c.titulo, 80) || (colecao ? 'Monte sua coleção' : 'Explore o universo'), ...(universo && inSource(universo, source) ? { universo } : {}), ...(colecao ? { colecao: true } : {}), itens } : null;
}

// Checklist (#205): itens a fazer, levar, instalar ou conferir, citados na fonte; detalhe com as palavras da IA
// (anti-cópia). Progresso e reset só no navegador. Contexto (jogo, evento) só se citado.
function checklist(c, source, ev) {
  const itens = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ nome: str(typeof i === 'string' ? i : i?.nome, 80), detalhe: str(i?.detalhe, 160) }))
    .filter((i) => i.nome && inSource(i.nome, source))
    .map((i) => { if (ev) ev.keep(together(ev.src, i.nome, i.nome)); return i.detalhe ? i : { nome: i.nome }; })
    .filter((i, k, a) => a.findIndex((x) => norm(x.nome) === norm(i.nome)) === k)
    .slice(0, 12);
  if (itens.length < 3) return null;
  const contexto = str(c.contexto, 80);
  return { component: 'Checklist', titulo: str(c.titulo, 80) || 'Checklist', ...(contexto && inSource(contexto, source) ? { contexto } : {}), itens };
}

// Decisao (#205, DecisionTree): perguntas ao leitor levam a um resultado citado na fonte. Sem ciclo por construção:
// opção só aponta para pergunta POSTERIOR (id) ou para um resultado (índice). Opção inválida cai; pergunta com menos de
// 2 opções cai (e quem apontava para ela também); só ficam perguntas alcançáveis a partir da 1ª e resultados usados.
const DEC_ID = /^[a-z][a-z0-9_]{0,15}$/;
function decisao(c, source, ev) {
  const resultados = (Array.isArray(c.resultados) ? c.resultados : []).slice(0, 6)
    .map((r) => ({ nome: str(r?.nome, 80), motivo: str(r?.motivo, 160) }))
    .map((r) => (r.nome && r.motivo && inSource(r.nome, source) && (!ev || ev.keep(together(ev.src, r.nome, r.nome))) ? r : null));
  let perguntas = (Array.isArray(c.perguntas) ? c.perguntas : []).slice(0, 4)
    .map((p) => ({ id: str(p?.id, 16), texto: str(p?.texto, 120), opcoes: Array.isArray(p?.opcoes) ? p.opcoes.slice(0, 4) : [] }))
    .filter((p, i, a) => DEC_ID.test(p.id) && p.texto && a.findIndex((x) => x.id === p.id) === i);
  // De trás para frente: cada pergunta só aponta para perguntas já validadas que vêm depois dela.
  const ok = new Map();
  for (let i = perguntas.length - 1; i >= 0; i--) {
    const p = perguntas[i];
    const opcoes = p.opcoes
      .map((o) => ({ rotulo: str(o?.rotulo, 60), proxima: typeof o?.proxima === 'string' ? o.proxima : undefined, resultado: Number.isInteger(o?.resultado) ? o.resultado : undefined }))
      .filter((o) => o.rotulo && ((o.proxima !== undefined && o.resultado === undefined && ok.has(o.proxima))
        || (o.resultado !== undefined && o.proxima === undefined && resultados[o.resultado])))
      .filter((o, k, a) => a.findIndex((x) => norm(x.rotulo) === norm(o.rotulo)) === k)
      .slice(0, 3);
    if (opcoes.length >= 2) ok.set(p.id, { id: p.id, texto: p.texto, opcoes });
  }
  const raiz = perguntas[0] && ok.get(perguntas[0].id);
  if (!raiz) return null;
  // Alcançáveis a partir da raiz, na ordem original.
  const vistos = new Set([raiz.id]);
  const fila = [raiz];
  while (fila.length) for (const o of fila.shift().opcoes) if (o.proxima && !vistos.has(o.proxima)) { vistos.add(o.proxima); fila.push(ok.get(o.proxima)); }
  perguntas = perguntas.filter((p) => vistos.has(p.id)).map((p) => ok.get(p.id));
  // Resultados usados, reindexados.
  const usados = [...new Set(perguntas.flatMap((p) => p.opcoes.map((o) => o.resultado)).filter((r) => r !== undefined))].sort((a, b) => a - b);
  if (usados.length < 2) return null;
  const idx = new Map(usados.map((r, k) => [r, k]));
  const limpa = (o) => (o.proxima !== undefined ? { rotulo: o.rotulo, proxima: o.proxima } : { rotulo: o.rotulo, resultado: idx.get(o.resultado) });
  return {
    component: 'Decisao',
    titulo: str(c.titulo, 80) || 'Qual escolher?',
    perguntas: perguntas.map((p) => ({ ...p, opcoes: p.opcoes.map(limpa) })),
    resultados: usados.map((r) => resultados[r]),
  };
}

// Cenas (#84, TrailerBreakdown / análise de cenas): momentos de trailer ou episódio com minutagem citada.
// A minutagem tem que estar na fonte, e a frase dela tem que sustentar a descrição (2+ palavras em comum).
// Tipo distingue o que a fonte confirma (detalhe) de leitura/teoria (easter egg, referência), sempre rotulado.
const CENA_TIPOS = new Set(['detalhe', 'easter-egg', 'referencia', 'teoria']);
const TEMPO = /^\d{1,2}:\d{2}(:\d{2})?$/;
function cenas(c, source, ev) {
  const raw = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ tempo: str(i?.tempo, 8), descricao: str(i?.descricao, 160), tipo: norm(str(i?.tipo, 16)) }))
    .filter((i) => TEMPO.test(i.tempo) && i.descricao && inSource(i.tempo, source));
  const itens = raw
    .filter((i) => {
      if (!ev) return true;
      const keys = rumorKeys(i.descricao);
      const s = ev.src.sentences.find((x) => { const t = ev.src.text.slice(x.start, x.end); const ws = words(t); return t.includes(i.tempo) && keys.filter((k) => ws.some((w) => w.startsWith(k))).length >= Math.min(2, keys.length); });
      return s ? ev.keep(ev.src.raw.slice(s.start, s.end).trim().slice(0, 200)) : false;
    })
    .map((i) => ({ tempo: i.tempo, descricao: i.descricao, tipo: CENA_TIPOS.has(i.tipo) ? i.tipo : 'detalhe' }))
    .filter((i, k, a) => a.findIndex((x) => x.tempo === i.tempo) === k)
    .slice(0, 10);
  const obra = str(c.obra, 80);
  // #202: videoId só do código (Trailer da mesma superfície): a minutagem vira capítulo do player.
  const videoId = !source && VIDEO_ID.test(String(c.videoId ?? '')) ? c.videoId : '';
  return itens.length >= 2 ? { component: 'Cenas', titulo: str(c.titulo, 80) || 'Cena a cena', ...(obra && inSource(obra, source) ? { obra } : {}), ...(videoId ? { videoId } : {}), itens } : null;
}

// Variacao (#137, PercentageDelta/BeforeAfterMetric): mesma métrica em dois momentos ou duas versões.
// Os dois valores vêm da fonte (na mesma frase da métrica, ou cada um ligado ao seu rótulo); a diferença e o
// percentual são calculados pelo código (quant.mjs). Percentual vira pontos percentuais; base zero não tem percentual.
const toNum = (v) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')));
// Os dois valores da mesma métrica: na mesma frase dela, ou cada um ligado ao seu rótulo.
function variacaoProva(ev, i, rotulos) {
  return sameSentenceNumbers(ev.src, [String(i.antes), String(i.depois)], i.metrica)
    || (supports(ev.src, rotulos[0], String(i.antes), rotulos) && supports(ev.src, rotulos[1], String(i.depois), rotulos));
}
// Unidade conferida na fonte: % na fonte vira pontos percentuais (mesmo sem a IA dizer); % declarado sem % na fonte
// derruba a métrica (undefined); outra unidade que a fonte não usa junto dos números é removida ('').
function variacaoUnidade(ev, i, unidade) {
  const pct = [i.antes, i.depois].every((n) => numberWithUnit(ev.src, `${n}%`));
  if (pct) return '%';
  if (tipoUnidade(unidade) === 'percentual') return undefined;
  return unidade && [i.antes, i.depois].every((n) => numberWithUnit(ev.src, `${n} ${unidade}`)) ? unidade : '';
}
function variacaoItem(raw, source, ev, rotulos, unidadeGeral) {
  const i = { metrica: str(raw?.metrica, 60), antes: toNum(raw?.antes), depois: toNum(raw?.depois) };
  if (!i.metrica || ![i.antes, i.depois].every((n) => Number.isFinite(n) && n >= 0)) return null;
  if (source && !(numInSource(i.antes, source) && numInSource(i.depois, source))) return null;
  let unidade = str(raw?.unidade, 20) || unidadeGeral;
  if (ev) {
    if (!ev.keep(variacaoProva(ev, i, rotulos))) return null;
    unidade = variacaoUnidade(ev, i, unidade);
    if (unidade === undefined) return null;
  }
  const calculo = calcVariacao(i.antes, i.depois, unidade);
  return calculo ? { ...i, ...(unidade ? { unidade } : {}), calculo } : null;
}
function variacao(c, source, ev) {
  const rotuloAntes = str(c.antes, 40);
  const rotuloDepois = str(c.depois, 40);
  if (!rotuloAntes || !rotuloDepois || norm(rotuloAntes) === norm(rotuloDepois)) return null;
  // "Antes"/"Depois" são rótulos genéricos do motor (fallback); outros rótulos têm que estar na fonte.
  const generico = norm(rotuloAntes) === 'antes' && norm(rotuloDepois) === 'depois';
  if (source && !generico && !(inSource(rotuloAntes, source) && inSource(rotuloDepois, source))) return null;
  const rotulos = [rotuloAntes, rotuloDepois];
  const itens = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => variacaoItem(i, source, ev, rotulos, str(c.unidade, 20)))
    // Métrica sem variação não acrescenta nada ao bloco.
    .filter((i) => i && i.calculo.sentido !== 'estavel')
    .filter((i, k, a) => a.findIndex((x) => norm(x.metrica) === norm(i.metrica)) === k)
    .slice(0, 4);
  if (!itens.length) return null;
  return { component: 'Variacao', titulo: str(c.titulo, 80), antes: rotuloAntes, depois: rotuloDepois, itens, ...fonteOf(c, source) };
}

// Proporcao (#137, PercentageRing/PercentageBreakdown): 1 percentual (anel) ou distribuição com denominador comum.
// Cada percentual com "%" na fonte e ligado ao rótulo; soma acima de 100% é rejeitada, abaixo ganha "Não detalhado".
const baseOk = (base, source) => !source || norm(base).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4).every((w) => norm(source).includes(w.slice(0, 5)));
function proporcao(c, source, ev) {
  const raw = (Array.isArray(c.itens) ? c.itens : [])
    .map((i) => ({ rotulo: str(i?.rotulo, 50), valor: toNum(i?.valor) }))
    .filter((i) => i.rotulo && norm(i.rotulo) !== norm('Não detalhado') && Number.isFinite(i.valor) && i.valor > 0 && (!source || numInSource(i.valor, source)))
    .filter((i, k, a) => a.findIndex((x) => norm(x.rotulo) === norm(i.rotulo)) === k)
    .slice(0, 8);
  const names = raw.map((i) => i.rotulo);
  const proof = (i) => numberWithUnit(ev.src, `${i.valor}%`) && (raw.length === 1
    ? sameSentenceNumbers(ev.src, [String(i.valor)], i.rotulo)
    : supports(ev.src, i.rotulo, String(i.valor), names));
  const itens = raw.filter((i) => !ev || ev.keep(proof(i)));
  // Distribuição: todos os itens propostos têm que passar (sem um deles o resto não seria "o que falta").
  if (!itens.length || (raw.length > 1 && itens.length < raw.length)) return null;
  const base = str(c.base, 60);
  if (itens.length > 1 && !(base && baseOk(base, source))) return null;
  const out = proporcoes(itens);
  if (!out) return null;
  return { component: 'Proporcao', titulo: str(c.titulo, 80), ...(base && baseOk(base, source) ? { base } : {}), itens: out.itens, ...fonteOf(c, source) };
}

// Medidor (Douglas, 15/12: "medidor de avaliação"): nota de agregador (Metacritic, OpenCritic, IMDb...) num arco.
// Escala pela regra do agregador (Metacritic 0-100, IMDb 0-10, Letterboxd 0-5) ou citada na fonte; nota e nota de
// estreia na mesma frase do agregador. O PopCrash não dá nota: só mostra a que a notícia cita, de quem deu.
const ESCALA_AGREGADOR = [[/^(metacritic|metascore|opencritic|anilist|rotten tomatoes|tomatometro|steam)/, 100], [/^(imdb|myanimelist)/, 10], [/^letterboxd/, 5]];
const numOuNaN = (v) => (v === undefined || v === null || String(v).trim() === '' ? NaN : toNum(v));
const escalaDoAgregador = (fonte) => ESCALA_AGREGADOR.find(([re]) => re.test(norm(fonte)))?.[1];
// Escala: a do agregador ou a citada na fonte.
function escalaDoMedidor(fonte, c, source) {
  const fixa = escalaDoAgregador(fonte);
  if (fixa) return fixa;
  const citada = numOuNaN(c?.escala);
  return Number.isFinite(citada) && numInSource(citada, source) ? citada : undefined;
}
const notaOk = (x, escala, source) => Boolean(x.fonte) && Number.isFinite(x.nota) && x.nota >= 0 && x.nota <= escala && inSource(x.fonte, source) && numInSource(x.nota, source);
const estreiaOk = (x, escala, source, ev) => Number.isFinite(x.estreia) && x.estreia !== x.nota && x.estreia <= escala && numInSource(x.estreia, source)
  && (!ev || ev.keep(sameSentenceNumbers(ev.src, [String(x.nota), String(x.estreia)], x.fonte)));
function medidorItem(i, c, source, ev) {
  const x = { fonte: str(i?.fonte, 40), nota: numOuNaN(i?.nota), estreia: numOuNaN(i?.estreia) };
  const escala = x.fonte ? escalaDoMedidor(x.fonte, c, source) : undefined;
  if (!escala || !notaOk(x, escala, source)) return null;
  if (ev && !ev.keep(sameSentenceNumbers(ev.src, [String(x.nota)], x.fonte))) return null;
  return { fonte: x.fonte, nota: x.nota, escala, pct: Math.round((x.nota / escala) * 1000) / 10, ...(estreiaOk(x, escala, source, ev) ? { estreia: x.estreia } : {}) };
}
function medidor(c, source, ev) {
  const itens = (Array.isArray(c.itens) ? c.itens : []).slice(0, 6).map((i) => medidorItem(i, c, source, ev)).filter(Boolean)
    .filter((i, k, a) => a.findIndex((y) => norm(y.fonte) === norm(i.fonte)) === k).slice(0, 3);
  return itens.length ? { component: 'Medidor', titulo: str(c.titulo, 80), itens } : null;
}

// Barras empilhadas (Douglas, 15/12): 2 a 8 itens, cada um dividido nas mesmas 2 a 5 partes (vendas por plataforma de
// cada jogo, receita por região de cada filme). Cada valor ligado ao item na fonte; o total de cada barra é a soma
// calculada pelo código. Parte sem dado não entra: sem completar o que falta.
function barrasEmpilhadas(c, source, ev) {
  const partes = (Array.isArray(c.partes) ? c.partes : []).map((x) => str(x, 30)).filter((x) => x && inSource(x, source)).slice(0, 5);
  if (partes.length < 2 || partes.length !== (c.partes || []).length) return null;
  const raw = (Array.isArray(c.itens) ? c.itens : []).slice(0, 8)
    .map((i) => ({ rotulo: str(i?.rotulo, 40), valores: (Array.isArray(i?.valores) ? i.valores : []).map(numOuNaN) }));
  const names = raw.map((i) => i.rotulo);
  const ok = (i) => i.rotulo && inSource(i.rotulo, source) && i.valores.length === partes.length
    && i.valores.every((v) => Number.isFinite(v) && v >= 0 && numInSource(v, source) && (!ev || ev.keep(supports(ev.src, i.rotulo, String(v), names))));
  const itens = raw.filter(ok).filter((i, k, a) => a.findIndex((y) => norm(y.rotulo) === norm(i.rotulo)) === k)
    .map((i) => ({ ...i, total: Math.round(i.valores.reduce((n, v) => n + v, 0) * 100) / 100 }));
  if (itens.length < 2 || itens.length < raw.length) return null;
  return { component: 'BarrasEmpilhadas', titulo: str(c.titulo, 80), unidade: str(c.unidade, 24), partes, itens, ...fonteOf(c, source) };
}

// Simulador (#141, InteractiveCalculator): fórmula declarativa (formula.mjs: só + - * / e parênteses) sobre
// constantes citadas na fonte (preço por milhão de tokens, consumo em W) e entradas que o leitor ajusta (premissas,
// nunca fatos). Cada constante com o número na frase do rótulo e unidade conferida; a fórmula usa todas as constantes e
// pelo menos uma entrada. O resultado com os valores padrão é calculado na geração (SSR); no navegador a mesma conta.
const SIM_ID = /^[a-z][a-z0-9_]{0,23}$/;
function simConstante(k, source, ev) {
  const x = { id: str(k?.id, 24), rotulo: str(k?.rotulo, 60), valor: toNum(k?.valor), unidade: str(k?.unidade, 24) };
  if (!SIM_ID.test(x.id) || !x.rotulo || !Number.isFinite(x.valor) || (source && !numInSource(x.valor, source))) return null;
  if (ev) {
    // Palavras genéricas de preço não provam nada; o assunto do rótulo (tokens, kWh, mês) é que tem que estar na frase.
    const assunto = norm(x.rotulo).replace(/\b(preco|valor|custo|taxa|por|de|do|da)\b/g, ' ');
    if (!ev.keep(sameSentenceNumbers(ev.src, [String(x.valor)], assunto))) return null;
    if (x.unidade && !numberWithUnit(ev.src, `${x.unidade} ${x.valor}`) && !numberWithUnit(ev.src, `${x.valor} ${x.unidade}`)) x.unidade = '';
  }
  return x.unidade ? x : { id: x.id, rotulo: x.rotulo, valor: x.valor };
}
function simEntrada(e) {
  const x = { id: str(e?.id, 24), rotulo: str(e?.rotulo, 60), unidade: str(e?.unidade, 24), padrao: toNum(e?.padrao) };
  if (!SIM_ID.test(x.id) || !x.rotulo || !Number.isFinite(x.padrao) || x.padrao < 0) return null;
  // Campo ausente usa o padrão (toNum('') daria 0).
  const numOr = (v, def) => (v === undefined || v === null || v === '' || !Number.isFinite(toNum(v)) ? def : toNum(v));
  const min = numOr(e?.min, 0);
  const max = numOr(e?.max, Math.max(10, x.padrao * 10));
  const passo = numOr(e?.passo, 1) > 0 ? numOr(e?.passo, 1) : 1;
  if (!(min <= x.padrao && x.padrao <= max) || max - min > 1e9) return null;
  return { id: x.id, rotulo: x.rotulo, ...(x.unidade ? { unidade: x.unidade } : {}), padrao: x.padrao, min, max, passo };
}
function simulador(c, source, ev) {
  const constantes = (Array.isArray(c.constantes) ? c.constantes : []).slice(0, 4).map((k) => simConstante(k, source, ev));
  const entradas = (Array.isArray(c.entradas) ? c.entradas : []).slice(0, 3).map(simEntrada);
  if (!constantes.length || !entradas.length || [...constantes, ...entradas].some((x) => !x)) return null;
  const ids = [...constantes, ...entradas].map((x) => x.id);
  if (new Set(ids).size !== ids.length) return null;
  const formula = str(c.formula, 160);
  const ast = parseFormula(formula, ids);
  const usados = idsOf(ast);
  if (!ast || !constantes.every((k) => usados.has(k.id)) || !entradas.some((e) => usados.has(e.id))) return null;
  const env = Object.fromEntries([...constantes.map((k) => [k.id, k.valor]), ...entradas.map((e) => [e.id, e.padrao])]);
  const padrao = evalFormula(ast, env);
  if (padrao === null) return null;
  const resultado = { rotulo: str(c.resultado?.rotulo, 60) || 'Resultado', ...(str(c.resultado?.unidade, 24) ? { unidade: str(c.resultado.unidade, 24) } : {}) };
  return {
    component: 'Simulador', titulo: str(c.titulo, 80) || 'Simule', constantes, entradas, formula, resultado,
    premissas: list(c.premissas, 3, 140), ...fonteOf(c, source),
    // #203 (InteractiveCanvas): curva do resultado ao longo de uma entrada; pontos calculados no SSR e no navegador.
    ...(entradas.some((e) => e.id === c.grafico && e.max > e.min) ? { grafico: c.grafico } : {}),
  };
}

// Diagrama (#142, InteractiveDiagram): nós (etapas, partes de um sistema) e conexões entre eles. Cada nó citado na
// fonte; o detalhe é da IA (anti-cópia) e precisa de uma frase da fonte que cite o nó. Cada conexão precisa de uma frase
// com os dois nós. Os níveis (layout) são calculados pelo código; nó solto (sem conexão) cai. Sem JS: lista por etapa
// com <details> (teclado nativo). Linha do tempo com datas continua em Cronologia; passos de jogo, em Guia.
// #204: o mesmo bloco cobre hierarquia (TreeView), rede de relações tipadas (NetworkGraph) e árvore de habilidades
// (SkillTree). A forma final é do código: "hierarquia" que não é árvore (2 pais, ciclo) vira "rede"; "habilidades" com
// ciclo vira "rede". Tipo de relação (lista fechada RELACOES) só com pista na frase que liga os dois nós. Custo de
// habilidade só com o número na frase da habilidade.
const DIAG_TIPOS = new Set(['fluxo', 'arquitetura', 'hierarquia', 'rede', 'habilidades']);
function diagDetalheOk(x, ev) {
  if (!x.detalhe || !ev) return !!x.detalhe;
  const best = rumorSentence(ev, x.detalhe);
  return !!best && publicoNaFrase(x.rotulo, best.t) && ev.keep(trecho(ev, best.s));
}
function diagCustoOk(x, source, ev, nomes) {
  if (!/\d/.test(x.custo) || !digitsInSource(x.custo, source)) return false;
  return !ev || ev.keep(supports(ev.src, x.rotulo, x.custo, [x.rotulo, ...nomes]));
}
function diagNo(n, source, ev, comCusto, nomes = []) {
  const x = { id: str(n?.id, 24), rotulo: str(n?.rotulo, 50), detalhe: str(n?.detalhe, 180), custo: str(n?.custo, 24) };
  if (!SIM_ID.test(x.id) || !x.rotulo || !inSource(x.rotulo, source)) return null;
  const custoOk = comCusto && diagCustoOk(x, source, ev, nomes);
  return { id: x.id, rotulo: x.rotulo, ...(diagDetalheOk(x, ev) ? { detalhe: x.detalhe } : {}), ...(custoOk ? { custo: x.custo } : {}) };
}
function diagrama(c, source, ev) {
  const pedido = DIAG_TIPOS.has(c.tipo) ? c.tipo : 'fluxo';
  const brutos = (Array.isArray(c.nos) ? c.nos : []).slice(0, 10);
  const nomes = brutos.map((n) => str(n?.rotulo, 50)).filter(Boolean);
  const nos = brutos.map((n) => diagNo(n, source, ev, pedido === 'habilidades', nomes)).filter(Boolean)
    .filter((n, i, a) => a.findIndex((m) => m.id === n.id || norm(m.rotulo) === norm(n.rotulo)) === i);
  const byId = new Map(nos.map((n) => [n.id, n]));
  const conexoes = (Array.isArray(c.conexoes) ? c.conexoes : []).slice(0, 15)
    .map((k) => ({ de: str(k?.de, 24), para: str(k?.para, 24), rotulo: str(k?.rotulo, 40), tipo: str(k?.tipo, 12) }))
    .filter((k) => byId.has(k.de) && byId.has(k.para) && k.de !== k.para)
    .map((k) => {
      const frase = ev ? together(ev.src, byId.get(k.de).rotulo, byId.get(k.para).rotulo) : 'sem fonte';
      return frase && (!ev || ev.keep(frase)) ? { ...k, tipo: ev ? tipoRelacao(k.tipo, frase) : (RELACAO_TIPOS.includes(k.tipo) ? k.tipo : '') } : null;
    })
    .filter(Boolean)
    .filter((k, i, a) => a.findIndex((m) => m.de === k.de && m.para === k.para) === i)
    .map(({ tipo, rotulo, ...k }) => ({ ...k, ...(rotulo ? { rotulo } : {}), ...(pedido === 'rede' && tipo ? { tipo } : {}) }));
  const ligados = new Set(conexoes.flatMap((k) => [k.de, k.para]));
  const usados = nos.filter((n) => ligados.has(n.id));
  if (usados.length < 3 || conexoes.length < 2) return null;
  const ids = usados.map((n) => n.id);
  const { nivel, ciclo } = niveis(ids, conexoes);
  const tipo = pedido === 'hierarquia' && !ehArvore(ids, conexoes) ? 'rede' : pedido === 'habilidades' && ciclo ? 'rede' : pedido;
  return {
    component: 'Diagrama', titulo: str(c.titulo, 80) || 'Como funciona', tipo,
    nos: usados.map(({ custo, ...n }) => ({ ...n, ...(tipo === 'habilidades' && custo ? { custo } : {}), nivel: nivel[n.id] })), conexoes, ...(ciclo && tipo !== 'rede' ? { ciclo: true } : {}),
  };
}

// Chaveamento (#204, TournamentBracket): fases e confrontos de um torneio. Times citados e na mesma frase; vencedor
// só quando a frase diz quem venceu (vencedorNaFrase); placar orientado pelo vencedor; data na frase do confronto.
// Estado de cada confronto, eliminados e campeão são do código (regrasChave). Fase: nome da fonte ou "Fase N".
// Limites do Chaveamento e do Draft (por bloco; o orçamento da matéria continua em LIMITS).
const CHAVE = { fases: 5, porFase: 8, total: 15 };
const DRAFT = { entrada: 24, max: 20, min: 3 };
const timesOk = (x, source) => x.a && x.b && norm(x.a) !== norm(x.b) && inSource(x.a, source) && inSource(x.b, source);
// Na gravação: vencedor e placar da frase da fonte que diz quem venceu (sem outro time no meio).
function confrontoNaFonte(x, ev, outros) {
  const fs = ev.src.sentences.map((st) => ev.src.raw.slice(st.start, st.end).trim()).filter((f) => temNome(f, x.a) && temNome(f, x.b));
  const comVencedor = fs.find((fr) => vencedorNaFrase(fr, x.a, x.b, outros));
  const frase = comVencedor || fs[0];
  if (!frase || !ev.keep(frase.slice(0, 200))) return null;
  const v = comVencedor ? vencedorNaFrase(frase, x.a, x.b, outros) : '';
  return { v, placar: placarOrientado(placarNaFrase(frase, x.a, x.b, outros), v ? norm(v) === norm(x.a) : null) };
}
// Na leitura (sem fonte): fica o que foi gravado, se for coerente.
function confrontoGravado(x, p) {
  const placar = str(p?.placar, 12);
  return { v: [x.a, x.b].find((t) => norm(t) === norm(x.vencedor)) || '', placar: /^\d{1,3} × \d{1,3}$/.test(placar) ? placar : '' };
}
function partida(p, source, ev, todos) {
  const x = { a: str(p?.a, 40), b: str(p?.b, 40), data: str(p?.data, 30), vencedor: str(p?.vencedor, 40) };
  if (!timesOk(x, source)) return null;
  const outros = todos.filter((t) => norm(t) !== norm(x.a) && norm(t) !== norm(x.b));
  const r = ev ? confrontoNaFonte(x, ev, outros) : confrontoGravado(x, p);
  if (!r) return null;
  const dataOk = x.data && dateOk(x.data, source) && (!ev || ev.keep(together(ev.src, x.a, x.data)));
  return { a: x.a, b: x.b, ...(r.placar ? { placar: r.placar } : {}), ...(r.v ? { vencedor: r.v } : {}), ...(dataOk ? { data: x.data } : {}) };
}
const partidasDe = (f) => (Array.isArray(f?.partidas) ? f.partidas : []).slice(0, CHAVE.porFase);
function chaveamento(c, source, ev) {
  const fasesIn = (Array.isArray(c.fases) ? c.fases : []).slice(0, CHAVE.fases);
  const todos = fasesIn.flatMap((f) => partidasDe(f).flatMap((p) => [str(p?.a, 40), str(p?.b, 40)])).filter(Boolean);
  let total = 0;
  const fases = fasesIn.map((f, i) => {
    const nome = str(f?.nome, 30);
    const partidas = partidasDe(f).map((p) => partida(p, source, ev, todos)).filter(Boolean);
    return { nome: nome && inSource(nome, source) ? nome : (faseDaFrase(nome) || `Fase ${i + 1}`), partidas };
  }).filter((f) => f.partidas.length).filter((f) => (total += f.partidas.length) <= CHAVE.total);
  const r = regrasChave(fases);
  if (r.fases.reduce((n, f) => n + f.partidas.length, 0) < 2) return null;
  const torneio = str(c.torneio, 80);
  return {
    component: 'Chaveamento', titulo: str(c.titulo, 80) || 'Chaveamento', ...(torneio && inSource(torneio, source) ? { torneio } : {}),
    fases: r.fases.map((f) => ({ nome: f.nome, partidas: f.partidas.map((p) => ({ ...p, estado: estadoPartida(p) })) })),
    ...(r.campeao ? { campeao: r.campeao } : {}),
  };
}

// Draft (#204, DraftSimulator): ordem de escolhas e vetos de um draft (e-sports ou liga). Equipe e escolha citadas na
// mesma frase; número da escolha só com o número na frase; veto só com pista de veto/ban na frase. Ordem do código
// (número ou posição na fonte). O leitor reproduz o draft passo a passo (ilha), sem nada no servidor.
const numeroPick = (n) => (Number.isInteger(n) && n > 0 && n < 1000 ? n : null);
function pick(p, source, ev) {
  const x = { equipe: str(p?.equipe, 40), escolha: str(p?.escolha, 50), numero: numeroPick(p?.numero) };
  if (!x.equipe || !x.escolha || !inSource(x.equipe, source) || !inSource(x.escolha, source)) return null;
  const frase = ev ? together(ev.src, x.equipe, x.escolha) : null;
  if (ev && !ev.keep(frase)) return null;
  const numeroOk = x.numero !== null && (!ev || numberIn(String(x.numero), norm(frase)));
  const veto = p?.acao === 'veto' && (!ev || VETO.test(norm(frase)));
  return { ...(numeroOk ? { numero: x.numero } : {}), equipe: x.equipe, acao: veto ? 'veto' : 'escolha', escolha: x.escolha };
}
function draft(c, source, ev) {
  const picks = (Array.isArray(c.picks) ? c.picks : []).slice(0, DRAFT.entrada).map((p) => pick(p, source, ev)).filter(Boolean)
    .filter((p, i, a) => a.findIndex((y) => norm(y.escolha) === norm(p.escolha)) === i);
  const ordenados = ordemDraft(picks, source).slice(0, DRAFT.max);
  if (ordenados.length < DRAFT.min || new Set(ordenados.map((p) => norm(p.equipe))).size < 2) return null;
  const evento = str(c.evento, 80);
  return { component: 'Draft', titulo: str(c.titulo, 80) || 'Draft', ...(evento && inSource(evento, source) ? { evento } : {}), picks: ordenados };
}

// Sinopse (abas de informação): 1 a 4 frases com as palavras da IA. Na gravação, cada frase precisa de uma frase da
// fonte que cubra pelo menos 3 e metade das palavras dela, com os mesmos números; frase sem apoio cai (nada inventado).
// Entra na checagem anti-cópia (TEXTO_DO_BLOCO).
const frasesDe = (t) => t.split(/(?<=[.!?…])\s+/).map((f) => f.trim()).filter(Boolean);
// Frase com as palavras da IA sustentada por uma frase da fonte (3+ palavras, metade cobertas, mesmos números).
// `com`: nomes que também precisam estar nessa frase da fonte (ex.: o termo do glossário). Devolve a frase da fonte
// (normalizada) ou null; sem fonte (releitura), aceita. Usada por Sinopse e pelos blocos de narrativa (#206).
function apoio(ev, f, com = []) {
  if (!ev) return ' ';
  if (rumorKeys(f).length < 3) return null;
  const hit = rumorSentence(ev, f);
  if (!hit || !com.every((n) => !n || hit.t.includes(norm(n)))) return null;
  return ev.keep(ev.src.raw.slice(hit.s.start, hit.s.end).trim().slice(0, 200)) ? hit.t : null;
}
const frasesApoiadas = (ev, texto, max, n) => frasesDe(str(texto, max)).filter((f) => apoio(ev, f)).slice(0, n);
function sinopse(c, source, ev) {
  const frases = frasesApoiadas(ev, c.texto, 600, 4);
  if (!frases.length) return null;
  const obra = str(c.obra, 80);
  return { component: 'Sinopse', titulo: str(c.titulo, 60) || 'Sinopse', ...(obra && inSource(obra, source) ? { obra } : {}), texto: frases.join(' ') };
}

// OndeAssistir (abas de informação): serviço, cinema ou canal citado na fonte; região só se citada e data só na
// mesma frase do serviço. Mesmo formato do "onde" de Episodios, sem a lista de episódios.
function ondeAssistir(c, source, ev) {
  const itens = (Array.isArray(c.itens) ? c.itens : [])
    .map((o) => ({ servico: str(o?.servico, 40), regiao: str(o?.regiao, 30), data: str(o?.data, 30) }))
    .filter((o) => o.servico && inSource(o.servico, source) && (!ev || ev.keep(together(ev.src, o.servico, o.servico))))
    .map((o) => ({ servico: o.servico, ...(o.regiao && inSource(o.regiao, source) ? { regiao: o.regiao } : {}), ...(o.data && inSource(o.data, source) && (!ev || ev.keep(together(ev.src, o.servico, o.data))) ? { data: o.data } : {}) }))
    .filter((o, i, a) => a.findIndex((x) => norm(x.servico) === norm(o.servico)) === i)
    .slice(0, 6);
  if (!itens.length) return null;
  const obra = str(c.obra, 80);
  return { component: 'OndeAssistir', titulo: str(c.titulo, 60) || 'Onde assistir', ...(obra && inSource(obra, source) ? { obra } : {}), itens };
}

// Controle (#208): escolha do leitor que outro bloco lê (runtime de estado). Número: premissa com faixa; opção: 2 a 6
// rótulos curtos. Não é fato da notícia: a ligação (ligaEstado) só fica se as opções baterem com o leitor (coluna da
// Tabela, rótulos das Abas) e o número couber na entrada do Simulador. Sem leitor, o Controle some.
const numOuPadrao = (x, d) => (x === undefined || x === null || x === '' || !Number.isFinite(toNum(x)) ? d : toNum(x));
function controleNumero(base, c) {
  const [inicial, min, max, passo] = [numOuPadrao(c.inicial, NaN), numOuPadrao(c.min, 0), numOuPadrao(c.max, NaN), numOuPadrao(c.passo, 1)];
  const faixaOk = Number.isFinite(inicial) && Number.isFinite(max) && min <= inicial && inicial <= max && max - min <= 1e9 && passo > 0;
  if (!faixaOk) return null;
  const unidade = str(c.unidade, 24);
  return { ...base, tipo: 'numero', inicial, min, max, passo, ...(unidade ? { unidade } : {}) };
}
function controleOpcao(base, c) {
  const opcoes = list(c.opcoes, 6, 40);
  if (opcoes.length < 2) return null;
  return { ...base, tipo: 'opcao', inicial: opcoes.find((o) => norm(o) === norm(str(c.inicial, 40))) || '', opcoes };
}
function controle(c) {
  const base = { component: 'Controle', rotulo: str(c.rotulo, 60), var: typeof c.var === 'string' && VAR_ID.test(c.var) ? c.var : '' };
  if (!base.rotulo || !base.var) return null;
  if (c.tipo === 'numero') return controleNumero(base, c);
  return c.tipo === 'opcao' ? controleOpcao(base, c) : null;
}
// #199 mídia interativa. A figura (imagem essencial) segue o caminho do slot #148: com fonte (bloco da IA), só pedido
// conferido (entidade citada, versão citada, enquadramento da lista); sem fonte (leitura do que o código gravou), só
// imagem resolvida com host permitido, alt, crédito e licença. Sem figura válida, o bloco não existe.
function figuraDe(f, source) {
  if (!f || typeof f !== 'object') return null;
  if (source) {
    const pedido = pedidoImagem(f.pedido, source);
    if (!pedido) return null;
    const versao = str(f.pedido?.versao, 40);
    return { pedido: { ...pedido, ...(versao && inSource(versao, source) ? { versao } : {}) } };
  }
  return imagemResolvida(f);
}
// Texto da IA sustentado por uma frase da fonte (mesmo critério da Sinopse/Rumores); com `nome`, a frase tem que citá-lo.
// Devolve a frase (normalizada) que sustenta, true sem fonte, ou false.
function apoiado(ev, texto, nome = '') {
  if (!ev) return true;
  const keys = rumorKeys(texto);
  const alvo = nome ? norm(nome) : '';
  let best = null;
  for (const s of ev.src.sentences) {
    const t = ev.src.text.slice(s.start, s.end);
    if (alvo && !t.includes(alvo)) continue;
    const ws = words(t);
    const hit = keys.filter((k) => ws.some((w) => w.startsWith(k))).length;
    const nums = texto.match(/\d+(?:[.,]\d+)*/g) || [];
    if (hit >= Math.min(2, keys.length) && hit * 2 >= keys.length && nums.every((n) => numberIn(n, t)) && (!best || hit > best.hit)) best = { s, t, hit };
  }
  return best && ev.keep(ev.src.raw.slice(best.s.start, best.s.end).trim().slice(0, 200)) ? best.t : false;
}
// Coordenada normalizada (0 a 1, 4 casas). Só na leitura: na gravação (com fonte) a coordenada da IA é descartada.
const coord = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? Math.round(v * 1e4) / 1e4 : null);
const PONTO_MAX = 6;
function imagemAnotada(c, source, ev) {
  const figura = figuraDe(c.figura, source);
  if (!figura) return null;
  const pontos = (Array.isArray(c.pontos) ? c.pontos : [])
    .map((p) => ({ rotulo: str(p?.rotulo, 60), texto: str(p?.texto, 200), x: source ? null : coord(p?.x), y: source ? null : coord(p?.y) }))
    .filter((p) => p.rotulo && p.texto && inSource(p.rotulo, source) && apoiado(ev, p.texto, p.rotulo))
    .filter((p, i, a) => a.findIndex((q) => norm(q.rotulo) === norm(p.rotulo)) === i)
    .slice(0, PONTO_MAX)
    .map(({ x, y, ...p }) => (x !== null && y !== null ? { ...p, x, y } : p));
  return pontos.length >= 2 ? { component: 'ImagemAnotada', titulo: str(c.titulo, 80) || 'Detalhes da imagem', figura, pontos } : null;
}
// Imagens equivalentes (#199): proporção a até 8% da primeira camada. Sem dimensões, não dá para garantir: não passa.
const RATIO_TOL = 0.08;
const ratioOf = (f) => (f?.width > 0 && f?.height > 0 ? f.width / f.height : 0);
export const equivalentes = (figs) => {
  const r0 = ratioOf(figs[0]);
  return r0 > 0 && figs.every((f) => ratioOf(f) > 0 && Math.abs(ratioOf(f) - r0) / r0 <= RATIO_TOL)
    && new Set(figs.map((f) => f.url)).size === figs.length;
};
// Camadas da mesma coisa: rótulo citado; com fonte, todas pedem o enquadramento da primeira (equivalência no pedido).
function camadasDe(c, source, ev, max) {
  const raw = (Array.isArray(c.camadas) ? c.camadas : [])
    .map((k) => ({ rotulo: str(k?.rotulo, 40), descricao: str(k?.descricao, 160), figura: figuraDe(k?.figura, source) }))
    .filter((k) => k.rotulo && k.figura && inSource(k.rotulo, source))
    .filter((k, i, a) => a.findIndex((x) => norm(x.rotulo) === norm(k.rotulo)) === i)
    .slice(0, max);
  const enq = raw[0]?.figura.pedido?.enquadramento;
  return raw.map((k) => ({
    rotulo: k.rotulo,
    ...(k.descricao && apoiado(ev, k.descricao) ? { descricao: k.descricao } : {}),
    figura: k.figura.pedido ? { pedido: { ...k.figura.pedido, enquadramento: enq } } : k.figura,
  }));
}
function comparacaoImagens(c, source, ev) {
  const camadas = camadasDe(c, source, ev, 2);
  if (camadas.length < 2 || (!source && !equivalentes(camadas.map((k) => k.figura)))) return null;
  const legenda = str(c.legenda, 200);
  return { component: 'ComparacaoImagens', titulo: str(c.titulo, 80) || 'Antes e depois', camadas: camadas.map(({ descricao, ...k }) => k), ...(legenda && apoiado(ev, legenda) ? { legenda } : {}) };
}
function camadas(c, source, ev) {
  const lista = camadasDe(c, source, ev, 4);
  if (lista.length < 2 || (!source && !equivalentes(lista.map((k) => k.figura)))) return null;
  return { component: 'Camadas', titulo: str(c.titulo, 80) || 'Compare as versões', camadas: lista };
}
// Storyboard: legenda com as palavras da IA sustentada pela fonte; minutagem só se está na frase que a sustenta.
// videoId só do código (Trailer da mesma superfície), nunca da IA.
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
function storyboard(c, source, ev) {
  const quadros = (Array.isArray(c.quadros) ? c.quadros : [])
    .map((q) => ({ legenda: str(q?.legenda, 160), tempo: str(q?.tempo, 8), figura: figuraDe(q?.figura, source) }))
    .map((q) => ({ ...q, frase: q.legenda ? apoiado(ev, q.legenda) : false }))
    .filter((q) => q.frase)
    .filter((q, i, a) => a.findIndex((x) => norm(x.legenda) === norm(q.legenda)) === i)
    .slice(0, 8)
    .map((q) => ({
      legenda: q.legenda,
      ...(TEMPO.test(q.tempo) && inSource(q.tempo, source) && (q.frase === true || q.frase.includes(q.tempo)) ? { tempo: q.tempo } : {}),
      ...(q.figura ? { figura: q.figura } : {}),
    }));
  if (quadros.length < 3) return null;
  const obra = str(c.obra, 80);
  const videoId = !source && VIDEO_ID.test(String(c.videoId ?? '')) && quadros.some((q) => q.tempo) ? c.videoId : '';
  return { component: 'Storyboard', titulo: str(c.titulo, 80) || 'Quadro a quadro', ...(obra && inSource(obra, source) ? { obra } : {}), ...(videoId ? { videoId } : {}), quadros };
}

// ---- #206: narrativa editorial e cobertura ao vivo ----

// AoVivo (LiveBlog): entradas com as palavras da IA, cada uma sustentada por uma frase da fonte; hora ("14h32") só se
// estiver nessa mesma frase. Na geração exige sinal de cobertura ao vivo na fonte; status vem dela (encerrada ou não).
// Carimbos ISO (em, inicio, atualizado) só o código põe (carimbarAoVivo); a IA não manda hora de captura.
const HORA = /^([01]?\d|2[0-3])(?:h|:)([0-5]\d)?(?:min)?$/;
const AO_VIVO = /\b(ao vivo|tempo real|minuto a minuto|acompanhe|cobertura)\b/;
const ENCERRADO = /\b(encerrad[oa]|fim da (cobertura|transmissao)|terminou|chegou ao fim|acabou)\b/;
const ISO_DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;
const isoDt = (v) => (typeof v === 'string' && ISO_DT.test(v) && !Number.isNaN(Date.parse(v)) ? v : '');
export const AO_VIVO_MAX = 20;
function entradasAoVivo(raw, source, ev) {
  return (Array.isArray(raw) ? raw : [])
    .map((e) => ({ hora: str(e?.hora, 8).toLowerCase(), texto: str(e?.texto, 280), em: source ? '' : isoDt(e?.em) }))
    .map((e) => ({ ...e, apoio: e.texto ? apoio(ev, e.texto) : null }))
    .filter((e) => e.apoio)
    .map(({ apoio: t, ...e }) => ({ texto: e.texto, ...(HORA.test(e.hora) && (!ev || t.includes(e.hora)) ? { hora: e.hora } : {}), ...(e.em ? { em: e.em } : {}) }))
    .filter((e, i, a) => a.findIndex((x) => norm(x.texto) === norm(e.texto)) === i)
    .slice(0, AO_VIVO_MAX);
}
// Entradas novas de uma cobertura já publicada (worker): mesma checagem, sem mínimo de 2.
export function entradasValidas(raw, source) {
  const ev = proofCtx(source);
  if (!ev || !AO_VIVO.test(ev.src.text)) return { entradas: [], encerrado: false };
  return { entradas: entradasAoVivo(semFonte({ entradas: raw }).entradas, source, ev), encerrado: ENCERRADO.test(ev.src.text) };
}
function aoVivo(c, source, ev) {
  if (ev && !AO_VIVO.test(ev.src.text)) return null;
  const entradas = entradasAoVivo(c.entradas, source, ev);
  if (entradas.length < 2) return null;
  const evento = str(c.evento, 80);
  const status = ev ? (ENCERRADO.test(ev.src.text) ? 'encerrado' : 'ao-vivo') : (c.status === 'encerrado' ? 'encerrado' : 'ao-vivo');
  const carimbos = source ? {} : { ...(isoDt(c.inicio) ? { inicio: c.inicio } : {}), ...(isoDt(c.atualizado) ? { atualizado: c.atualizado } : {}) };
  return { component: 'AoVivo', titulo: str(c.titulo, 60) || 'Ao vivo', ...(evento && inSource(evento, source) ? { evento } : {}), status, ...carimbos, entradas };
}

// Spoiler (SpoilerReveal): frases da IA sustentadas pela fonte; o aviso é do código (SPOILER_AVISO), nunca da IA.
export const SPOILER_AVISO = { final: 'Revela o final', trama: 'Revela detalhes da trama', episodio: 'Revela o que acontece no episódio', personagem: 'Revela o destino de personagens' };
function spoilerBloco(c, source, ev) {
  const frases = frasesApoiadas(ev, c.texto, 600, 4);
  if (!frases.length) return null;
  const obra = str(c.obra, 80);
  const tipo = Object.hasOwn(SPOILER_AVISO, c.tipo) ? c.tipo : 'trama';
  return { component: 'Spoiler', ...(obra && inSource(obra, source) ? { obra } : {}), tipo, texto: frases.join(' ') };
}

// Perspectivas (StoryExplorer): 2 a 4 ângulos de uma lista fechada (rótulo do código), texto sustentado pela fonte.
export const ANGULOS = { contexto: 'Contexto', bastidores: 'Bastidores', repercussao: 'Repercussão', 'proximos-passos': 'Próximos passos', historico: 'Histórico' };
function perspectivas(c, source, ev) {
  const angulos = (Array.isArray(c.angulos) ? c.angulos : [])
    .filter((a) => Object.hasOwn(ANGULOS, a?.angulo))
    .map((a) => ({ angulo: a.angulo, texto: frasesApoiadas(ev, a.texto, 420, 3).join(' ') }))
    .filter((a) => a.texto)
    .filter((a, i, all) => all.findIndex((x) => x.angulo === a.angulo || norm(x.texto) === norm(a.texto)) === i)
    .slice(0, 4);
  return angulos.length >= 2 ? { component: 'Perspectivas', titulo: str(c.titulo, 60) || 'Entenda por ângulos', angulos } : null;
}

// Glossario (InteractiveGlossary): termo citado na fonte; definição com as palavras da IA, numa frase da fonte que
// também cite o termo (a notícia explica o termo). Sem explicação na fonte, o termo cai: nada de definição inventada.
function glossario(c, source, ev) {
  const termos = (Array.isArray(c.termos) ? c.termos : [])
    .map((t) => ({ termo: str(t?.termo, 40), definicao: str(t?.definicao, 220) }))
    .filter((t) => t.termo && t.definicao && inSource(t.termo, source) && norm(t.definicao) !== norm(t.termo) && apoio(ev, t.definicao, [t.termo]))
    .filter((t, i, a) => a.findIndex((x) => norm(x.termo) === norm(t.termo)) === i)
    .slice(0, 8);
  return termos.length >= 2 ? { component: 'Glossario', titulo: str(c.titulo, 60) || 'Glossário', termos } : null;
}

// ---------- #203: conteúdo técnico e simulações (contrato: docs/a2ui-composicao.md seção 15) ----------
// Código e terminal são texto citado na fonte, exibido como texto (React escapa): nada é executado. Cada linha precisa
// estar na fonte (espaços normalizados, como o texto da página chega). Contas (diff, PPI, memória livre, fórmula) são do
// código e refeitas na leitura: o que vem gravado não é confiável.
const plano = (t) => norm(String(t ?? '')).replace(/\s+/g, ' ').trim();
const textoCodigo = (t, max) => (typeof t === 'string' ? t.replace(/\r/g, '').replace(/\t/g, '  ').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, max) : '');
const linhasNaFonte = (linhas, source) => !source || linhas.every((l) => !plano(l) || plano(source).includes(plano(l)));
const LINGUAGEM = /^[a-z0-9+#.-]{1,20}$/;
function codigoArquivo(a, source) {
  const linhas = textoCodigo(a?.codigo, 4000).split('\n').map((l) => l.replace(/\s+$/, ''));
  while (linhas.length && !linhas[0].trim()) linhas.shift();
  while (linhas.length && !linhas[linhas.length - 1].trim()) linhas.pop();
  if (!linhas.length || linhas.length > MAX_LINHAS_CODIGO || plano(linhas.join(' ')).length < 10 || !linhasNaFonte(linhas, source)) return null;
  const nome = str(a?.nome, 40);
  const linguagem = String(a?.linguagem ?? '').toLowerCase().trim();
  return { ...(nome ? { nome } : {}), ...(LINGUAGEM.test(linguagem) ? { linguagem } : {}), codigo: linhas.join('\n') };
}
const MODOS_CODIGO = new Set(['bloco', 'abas', 'diff', 'passos']);
function codigoPassos(c, arq) {
  const linhas = arq.codigo.split('\n');
  return (Array.isArray(c.passos) ? c.passos : [])
    .map((p) => ({ linha: Math.trunc(toNum(p?.linha)), texto: str(p?.texto, 160) }))
    .filter((p) => p.texto && p.linha >= 1 && p.linha <= linhas.length && linhas[p.linha - 1].trim())
    .filter((p, i, a) => a.findIndex((x) => x.linha === p.linha) === i)
    .sort((a, b) => a.linha - b.linha)
    .slice(0, 12);
}
function codigo(c, source) {
  const arquivos = (Array.isArray(c.arquivos) ? c.arquivos : []).slice(0, 4).map((a) => codigoArquivo(a, source)).filter(Boolean)
    .filter((a, i, l) => l.findIndex((x) => x.codigo === a.codigo) === i);
  if (!arquivos.length) return null;
  const titulo = str(c.titulo, 80) || 'O código';
  const pedido = MODOS_CODIGO.has(c.modo) ? c.modo : arquivos.length > 1 ? 'abas' : 'bloco';
  const rotulo = (a, i) => a.nome || a.linguagem || `Trecho ${i + 1}`;
  if (pedido === 'diff' && arquivos.length === 2) {
    const diff = diffLinhas(arquivos[0].codigo.split('\n'), arquivos[1].codigo.split('\n'));
    if (diff.some((d) => d.tipo !== 'igual')) return { component: 'Codigo', titulo, modo: 'diff', arquivos, diff };
  }
  if (pedido === 'abas' && arquivos.length >= 2) {
    const rotulos = arquivos.map(rotulo);
    if (new Set(rotulos.map(norm)).size === rotulos.length) return { component: 'Codigo', titulo, modo: 'abas', arquivos };
  }
  if (pedido === 'passos') {
    const passos = codigoPassos(c, arquivos[0]);
    if (passos.length >= 2) return { component: 'Codigo', titulo, modo: 'passos', arquivos: arquivos.slice(0, 1), passos };
  }
  return { component: 'Codigo', titulo, modo: 'bloco', arquivos: arquivos.slice(0, 1) };
}

// Terminal (TerminalSimulator): comandos e saídas citados, exibidos em sequência; o "$" é do site. Nada roda.
function terminal(c, source) {
  const comandos = (Array.isArray(c.comandos) ? c.comandos : []).slice(0, 12)
    .map((l) => ({ tipo: l?.tipo === 'saida' ? 'saida' : 'comando', texto: textoCodigo(l?.texto, 200).replace(/\n+/g, ' ').trim() }))
    .map((l) => (l.tipo === 'comando' ? { ...l, texto: l.texto.replace(/^[$#>]\s+/, '') } : l))
    .filter((l) => l.texto && linhasNaFonte([l.texto], source));
  if (comandos.length < 2 || !comandos.some((l) => l.tipo === 'comando')) return null;
  return { component: 'Terminal', titulo: str(c.titulo, 80) || 'No terminal', comandos };
}

// Formula (MathRenderer): conta da notícia com todos os valores citados (cada um na frase do rótulo, como as constantes
// do Simulador). Resultado calculado aqui; "confere" = o resultado (arredondado) também aparece na fonte.
const LITERAIS_OK = new Set([1, 2, 8, 10, 12, 24, 60, 100, 1000, 1024, 3600, 1e6, 1e9]);
const literais = (ast, out = []) => { if (!ast) return out; if ('n' in ast) out.push(ast.n); literais(ast.a, out); literais(ast.b, out); return out; };
const resultadoNaFonte = (v, source) => [0, 1, 2].some((d) => { const r = Number(v.toFixed(d)); return Number.isFinite(r) && numInSource(r, source); });
function formula(c, source, ev) {
  const variaveis = (Array.isArray(c.variaveis) ? c.variaveis : []).slice(0, 6).map((k) => simConstante(k, source, ev));
  if (variaveis.length < 2 || variaveis.some((x) => !x)) return null;
  const ids = variaveis.map((x) => x.id);
  if (new Set(ids).size !== ids.length) return null;
  const expressao = str(c.expressao, 160);
  const ast = parseFormula(expressao, ids);
  if (!ast || !variaveis.every((k) => idsOf(ast).has(k.id))) return null;
  // Número solto na conta: só conversão de unidade comum ou valor que está na fonte (a IA não põe fator escondido).
  if (!literais(ast).every((n) => LITERAIS_OK.has(n) || (source && numInSource(n, source)))) return null;
  const valor = evalFormula(ast, Object.fromEntries(variaveis.map((k) => [k.id, k.valor])));
  if (valor === null) return null;
  const unidade = str(c.resultado?.unidade, 24);
  const confere = source ? resultadoNaFonte(valor, source) : c.resultado?.confere === true;
  return {
    component: 'Formula', titulo: str(c.titulo, 80) || 'De onde vem o número', expressao, variaveis,
    resultado: { rotulo: str(c.resultado?.rotulo, 60) || 'Resultado', ...(unidade ? { unidade } : {}), valor: Math.round(valor * 1e4) / 1e4, calculado: true, ...(confere ? { confere: true } : {}) },
  };
}

// Telas (PixelDensitySimulator + DevicePreview): diagonal e resolução citadas na mesma frase; o resto é calculado.
function telaItem(i, source, ev) {
  const x = { nome: str(i?.nome, 60), polegadas: toNum(i?.polegadas), largura: Math.trunc(toNum(i?.largura)), altura: Math.trunc(toNum(i?.altura)) };
  const dimOk = (n) => Number.isFinite(n) && n >= 100 && n <= 16000;
  if (!x.nome || !inSource(x.nome, source) || !(x.polegadas >= 1 && x.polegadas <= 120) || !dimOk(x.largura) || !dimOk(x.altura)) return null;
  if (source && ![x.polegadas, x.largura, x.altura].every((n) => numInSource(n, source))) return null;
  if (ev && !ev.keep(sameSentenceNumbers(ev.src, [String(x.polegadas), String(x.largura), String(x.altura)]))) return null;
  return { ...x, ...medidasTela(x) };
}
function telas(c, source, ev) {
  const itens = (Array.isArray(c.itens) ? c.itens : []).slice(0, 4).map((i) => telaItem(i, source, ev)).filter(Boolean)
    .filter((i, k, a) => a.findIndex((x) => norm(x.nome) === norm(i.nome)) === k);
  return itens.length ? { component: 'Telas', titulo: str(c.titulo, 80) || 'A tela em números', itens } : null;
}

// Gamut (ColorGamutExplorer): cobertura (%) citada na mesma frase do espaço de cor; triângulos com primárias oficiais.
const ESPACO_RE = { sRGB: /s ?rgb/, 'DCI-P3': /p3/, 'Adobe RGB': /adobe ?rgb/, 'Rec. 2020': /(rec|bt)\.? ?2020/ };
function gamut(c, source, ev) {
  const itens = (Array.isArray(c.itens) ? c.itens : []).slice(0, 6)
    .map((i) => ({ produto: str(i?.produto, 60), espaco: espacoDe(i?.espaco), cobertura: toNum(i?.cobertura) }))
    .filter((i) => i.espaco && i.cobertura > 0 && i.cobertura <= 300 && (!source || numInSource(i.cobertura, source)))
    .filter((i) => {
      if (!ev) return true;
      const frase = sameSentenceNumbers(ev.src, [String(i.cobertura)]);
      return !!frase && ESPACO_RE[i.espaco].test(norm(frase)) && ev.keep(frase);
    })
    .map((i) => ({ ...(i.produto && inSource(i.produto, source) ? { produto: i.produto } : {}), espaco: i.espaco, cobertura: i.cobertura }))
    .filter((i, k, a) => a.findIndex((x) => x.espaco === i.espaco && x.produto === i.produto) === k);
  return itens.length ? { component: 'Gamut', titulo: str(c.titulo, 80) || 'Cores que a tela alcança', itens } : null;
}

// Memoria (MemoryVisualizer): total e partes citados (cada valor na frase do rótulo), mesma unidade; o livre é calculado.
function memValor(p, source, ev) {
  const x = { rotulo: str(p?.rotulo, 50), valor: toNum(p?.valor) };
  if (!x.rotulo || !(Number.isFinite(x.valor) && x.valor > 0) || (source && !numInSource(x.valor, source))) return null;
  if (ev && !ev.keep(sameSentenceNumbers(ev.src, [String(x.valor)], x.rotulo))) return null;
  return x;
}
function memoria(c, source, ev) {
  const total = memValor(c.total, source, ev);
  const partes = (Array.isArray(c.partes) ? c.partes : []).slice(0, 6).map((p) => memValor(p, source, ev)).filter(Boolean)
    .filter((p, i, a) => a.findIndex((x) => norm(x.rotulo) === norm(p.rotulo)) === i);
  const uso = total && partes.length ? usoMemoria(total.valor, partes) : null;
  if (!uso) return null;
  return { component: 'Memoria', titulo: str(c.titulo, 80) || 'Para onde vai a memória', unidade: str(c.unidade, 12) || 'GB', total, partes: uso.partes, livre: uso.livre, livrePct: uso.livrePct };
}

// Tokens (TokenVisualizer): exemplo copiado da fonte. Divisão "real" só quando a notícia mostra os tokens e cita a
// quantidade; senão a divisão é do código e o site diz que é ilustrativa (nunca contagem do modelo).
// Na leitura, "real" só vale com a evidência gravada (trecho da fonte que cita a quantidade de tokens).
const evidenciaDeTokens = (c, n) => (c?.['@metadata']?.evidencias ?? c?.evidencias ?? []).some((e) => typeof e === 'string' && /token/i.test(e) && new RegExp(`(?<![\\d.,])${n}(?![\\d])`).test(e));
const semEspaco = (t) => plano(t).replace(/\s+/g, '');
const tokensPropostos = (c) => (Array.isArray(c.tokens) ? c.tokens.filter((t) => typeof t === 'string' && t.length <= 30).slice(0, 80) : []);
// A notícia cita a quantidade de tokens (na gravação, frase da fonte; na leitura, evidência gravada).
function tokensCitados(c, n, source, ev) {
  if (ev) return !!ev.keep(sameSentenceNumbers(ev.src, [String(n)], 'tokens'));
  return !source && c.real === true && evidenciaDeTokens(c, n);
}
function divisaoReal(c, texto, source, ev) {
  const propostos = tokensPropostos(c);
  if (propostos.length < 2 || semEspaco(propostos.join('')) !== semEspaco(texto)) return null;
  return tokensCitados(c, propostos.length, source, ev) ? propostos : null;
}
function janelaTokens(c, source, ev) {
  const janela = toNum(c.janela);
  if (!Number.isFinite(janela) || janela < 1000 || (source && !numInSource(janela, source))) return null;
  return !ev || ev.keep(sameSentenceNumbers(ev.src, [String(janela)], 'tokens')) ? janela : null;
}
function tokensBloco(c, source, ev) {
  const texto = str(c.texto, 300);
  if (!texto || plano(texto).length < 8 || !inSource(texto, source)) return null;
  const real = divisaoReal(c, texto, source, ev);
  const janela = janelaTokens(c, source, ev);
  const modelo = str(c.modelo, 60);
  return {
    component: 'Tokens', titulo: str(c.titulo, 80) || 'Como o modelo lê o texto', ...(modelo && inSource(modelo, source) ? { modelo } : {}),
    texto, tokens: real || tokensIlustrativos(texto), ...(real ? { real: true } : {}), ...(janela ? { janela } : {}),
  };
}

// Especificacoes (SpecExplorer): grupos de especificações citadas; valor no texto da fonte ou com os mesmos números.
function especificacoes(c, source) {
  const grupos = (Array.isArray(c.grupos) ? c.grupos : []).slice(0, 6).map((g) => ({
    nome: str(g?.nome, 30),
    itens: (Array.isArray(g?.itens) ? g.itens : []).slice(0, 8).map((i) => ({ rotulo: str(i?.rotulo, 40), valor: str(i?.valor, 80) }))
      .filter((i) => i.rotulo && i.valor && (inSource(i.valor, source) || (/\d/.test(i.valor) && digitsInSource(i.valor, source))))
      .filter(firstOf),
  })).filter((g) => g.nome && g.itens.length).filter((g, i, a) => a.findIndex((x) => norm(x.nome) === norm(g.nome)) === i);
  if (grupos.length < 2 || grupos.reduce((n, g) => n + g.itens.length, 0) < 3) return null;
  const produto = str(c.produto, 80);
  return { component: 'Especificacoes', titulo: str(c.titulo, 80) || 'Ficha técnica', ...(produto && inSource(produto, source) ? { produto } : {}), grupos };
}

// ---------- #198 Visualizações de dados (folhas 'chart') ----------
// Mesmas regras de Barras/Serie: cada número citado na fonte e ligado à entidade certa (supports); o rótulo do
// período/eixo/coluna na mesma frase; escalas, níveis, totais, correlação e somas calculados pelo código
// (quant.mjs, quant-charts.mjs). Ponto sem prova vira lacuna ("sem dado"); conjunto incoerente derruba o bloco.
const numero = (v) => (v === null ? null : toNum(v));
// O trecho que sustenta o número também cita o rótulo (período, eixo, coluna)?
const comRotulo = (snip, rotulo) => (snip && norm(snip).includes(norm(rotulo)) ? snip : null);
// Valor de uma entidade num rótulo: na gravação, ligado à entidade (supports) e com o rótulo na frase.
function valorDe(ev, source, entidade, rotulo, v, nomes) {
  if (!(Number.isFinite(v) && numInSource(v, source))) return false;
  if (!ev) return true;
  const snip = nomes.length > 1 ? supports(ev.src, entidade, String(v), nomes) : sameSentenceNumbers(ev.src, [String(v)], entidade);
  return !!ev.keep(rotulo ? comRotulo(snip, rotulo) : snip);
}
const unidadeDe = (c, ev, valores, max = 16) => {
  const u = str(c.unidade, max);
  return ev && u && !valores.some((v) => numberWithUnit(ev.src, `${v} ${u}`)) ? '' : u;
};

// Linhas (multilinha e área): 2 a 4 séries sobre os mesmos períodos (ou 1 série em área). Cada valor da série no
// período certo; sem prova vira lacuna. Série com menos de 2/3 dos pontos cai. Tendência de cada série pelo código.
// Marcos do assunto (scripts/linha-do-tempo.mjs): só o código monta, então só passa sem fonte (leitura/regravação).
// 1 ou 2 séries, cada uma com a sua unidade e o texto de cada ponto; 2 séries = um eixo para cada.
function linhasMarcos(c) {
  const rotulos = list(c.rotulos, 6, 30);
  if (rotulos.length < 2 || rotulos.length !== c.rotulos.length) return null;
  const series = (Array.isArray(c.series) ? c.series : []).slice(0, 2).map((s) => ({
    nome: str(s?.nome, 40), unidade: str(s?.unidade, 16),
    valores: rotulos.map((_, i) => (Number.isFinite(s?.valores?.[i]) && s.valores[i] >= 0 ? s.valores[i] : null)),
    textos: rotulos.map((_, i) => str(s?.textos?.[i], 30)),
  })).filter((s) => s.nome && s.valores.some((v) => v !== null));
  if (!series.length || !series.some((s) => s.valores.filter((v) => v !== null).length >= 2)) return null;
  return { component: 'Linhas', titulo: str(c.titulo, 80), unidade: '', forma: 'linha', marcos: true, ...(series.length === 2 ? { eixos: 'duplo' } : {}), rotulos, series };
}
function linhas(c, source, ev) {
  if (c.marcos === true) return source ? null : linhasMarcos(c);
  const rotulos = list(c.rotulos, 12, 30).filter((r) => inSource(r, source));
  const idx = (Array.isArray(c.rotulos) ? c.rotulos : []).map((r) => rotulos.indexOf(str(r, 30)));
  if (rotulos.length < 3) return null;
  const forma = c.forma === 'area' ? 'area' : 'linha';
  const raw = (Array.isArray(c.series) ? c.series : []).map((s) => ({ nome: str(s?.nome, 40), valores: Array.isArray(s?.valores) ? s.valores : [] }))
    .filter((s) => s.nome && inSource(s.nome, source)).filter((s, i, a) => a.findIndex((x) => norm(x.nome) === norm(s.nome)) === i).slice(0, 4);
  const nomes = raw.map((s) => s.nome);
  const series = raw.map((s) => {
    const valores = rotulos.map(() => null);
    s.valores.forEach((v, k) => {
      const at = idx[k];
      const n = numero(v);
      if (at >= 0 && n !== null && n >= 0 && valorDe(ev, source, s.nome, rotulos[at], n, nomes)) valores[at] = n;
    });
    return { nome: s.nome, valores };
  }).filter((s) => s.valores.filter((v) => v !== null).length * 3 >= rotulos.length * 2);
  if (series.length < (forma === 'area' ? 1 : 2) || (forma === 'area' && series.length > 2)) return null;
  const todos = series.flatMap((s) => s.valores.filter((v) => v !== null));
  const unidade = unidadeDe(c, ev, todos);
  return {
    component: 'Linhas', titulo: str(c.titulo, 80), unidade, forma, rotulos,
    series: series.map((s) => { const t = tendencia(s.valores, unidade); return { ...s, ...(t ? { tendencia: t } : {}) }; }),
    ...fonteOf(c, source),
  };
}

// Radar: 1 a 3 itens comparados nos mesmos 3 a 8 eixos (atributos, notas por critério) e na mesma escala.
// Eixo sem valor provado em algum item cai (radar com buraco engana); escala citada ou inferida (5, 10, 100).
function radar(c, source, ev) {
  const eixos = list(c.eixos, 8, 30).filter((e) => inSource(e, source));
  const idx = (Array.isArray(c.eixos) ? c.eixos : []).map((e) => eixos.indexOf(str(e, 30)));
  const raw = (Array.isArray(c.series) ? c.series : []).map((s) => ({ nome: str(s?.nome, 40), valores: Array.isArray(s?.valores) ? s.valores : [] }))
    .filter((s) => s.nome && inSource(s.nome, source)).filter((s, i, a) => a.findIndex((x) => norm(x.nome) === norm(s.nome)) === i).slice(0, 3);
  const nomes = raw.map((s) => s.nome);
  const prov = raw.map((s) => {
    const valores = eixos.map(() => null);
    s.valores.forEach((v, k) => { const n = numero(v); if (idx[k] >= 0 && n !== null && n >= 0 && valorDe(ev, source, s.nome, eixos[idx[k]], n, nomes)) valores[idx[k]] = n; });
    return { nome: s.nome, valores };
  });
  const ok = eixos.map((_, j) => prov.length > 0 && prov.every((s) => s.valores[j] !== null));
  const eixosOk = eixos.filter((_, j) => ok[j]);
  if (!prov.length || eixosOk.length < 3) return null;
  const series = prov.map((s) => ({ nome: s.nome, valores: s.valores.filter((_, j) => ok[j]) }));
  const citada = numero(c.escala);
  const esc = escalaRadar(series.flatMap((s) => s.valores), Number.isFinite(citada) && numInSource(citada, source) ? citada : undefined);
  if (!esc) return null;
  return { component: 'Radar', titulo: str(c.titulo, 80), eixos: eixosOk, series, escala: esc.max, ...(esc.inferida ? { escalaInferida: true } : {}), ...fonteOf(c, source) };
}

// MapaCalor: matriz linhas x colunas de um mesmo número (vendas por região e mês, jogadores por hora e dia).
// Célula ligada à linha e com a coluna na frase; sem prova = "sem dado". 60%+ das células com dado. Níveis pelo código.
function mapaCalor(c, source, ev) {
  const linhasR = list(c.linhas, 10, 30).filter((r) => inSource(r, source));
  const colunas = list(c.colunas, 8, 24).filter((r) => inSource(r, source));
  const li = (Array.isArray(c.linhas) ? c.linhas : []).map((r) => linhasR.indexOf(str(r, 30)));
  const co = (Array.isArray(c.colunas) ? c.colunas : []).map((r) => colunas.indexOf(str(r, 24)));
  if (linhasR.length < 2 || colunas.length < 2) return null;
  const valores = linhasR.map(() => colunas.map(() => null));
  (Array.isArray(c.valores) ? c.valores : []).forEach((row, i) => (Array.isArray(row) ? row : []).forEach((v, j) => {
    const n = numero(v);
    if (li[i] >= 0 && co[j] >= 0 && n !== null && valorDe(ev, source, linhasR[li[i]], colunas[co[j]], n, linhasR)) valores[li[i]][co[j]] = n;
  }));
  const cheias = valores.flat().filter((v) => v !== null).length;
  if (cheias < 4 || cheias * 5 < linhasR.length * colunas.length * 3) return null;
  const calor = niveisCalor(valores);
  return { component: 'MapaCalor', titulo: str(c.titulo, 80), unidade: unidadeDe(c, ev, valores.flat().filter((v) => v !== null)), linhas: linhasR, colunas, valores, calor: calor.niveis, min: calor.min, max: calor.max, ...fonteOf(c, source) };
}

// Treemap: partes (3 a 12, valores absolutos) de um mesmo total. Total só se citado numa frase com "total", "ao todo"
// ou "soma"; soma das partes maior que ele = recortes diferentes (o total cai); menor ganha "Outros" calculado.
const TOTAL = /\b(total|ao todo|no total|somad|soma|no geral|juntos|juntas)\b/;
// Frase da fonte com o número (inteiro, em qualquer grafia) e uma palavra que diz o que ele é (ex.: "total").
const numRe = (v) => new RegExp(`(?<![\\d.,])${String(v).replace(/[.,]/g, '').split('').join('[.,]?')}(?![\\d]|[.,]\\d)`);
function fraseCom(ev, v, re) {
  const n = numRe(v);
  const s = ev.src.sentences.find((x) => { const t = ev.src.text.slice(x.start, x.end); return n.test(t) && re.test(t); });
  return s ? ev.src.raw.slice(s.start, s.end).trim().slice(0, 200) : null;
}
function treemapBloco(c, source, ev) {
  const raw = (Array.isArray(c.itens) ? c.itens : []).map((i) => ({ rotulo: str(i?.rotulo, 40), valor: numero(i?.valor) }))
    .filter((i) => i.rotulo && norm(i.rotulo) !== norm(OUTROS) && Number.isFinite(i.valor) && i.valor > 0).filter(firstOf).slice(0, 12);
  const nomes = raw.map((i) => i.rotulo);
  const itens = raw.filter((i) => valorDe(ev, source, i.rotulo, '', i.valor, nomes));
  if (itens.length < 3) return null;
  const soma = itens.reduce((n, i) => n + i.valor, 0);
  let total = numero(c.total);
  const totalOk = Number.isFinite(total) && total > 0 && numInSource(total, source) && soma <= total * 1.005
    && (!ev || ev.keep(fraseCom(ev, total, TOTAL)));
  if (!totalOk) total = undefined;
  const resto = total ? Math.round((total - soma) * 100) / 100 : 0;
  const lista = resto > total * 0.005 ? [...itens, { rotulo: OUTROS, valor: resto, calculado: true }] : itens;
  return { component: 'Treemap', titulo: str(c.titulo, 80), unidade: unidadeDe(c, ev, itens.map((i) => i.valor)), ...(total ? { total } : {}), itens: lista, ...fonteOf(c, source) };
}
const OUTROS = 'Outros (não detalhado)';

// Dispersao: 4 a 20 itens com duas medidas (preço x nota, horas x vendas). Cada medida ligada ao item na fonte.
// Correlação (5+ pontos) calculada pelo código, em texto neutro e com o aviso de que correlação não é causa.
function dispersao(c, source, ev) {
  const eixo = (e) => ({ rotulo: str(e?.rotulo, 40), unidade: str(e?.unidade, 16) });
  const x = eixo(c.x);
  const y = eixo(c.y);
  if (!x.rotulo || !y.rotulo || norm(x.rotulo) === norm(y.rotulo) || !baseOk(x.rotulo, source) || !baseOk(y.rotulo, source)) return null;
  const raw = (Array.isArray(c.pontos) ? c.pontos : []).map((p) => ({ rotulo: str(p?.rotulo, 40), x: numero(p?.x), y: numero(p?.y) }))
    .filter((p) => p.rotulo && inSource(p.rotulo, source)).filter((p, i, a) => a.findIndex((q) => norm(q.rotulo) === norm(p.rotulo)) === i).slice(0, 20);
  const nomes = raw.map((p) => p.rotulo);
  const pontos = raw.filter((p) => valorDe(ev, source, p.rotulo, '', p.x, nomes) && valorDe(ev, source, p.rotulo, '', p.y, nomes));
  if (pontos.length < 4) return null;
  const unid = (e, k) => (ev && e.unidade && !pontos.some((p) => numberWithUnit(ev.src, `${p[k]} ${e.unidade}`)) ? { ...e, unidade: '' } : e);
  const r = correlacao(pontos.map((p) => p.x), pontos.map((p) => p.y));
  return { component: 'Dispersao', titulo: str(c.titulo, 80), x: unid(x, 'x'), y: unid(y, 'y'), pontos, ...(r ? { correlacao: r } : {}), ...fonteOf(c, source) };
}

// Cascata (waterfall): valor inicial, 2 a 8 passos e o final calculado. O sinal de cada passo é decidido pelo código
// pela palavra junto do número na fonte (caiu, perdeu, custos x subiu, ganhou, receita); sem palavra, o bloco cai.
// Final citado tem que bater com a conta (senão falta passo: o bloco cai).
const NEG = /(perd|caiu|cairam|queda|reduc|reduz|menos|corte|cortou|custo|custou|despes|gast|prejuiz|negativ|diminu|recu|saiu|sairam|baix|desconto|abatid|imposto|taxa|tirou|tiraram|consum|levou|levaram|pagou|pagaram)/;
const POS = /(ganh|subiu|subiram|alta|aument|mais|receita|lucro|entrou|entraram|acrescent|cresc|somou|somaram|adicion|bonus|reforc|vend)/;
function sinalNaFrase(snip, v) {
  const t = norm(snip);
  const digits = String(Math.abs(v)).replace(/[.,]/g, '');
  const m = new RegExp(`(?<![\\d.,])${digits.split('').join('[.,]?')}(?![\\d]|[.,]\\d)`).exec(t);
  if (!m) return 0;
  const janela = (a, b) => t.slice(Math.max(0, a), Math.max(0, b));
  // Palavra mais perto do número, dentro da mesma oração (até a vírgula/ponto e vírgula mais próxima).
  // Oração: corta em vírgula, ponto e vírgula e conectivos ("e", "enquanto", "mas"), que mudam de sujeito.
  const ORACAO = /[,;]| e | enquanto | mas | ja /;
  const antes = janela(m.index - 45, m.index).split(ORACAO).at(-1);
  const depois = janela(m.index + m[0].length, m.index + m[0].length + 45).split(ORACAO)[0];
  const dist = (s, re, fromEnd) => { const all = [...s.matchAll(new RegExp(re.source, 'g'))]; if (!all.length) return Infinity; return fromEnd ? s.length - all.at(-1).index : all[0].index; };
  // Verbo antes do número ("caiu 20") é o caso comum; depois ("20 a menos") pesa um pouco menos.
  const neg = Math.min(dist(antes, NEG, true), dist(depois, NEG, false) + 10);
  const pos = Math.min(dist(antes, POS, true), dist(depois, POS, false) + 10);
  return neg === pos ? 0 : neg < pos ? -1 : 1;
}
// Passos com o sinal decidido pela fonte; um passo sem prova derruba a cascata inteira (null).
function cascataPassos(raw, source, ev, nomes) {
  const passos = [];
  for (const p of raw) {
    const abs = Math.abs(p.valor);
    if (!numInSource(abs, source)) return null;
    if (!ev) { passos.push(p); continue; }
    const snip = supports(ev.src, p.rotulo, String(abs), nomes);
    const sinal = snip ? sinalNaFrase(snip, abs) : 0;
    if (!sinal || !ev.keep(snip)) return null;
    passos.push({ rotulo: p.rotulo, valor: sinal * abs });
  }
  return passos;
}
// Final citado: ligado ao rótulo dele (ou na frase com o rótulo); sem prova, a conta do código vale sozinha.
function cascataFimCitado(c, source, ev, nomes, fimR) {
  const v = numero(c.fim?.valor);
  if (!Number.isFinite(v) || !numInSource(v, source)) return undefined;
  if (!ev) return v;
  return ev.keep(supports(ev.src, fimR, String(v), [...nomes, fimR]) || sameSentenceNumbers(ev.src, [String(v)], fimR)) ? v : undefined;
}
const passoRaw = (p) => ({ rotulo: str(p?.rotulo, 40), valor: numero(p?.valor) });
function cascataBloco(c, source, ev) {
  const inicio = passoRaw(c.inicio);
  if (!inicio.rotulo || !Number.isFinite(inicio.valor) || !inSource(inicio.rotulo, source)) return null;
  const raw = (Array.isArray(c.passos) ? c.passos : []).map(passoRaw)
    .filter((p) => p.rotulo && Number.isFinite(p.valor) && p.valor !== 0).filter((p, i, a) => a.findIndex((q) => norm(q.rotulo) === norm(p.rotulo)) === i).slice(0, 8);
  const nomes = [inicio.rotulo, ...raw.map((p) => p.rotulo)];
  if (raw.length < 2 || !valorDe(ev, source, inicio.rotulo, '', inicio.valor, nomes)) return null;
  const passos = cascataPassos(raw, source, ev, nomes);
  if (!passos) return null;
  const fimR = str(c.fim?.rotulo, 40) || 'Resultado';
  const conta = cascata(inicio.valor, passos.map((p) => p.valor), cascataFimCitado(c, source, ev, nomes, fimR));
  if (!conta) return null;
  const todos = [inicio.valor, ...passos.map((p) => Math.abs(p.valor))];
  return { component: 'Cascata', titulo: str(c.titulo, 80), unidade: unidadeDe(c, ev, todos, 20), inicio, passos, fim: { rotulo: fimR, valor: conta.fim, ...(conta.confere ? { citado: true } : {}) }, ...fonteOf(c, source) };
}

// Histograma: distribuição de um mesmo total em faixas numéricas (horas jogadas, notas de 1 a 5, idade). Faixas
// ordenadas e sem sobreposição pelo código; % somando mais de 100 = recortes diferentes (cai). Moda e mediana calculadas.
function histogramaBloco(c, source, ev) {
  const raw = (Array.isArray(c.faixas) ? c.faixas : []).map((f) => ({ rotulo: str(f?.rotulo, 30), valor: numero(f?.valor) }))
    .filter((f) => f.rotulo && inSource(f.rotulo, source) && Number.isFinite(f.valor) && f.valor >= 0).filter(firstOf).slice(0, 12);
  const nomes = raw.map((f) => f.rotulo);
  const faixas = raw.filter((f) => valorDe(ev, source, f.rotulo, '', f.valor, nomes));
  if (faixas.length < 3 || faixas.length < raw.length) return null;
  let unidade = str(c.unidade, 20);
  const pct = ev ? faixas.every((f) => numberWithUnit(ev.src, `${f.valor}%`)) : tipoUnidade(unidade) === 'percentual';
  if (pct) unidade = '%';
  else if (tipoUnidade(unidade) === 'percentual') return null;
  else unidade = unidadeDe({ unidade }, ev, faixas.map((f) => f.valor), 20);
  const h = histograma(faixas, pct);
  if (!h) return null;
  const base = str(c.base, 60);
  return { component: 'Histograma', titulo: str(c.titulo, 80), unidade, ...(base && baseOk(base, source) ? { base } : {}), faixas: h.faixas, total: h.total, moda: h.moda, mediana: h.mediana, ...fonteOf(c, source) };
}

// ---------- #207 Quantitativo e comércio ----------
// CustoDetalhado (CostBreakdown): de que é feito um preço ou custo (impostos, taxa da loja, frete). Mesma regra do
// Treemap, com moeda obrigatória junto dos números na fonte e data do preço, se citada. Percentuais pelo código.
function custoDetalhado(c, source, ev) {
  const moeda = ['R$', 'US$', '€', '£'].find((m) => m === str(c.moeda, 4));
  if (!moeda) return null;
  const base = treemapBloco({ ...c, unidade: '' }, source, ev);
  if (!base) return null;
  const partes = base.itens.filter((i) => !i.calculado);
  if (ev && !partes.every((i) => numberWithUnit(ev.src, `${moeda} ${i.valor}`))) return null;
  const data = str(c.data, 30);
  return { component: 'CustoDetalhado', titulo: base.titulo, moeda, ...(base.total ? { total: base.total } : {}), ...(data && dateOk(data, source) ? { data } : {}), itens: base.itens, ...fonteOf(c, source) };
}

// Fluxos (Sankey): quanto vai de onde para onde (jogadores que migraram, receita por canal até o destino). Cada fluxo
// com origem, destino e valor na mesma frase da fonte; níveis calculados pelo código; ciclo derruba o bloco.
function fluxos(c, source, ev) {
  const raw = (Array.isArray(c.fluxos) ? c.fluxos : []).map((f) => ({ de: str(f?.de, 40), para: str(f?.para, 40), valor: numero(f?.valor) }))
    .filter((f) => f.de && f.para && norm(f.de) !== norm(f.para) && inSource(f.de, source) && inSource(f.para, source) && Number.isFinite(f.valor) && f.valor > 0 && numInSource(f.valor, source))
    .filter((f, i, a) => a.findIndex((g) => norm(g.de) === norm(f.de) && norm(g.para) === norm(f.para)) === i).slice(0, 12);
  const lista = raw.filter((f) => !ev || ev.keep(comRotulo(sameSentenceNumbers(ev.src, [String(f.valor)], f.de), f.para)));
  if (lista.length < 2) return null;
  const nomes = [...new Set(lista.flatMap((f) => [f.de, f.para]))];
  const { nivel, ciclo } = niveis(nomes, lista.map((f) => ({ de: f.de, para: f.para })));
  if (ciclo) return null;
  return { component: 'Fluxos', titulo: str(c.titulo, 80), unidade: unidadeDe(c, ev, lista.map((f) => f.valor)), fluxos: lista, niveis: nomes.map((n) => ({ nome: n, nivel: nivel[n] })), ...fonteOf(c, source) };
}

// Produto (ProductCard): ficha de compra de um produto citado. Preço só com moeda e ligado ao produto na fonte, e
// sempre datado (sem data citada, o preço cai: preço muda). Especificações citadas. Sem link: link de loja/afiliado
// só pelo código e rotulado (ainda não há programa de afiliados). Nunca nota própria.
const MOEDAS = ['R$', 'US$', '€', '£'];
// Preço com moeda junto do número, ligado ao produto e com data citada; senão null (preço sem data não entra).
function precoProduto(c, source, ev, nome) {
  const moeda = MOEDAS.find((m) => m === str(c.moeda, 4));
  const preco = numero(c.preco);
  const data = str(c.data, 30);
  if (!moeda || !(Number.isFinite(preco) && preco > 0) || !numInSource(preco, source) || !data || !dateOk(data, source)) return null;
  if (ev && !(numberWithUnit(ev.src, `${moeda} ${preco}`) && ev.keep(supports(ev.src, nome, String(preco), [nome]) || sameSentenceNumbers(ev.src, [String(preco)], nome)))) return null;
  const loja = str(c.loja, 40);
  return { preco, moeda, data, ...(loja && inSource(loja, source) ? { loja } : {}) };
}
// Especificação citada (texto na fonte) ou com número ligado ao produto.
const specOk = (s, nome, source, ev) => inSource(s, source)
  || (/\d/.test(s) && digitsInSource(s, source) && (!ev || !!ev.keep(supports(ev.src, nome, s, [nome]) || sameSentenceNumbers(ev.src, [s], nome))));
function produto(c, source, ev) {
  const nome = str(c.nome, 80);
  if (!nome || !inSource(nome, source)) return null;
  const preco = precoProduto(c, source, ev, nome);
  const specs = list(c.especificacoes, 6, 80).filter((s) => specOk(s, nome, source, ev));
  if (!preco && specs.length < 2) return null;
  return { component: 'Produto', titulo: str(c.titulo, 60), nome, ...(preco || {}), ...(specs.length ? { especificacoes: specs } : {}) };
}

// Download (DownloadCard): arquivo oficial citado na fonte. URL https copiada da fonte (o endereço inteiro aparece
// nela), sem usuário/senha; tipo pela extensão, só formatos de documento/mídia (executáveis e instaladores nunca);
// tamanho só se citado. O link sai com o domínio escrito e rel="nofollow noopener noreferrer".
const DOWNLOAD_TIPOS = { pdf: 'PDF', zip: 'ZIP', epub: 'EPUB', csv: 'CSV', txt: 'TXT', json: 'JSON', png: 'PNG', jpg: 'JPG', jpeg: 'JPG', mp3: 'MP3', mp4: 'MP4' };
// URL https pública, sem credencial nem porta, citada inteira na fonte e com extensão permitida; senão null.
function downloadUrl(raw, source) {
  let url;
  try { url = new URL(String(raw || '')); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const href = `${url.origin}${url.pathname}`;
  if (source && !norm(source).includes(norm(href).replace(/\/$/, ''))) return null;
  const ext = url.pathname.toLowerCase().match(/\.([a-z0-9]{2,5})$/)?.[1];
  return ext && Object.hasOwn(DOWNLOAD_TIPOS, ext) ? { url, href, tipo: DOWNLOAD_TIPOS[ext] } : null;
}
const TAMANHO = /^\d+(?:[.,]\d+)?\s?(KB|MB|GB)$/i;
function download(c, source) {
  const u = downloadUrl(c.url, source);
  if (!u) return null;
  const arquivo = str(c.arquivo, 80) || decodeURIComponent(u.url.pathname.split('/').pop() || '').slice(0, 80);
  const tamanho = str(c.tamanho, 16);
  const tamOk = TAMANHO.test(tamanho) && (!source || inSource(tamanho, source) || digitsInSource(tamanho, source));
  const editor = str(c.editor, 50);
  return {
    component: 'Download', titulo: str(c.titulo, 60), arquivo, url: u.href, host: u.url.hostname, tipo: u.tipo,
    ...(tamOk ? { tamanho } : {}), ...(editor && inSource(editor, source) ? { editor } : {}),
  };
}
// #202 Panorama: foto 360/equiretangular (proporção 1,9:1 ou mais), conferida na leitura pelas dimensões.
const PANORAMA_MIN = 1.9;
const panoramico = (f) => ratioOf(f) >= PANORAMA_MIN;
function panorama(c, source, ev) {
  const figura = figuraDe(c.figura, source);
  if (!figura || (!source && !panoramico(figura))) return null;
  const legenda = str(c.legenda, 200);
  return { component: 'Panorama', titulo: str(c.titulo, 80) || 'Veja em volta', figura: figura.pedido ? { pedido: { ...figura.pedido, enquadramento: 'wide' } } : figura, ...(legenda && apoiado(ev, legenda) ? { legenda } : {}) };
}
// #202 Quadrinhos: a IA pede N páginas da obra citada; o código grava as páginas que a biblioteca devolver com licença,
// equivalentes (mesma proporção) e distintas, na ordem. Sem 2 páginas, o bloco cai.
const PAGINAS_MAX = 6;
function quadrinhos(c, source) {
  const obra = str(c.obra, 80);
  if (source) {
    const figura = figuraDe(c.figura, source);
    if (!figura || !obra || !inSource(obra, source)) return null;
    const n = Number.isInteger(c.figura?.pedido?.quantidade) ? Math.min(PAGINAS_MAX, Math.max(2, c.figura.pedido.quantidade)) : 4;
    return { component: 'Quadrinhos', titulo: str(c.titulo, 80) || 'Leia a prévia', obra, figura: { pedido: { ...figura.pedido, quantidade: n } } };
  }
  const paginas = paginasEquivalentes((Array.isArray(c.paginas) ? c.paginas : []).map(imagemResolvida).filter(Boolean));
  return paginas.length >= 2 ? { component: 'Quadrinhos', titulo: str(c.titulo, 80) || 'Leia a prévia', ...(obra ? { obra } : {}), paginas } : null;
}
const paginasEquivalentes = (imgs) => imgs
  .filter((f, i, a) => a.findIndex((g) => g.url === f.url) === i)
  .filter((f, _, a) => equivalentes([a[0], f]) || f === a[0])
  .slice(0, PAGINAS_MAX);
// #202 Áudio (Spotify) e modelo 3D (Sketchfab): só o código grava (link citado na fonte + oEmbed oficial na geração).
// Só música: podcast e playlist eram do site-fonte (22/12). Como o site valida na leitura, os já gravados somem sozinhos.
export const SPOTIFY_TIPOS = new Set(['track', 'album']);
const capaDe = (u, host) => { try { const x = new URL(String(u)); return x.protocol === 'https:' && x.hostname === host && !x.username && !x.password ? `${x.origin}${x.pathname}` : ''; } catch { return ''; } };
// O id da mídia fica em `midia` (o `id` é do componente na superfície A2UI).
function audio(c) {
  const id = String(c.midia ?? '');
  if (c.provedor !== 'spotify' || !SPOTIFY_TIPOS.has(c.tipo) || !/^[A-Za-z0-9]{22}$/.test(id)) return null;
  const capa = capaDe(c.capa, 'i.scdn.co');
  return { component: 'Audio', provedor: 'spotify', tipo: c.tipo, midia: id, titulo: str(c.titulo, 120) || 'Ouça no Spotify', ...(str(c.autor, 80) ? { autor: str(c.autor, 80) } : {}), ...(capa ? { capa } : {}) };
}
function modelo3D(c) {
  const id = String(c.midia ?? '');
  if (c.provedor !== 'sketchfab' || !/^[0-9a-f]{32}$/.test(id)) return null;
  const capa = capaDe(c.capa, 'media.sketchfab.com');
  return { component: 'Modelo3D', provedor: 'sketchfab', midia: id, titulo: str(c.titulo, 120) || 'Modelo 3D', ...(str(c.autor, 80) ? { autor: str(c.autor, 80) } : {}), ...(capa ? { capa } : {}) };
}
// Instagram (Douglas, 15/12): post público citado na fonte. Shortcode e tipo do link; autor e legenda da página de
// embed oficial (texto do autor do post, mostrado com crédito; não entra no anti-cópia). Nada de imagem do CDN
// (URL assinada que expira): o post aparece pelo embed oficial, no clique.
const IG_TIPOS = new Set(['p', 'reel', 'tv']);
export const IG_SHORTCODE = /^[A-Za-z0-9_-]{5,40}$/; // embeds.mjs usa o mesmo na detecção
function instagram(c) {
  const id = String(c.midia ?? '');
  if (c.provedor !== 'instagram' || !IG_TIPOS.has(c.tipo) || !IG_SHORTCODE.test(id)) return null;
  const autor = /^[A-Za-z0-9_.]{1,30}$/.test(String(c.autor ?? '')) ? c.autor : '';
  const legenda = str(c.legenda, 300);
  return { component: 'Instagram', provedor: 'instagram', tipo: c.tipo, midia: id, ...(autor ? { autor } : {}), ...(legenda ? { legenda } : {}) };
}

// Social (Douglas, 17/12): post do X, Bluesky, TikTok, Reddit ou Threads citado na fonte, confirmado pelo provedor
// (social.mjs). midia no formato de cada provedor; o site monta o embed oficial a partir dela.
function social(c) {
  const id = String(c.midia ?? '');
  if (!SOCIAL_MIDIA[c.provedor]?.test(id)) return null;
  const autor = /^[A-Za-z0-9_.]{1,30}$/.test(String(c.autor ?? '')) ? c.autor : '';
  const nome = str(c.nome, 80);
  const texto = str(c.texto, 300);
  return { component: 'Social', provedor: c.provedor, midia: id, ...(autor ? { autor } : {}), ...(nome ? { nome } : {}), ...(texto ? { texto } : {}) };
}

// Mapa (#208, mapas): lugares reais citados na fonte; camada (tipo do lugar) só se citada. Coordenadas só do
// código (Wikidata, ver geo.mjs): a IA nunca manda lat/lon. Mapa fictício (mundo de jogo) usa a imagem oficial
// com pontos do /admin (ImagemAnotada, #199), não este bloco.
const geoOk = (g) => {
  const lat = Number(g?.lat), lon = Number(g?.lon);
  const pagina = typeof g?.pagina === 'string' && /^https:\/\/www\.wikidata\.org\/wiki\/Q\d+$/.test(g.pagina) ? g.pagina : '';
  return g?.fonte === 'Wikidata' && pagina && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
    ? { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4, fonte: 'Wikidata', pagina } : null;
};
function localMapa(l, source, ev) {
  const nome = str(l?.nome, 60);
  if (!nome || !inSource(nome, source) || (ev && !ev.keep(together(ev.src, nome, nome)))) return null;
  const camada = str(l?.camada, 30);
  const descricao = str(l?.descricao, 120);
  const hit = descricao && ev ? rumorSentence(ev, descricao) : null;
  const descOk = descricao && (ev ? !!hit && hit.t.includes(norm(nome)) && ev.keep(ev.src.raw.slice(hit.s.start, hit.s.end).trim().slice(0, 200)) : true);
  const geo = geoOk(l?.geo);
  return { nome, ...(descOk ? { descricao } : {}), ...(camada && inSource(camada, source) ? { camada } : {}), ...(geo ? { geo } : {}) };
}
function mapa(c, source, ev) {
  const locais = (Array.isArray(c.locais) ? c.locais : []).map((l) => localMapa(l, source, ev)).filter(Boolean)
    .filter((l, i, a) => a.findIndex((x) => norm(x.nome) === norm(l.nome)) === i).slice(0, 12);
  return locais.length >= 2 ? { component: 'Mapa', titulo: str(c.titulo, 60) || 'No mapa', locais } : null;
}

const VALIDATORS = {
  FichaJogo: fichaJogo, Trailer: trailer, Comparacao: comparacao, Destaques: destaques, Numeros: numeros, Barras: barras, Tabela: tabela,
  FichaTitulo: fichaTitulo, Elenco: elenco, Cronologia: cronologia, Calendario: calendario, Galeria: galeria, Ilustracao: ilustracao, Quiz: quiz, Enquete: enquete,
  Citacao: citacao, Ranking: ranking, Notas: notas, Precos: precos, Personagens: personagens, Contagem: contagem, Serie: serie, Maratona: maratona, Rumores: rumores, Requisitos: requisitos, Recomendacoes: recomendacoes, Episodios: episodios, Premiacao: premiacao, HistoricoPrecos: historicoPrecos, Guia: guia, Patches: patches, TierList: tierList, Objetos: objetos, Cenas: cenas,
  Variacao: variacao, Proporcao: proporcao, Medidor: medidor, BarrasEmpilhadas: barrasEmpilhadas, Simulador: simulador, Diagrama: diagrama, Sinopse: sinopse, OndeAssistir: ondeAssistir, Controle: controle, Chaveamento: chaveamento, Draft: draft,
  AoVivo: aoVivo, Spoiler: spoilerBloco, Perspectivas: perspectivas, Glossario: glossario,
  Codigo: codigo, Terminal: terminal, Formula: formula, Telas: telas, Gamut: gamut, Memoria: memoria, Tokens: tokensBloco, Especificacoes: especificacoes,
  Checklist: checklist, Decisao: decisao,
  Linhas: linhas, Radar: radar, MapaCalor: mapaCalor, Treemap: treemapBloco, Dispersao: dispersao, Cascata: cascataBloco, Histograma: histogramaBloco,
  CustoDetalhado: custoDetalhado, Fluxos: fluxos, Produto: produto, Download: download,
  ImagemAnotada: imagemAnotada, ComparacaoImagens: comparacaoImagens, Camadas: camadas, Storyboard: storyboard,
  Panorama: panorama, Quadrinhos: quadrinhos, Audio: audio, Modelo3D: modelo3D, Instagram: instagram, Social: social,
  Mapa: mapa,
};
// Componentes com validador (o teste do catálogo confere contra o registro).
export const VALIDATED = Object.keys(VALIDATORS);

// Containers (#82, #196, #197): Secao (layout: grid/lista) e Abas (navegação), numa árvore de até LIMITS.maxDepth.
// Regras do registro: quantos filhos (min/max), o que pode ir dentro (podeConter) e, em navegação, rótulo do painel.
// Com 1 filho válido vira o próprio filho (fallback seguro); sem filhos válidos, some. Mesmo componente 2x no mesmo
// container cai. Painel de Abas: bloco com rótulo no registro (ABA_ROTULO) ou Secao (rótulo da 1ª folha); rótulo repetido cai.
export const rotuloPainel = (b) => (b?.component === 'Secao' ? abaRotulo(leaves([b])[0]?.component) : abaRotulo(b?.component));
// Rótulo do painel conforme o container: 'codigo' (Abas) só o do registro; 'titulo' (Acordeao, Carrossel, Passos) o
// título do bloco quando houver (texto já validado), senão o do registro.
export const rotuloNoContainer = (pai, b) => (containerOf(pai)?.rotulo === 'titulo' && typeof b?.titulo === 'string' && b.titulo ? b.titulo : rotuloPainel(b));
// Um de cada componente; Barras com referência externa (só o código, referencia.mjs) conta como outro gráfico.
const chaveUnica = (b) => (b.component === 'Barras' && b.itens?.some((i) => i.referencia) ? 'Barras:referencia' : b.component);
function container(c, source, depth) {
  const regra = containerOf(c.component);
  if (depth >= LIMITS.maxDepth - 1) return null;
  const nav = regra.kind === 'navegacao';
  const filhos = (Array.isArray(c.filhos) ? c.filhos : [])
    .filter((f) => f && podeConter(c.component, f.component))
    .map((f) => block(f, source, depth + 1))
    .filter(Boolean)
    .filter((f) => !nav || rotuloNoContainer(c.component, f))
    .filter((f, i, a) => a.findIndex((g) => chaveUnica(g) === chaveUnica(f)) === i || CONTAINERS.has(f.component))
    .filter((f, i, a) => !nav || a.findIndex((g) => rotuloNoContainer(c.component, g) === rotuloNoContainer(c.component, f)) === i)
    .slice(0, regra.max ?? LIMITS.maxChildren);
  if (filhos.length < (regra.min ?? 2)) return filhos.length === 1 ? filhos[0] : null;
  const titulo = str(c.titulo, 60);
  if (nav) return { component: c.component, titulo, filhos };
  // A imagem entra só para a escolha do layout; quem decide se ela vale é withImagem (em block), que confere de novo.
  const { imagem, ...secao } = layoutValido({ component: c.component, titulo, layout: normLayout(c.layout), filhos, proporcao: c.proporcao, quebra: c.quebra, alinhar: c.alinhar, imagem: c.imagem }, regra);
  return secao;
}

// #196: layout da Secao. Layout desconhecido vira grid (compatível com #82); layout que não comporta o número de
// filhos é trocado pelo que o código escolheria (escolherLayout). Proporção só no split; quebra e alinhamento da lista.
function layoutValido(s, regra) {
  const out = ajustaLayout({ ...s, layout: regra.layouts?.includes(s.layout) ? s.layout : regra.layouts?.[0] });
  const { proporcao, quebra, alinhar, ...base } = out;
  return {
    ...base,
    ...(out.layout === 'split' && LAYOUTS.split.proporcoes.includes(proporcao) ? { proporcao } : {}),
    ...(Object.hasOwn(QUEBRAS, quebra) ? { quebra } : {}),
    ...(ALINHAMENTOS.includes(alinhar) ? { alinhar } : {}),
  };
}

// Valida um bloco contra o catálogo. Com source, fatos da ficha e números também precisam estar na fonte.
// Fonte nunca vira conteúdo: item que cita o veículo de origem ou a publicação da própria matéria cai
// (vale na gravação e na leitura, em qualquer componente). Sem itens suficientes, o validador derruba o bloco.
const VEICULOS = /\b(tec ?mundo|estad[aã]o|g1|globo\.com|omelete|canaltech|tecnoblog|olhar digital|jovem ?nerd|adoro ?cinema|cinepop|pipoca moderna|the enemy|jbox|intoxi ?anime|anime ?united|animenew|folha de s\.? ?paulo|uol|cnn brasil|techtudo|the verge|techcrunch|engadget|cinema com rapadura|poder360|metr[oó]poles|infomoney|valor econ[oô]mico)\b/i;
const VEICULOS_CS = /\b(IGN|Reuters|Bloomberg)\b/;
const META = /\b(publica[çc][ãa]o|divulga[çc][ãa]o|lan[çc]amento)\s+d[aoe]s?\s+(mat[ée]ria|reportagem|not[íi]cia|artigo|texto|post)\b|\b(mat[ée]ria|reportagem|artigo)\s+(publicad|do site|do portal|do jornal)/i;
// Notas (#78/#143) é crítica agregada: ali o veículo avaliador é o dado, então só a publicação da matéria cai.
export const citaFonte = (t, veiculoOk = false) => typeof t === 'string' && (META.test(t) || (!veiculoOk && (VEICULOS.test(t) || VEICULOS_CS.test(t))));
const INTOCAVEIS = new Set(['imagem', 'evidencias', '@metadata', 'id', 'url', 'src', 'slug', 'videoId', 'children', 'component', 'filhos', 'var', 'ligacoes', 'figura', 'paginas', 'capa']);
const textoDe = (v) => (typeof v === 'string' ? v : v && typeof v === 'object' ? Object.entries(v).filter(([k]) => !INTOCAVEIS.has(k)).map(([, x]) => textoDe(x)).join(' ') : '');
function semFonte(c, veiculoOk = c?.component === 'Notas') {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return c;
  const out = {};
  for (const [k, v] of Object.entries(c)) {
    if (INTOCAVEIS.has(k)) { out[k] = v; continue; }
    if (Array.isArray(v)) out[k] = v.filter((x) => !citaFonte(textoDe(x), veiculoOk)).map((x) => (x && typeof x === 'object' ? semFonte(x, veiculoOk) : x));
    else if (typeof v === 'string') { if (!citaFonte(v, veiculoOk)) out[k] = v; }
    else out[k] = v && typeof v === 'object' ? semFonte(v, veiculoOk) : v;
  }
  return out;
}

function block(c, source, depth = 0) {
  c = semFonte(c);
  if (CONTAINERS.has(c?.component)) {
    // Slot de imagem da própria Secao (#148): pedido na geração, resolvida na leitura. Overlay sem imagem troca de layout.
    const out = withImagem(container(c, source, depth), c, source);
    return withPlacement(comEstado(out?.layout ? layoutValido(out, containerOf(out.component)) : out, c), c);
  }
  const validate = Object.hasOwn(VALIDATORS, c?.component) ? VALIDATORS[c.component] : null;
  // Barras de tempo: "levou três dias" na fonte confere como 3 dias.
  if (c?.component === 'Barras' && source) source = tempoPorExtenso(source);
  const ev = proofCtx(source);
  const out = validate ? validate(c, source, ev) : null;
  // Evidências: trechos da fonte que sustentam o bloco (gravados em @metadata; na leitura, mantidos como vieram).
  // Sem fonte (releitura/reconstrução da superfície), mantém as já gravadas, em @metadata ou já extraídas.
  const kept = ev ? (ev.got.length ? ev.got : null) : (c?.['@metadata']?.evidencias ?? c?.evidencias);
  if (out && Array.isArray(kept)) out.evidencias = list(kept, 12, 200);
  return withPlacement(withImagem(comEstado(out, c), c, source), c);
}

// #148: imagem num slot. Na geração (com fonte), a IA só pede (entidade citada na fonte, enquadramento); o pedido
// é resolvido antes de gravar (withImages) e nunca chega ao leitor. Na leitura só vale imagem resolvida, com host
// permitido, alt, crédito e licença. Sem imagem válida, o bloco fica como era (fallback sem imagem).
const FRAMINGS_SLOT = new Set(['any', 'wide', 'portrait', 'closeup', 'product', 'group', 'scene', 'keyart']);
const httpsPage = (u) => { try { const x = new URL(String(u)); return x.protocol === 'https:' && !x.username && !x.password ? `${x.origin}${x.pathname}` : ''; } catch { return ''; } };
export function imagemResolvida(i) {
  const url = imageUrl(i?.url);
  const img = { url, alt: str(i?.alt, 200), credito: str(i?.credito, 120), licenca: str(i?.licenca, 60) };
  if (!url || !img.alt || !img.credito || !img.licenca) return null;
  const dim = (v) => (Number.isInteger(v) && v > 0 && v <= 8000 ? v : 0);
  const pagina = httpsPage(i?.pagina);
  return { ...img, width: dim(i?.width), height: dim(i?.height), ...(pagina ? { pagina } : {}), ...(i?.ilustracao === true ? { ilustracao: true } : {}) };
}
function pedidoImagem(p, source) {
  const nome = str(p?.entidade ?? p?.entity?.name, 80);
  if (!nome || !source || !inSource(nome, source)) return null;
  return { entidade: nome, tipo: str(p?.tipo ?? p?.entity?.kind, 20) || 'concept', enquadramento: FRAMINGS_SLOT.has(p?.enquadramento) ? p.enquadramento : 'any', alt: str(p?.alt, 200) };
}
function withImagem(out, c, source) {
  if (!out || !MEDIA_SLOT.has(out.component) || !c?.imagem) return out;
  // Com fonte (bloco da IA), só pedido: URL nunca vem do modelo. Sem fonte (releitura do que o código gravou), só resolvida.
  if (source) {
    const pedido = pedidoImagem(c.imagem.pedido, source);
    return pedido ? { ...out, imagem: { pedido } } : out;
  }
  const resolvida = imagemResolvida(c.imagem);
  return resolvida ? { ...out, imagem: resolvida } : out;
}

// "apos": parágrafo depois do qual o bloco aparece no meio do texto (como numa resposta de chat).
// Na v2 fica em "@metadata"; "apos" solto é da IA ou de superfície antiga.
// Proveniência (#95): "fonte" = link https da matéria de origem; "licenca" = como o conteúdo pode ser usado.
function withPlacement(out, c) {
  const apos = c?.['@metadata']?.apos ?? c?.apos;
  if (out && Number.isInteger(apos) && apos >= 0 && apos <= 30) out.apos = apos;
  const fonte = c?.['@metadata']?.fonte ?? c?.fonte;
  if (out && typeof fonte === 'string' && /^https:\/\/[^\s<>"']{4,500}$/.test(fonte)) out.fonte = fonte;
  const licenca = str(c?.['@metadata']?.licenca ?? c?.licenca, 120);
  if (out && licenca) out.licenca = licenca;
  return out;
}

// Bloco validado -> componente da spec (posição em @metadata).
function toComponent(b, id, children) {
  const { apos, evidencias, filhos, fonte, licenca, ...rest } = b;
  // "fonte" URL (origem da imagem/vídeo) vai em @metadata; "fonte" texto (quem mediu, ex.: Comscore, #79) é prop do
  // bloco e precisa voltar na leitura (antes sumia ao reler a superfície).
  const url = typeof fonte === 'string' && fonte.startsWith('https://');
  const props = { ...rest, ...(fonte && !url ? { fonte } : {}), ...(children ? { children } : {}) };
  const meta = { ...(apos === undefined ? {} : { apos }), ...(evidencias?.length ? { evidencias } : {}), ...(url ? { fonte } : {}), ...(licenca ? { licenca } : {}) };
  return Object.keys(meta).length ? { id, ...props, '@metadata': meta } : { id, ...props };
}

// Recebe a lista de blocos (da IA ou do banco) e monta a superfície A2UI validada, ou null.
// source: texto da notícia original; quando dado, fatos da ficha e números precisam estar nele.
// Blocos válidos (catálogo + fatos da fonte), sem montar a superfície: usado pelo plano visual.
// Números só se também estão no texto da matéria: a página da fonte traz números de outros assuntos
// (ex.: PIB de 2027 numa matéria sobre vídeo falso). Sem texto da matéria, fica como está.
export function numerosDaMateria(blocks, materia = '') {
  if (!materia) return blocks;
  const texto = String(materia).replace(/<[^>]*>/g, ' ');
  return blocks.flatMap((b) => {
    if (CONTAINERS.has(b.component)) {
      const filhos = numerosDaMateria(b.filhos, texto);
      return filhos.length >= 2 ? [{ ...b, filhos }] : filhos.map((f) => ({ ...f, ...(b.apos === undefined ? {} : { apos: b.apos }) }));
    }
    if (b.component === 'Variacao') {
      const itens = b.itens.filter((i) => numInSource(i.antes, texto) && numInSource(i.depois, texto));
      return itens.length ? [{ ...b, itens }] : [];
    }
    if (b.component !== 'Numeros') return [b];
    const itens = b.itens.filter((i) => digitsInSource(i.valor, texto));
    return itens.length >= 2 ? [{ ...b, itens }] : [];
  });
}
export const validBlocks = (blocks, source = '') => (Array.isArray(blocks) ? blocks : []).map((b) => block(b, source)).filter(Boolean);

// Orçamento da superfície: um bloco de cada componente, até maxLeaves folhas e maxItems itens no total, e até
// maxBlocks folhas e maxItemsVisible itens à vista (painel fechado de navegação não conta na vista).
// Container que perde filhos e fica com 1 vira o próprio filho (na posição dele); sem filhos, some.
// Blocos fora da conta de blocos visíveis, só no nível de cima: Ilustração (uma por assunto) e post do Instagram da
// fonte (sempre entra, até maxInstagram, post diferente).
const FORA_DA_CONTA = {
  Ilustracao: (b, n) => n.ilustracoes < LIMITS.maxIlustracoes && ++n.ilustracoes > 0,
  Instagram: (b, n, seen) => n.instagram < LIMITS.maxInstagram && !seen.has(`ig:${b.midia}`) && seen.add(`ig:${b.midia}`) && ++n.instagram > 0,
  Social: (b, n, seen) => n.social < LIMITS.maxSocial && !seen.has(`social:${b.provedor}:${b.midia}`) && seen.add(`social:${b.provedor}:${b.midia}`) && ++n.social > 0,
};
function withinBudget(valid) {
  const seen = new Set();
  const n = { leaves: 0, items: 0, visible: 0, visibleItems: 0, imagens: 0, figuras: 0, ilustracoes: 0, instagram: 0, social: 0 };
  const fits = (b, vis) => {
    if (FORA_DA_CONTA[b.component]) return vis && FORA_DA_CONTA[b.component](b, n, seen);
    const k = itemCount(b);
    const figs = figurasOf(b).length;
    // Barras com referência externa (referencia.mjs, só o código) é outro gráfico: convive com as Barras da IA.
    const chave = chaveUnica(b);
    if (seen.has(chave) || n.leaves >= LIMITS.maxLeaves || n.items + k > LIMITS.maxItems || n.figuras + figs > LIMITS.maxFiguras) return false;
    if (vis && (n.visible >= MAX_BLOCKS || n.visibleItems + k > LIMITS.maxItemsVisible)) return false;
    seen.add(chave);
    n.figuras += figs;
    n.leaves++;
    n.items += k;
    if (vis) { n.visible++; n.visibleItems += k; }
    return true;
  };
  const semImagemDemais = (b) => {
    if (!b?.imagem || b.component === 'Ilustracao') return b;
    if (n.imagens < LIMITS.maxImages) { n.imagens++; return b; }
    const { imagem, ...rest } = b;
    return rest;
  };
  const walk = (b, vis) => {
    if (!CONTAINERS.has(b.component)) return fits(b, vis) ? semImagemDemais(b) : null;
    const head = semImagemDemais(b);
    const filhos = b.filhos.map((f, i) => walk(f, vis && painelVisivel(b.component, i))).filter(Boolean);
    const min = containerOf(b.component).min ?? 2;
    if (filhos.length >= min) return head.layout ? ajustaLayout({ ...head, filhos }) : { ...head, filhos };
    return filhos[0] ? { ...filhos[0], ...(b.apos === undefined ? {} : { apos: b.apos }) } : null;
  };
  return valid.map((b) => walk(b, true)).filter(Boolean);
}

export function buildSurface(blocks, source = '') {
  const unique = ligaEstado(withinBudget(validBlocks(blocks, source)), rotuloPainel);
  if (!unique.length) return null;
  const components = [];
  let n = 0;
  const emit = (b) => {
    const id = `b${++n}`;
    if (!CONTAINERS.has(b.component)) return components.push(toComponent(b, id)) && id;
    const at = components.push(null) - 1;
    components[at] = toComponent(b, id, b.filhos.map(emit));
    return id;
  };
  const ids = unique.map(emit);
  return {
    version: '1.0',
    createSurface: {
      surfaceId: 'materia',
      catalogId: CATALOG_ID,
      components: [{ id: 'root', component: 'Column', children: ids }, ...components],
    },
  };
}

// Blocos na ordem do root, revalidados na leitura (o que vem do banco não é confiável).
// Aqui a checagem é de estrutura e catálogo; a checagem de fatos contra a fonte é feita ao gravar (buildSurface).
export function surfaceBlocks(surface) {
  const s = surface?.createSurface;
  const v1 = s?.catalogId === CATALOG_V1;
  if (surface?.version !== '1.0' || !(v1 || s?.catalogId === CATALOG_ID) || !Array.isArray(s.components)) return [];
  const byId = new Map(s.components.map((c) => [c?.id, c]));
  const root = byId.get('root');
  if (root?.component !== 'Column' || !Array.isArray(root.children)) return [];
  // Superfície v1 só usa componentes da v1 (o catálogo dela não conhece os novos).
  const allowed = (c) => c && (!v1 || V1_COMPONENTS.has(c.component));
  // Containers: filhos por id, até a profundidade máxima; id já visitado (repetido ou ciclo) não passa.
  // As regras de aninhamento (podeConter) e de quantidade valem de novo em block().
  const visto = new Set(['root']);
  const resolve = (c, depth) => {
    if (!CONTAINERS.has(c?.component) || !Array.isArray(c.children)) return c;
    if (depth >= LIMITS.maxDepth - 1) return null;
    const filhos = c.children.filter((id) => !visto.has(id) && visto.add(id)).map((id) => byId.get(id))
      .filter(allowed).map((f) => resolve(f, depth + 1)).filter(Boolean);
    return { ...c, filhos };
  };
  const top = root.children.filter((id) => !visto.has(id) && visto.add(id)).map((id) => byId.get(id)).filter(allowed);
  return ligaEstado(withinBudget(top.map((c) => resolve(c, 0)).filter(Boolean).map((c) => block(c)).filter(Boolean)), rotuloPainel);
}

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8');

// Põe a superfície no começo do content (troca a que já existir).
// #273: cópia da superfície anterior (rollback do reprocessamento) logo depois do marcador. Quem regrava a superfície
// (ao vivo, enriquecimento) mantém a cópia; o leitor nunca a vê (stripSurface tira as duas).
const ANT = /^\s*<!--a2ui-ant:([A-Za-z0-9_-]+)-->/;
export function withSurface(content, surface) {
  const ant = String(content || '').replace(MARK, '').match(ANT)?.[0] ?? '';
  const body = stripSurface(content);
  return surface ? `<!--a2ui:${b64(JSON.stringify(surface))}-->${ant}${body}` : `${ant}${body}`;
}

export const stripSurface = (content = '') => String(content || '').replace(MARK, '').replace(ANT, '');
/** Cópia de rollback gravada pelo reprocessamento (#273): { v, em, ant } ou null. */
export function readBackup(content = '') {
  const m = String(content || '').replace(MARK, '').match(ANT);
  if (!m) return null;
  try { return JSON.parse(unb64(m[1])); } catch { return null; }
}
/** Grava (ou tira, com null) a cópia de rollback, sem mexer na superfície nem no texto. */
export function withBackup(content, backup) {
  const c = String(content || '');
  const mark = c.match(MARK)?.[0] ?? '';
  const body = c.replace(MARK, '').replace(ANT, '');
  return `${mark}${backup ? `<!--a2ui-ant:${b64(JSON.stringify(backup))}-->` : ''}${body}`;
}
/** Marcador da superfície como está gravado (base64url), ou null. */
export const surfaceMark = (content = '') => String(content || '').match(MARK)?.[1] ?? null;
export const fromMark = (mark) => (mark ? `<!--a2ui:${mark}-->` : '');

// Superfície gravada no content (JSON cru, sem revalidar), ou null. Para quem regrava um bloco no lugar (#206 AoVivo).
export function readSurface(content = '') {
  const m = String(content || '').match(MARK);
  if (!m) return null;
  try { return JSON.parse(unb64(m[1])); } catch { return null; }
}

// Separa o content em HTML e blocos. Marcador corrompido = sem blocos.
export function splitContent(content = '') {
  const m = String(content || '').match(MARK);
  if (!m) return { html: String(content || ''), blocks: [] };
  let blocks = [];
  try {
    blocks = surfaceBlocks(JSON.parse(unb64(m[1])));
  } catch {
    blocks = [];
  }
  return { html: stripSurface(content), blocks };
}

// IDs de vídeo do YouTube presentes no HTML original da fonte (Trailer só com vídeo que a fonte cita).
export function youtubeIds(html = '') {
  const ids = new Set();
  // Aceita barra escapada (URL dentro de JSON), miniatura (ytimg) e players "lite" (videoid="...").
  const re = /(?:youtube(?:-nocookie)?\.com\\?\/(?:embed\\?\/|watch\?v=|shorts\\?\/|live\\?\/|v\\?\/)|youtu\.be\\?\/|ytimg\.com\\?\/vi(?:_webp)?\\?\/|videoid=["'])([A-Za-z0-9_-]{11})/gi;
  for (const m of String(html).matchAll(re)) ids.add(m[1]);
  return [...ids];
}

// Texto que cada componente escreve com as palavras da IA (além dos campos comuns), para a checagem anti-cópia.
// Um extrator por componente mantém surfaceText simples quando o catálogo cresce.
const TEXTO_DO_BLOCO = {
  Mapa: (b) => b.locais.map((l) => l.descricao).filter(Boolean),
  Maratona: (b) => b.itens.map((i) => i.nome),
  Personagens: (b) => b.itens.map((i) => i.descricao),
  Enquete: (b) => b.opcoes,
  Rumores: (b) => b.itens.map((i) => i.afirmacao),
  Recomendacoes: (b) => b.itens.map((i) => i.motivo),
  Episodios: (b) => b.itens.map((i) => i.resumo),
  Guia: (b) => b.passos.map((p) => p.dica),
  Patches: (b) => b.itens.flatMap((i) => i.mudancas || []),
  Cenas: (b) => b.itens.map((i) => i.descricao),
  Objetos: (b) => b.itens.map((i) => i.descricao),
  Variacao: (b) => [b.antes, b.depois, ...b.itens.map((i) => i.metrica)],
  Destaques: (b) => (b.impactos || []).flatMap((i) => [i.muda, i.limitacao]),
  Diagrama: (b) => [...b.nos.flatMap((n) => [n.rotulo, n.detalhe]), ...b.conexoes.map((k) => k.rotulo)],
  Sinopse: (b) => [b.texto],
  AoVivo: (b) => b.entradas.map((e) => e.texto),
  Spoiler: (b) => [b.texto],
  Perspectivas: (b) => b.angulos.map((a) => a.texto),
  Glossario: (b) => b.termos.map((t) => t.definicao),
  Checklist: (b) => b.itens.map((i) => i.detalhe),
  Decisao: (b) => [...b.perguntas.flatMap((p) => [p.texto, ...p.opcoes.map((o) => o.rotulo)]), ...b.resultados.map((r) => r.motivo)],
  ImagemAnotada: (b) => b.pontos.map((p) => p.texto),
  ComparacaoImagens: (b) => [b.legenda],
  Camadas: (b) => b.camadas.map((k) => k.descricao),
  Storyboard: (b) => b.quadros.map((q) => q.legenda),
  Panorama: (b) => [b.legenda],
  Simulador: (b) => [...b.premissas, ...b.entradas.map((e) => e.rotulo), ...b.constantes.map((k) => k.rotulo), b.resultado.rotulo],
  Codigo: (b) => (b.passos || []).map((p) => p.texto),
  Formula: (b) => [...b.variaveis.map((k) => k.rotulo), b.resultado.rotulo],
  Memoria: (b) => [b.total.rotulo, ...b.partes.map((p) => p.rotulo)],
  Especificacoes: (b) => b.grupos.flatMap((g) => [g.nome, ...g.itens.map((i) => i.rotulo)]),
  Dispersao: (b) => [b.x.rotulo, b.y.rotulo],
  Histograma: (b) => [b.base],
  Cascata: (b) => [b.fim.rotulo],
};
const itemTexto = (i) => (typeof i === 'string' ? i : i.rotulo || i.nome || i.veiculo);
const textoComum = (b) => [
  b.titulo, b.nome, b.pergunta,
  ...(b.itens || []).map(itemTexto),
  ...(b.pontos || []).map((p) => p.rotulo),
  ...(b.esquerda?.itens || []), ...(b.direita?.itens || []),
  ...(b.linhas || []).flat(),
  ...(b.eventos || []).map((e) => e.texto),
  ...(b.perguntas || []).flatMap((q) => [q.pergunta, q.explicacao]),
];
const textoDoBloco = (b) => [...textoComum(b), ...(Object.hasOwn(TEXTO_DO_BLOCO, b.component) ? TEXTO_DO_BLOCO[b.component](b) : [])];

// Texto dos blocos, para a checagem anti-cópia.
export function surfaceText(surface) {
  return leaves(surfaceBlocks(surface)).flatMap(textoDoBloco).filter(Boolean).join(' ');
}

// Chave de um pedido (entidade + versão + tipo + enquadramento): o mesmo pedido em dois blocos resolve uma vez só.
const chavePedido = (p) => norm([p.entidade, p.versao || '', p.tipo, p.enquadramento, p.quantidade || 1].join('|'));
// Pedidos de imagem de um componente gravado: slot (#148) e figuras (#199).
const pedidosDo = (c) => [c?.imagem?.pedido, ...figurasOf(c).map((f) => f?.pedido)].filter(Boolean);
export const pedidosDaSuperficie = (surface) => (surface?.createSurface?.components || []).flatMap(pedidosDo);
export function requestDoPedido(pedido, context = {}) {
  return visualRequest({ entity: { name: pedido.entidade, kind: pedido.tipo, ...(pedido.versao ? { version: pedido.versao } : {}) }, purpose: pedido.quantidade ? 'gallery' : 'inline', framing: pedido.enquadramento, count: pedido.quantidade || 1, context });
}

// Por componente com figura (#199): o que fazer com as imagens resolvidas. ctx = { fig, fora, trailer }.
function camadasAplicadas(x, ctx) {
  const lista = (x.camadas || []).map((k) => ({ ...k, figura: ctx.fig(k.figura) })).filter((k) => k.figura)
    .filter((k, i, a) => a.findIndex((y) => y.figura.url === k.figura.url) === i);
  if (lista.length >= 2 && equivalentes(lista.map((k) => k.figura))) return { ...x, camadas: lista };
  // Fallback estático: imagens boas, mas não equivalentes, viram Galeria com o rótulo no alt.
  const g = galeria({ titulo: x.titulo, imagens: lista.map((k) => ({ ...k.figura, alt: `${k.rotulo}: ${k.figura.alt}`.slice(0, 120) })) });
  if (!g) { ctx.fora.add(x.id); return x; }
  return { id: x.id, ...g, ...(x['@metadata'] ? { '@metadata': x['@metadata'] } : {}) };
}
const APLICAR = {
  ImagemAnotada: (x, ctx) => {
    const figura = ctx.fig(x.figura);
    if (!figura) ctx.fora.add(x.id);
    return figura ? { ...x, figura } : x;
  },
  Storyboard: (x, ctx) => {
    const quadros = (x.quadros || []).map(({ figura, ...q }) => { const f = figura ? ctx.fig(figura) : null; return f ? { ...q, figura: f } : q; });
    return { ...x, quadros, ...(ctx.trailer && quadros.some((q) => q.tempo) ? { videoId: ctx.trailer.videoId } : {}) };
  },
  ComparacaoImagens: camadasAplicadas,
  Camadas: camadasAplicadas,
  // #202: capítulos (minutagem abre o Trailer da matéria), panorama 1,9:1+ e páginas de quadrinhos.
  Cenas: (x, ctx) => (ctx.trailer ? { ...x, videoId: ctx.trailer.videoId } : x),
  Panorama: (x, ctx) => {
    const figura = ctx.fig(x.figura);
    if (!figura || !panoramico(figura)) { ctx.fora.add(x.id); return x; }
    return { ...x, figura };
  },
  Quadrinhos: (x, ctx) => {
    const { figura, ...rest } = x;
    const achados = figura?.pedido ? ctx.achados(figura.pedido) : [];
    const paginas = paginasEquivalentes(achados.map((a, k) => imagemResolvida(resolvedImage(a, `${x.obra}: página ${k + 1}`))).filter(Boolean));
    if (paginas.length < 2) { ctx.fora.add(x.id); return x; }
    return { ...rest, paginas };
  },
};
// Slot (#148): sem asset, o bloco fica sem imagem.
function slotAplicado(c, resolve) {
  if (!c.imagem?.pedido) return c;
  const { imagem, ...rest } = c;
  const img = resolve(c.imagem.pedido);
  return img ? { ...rest, imagem: img } : rest;
}

/**
 * Aplica as imagens já resolvidas (síncrono; o eval usa direto com fixtures). achar(pedido) -> Asset | null.
 * Slot (#148): sem asset, o bloco fica sem imagem. Figura (#199): ImagemAnotada sem figura some; ComparacaoImagens e
 * Camadas ficam só com camadas resolvidas e distintas e, se as imagens não forem equivalentes (proporção), viram Galeria
 * (fallback estático); Storyboard perde só a figura do quadro. Storyboard com minutagem ganha o videoId do Trailer.
 */
export function aplicarImagens(surface, achar) {
  const comps = surface?.createSurface?.components;
  if (!Array.isArray(comps)) return surface;
  const resolve = (pedido) => {
    let asset = null;
    try { asset = achar(pedido); } catch { asset = null; }
    return imagemResolvida(resolvedImage(asset, pedido.alt || pedido.entidade));
  };
  const ctx = {
    fig: (f) => (f?.pedido ? resolve(f.pedido) : imagemResolvida(f)),
    fora: new Set(),
    // Pedido de várias imagens (Quadrinhos): o resolver devolve uma lista.
    achados: (p) => { try { return [achar(p)].flat().filter(Boolean); } catch { return []; } },
    trailer: comps.find((c) => c?.component === 'Trailer' && VIDEO_ID.test(String(c.videoId ?? ''))),
  };
  const out = comps.map((c) => {
    if (!c || typeof c !== 'object') return c;
    const x = slotAplicado(c, resolve);
    return Object.hasOwn(APLICAR, x.component) ? APLICAR[x.component](x, ctx) : x;
  });
  const limpos = out.filter((c) => !ctx.fora.has(c?.id))
    .map((c) => (Array.isArray(c?.children) ? { ...c, children: c.children.filter((id) => !ctx.fora.has(id)) } : c));
  return { ...surface, createSurface: { ...surface.createSurface, components: limpos } };
}

/**
 * #148/#199: resolve os pedidos de imagem da superfície antes de gravar. resolver(VisualRequest) -> Asset | null (biblioteca
 * #147 ou agente #145). Pedido sem asset publicável some (o bloco fica sem imagem ou cai). Nada disso roda na visita.
 */
export async function withImages(surface, resolver, context = {}) {
  if (!Array.isArray(surface?.createSurface?.components)) return surface;
  const achados = new Map();
  for (const pedido of pedidosDaSuperficie(surface)) {
    const k = chavePedido(pedido);
    if (achados.has(k)) continue;
    let asset = null;
    try {
      asset = resolver ? await resolver(requestDoPedido(pedido, context)) : null;
    } catch {
      asset = null;
    }
    achados.set(k, asset);
  }
  return aplicarImagens(surface, (p) => achados.get(chavePedido(p)) ?? null);
}
