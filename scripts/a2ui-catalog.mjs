// Registro único do catálogo A2UI do PopCrash (issue #82: arquitetura composicional).
// Cada experiência é a composição de um primitivo do design system (card, grid, galeria, gráfico, seletor,
// cronologia, formulário, estado) com uma intenção editorial. Para criar um componente novo:
//   1. entrada aqui (primitivo, intenções, nichos, props);
//   2. validador em scripts/a2ui.mjs (fatos contra a fonte);
//   3. renderizador SSR em src/components/A2uiBlocks.tsx (interação só em A2uiInteractive, hidratada à parte).
// Os testes (src/lib/a2ui-catalog.test.ts) falham se um dos três faltar.

export const CATALOG_V1 = 'https://popcrash.com.br/a2ui/catalog/v1';
export const CATALOG_ID = 'https://popcrash.com.br/a2ui/catalog/v2';
// v2 continua o id: a árvore nova (Abas, profundidade 3) é aditiva; superfície antiga relê igual.
export const CATALOG_VERSION = '3.6.0';

// Primitivos do design system (classes .a2ui-* em globals.css).
export const PRIMITIVES = ['card', 'grid', 'gallery', 'chart', 'selector', 'timeline', 'form', 'state', 'media', 'diagram', 'code'];

// Intenções editoriais: o plano visual escolhe por intenção, não por widget.
export const INTENTS = ['ficha', 'comparar', 'quantificar', 'ordenar', 'avaliar', 'citar', 'apurar', 'recomendar', 'cronologia', 'pessoas', 'resumir', 'mostrar', 'interagir', 'explicar', 'competir', 'lugares', 'narrar'];

export const NICHES = ['games', 'filmes', 'animes', 'cultura_pop', 'tech_ai'];
const ALL = NICHES;
const MIDIA = ['filmes', 'animes', 'cultura_pop'];

// Limites de composição e orçamento por superfície.
// Contrato de composição (#196/#197): containers de layout (Secao) e de navegação (Abas) formam uma árvore.
// O que o leitor vê de uma vez é limitado por maxBlocks; o que fica em painel fechado (aba inativa) conta só no total.
export const LIMITS = {
  maxBlocks: 6, // blocos folha VISÍVEIS de uma vez (painéis fechados de navegação não contam)
  maxLeaves: 12, // blocos folha na matéria inteira, visíveis ou não
  maxDepth: 3, // root > navegação > layout > bloco (antes: root > Secao > bloco)
  maxChildren: 3, // filhos por container, quando o registro não diz outro número
  maxItems: 120, // soma de itens/linhas/eventos/pessoas/perguntas/imagens da matéria (60 por vista)
  maxItemsVisible: 60,
  maxImages: 2, // #148: imagens em slots (fora Galeria/Trailer/Elenco), por matéria
  maxIlustracoes: 4, // imagens no meio do texto (Ilustracao), uma por assunto
  maxSocial: 3, // posts de X, Bluesky, TikTok, Reddit e Threads citados na fonte, fora da conta (Douglas, 17/12)
  maxInstagram: 2, // posts do Instagram citados na fonte, fora da conta de blocos visíveis (Douglas, 15/12)
  maxFiguras: 8, // #199: figuras dos blocos de mídia (ImagemAnotada, ComparacaoImagens, Camadas, Storyboard), por matéria
};

// #196: layouts da Secao (container de layout). Não são componentes novos: são valores de `layout` da Secao.
// Cada layout diz quantos filhos aceita e os slots, por posição (o 1º filho vai no 1º slot; DOM = ordem visual).
// proporcoes: só no split (principal:lateral). quebra: largura do CONTAINER (container query, não da tela) a partir
// da qual os filhos ficam lado a lado; abaixo dela, empilham (mobile primeiro). imagem: o layout precisa da imagem
// resolvida da Secao (overlay); sem ela, o código escolhe outro layout.
export const LAYOUTS = {
  grid: { min: 2, max: 3, slots: ['item', 'item', 'item'] },
  stack: { min: 2, max: 3, slots: ['item', 'item', 'item'] },
  row: { min: 2, max: 3, slots: ['item', 'item', 'item'] },
  split: { min: 2, max: 2, slots: ['principal', 'lateral'], proporcoes: ['1:1', '2:1', '1:2', '3:2', '2:3'] },
  bento: { min: 3, max: 4, slots: ['destaque', 'apoio', 'apoio', 'apoio'] },
  overlay: { min: 2, max: 2, slots: ['sobre', 'sobre'], imagem: true },
};
export const LAYOUT_ALIAS = { lista: 'stack' }; // superfícies antigas (#82) gravaram "lista"
export const QUEBRAS = { estreita: 420, media: 560, larga: 720 };
export const ALINHAMENTOS = ['inicio', 'centro', 'esticar'];
/** @param {string} layout @returns {string[]} */
export const slotsDe = (layout) => (Object.hasOwn(LAYOUTS, layout) ? LAYOUTS[layout].slots : []);
export const normLayout = (l) => (Object.hasOwn(LAYOUT_ALIAS, l) ? LAYOUT_ALIAS[l] : Object.hasOwn(LAYOUTS, l) ? l : '');

// Peso visual de cada folha: 'largo' (gráfico, tabela, mídia, lista longa) pede a largura toda ou o slot principal;
// o resto é compacto (ficha, número, citação). Usado no plano visual (escolherLayout) e no layout da matéria (#94).
export const LARGOS = new Set(['Tabela', 'Barras', 'Serie', 'Comparacao', 'Cronologia', 'Calendario', 'Galeria', 'Trailer', 'Elenco', 'Quiz', 'Variacao', 'Proporcao', 'HistoricoPrecos', 'Diagrama', 'Simulador', 'TierList', 'Episodios', 'Ranking', 'Cenas', 'Guia', 'Patches', 'Maratona', 'Personagens', 'Requisitos', 'Linhas', 'BarrasEmpilhadas', 'Radar', 'MapaCalor', 'Treemap', 'Dispersao', 'Cascata', 'Histograma', 'CustoDetalhado', 'Fluxos', 'Checklist', 'Decisao', 'Mapa', 'Codigo', 'Terminal', 'Telas', 'Gamut', 'Memoria', 'Tokens', 'Especificacoes', 'AoVivo', 'Perspectivas', 'Glossario']);
// Compactos que funcionam como cartão de destaque (stat card): bons em fileira e sobre imagem.
export const CARTOES = new Set(['Numeros', 'Medidor', 'Contagem', 'Citacao', 'Notas', 'Precos', 'OndeAssistir', 'Destaques']);
export const CONTROLES = new Set(['Controle']);
// Gráfico, diagrama, galeria, mídia e cronologia são largos por natureza (componentes novos já entram certos).
const PRIMITIVOS_LARGOS = new Set(['chart', 'diagram', 'gallery', 'timeline', 'media']);
export const pesoDe = (name) => (CONTAINERS.has(name) || LARGOS.has(name) || (Object.hasOwn(COMPONENTS, name) && PRIMITIVOS_LARGOS.has(COMPONENTS[name].primitive)) ? 'largo' : 'compacto');

// O código escolhe o layout de uma Secao pelos filhos (a IA não decide layout): devolve a Secao com filhos na ordem
// dos slots e layout, proporção, quebra e alinhamento definidos. Determinístico: mesma entrada, mesmo layout.
//   - 2 cartões + imagem da Secao: overlay (cartões sobre a imagem; no celular, abaixo dela);
//   - 1 largo + 1 compacto: split 2:1 (largo no slot principal); 2 compactos: row; 2 largos: stack;
//   - 1 largo + 2 ou 3 compactos: bento (largo no destaque); só compactos: row (3) ou grid; 2+ largos: stack.
export function escolherLayout(secao, original = secao) {
  const filhos = (Array.isArray(secao?.filhos) ? secao.filhos : []).filter(Boolean);
  const largos = filhos.filter((f) => pesoDe(f.component) === 'largo');
  const compactos = filhos.filter((f) => pesoDe(f.component) !== 'largo');
  const temImagem = Boolean(secao?.imagem?.url || secao?.imagem?.pedido);
  const out = (layout, ordem, extra = {}) => {
    const { proporcao, quebra, alinhar, imagem, ...rest } = secao;
    return { ...rest, ...(original?.imagem ? { imagem: original.imagem } : {}), layout, filhos: ordem.slice(0, LAYOUTS[layout].max), ...extra };
  };
  const n = filhos.length;
  // Controle (#208) filtra/ajusta os vizinhos: fica em cima, na ordem dada, em pilha.
  if (filhos.some((f) => CONTROLES.has(f.component))) return out('stack', filhos);
  if (temImagem && n === 2 && filhos.every((f) => CARTOES.has(f.component))) return out('overlay', filhos, { quebra: 'media' });
  if (n === 2 && largos.length === 1) return out('split', [...largos, ...compactos], { proporcao: '2:1', quebra: 'larga' });
  if (largos.length === 1 && compactos.length >= 2) return out('bento', [...largos, ...compactos], { quebra: 'media' });
  if (!largos.length) return out(n === 2 || filhos.every((f) => CARTOES.has(f.component)) ? 'row' : 'grid', compactos, { quebra: 'estreita', alinhar: 'esticar' });
  return out('stack', [...largos, ...compactos]);
}

// Secao que perdeu filhos (orçamento, números fora da matéria, nicho) ou a imagem: se o layout não comporta mais,
// o código escolhe outro. Overlay só com cartões e imagem (texto sobre imagem só em painel opaco e curto).
export function ajustaLayout(s) {
  const l = Object.hasOwn(LAYOUTS, s?.layout) ? LAYOUTS[s.layout] : null;
  if (!l || !Array.isArray(s.filhos) || s.filhos.length < 2) return s;
  const n = s.filhos.length;
  const overlayRuim = l.imagem && (!(s.imagem?.url || s.imagem?.pedido) || !s.filhos.every((f) => CARTOES.has(f.component)));
  return overlayRuim || n < l.min || n > l.max ? escolherLayout(overlayRuim ? { ...s, imagem: undefined } : s, s) : s;
}


// #148: componentes com slot de imagem (prop `imagem`), pedida pela IA e resolvida na geração; sem imagem, o bloco fica igual.
export const IMAGEM_PROMPT = 'Os blocos Secao, FichaJogo, FichaTitulo, Numeros, Citacao, Destaques, Variacao e Diagrama aceitam "imagem":{"pedido":{"entidade":"jogo, filme, pessoa ou produto citado","tipo":"game|film|series|anime|person|character|company|product|event|concept","enquadramento":"wide|portrait|closeup|product|group|scene|keyart","alt":"o que a imagem mostra"}} (no máximo 2 por matéria; nunca escreva URL, o site busca a imagem com crédito)';
// #199: "figura" é a imagem essencial de um bloco de mídia (sem ela o bloco não existe). Mesmo caminho do slot: a IA só
// pede (entidade citada, versão, enquadramento), a biblioteca/agente visual (#145-#147) resolve na geração com crédito e
// licença. Coordenadas de ponto (x, y de 0 a 1) nunca vêm da IA: só do código ou do /admin.
export const FIGURA_PROMPT = '"figura":{"pedido":{"entidade":"jogo, filme, pessoa ou produto citado","versao":"edição ou versão citada, se houver (ex.: remake, PS5)","tipo":"game|film|series|anime|person|character|company|product|event|concept","enquadramento":"wide|scene|keyart|product|portrait","alt":"o que a imagem mostra"}} (nunca URL nem coordenada)';
export const FIGURA_BLOCKS = new Set(['ImagemAnotada', 'ComparacaoImagens', 'Camadas', 'Storyboard', 'Panorama', 'Quadrinhos']);
export const MEDIA_SLOT = new Set(['Secao', 'FichaJogo', 'FichaTitulo', 'Numeros', 'Citacao', 'Destaques', 'Variacao', 'Diagrama']);

/**
 * origem: 'ia' (a IA pode propor; validado contra a fonte) ou 'codigo' (só o pipeline grava, ex.: Trailer).
 * value: ordem de valor informativo no plano (menor = mais valioso).
 * props: esquema descritivo (tipo: string | number | string[] | object[] | blocks).
 * @type {Record<string, { primitive: string, intents: string[], niches: string[], origem: 'ia'|'codigo', interactive: boolean, v1?: boolean, value: number, props: Record<string,string> }>}
 */
export const COMPONENTS = {
  Barras: { primitive: 'chart', intents: ['comparar', 'quantificar'], niches: ALL, origem: 'ia', interactive: false, v1: true, value: 1,
    props: { titulo: 'string', unidade: 'string', itens: 'object[]{rotulo,valor:number}', fonte: 'string', periodo: 'string' } },
  Serie: { primitive: 'chart', intents: ['quantificar', 'cronologia'], niches: ALL, origem: 'ia', interactive: false, value: 0.5,
    props: { titulo: 'string', unidade: 'string', pontos: 'object[]{rotulo,valor:number}', fonte: 'string', periodo: 'string' } },
  Tabela: { primitive: 'grid', intents: ['comparar'], niches: ALL, origem: 'ia', interactive: true, v1: true, value: 2,
    estado: { liga: { filtro: 'opcao' } },
    props: { titulo: 'string', colunas: 'string[]', linhas: 'string[][]' } },
  FichaJogo: { primitive: 'card', intents: ['ficha'], niches: ['games'], origem: 'ia', interactive: false, v1: true, value: 3,
    props: { nome: 'string', plataformas: 'string[]', lancamento: 'string', desenvolvedora: 'string', publicadora: 'string', genero: 'string' } },
  FichaTitulo: { primitive: 'card', intents: ['ficha'], niches: MIDIA, origem: 'ia', interactive: false, value: 4,
    props: { nome: 'string', tipo: 'filme|serie|anime|documentario', estreia: 'string', onde: 'string', direcao: 'string', criacao: 'string', plataformas: 'string[]', classificacao: 'string', temporadas: 'string', episodios: 'string', genero: 'string' } },
  // #206: data ISO calculada pelo código (iso), agenda (.ics) e horário no fuso do leitor só no navegador.
  Calendario: { primitive: 'timeline', intents: ['cronologia'], niches: ALL.filter((n) => n !== 'tech_ai'), origem: 'ia', interactive: true, value: 5,
    props: { titulo: 'string', itens: 'object[]{nome,data,iso? (só código),onde:string[],horario?,fuso?,status?:adiado}' } },
  Contagem: { primitive: 'state', intents: ['cronologia'], niches: ALL.filter((n) => n !== 'tech_ai'), origem: 'ia', interactive: true, value: 5.5,
    props: { titulo: 'string', nome: 'string', data: 'string (data completa como na fonte)', horario: 'string', fuso: 'string' } },
  Cronologia: { primitive: 'timeline', intents: ['cronologia'], niches: ALL, origem: 'ia', interactive: true, value: 6,
    // #206: modo "narrativa" (leitura por rolagem, ScrollNarrative) decidido pelo plano visual; iso só do código.
    props: { titulo: 'string', modo: 'lista|narrativa (só código)', eventos: 'object[]{data,iso? (só código),texto}' } },
  Maratona: { primitive: 'selector', intents: ['ordenar', 'cronologia'], niches: ['games', ...MIDIA], origem: 'ia', interactive: true, value: 5.7,
    props: { titulo: 'string', ordem: 'lancamento|cronologica', itens: 'object[]{nome,ano?,onde?,slug? (só código)}' } },
  Elenco: { primitive: 'grid', intents: ['pessoas'], niches: ['games', ...MIDIA], origem: 'ia', interactive: false, value: 7,
    props: { titulo: 'string', pessoas: 'object[]{nome,papel,foto?:{url,credito,pagina,licenca?} (só código: TMDB ou Commons livre)}' } },
  Personagens: { primitive: 'grid', intents: ['pessoas'], niches: ['games', ...MIDIA], origem: 'ia', interactive: false, value: 7.5,
    props: { titulo: 'string', itens: 'object[]{nome,descricao,relacao?:{com,tipo}}' } },
  Comparacao: { primitive: 'grid', intents: ['comparar'], niches: ['games', 'filmes', 'animes', 'tech_ai'], origem: 'ia', interactive: false, v1: true, value: 8,
    props: { titulo: 'string', esquerda: 'object{rotulo,itens:string[]}', direita: 'object{rotulo,itens:string[]}' } },
  Numeros: { primitive: 'card', intents: ['quantificar'], niches: ALL, origem: 'ia', interactive: false, v1: true, value: 9,
    props: { itens: 'object[]{valor,rotulo}', porAssunto: 'boolean' } },
  // #138: impactos por público (o que muda, para quem, limitação) conferidos na fonte; dimensão decidida pelo código.
  Destaques: { primitive: 'card', intents: ['resumir'], niches: ALL, origem: 'ia', interactive: false, v1: true, value: 10,
    props: { titulo: 'string', itens: 'string[]', impactos: 'object[]{publico,muda,limitacao?,dimensao (só código)}' },
    prompt: '{"component":"Destaques","titulo":"Em resumo","itens":["2 a 5 frases curtas com os pontos principais, com suas palavras"],"impactos":[{"publico":"quem é afetado, como a notícia diz (ex.: assinantes do Game Pass)","muda":"o que muda para esse público, com suas palavras","limitacao":"restrição citada (só, exceto, a partir de), se houver"}]} (impactos opcionais, 2 a 4, só consequências que a notícia diz; não repita os itens)' },
  Quiz: { primitive: 'form', intents: ['interagir'], niches: ALL, origem: 'ia', interactive: true, value: 11,
    props: { titulo: 'string', perguntas: 'object[]{pergunta,opcoes:string[],correta:number,explicacao}' } },
  // #205 (PollBattle): com exatamente 2 opções o código marca formato "duelo" (frente a frente); votos reais em poll_votes.
  Enquete: { primitive: 'form', intents: ['interagir'], niches: ALL, origem: 'ia', interactive: true, value: 12,
    props: { pergunta: 'string', opcoes: 'string[]', formato: 'lista|duelo (só código)' } },
  Ranking: { primitive: 'chart', intents: ['ordenar'], niches: ALL, origem: 'ia', interactive: false, value: 2.5,
    props: { titulo: 'string', unidade: 'string', destaque: 'string', itens: 'object[]{nome,valor?}' } },
  // #143: escala, tipo (agregador/veículo), dimensões de um avaliador citado e média só com pesos da fonte (código).
  Notas: { primitive: 'card', intents: ['avaliar'], niches: ['games', 'filmes', 'animes', 'tech_ai'], origem: 'ia', interactive: false, value: 3.5,
    props: { titulo: 'string', itens: 'object[]{veiculo,nota,escala/pct/tipo (só código)}', avaliador: 'string', dimensoes: 'object[]{nome,nota,peso?}', media: 'number (só código)' },
    prompt: '{"component":"Notas","titulo":"Notas da crítica","itens":[{"veiculo":"site ou agregador citado","nota":"nota como está na notícia, ex.: 92 ou 9/10"}],"avaliador":"veículo das notas por critério, se houver","dimensoes":[{"nome":"critério citado (gráficos, jogabilidade)","nota":"nota do critério como na notícia","peso":"peso em %, só se a notícia der"}]} (só notas atribuídas a quem deu; nunca nota própria nem peso inventado)' },
  Precos: { primitive: 'grid', intents: ['comparar', 'quantificar'], niches: ['games', 'tech_ai', 'cultura_pop'], origem: 'ia', interactive: false, value: 4.5,
    props: { titulo: 'string', itens: 'object[]{rotulo,valor}' } },
  Citacao: { primitive: 'card', intents: ['citar'], niches: ALL, origem: 'ia', interactive: false, value: 9.5,
    // #206: contexto (ocasião) e data na mesma frase do autor na fonte, num popover sem JS (<details>).
    props: { texto: 'string', original: 'string', autor: 'string', cargo: 'string', contexto: 'string', data: 'string' } },
  // #85: status de cada afirmação decidido pelo código a partir da frase da fonte (nunca percentual de confiança).
  Rumores: { primitive: 'state', intents: ['apurar'], niches: ALL, origem: 'ia', interactive: false, value: 5.5,
    props: { titulo: 'string', itens: 'object[]{afirmacao,status:confirmado|rumor|especulacao|desmentido,fonte?,data?}' } },
  // #86: requisitos oficiais por nível; cada valor no trecho da fonte do nível. Sem FPS estimado.
  Requisitos: { primitive: 'grid', intents: ['ficha', 'comparar'], niches: ['games', 'tech_ai'], origem: 'ia', interactive: false, value: 4.2,
    props: { titulo: 'string', jogo: 'string', niveis: 'object[]{nome,so?,cpu?,gpu?,ram?,vram?,armazenamento?,resolucao?,fps?}' } },
  // #89: recomendações explicáveis (motivo) com filtros por gênero/plataforma/duração; link para a busca interna.
  Recomendacoes: { primitive: 'selector', intents: ['recomendar'], niches: ALL, origem: 'ia', interactive: true, value: 6.5,
    props: { titulo: 'string', base: 'string', itens: 'object[]{nome,motivo,genero?,duracao?,plataformas?:string[]}' } },
  // #88: episódios com data conferida, onde assistir (serviço/região) e resumo com spoiler opt-in (<details>).
  Episodios: { primitive: 'timeline', intents: ['cronologia', 'ficha'], niches: ['filmes', 'animes', 'cultura_pop'], origem: 'ia', interactive: false, value: 5.2,
    props: { titulo: 'string', serie: 'string', onde: 'object[]{servico,regiao?,data?}', itens: 'object[]{numero?,titulo,data?,resumo?,spoiler:boolean}' } },
  // #91: premiações; indicados no trecho da categoria, vencedor só com "venceu/ganhou" na frase da fonte ou platina no pódio.
  Premiacao: { primitive: 'grid', intents: ['ordenar', 'resumir'], niches: ALL, origem: 'ia', interactive: false, value: 2.8,
    props: { titulo: 'string', evento: 'string', data: 'string', destaque: 'string (só código)', categorias: 'object[]{categoria,indicados:string[],vencedor?}' } },
  // #92: preço em datas diferentes (valor e data na mesma frase da fonte); menor preço calculado pelo código.
  HistoricoPrecos: { primitive: 'chart', intents: ['quantificar', 'cronologia'], niches: ['games', 'tech_ai', 'cultura_pop'], origem: 'ia', interactive: false, value: 4.6,
    props: { titulo: 'string', produto: 'string', pontos: 'object[]{data,valor,loja?}', menor: 'string' } },
  // #87: guia com passos citados, dica da IA, spoiler opt-in e progresso local; patches/DLCs com data e mudanças conferidas.
  Guia: { primitive: 'form', intents: ['ordenar', 'interagir'], niches: ['games'], origem: 'ia', interactive: true, value: 6.2,
    props: { titulo: 'string', jogo: 'string', versao: 'string', plataforma: 'string', passos: 'object[]{nome,dica?,spoiler:boolean}' } },
  Patches: { primitive: 'timeline', intents: ['cronologia'], niches: ['games', 'tech_ai'], origem: 'ia', interactive: false, value: 5.8,
    props: { titulo: 'string', itens: 'object[]{versao,data?,mudancas?:string[]}' } },
  // #90: tier list do leitor com itens citados; só no navegador, compartilhada por link (#hash). Sem voto no servidor.
  TierList: { primitive: 'selector', intents: ['interagir'], niches: ALL, origem: 'ia', interactive: true, value: 12.5,
    props: { titulo: 'string', itens: 'string[]' } },
  // #83: objetos de um universo (armaduras, naves, equipamentos); dono e aparição só na mesma frase da fonte.
  // #205 (CollectibleTracker): com "colecao", o leitor marca o que tem (progresso só no navegador), busca e filtra por tipo.
  Objetos: { primitive: 'grid', intents: ['ficha', 'pessoas'], niches: ['games', ...MIDIA], origem: 'ia', interactive: true, value: 7.5,
    props: { titulo: 'string', universo: 'string', colecao: 'boolean', itens: 'object[]{nome,tipo?,descricao,dono?,aparece?}' }, },
  // #205 (Checklist): coisas a fazer ou ter, citadas na notícia, em qualquer nicho; progresso e reset só no navegador.
  Checklist: { primitive: 'form', intents: ['interagir', 'ordenar'], niches: ALL, origem: 'ia', interactive: true, value: 6.3,
    props: { titulo: 'string', contexto: 'string', itens: 'object[]{nome,detalhe?}' },
    prompt: '{"component":"Checklist","titulo":"Antes de jogar","contexto":"jogo, evento ou produto citado","itens":[{"nome":"tarefa, item ou requisito como a notícia diz","detalhe":"por que importa, com suas palavras"}]} (3 a 12 itens que a notícia manda fazer, levar, instalar ou conferir; passo de missão de jogo vai no Guia)' },
  // #205 (DecisionTree): perguntas com opções levam a uma resposta citada na notícia. Regras visíveis (caminho de cada
  // resposta) e árvore sem ciclo garantida pelo código: opção só aponta para pergunta posterior ou para um resultado.
  Decisao: { primitive: 'selector', intents: ['recomendar', 'interagir'], niches: ALL, origem: 'ia', interactive: true, value: 6.1,
    props: { titulo: 'string', perguntas: 'object[]{id,texto,opcoes:object[]{rotulo,proxima?:id,resultado?:number}}', resultados: 'object[]{nome,motivo}' },
    prompt: '{"component":"Decisao","titulo":"Qual edição escolher?","perguntas":[{"id":"p1","texto":"pergunta curta ao leitor","opcoes":[{"rotulo":"Sim","proxima":"p2"},{"rotulo":"Não","resultado":0}]},{"id":"p2","texto":"...","opcoes":[{"rotulo":"...","resultado":1},{"rotulo":"...","resultado":2}]}],"resultados":[{"nome":"edição, plano, versão ou obra citada","motivo":"por que serve para quem respondeu assim, com suas palavras"}]} (quando a notícia apresenta 2 a 6 opções que o leitor escolhe: edições, planos, versões, consoles ou por onde começar; 1 a 4 perguntas na ordem em que o leitor responde: opção leva a uma pergunta que vem DEPOIS na lista ou a um resultado (pergunta fora de ordem é descartada); nunca preço ou conteúdo que a notícia não diga)' },
  // #84: momentos de trailer/episódio com minutagem citada; tipo rotula o que é detalhe confirmado e o que é leitura/teoria.
  Cenas: { primitive: 'timeline', intents: ['mostrar', 'cronologia'], niches: ['games', ...MIDIA], origem: 'ia', interactive: false, value: 6.8,
    props: { titulo: 'string', obra: 'string', itens: 'object[]{tempo,descricao,tipo:detalhe|easter-egg|referencia|teoria}' } },
  // #137: diferença e percentual calculados pelo código (quant.mjs); % vira pontos percentuais; base zero sem percentual.
  Variacao: { primitive: 'chart', intents: ['quantificar', 'comparar'], niches: ALL, origem: 'ia', interactive: false, value: 0.8,
    props: { titulo: 'string', antes: 'string (rótulo: ano, versão, produto)', depois: 'string', unidade: 'string', itens: 'object[]{metrica,antes:number,depois:number,unidade?}', fonte: 'string', periodo: 'string' },
    prompt: '{"component":"Variacao","titulo":"...","antes":"rótulo do valor antigo como na notícia (ano, versão, produto)","depois":"rótulo do valor novo","itens":[{"metrica":"o que mede","antes":80,"depois":120,"unidade":"ex.: milhões, fps, %, segundos"}]} (1 a 4 métricas com os dois valores citados na notícia; não calcule nada, o site calcula a diferença e o percentual)' },
  // #137: proporção (anel) ou distribuição com denominador comum; soma > 100% rejeitada, resto "Não detalhado" calculado.
  Proporcao: { primitive: 'chart', intents: ['quantificar'], niches: ALL, origem: 'ia', interactive: false, value: 1.5,
    props: { titulo: 'string', base: 'string (denominador)', itens: 'object[]{rotulo,valor:number (0-100)}', fonte: 'string', periodo: 'string' },
    prompt: '{"component":"Proporcao","titulo":"...","base":"do que é o percentual, ex.: jogadores da Steam","itens":[{"rotulo":"parte","valor":42}]} (1 percentual, ou 2 a 8 partes do mesmo total, todos com % na notícia; não complete o que falta)' },
  // Douglas, 15/12: medidor de avaliação (nota de agregador num arco, com a nota de estreia se a notícia der).
  Medidor: { primitive: 'card', intents: ['avaliar'], niches: ALL, origem: 'ia', interactive: false, value: 1.2,
    props: { titulo: 'string', escala: 'number (só se a notícia disser)', itens: 'object[]{fonte,nota:number,estreia?:number}' },
    prompt: '{"component":"Medidor","titulo":"...","itens":[{"fonte":"Metacritic","nota":98,"estreia":99}]} (1 a 3 notas de agregador ou veículo citadas na notícia, como Metacritic, OpenCritic, IMDb ou Rotten Tomatoes; estreia só se a notícia der a nota de lançamento e a atual; escala só se a notícia disser, ex.: de 0 a 10)' },
  // Douglas, 15/12: barras empilhadas (cada item dividido nas mesmas partes; total de cada barra calculado pelo código).
  BarrasEmpilhadas: { primitive: 'chart', intents: ['quantificar', 'comparar'], niches: ALL, origem: 'ia', interactive: false, value: 0.5,
    props: { titulo: 'string', unidade: 'string', partes: 'string[] (2-5)', itens: 'object[]{rotulo,valores:number[]}', fonte: 'string', periodo: 'string' },
    prompt: '{"component":"BarrasEmpilhadas","titulo":"...","unidade":"ex.: milhões de cópias","partes":["PS5","Xbox"],"itens":[{"rotulo":"item citado","valores":[10,5]}]} (2 a 8 itens, cada um dividido nas MESMAS 2 a 5 partes citadas na notícia, como vendas por plataforma de cada jogo ou bilheteria por região de cada filme; todos os valores citados; o site soma o total)' },
  // #141: simulador declarativo (fórmula só com + - * / e parênteses, formula.mjs); constantes citadas, entradas = premissas.
  Simulador: { primitive: 'form', intents: ['interagir', 'quantificar'], niches: ALL, origem: 'ia', interactive: true, value: 6.4,
    estado: { liga: { $entradas: 'numero' } },
    props: { titulo: 'string', constantes: 'object[]{id,rotulo,valor:number,unidade?}', entradas: 'object[]{id,rotulo,unidade?,padrao:number,min?,max?,passo?}', formula: 'string (+ - * / e parênteses sobre os ids)', resultado: 'object{rotulo,unidade?}', premissas: 'string[]', fonte: 'string', grafico: 'string (id da entrada no eixo x; curva calculada pelo código)' },
    prompt: '{"component":"Simulador","titulo":"Simule o custo","constantes":[{"id":"preco","rotulo":"preço por milhão de tokens","valor":3,"unidade":"US$"}],"entradas":[{"id":"milhoes","rotulo":"milhões de tokens por mês","padrao":10,"min":0,"max":1000}],"formula":"milhoes * preco","resultado":{"rotulo":"Custo por mês","unidade":"US$"},"premissas":["o que o leitor deve saber sobre a conta"],"grafico":"milhoes"} (no máximo 1; "grafico" = id da entrada para desenhar a curva do resultado, opcional; só quando a notícia dá preço, consumo ou taxa que o leitor multiplicaria; constantes com valor citado; fórmula só com + - * / e parênteses)' },
  // #142: nós e conexões citados; níveis calculados pelo código; sem JS vira lista por etapa com <details>.
  // #204: tipo hierarquia (TreeView, lista aninhada), rede (NetworkGraph, SVG + lista de relações tipadas) e
  // habilidades (SkillTree, o leitor monta a build respeitando pré-requisitos). A forma final é decidida pelo código.
  Diagrama: { primitive: 'diagram', intents: ['explicar'], niches: ALL, origem: 'ia', interactive: true, value: 5.9,
    props: { titulo: 'string', tipo: 'fluxo|arquitetura|hierarquia|rede|habilidades', nos: 'object[]{id,rotulo,detalhe?,custo? (habilidades),nivel (só código)}', conexoes: 'object[]{de,para,rotulo?,tipo? (rede: parente|aliado|rival|pertence|depende)}' },
    prompt: '{"component":"Diagrama","titulo":"Como funciona","tipo":"fluxo|arquitetura|hierarquia|rede|habilidades","nos":[{"id":"a","rotulo":"etapa, parte, empresa, personagem ou habilidade citada na notícia","detalhe":"o que faz, com suas palavras","custo":"só em habilidades: custo citado, ex.: 2 pontos"}],"conexoes":[{"de":"a","para":"b","rotulo":"verbo curto, opcional","tipo":"só em rede: parente|aliado|rival|pertence|depende"}]} (3 a 10 nós e 2 a 15 conexões que a notícia descreve; fluxo/arquitetura para processo ou pipeline; hierarquia para quem está abaixo de quem, como empresa e estúdios ou divisões, de = acima; rede para relações entre empresas, times ou facções; habilidades para árvore de talentos ou skills de um jogo, de = pré-requisito; datas vão na Cronologia)' },
  // #204: chaveamento de torneio. Vencedor, placar, estado do confronto, eliminados e campeão são decididos pelo código.
  Chaveamento: { primitive: 'diagram', intents: ['competir'], niches: ['games', ...MIDIA], origem: 'ia', interactive: false, value: 5.2,
    props: { titulo: 'string', torneio: 'string', fases: 'object[]{nome,partidas:object[]{a,b,placar? (só código),vencedor? (só código),data?,estado (só código)}}', campeao: 'string (só código)' },
    prompt: '{"component":"Chaveamento","titulo":"Chaveamento","torneio":"campeonato citado","fases":[{"nome":"quartas de final, semifinal ou final, como a notícia diz","partidas":[{"a":"time ou jogador citado","b":"adversário citado","data":"se citada"}]}]} (2 ou mais confrontos de um torneio, na ordem das fases; o site decide vencedor e placar pela notícia; não complete confrontos que a notícia não cita)' },
  // #204: draft (e-sports ou liga). Ordem e quadro por equipe pelo código; o leitor reproduz passo a passo.
  Draft: { primitive: 'selector', intents: ['competir', 'ordenar'], niches: ['games', 'cultura_pop'], origem: 'ia', interactive: true, value: 6.3,
    props: { titulo: 'string', evento: 'string', picks: 'object[]{numero?,equipe,acao:escolha|veto,escolha}' },
    prompt: '{"component":"Draft","titulo":"Como foi o draft","evento":"partida, liga ou draft citado","picks":[{"numero":1,"equipe":"time citado","acao":"escolha|veto","escolha":"jogador, campeão, herói ou personagem citado"}]} (3 a 20 escolhas ou vetos que a notícia lista, com a equipe de cada um; número só se a notícia diz; veto só se a notícia diz que foi banido ou vetado)' },
  // Abas de informação (Secao layout "abas"): sinopse com as palavras da IA, cada frase sustentada por uma frase da fonte.
  Sinopse: { primitive: 'card', intents: ['resumir'], niches: ['games', ...MIDIA], origem: 'ia', interactive: false, value: 4.1,
    props: { titulo: 'string', obra: 'string', texto: 'string (1 a 4 frases)' },
    prompt: '{"component":"Sinopse","obra":"filme, série, anime ou jogo citado","texto":"1 a 4 frases sobre a história ou a premissa, com suas palavras, só o que a notícia conta"} (sem spoiler que a notícia não dê; nunca copie frases)' },
  // Onde assistir: serviço, cinema ou canal citado; região e data só se citadas junto.
  OndeAssistir: { primitive: 'card', intents: ['ficha'], niches: MIDIA, origem: 'ia', interactive: false, value: 4.3,
    props: { titulo: 'string', obra: 'string', itens: 'object[]{servico,regiao?,data?}' },
    prompt: '{"component":"OndeAssistir","obra":"título citado","itens":[{"servico":"streaming, cinema ou canal citado","regiao":"se citada","data":"desde quando, se citada"}]} (1 a 6, só o que a notícia diz)' },
  // #208 (mapas): InteractiveMap + MapMarker + MapLayer num bloco só. Lugares reais citados; coordenadas só do
  // código (Wikidata, CC0), base Natural Earth (domínio público) em /a2ui/mundo.svg; lista numerada = alternativa
  // em texto. Camadas filtráveis por um Controle (runtime #208). SpatialExplorer = lista e mapa ligados (ilha).
  Mapa: { primitive: 'grid', intents: ['lugares'], niches: ALL, origem: 'ia', interactive: true, value: 5.2,
    estado: { liga: { camada: 'opcao' } },
    props: { titulo: 'string', locais: 'object[]{nome,descricao?,camada?,geo?:{lat,lon,fonte,pagina} (só código, Wikidata)}' },
    prompt: '{"component":"Mapa","titulo":"...","locais":[{"nome":"cidade, país, estádio ou lugar real citado","descricao":"o que acontece ali, com suas palavras","camada":"tipo do lugar, se a notícia separa (ex.: show, loja, sede)"}]} (2 a 12 lugares reais citados, quando a notícia fala de vários lugares: turnê, eventos, sedes, filmagens; sem coordenadas, o site põe)' },
  // #197: acordeão (<details>, todos fechados; SSR com o conteúdo no HTML). Rótulo: título do bloco ou o do código.
  // O motor guarda nele os blocos que não couberam no orçamento visual ("Mais detalhes").
  Acordeao: { primitive: 'selector', intents: [], niches: ALL, origem: 'ia', interactive: false, value: 99,
    container: { kind: 'navegacao', min: 2, max: 5, contem: ['folha', 'layout'], visivel: 'nenhum', rotulo: 'titulo' },
    props: { titulo: 'string', filhos: 'blocks (2 a 5 painéis fechados)' },
    prompt: '{"component":"Acordeao","titulo":"...","filhos":[2 a 5 blocos de apoio que o leitor abre se quiser]} (para detalhes secundários; o essencial fica fora)' },
  // #197: carrossel (rolagem horizontal com scroll-snap, sem JS; todos os painéis no HTML, links 1..N).
  Carrossel: { primitive: 'gallery', intents: [], niches: ALL, origem: 'ia', interactive: false, value: 99,
    container: { kind: 'navegacao', min: 2, max: 6, contem: ['folha'], visivel: 'primeiro', rotulo: 'titulo' },
    props: { titulo: 'string', filhos: 'blocks (2 a 6 cartões, um de cada componente)' },
    prompt: '{"component":"Carrossel","titulo":"...","filhos":[2 a 6 blocos curtos de tipos diferentes, como Numeros, Citacao e Ranking]} (cartões vistos um por vez; um de cada componente)' },
  // #197: passos (Stepper): painéis numerados em ordem, rádios + CSS como as Abas, com "Próximo" em cada painel.
  Passos: { primitive: 'timeline', intents: [], niches: ALL, origem: 'ia', interactive: false, value: 99,
    container: { kind: 'navegacao', min: 2, max: 8, contem: ['folha', 'layout'], visivel: 'primeiro', rotulo: 'titulo' },
    props: { titulo: 'string', filhos: 'blocks (2 a 8 etapas em ordem)' },
    prompt: '{"component":"Passos","titulo":"...","filhos":[2 a 8 blocos em ordem, um por etapa, cada um com "titulo" da etapa]} (quando a notícia explica algo em etapas: como assistir, como jogar, como funciona)' },
  // #208: controle do leitor (número ou opção) que publica uma variável lida por outros blocos (filtro da Tabela,
  // entrada do Simulador, aba das Abas). Sem leitor válido, some. Valores são premissas ou rótulos já conferidos.
  Controle: { primitive: 'form', intents: ['interagir'], niches: ALL, origem: 'ia', interactive: true, value: 6.3,
    estado: { publica: { tipoDe: 'tipo', inicialDe: 'inicial', opcoesDe: 'opcoes' }, emite: ['alterar'], soPublica: true },
    props: { rotulo: 'string', var: 'string (id)', tipo: 'numero|opcao', inicial: 'number|string', min: 'number', max: 'number', passo: 'number', unidade: 'string', opcoes: 'string[] (2 a 6)' },
    prompt: '{"component":"Controle","rotulo":"o que o leitor escolhe","var":"id_curto","tipo":"numero|opcao","inicial":10,"min":0,"max":100,"opcoes":["só no tipo opcao: 2 a 6 valores que aparecem numa coluna da Tabela ou nomes das Abas"]} (no máximo 1; só quando outro bloco lê o valor: na Tabela "ligacoes":{"filtro":"id_curto"}, no Simulador "ligacoes":{"<id da entrada>":"id_curto"}, nas Abas "ligacoes":{"aba":"id_curto"})' },
  // #203 (contrato: docs/a2ui-composicao.md seção 15). Código e terminal são texto citado na fonte: nada é executado.
  // Diff, PPI, proporção, área de gamut, memória livre e resultado de fórmula são calculados pelo código.
  Codigo: { primitive: 'code', intents: ['explicar', 'mostrar'], niches: ['tech_ai', 'games'], origem: 'ia', interactive: true, value: 5.6,
    props: { titulo: 'string', modo: 'bloco|abas|diff|passos', arquivos: 'object[]{nome?,linguagem?,codigo} (1 a 4; diff = antes e depois)', passos: 'object[]{linha:number,texto}', diff: 'object[]{tipo:igual|add|del,texto} (só código)' },
    prompt: '{"component":"Codigo","titulo":"...","modo":"bloco|abas|diff|passos","arquivos":[{"nome":"arquivo ou versão, se citado","linguagem":"ex.: python, bash, json","codigo":"trecho de código copiado exatamente como está na notícia, com quebras de linha"}],"passos":[{"linha":1,"texto":"o que essa linha faz, com suas palavras"}]} (só quando a notícia mostra código; abas = 2 a 4 arquivos ou linguagens; diff = 2 arquivos, antes e depois; passos = explicação linha a linha de 1 arquivo; nunca escreva código que não está na notícia)' },
  Terminal: { primitive: 'code', intents: ['explicar', 'mostrar'], niches: ['tech_ai', 'games'], origem: 'ia', interactive: true, value: 6,
    props: { titulo: 'string', comandos: 'object[]{tipo:comando|saida,texto}' },
    prompt: '{"component":"Terminal","titulo":"No terminal","comandos":[{"tipo":"comando","texto":"comando como está na notícia, sem o $"},{"tipo":"saida","texto":"saída citada, se houver"}]} (2 a 12 linhas, só comandos e saídas que a notícia mostra; o site só exibe, nada é executado)' },
  Formula: { primitive: 'card', intents: ['quantificar'], niches: ALL, origem: 'ia', interactive: false, value: 6.6,
    props: { titulo: 'string', expressao: 'string (+ - * / e parênteses sobre os ids)', variaveis: 'object[]{id,rotulo,valor:number,unidade?}', resultado: 'object{rotulo,unidade?,valor (só código)}' },
    prompt: '{"component":"Formula","titulo":"De onde vem o número","expressao":"nucleos * clock * 2","variaveis":[{"id":"nucleos","rotulo":"o que é, como na notícia","valor":3072,"unidade":"se houver"}],"resultado":{"rotulo":"o que a conta dá","unidade":"ex.: TFLOPS"}} (no máximo 1; só quando a notícia dá todos os valores de uma conta que explica um número; o site calcula e confere o resultado)' },
  Telas: { primitive: 'chart', intents: ['comparar', 'ficha'], niches: ['tech_ai', 'games'], origem: 'ia', interactive: true, value: 4.4,
    estado: { liga: { distancia: 'numero' } },
    props: { titulo: 'string', itens: 'object[]{nome,polegadas:number,largura:number,altura:number,ppi/proporcao/longoCm/curtoCm (só código)}' },
    prompt: '{"component":"Telas","titulo":"...","itens":[{"nome":"aparelho citado","polegadas":6.3,"largura":2622,"altura":1206}]} (1 a 4 telas com diagonal e resolução citadas; o site calcula densidade, proporção e tamanho e desenha em escala)' },
  Gamut: { primitive: 'chart', intents: ['comparar'], niches: ['tech_ai', 'games'], origem: 'ia', interactive: true, value: 4.7,
    props: { titulo: 'string', itens: 'object[]{produto?,espaco:sRGB|DCI-P3|Adobe RGB|Rec. 2020,cobertura:number (%)}' },
    prompt: '{"component":"Gamut","titulo":"Cores que a tela alcança","itens":[{"produto":"tela ou aparelho citado","espaco":"sRGB|DCI-P3|Adobe RGB|Rec. 2020","cobertura":98}]} (1 a 6 coberturas em % citadas; o site desenha os espaços com as coordenadas oficiais)' },
  Memoria: { primitive: 'chart', intents: ['quantificar'], niches: ['tech_ai', 'games'], origem: 'ia', interactive: false, value: 4.9,
    props: { titulo: 'string', unidade: 'string', total: 'object{rotulo,valor:number}', partes: 'object[]{rotulo,valor:number,pct (só código)}', livre: 'number (só código)' },
    prompt: '{"component":"Memoria","titulo":"Para onde vai a memória","unidade":"GB","total":{"rotulo":"memória total citada","valor":16},"partes":[{"rotulo":"uso citado (sistema, jogo, modelo)","valor":3.5}]} (1 a 6 partes na mesma unidade do total, todas citadas; o site calcula o que sobra)' },
  Tokens: { primitive: 'code', intents: ['explicar'], niches: ['tech_ai'], origem: 'ia', interactive: false, value: 6.1,
    props: { titulo: 'string', modelo: 'string', texto: 'string', tokens: 'string[] (só se a notícia mostra a divisão)', real: 'boolean (só código)', janela: 'number' },
    prompt: '{"component":"Tokens","titulo":"Como o modelo lê o texto","modelo":"modelo citado","texto":"frase de exemplo copiada da notícia","tokens":["só se a notícia mostra a divisão em tokens"],"janela":200000} (no máximo 1, só em notícia sobre modelo de IA que fala de tokens; janela = contexto em tokens, se citado)' },
  Especificacoes: { primitive: 'grid', intents: ['ficha'], niches: ['tech_ai', 'games'], origem: 'ia', interactive: false, value: 4,
    props: { titulo: 'string', produto: 'string', grupos: 'object[]{nome,itens:object[]{rotulo,valor}}' },
    prompt: '{"component":"Especificacoes","titulo":"Ficha técnica","produto":"aparelho, placa ou modelo citado","grupos":[{"nome":"Tela|Processador|Memória|Bateria|Câmeras|Conectividade ...","itens":[{"rotulo":"atributo","valor":"valor como está na notícia"}]}]} (2 a 6 grupos, só especificações citadas; para requisitos de jogo use Requisitos)' },
  // #206 LiveBlog: cobertura ao vivo. Cada entrada com as palavras da IA, sustentada por uma frase da fonte; hora só se
  // citada na mesma frase. Carimbos (em, inicio, atualizado) e status são do código; o site atualiza com cache (60 s).
  AoVivo: { primitive: 'timeline', intents: ['narrar'], niches: ALL, origem: 'ia', interactive: true, value: 0.2,
    props: { titulo: 'string', evento: 'string', status: 'ao-vivo|encerrado (só código)', inicio: 'ISO (só código)', atualizado: 'ISO (só código)', entradas: 'object[]{hora?,texto,em? (ISO, só código)}' },
    prompt: '{"component":"AoVivo","evento":"nome do evento que a notícia cobre ao vivo","entradas":[{"hora":"14h32, só se a notícia der a hora daquele fato","texto":"o que aconteceu, 1 ou 2 frases com suas palavras"}]} (só em cobertura ao vivo, minuto a minuto, de evento acontecendo agora, como apresentação, premiação ou jogo; 2 a 20 entradas, da mais nova para a mais antiga)' },
  // #206 SpoilerReveal: revelação opt-in (<details>), aviso escrito pelo código conforme o tipo.
  Spoiler: { primitive: 'state', intents: ['resumir'], niches: ['games', ...MIDIA], origem: 'ia', interactive: false, value: 6.6,
    props: { obra: 'string', tipo: 'final|trama|episodio|personagem', texto: 'string (1 a 4 frases)' },
    prompt: '{"component":"Spoiler","obra":"título citado","tipo":"final|trama|episodio|personagem","texto":"1 a 4 frases com suas palavras sobre o que a notícia revela"} (só quando a notícia revela final, reviravolta ou destino de personagem; o site esconde até o leitor pedir)' },
  // #206 StoryExplorer: a mesma notícia por ângulos pré-produzidos na geração (rótulo do código), abas com rádios + CSS.
  Perspectivas: { primitive: 'selector', intents: ['explicar', 'narrar'], niches: ALL, origem: 'ia', interactive: false, value: 4.4,
    props: { titulo: 'string', angulos: 'object[]{angulo:contexto|bastidores|repercussao|proximos-passos|historico,texto}' },
    prompt: '{"component":"Perspectivas","titulo":"Entenda por ângulos","angulos":[{"angulo":"contexto|bastidores|repercussao|proximos-passos|historico","texto":"1 a 3 frases com suas palavras, só o que a notícia conta sobre esse ângulo"}]} (2 a 4 ângulos diferentes, quando a notícia tem contexto, reação, bastidor ou próximo passo além do fato)' },
  // #206 InteractiveGlossary: termos citados na fonte, definição com as palavras da IA sustentada por frase com o termo.
  Glossario: { primitive: 'card', intents: ['explicar'], niches: ALL, origem: 'ia', interactive: true, value: 6.1,
    props: { titulo: 'string', termos: 'object[]{termo,definicao}' },
    prompt: '{"component":"Glossario","termos":[{"termo":"termo técnico, sigla ou jargão citado","definicao":"o que é, 1 frase com suas palavras, só como a notícia explica"}]} (2 a 8 termos que a notícia explica; termo que ela não explica fica de fora)' },
  // #198 Visualizações de dados (folhas 'chart'): SVG inline + tabela acessível com os mesmos dados, SSR, sem lib.
  // Valor menor que o do bloco que cada uma aprofunda (Serie, Barras, Variacao, Tabela): com os mesmos números, o plano
  // fica com a forma mais informativa e tira a outra (redundância). Cálculos em quant-charts.mjs.
  Linhas: { primitive: 'chart', intents: ['quantificar', 'cronologia'], niches: ALL, origem: 'ia', interactive: false, value: 0.4,
    props: { titulo: 'string', unidade: 'string', forma: 'linha|area', rotulos: 'string[] (períodos)', series: 'object[]{nome,valores:(number|null)[],tendencia (só código)}', fonte: 'string', periodo: 'string' },
    prompt: '{"component":"Linhas","titulo":"...","unidade":"ex.: milhões de unidades","forma":"linha|area","rotulos":["2023","2024","2025"],"series":[{"nome":"item citado (PS5)","valores":[20,25,null]},{"nome":"outro item (Switch)","valores":[15,14,12]}]} (2 a 4 itens com o mesmo número nos mesmos 3 a 12 períodos, como vendas de consoles por ano ou audiência de séries por semana; null quando a notícia não dá o valor; "area" só para total acumulado ou volume de 1 ou 2 itens)' },
  Radar: { primitive: 'chart', intents: ['comparar', 'avaliar'], niches: ALL, origem: 'ia', interactive: false, value: 1.7,
    props: { titulo: 'string', eixos: 'string[] (3 a 8 atributos)', series: 'object[]{nome,valores:number[]}', escala: 'number (citada ou inferida pelo código)', escalaInferida: 'boolean (só código)' },
    prompt: '{"component":"Radar","titulo":"...","escala":10,"eixos":["gráficos","jogabilidade","história"],"series":[{"nome":"jogo, produto ou personagem citado","valores":[9,8,7]}]} (1 a 3 itens com notas ou atributos nos mesmos 3 a 8 critérios, todos na mesma escala e citados na notícia, como notas por critério de dois jogos ou atributos de personagens; escala só se a notícia disser, ex.: de 0 a 10)' },
  MapaCalor: { primitive: 'chart', intents: ['quantificar', 'comparar'], niches: ALL, origem: 'ia', interactive: false, value: 1.8,
    props: { titulo: 'string', unidade: 'string', linhas: 'string[]', colunas: 'string[]', valores: '(number|null)[][]', calor: 'number[][] (níveis 0-4, só código)', min: 'number', max: 'number' },
    prompt: '{"component":"MapaCalor","titulo":"...","unidade":"...","linhas":["região, plataforma ou item"],"colunas":["mês, dia, faixa ou categoria"],"valores":[[12,15,null],[8,9,11]]} (2 a 10 linhas x 2 a 8 colunas do mesmo número, como vendas por região e mês ou jogadores por dia e horário; null quando a notícia não dá)' },
  Treemap: { primitive: 'chart', intents: ['quantificar'], niches: ALL, origem: 'ia', interactive: false, value: 0.95,
    props: { titulo: 'string', unidade: 'string', total: 'number (citado)', itens: 'object[]{rotulo,valor:number,calculado?}', fonte: 'string', periodo: 'string' },
    prompt: '{"component":"Treemap","titulo":"...","unidade":"ex.: milhões de dólares","total":100,"itens":[{"rotulo":"parte citada","valor":40}]} (3 a 12 partes em valor absoluto de um mesmo total, como receita por divisão ou orçamento por área; total só se a notícia disser o total; percentuais vão na Proporcao)' },
  Dispersao: { primitive: 'chart', intents: ['comparar', 'quantificar'], niches: ALL, origem: 'ia', interactive: false, value: 1.9,
    props: { titulo: 'string', x: 'object{rotulo,unidade}', y: 'object{rotulo,unidade}', pontos: 'object[]{rotulo,x:number,y:number}', correlacao: 'object{r,forca,sentido} (só código)' },
    prompt: '{"component":"Dispersao","titulo":"...","x":{"rotulo":"medida 1 (ex.: preço)","unidade":"R$"},"y":{"rotulo":"medida 2 (ex.: nota)","unidade":""},"pontos":[{"rotulo":"item citado","x":299,"y":88}]} (4 a 20 itens com as duas medidas citadas, quando a notícia relaciona uma coisa com outra, como preço e nota ou horas e vendas; o site calcula a correlação)' },
  Cascata: { primitive: 'chart', intents: ['quantificar', 'explicar'], niches: ALL, origem: 'ia', interactive: false, value: 0.7,
    props: { titulo: 'string', unidade: 'string', inicio: 'object{rotulo,valor}', passos: 'object[]{rotulo,valor:number (sinal do código)}', fim: 'object{rotulo,valor (só código),citado?}', fonte: 'string', periodo: 'string' },
    prompt: '{"component":"Cascata","titulo":"...","unidade":"...","inicio":{"rotulo":"ponto de partida citado","valor":100},"passos":[{"rotulo":"o que somou ou tirou","valor":-20}],"fim":{"rotulo":"resultado","valor":80}} (2 a 8 passos que levam de um valor a outro, como receita menos custos até o lucro ou jogadores que entraram e saíram; o site confere o sinal e a conta; fim.valor só se a notícia disser)' },
  Histograma: { primitive: 'chart', intents: ['quantificar'], niches: ALL, origem: 'ia', interactive: false, value: 0.9,
    props: { titulo: 'string', unidade: 'string', base: 'string', faixas: 'object[]{rotulo,valor:number}', total: 'number (só código)', moda: 'number (só código)', mediana: 'number (só código)' },
    prompt: '{"component":"Histograma","titulo":"...","unidade":"jogadores ou %","base":"do que é a distribuição, ex.: avaliações na Steam","faixas":[{"rotulo":"0 a 10 horas","valor":35}]} (3 a 12 faixas numéricas de um mesmo total, como horas jogadas, notas de 1 a 5 estrelas ou idade do público; o site ordena as faixas)' },
  // #207 Quantitativo e comércio. Radar e Waterfall (Cascata) acima; aqui custo detalhado, fluxos (Sankey) e cartões.
  CustoDetalhado: { primitive: 'chart', intents: ['quantificar', 'explicar'], niches: ALL, origem: 'ia', interactive: false, value: 0.85,
    props: { titulo: 'string', moeda: 'R$|US$|€|£', total: 'number (citado)', data: 'string (data do preço, se citada)', itens: 'object[]{rotulo,valor:number,calculado?}', fonte: 'string' },
    prompt: '{"component":"CustoDetalhado","titulo":"Para onde vai o preço","moeda":"R$","total":350,"data":"data do preço, se citada","itens":[{"rotulo":"impostos","valor":120}]} (3 a 12 partes em dinheiro de um preço ou custo, como impostos, taxa da loja e margem; valores com a moeda na notícia; o site calcula os percentuais e o que falta)' },
  Fluxos: { primitive: 'chart', intents: ['explicar', 'quantificar'], niches: ALL, origem: 'ia', interactive: false, value: 1.6,
    props: { titulo: 'string', unidade: 'string', fluxos: 'object[]{de,para,valor:number}', niveis: 'object[]{nome,nivel} (só código)', fonte: 'string' },
    prompt: '{"component":"Fluxos","titulo":"...","unidade":"ex.: milhões de jogadores","fluxos":[{"de":"origem citada","para":"destino citado","valor":12}]} (2 a 12 fluxos com origem, destino e valor na mesma frase da notícia, como jogadores que migraram de uma plataforma para outra ou receita que vai de um canal a um destino; sem ida e volta)' },
  Produto: { primitive: 'card', intents: ['ficha'], niches: ['games', 'tech_ai', 'cultura_pop'], origem: 'ia', interactive: false, value: 4.4,
    props: { titulo: 'string', nome: 'string', preco: 'number', moeda: 'R$|US$|€|£', data: 'string (data do preço, obrigatória)', loja: 'string', especificacoes: 'string[]' },
    prompt: '{"component":"Produto","nome":"produto citado","preco":4999,"moeda":"R$","data":"data do preço como está na notícia","loja":"loja citada, se houver","especificacoes":["até 6 especificações citadas, ex.: 16 GB de RAM"]} (no máximo 1, quando a notícia é sobre um produto à venda; preço só com data citada; nunca link, nota própria ou preço estimado)' },
  Download: { primitive: 'card', intents: ['ficha'], niches: ['games', 'tech_ai'], origem: 'ia', interactive: false, value: 8.5,
    props: { titulo: 'string', arquivo: 'string', url: 'string (https, copiada da notícia)', host: 'string (só código)', tipo: 'string (só código, pela extensão)', tamanho: 'string', editor: 'string' },
    prompt: '{"component":"Download","titulo":"Baixe o arquivo oficial","arquivo":"nome do arquivo","url":"endereço https completo do arquivo, copiado da notícia","tamanho":"ex.: 12 MB, se citado","editor":"quem publicou, se citado"} (no máximo 1, só quando a notícia traz o link de um arquivo oficial: PDF, ZIP, imagem, áudio; nunca instalador ou executável)' },
  // #199: imagem com pontos numerados (legenda sempre no HTML; marcador sobre a imagem só com coordenada do /admin).
  ImagemAnotada: { primitive: 'media', intents: ['mostrar', 'explicar'], niches: ALL, origem: 'ia', interactive: true, value: 6.6,
    props: { titulo: 'string', figura: 'object{pedido} (resolvida pelo código)', pontos: 'object[]{rotulo,texto,x?,y? (só /admin, 0 a 1)}' },
    prompt: `{"component":"ImagemAnotada","titulo":"...",${FIGURA_PROMPT},"pontos":[{"rotulo":"parte citada na notícia (ex.: capacete, mapa, botão)","texto":"o que a notícia diz dela, com suas palavras"}]} (2 a 6 pontos; quando a notícia descreve detalhes de um visual, traje, mapa, aparelho ou interface; nunca escreva posição)` },
  // #199: duas imagens equivalentes (mesmo enquadramento e proporção) com controle deslizante; sem JS, alterna por rádio.
  ComparacaoImagens: { primitive: 'media', intents: ['comparar', 'mostrar'], niches: ALL, origem: 'ia', interactive: true, value: 6.7,
    props: { titulo: 'string', camadas: 'object[2]{rotulo,figura}', legenda: 'string' },
    prompt: `{"component":"ComparacaoImagens","titulo":"...","camadas":[{"rotulo":"versão antiga, como na notícia (ex.: original de 2005)",${FIGURA_PROMPT}},{"rotulo":"versão nova",${FIGURA_PROMPT}}],"legenda":"o que mudou no visual, com suas palavras"} (no máximo 1; só quando a notícia compara o visual de duas versões: remake, remaster, antes e depois, redesign)` },
  // #199: explorador de camadas: 2 a 4 imagens equivalentes da mesma coisa (versões, plataformas, modos); rádio + CSS.
  Camadas: { primitive: 'media', intents: ['mostrar', 'comparar'], niches: ALL, origem: 'ia', interactive: false, value: 6.75,
    props: { titulo: 'string', camadas: 'object[]{rotulo,descricao?,figura} (2 a 4)' },
    prompt: `{"component":"Camadas","titulo":"...","camadas":[{"rotulo":"versão, plataforma ou modo citado","descricao":"o que muda nela, com suas palavras",${FIGURA_PROMPT}}]} (2 a 4 camadas da mesma coisa com o mesmo enquadramento; quando a notícia mostra versões, edições, plataformas ou modos)` },
  // #199: quadro a quadro de uma sequência (trailer, evento, evolução); minutagem vira link para o trailer (código).
  Storyboard: { primitive: 'media', intents: ['mostrar', 'cronologia'], niches: ['games', ...MIDIA], origem: 'ia', interactive: false, value: 6.9,
    props: { titulo: 'string', obra: 'string', videoId: 'string (só código)', quadros: 'object[]{legenda,tempo?,figura?}' },
    prompt: `{"component":"Storyboard","titulo":"Quadro a quadro","obra":"trailer, episódio ou obra citada","quadros":[{"legenda":"o que acontece, com suas palavras","tempo":"minutagem como está na notícia, se houver",${FIGURA_PROMPT}}]} (3 a 8 quadros na ordem da notícia; figura opcional; quando a notícia narra uma sequência visual, como um trailer ou a evolução de um visual)` },
  // #202: panorama (foto 360/equiretangular, proporção 1,9:1 ou mais) rolável e arrastável; sem JS, rolagem lateral.
  Panorama: { primitive: 'media', intents: ['mostrar'], niches: ALL, origem: 'ia', interactive: true, value: 6.95,
    props: { titulo: 'string', figura: 'object{pedido} (resolvida, 1,9:1 ou mais)', legenda: 'string' },
    prompt: `{"component":"Panorama","titulo":"...",${FIGURA_PROMPT},"legenda":"o que o lugar mostra, com suas palavras"} (no máximo 1; quando a notícia fala de um lugar, cenário, estádio, parque ou evento que vale ver em volta; enquadramento wide)` },
  // #202: leitor de quadrinhos: páginas oficiais (prévia/press kit) da obra citada, uma por vez, na ordem; rádio + CSS.
  Quadrinhos: { primitive: 'media', intents: ['mostrar'], niches: ['cultura_pop', 'animes', 'filmes'], origem: 'ia', interactive: false, value: 6.97,
    props: { titulo: 'string', obra: 'string', figura: 'object{pedido,quantidade 2 a 8}', paginas: 'object[] (imagens resolvidas, só código)' },
    prompt: `{"component":"Quadrinhos","titulo":"Leia a prévia","obra":"HQ ou mangá citado",${FIGURA_PROMPT.replace('"alt"', '"quantidade":4,"alt"')}} (no máximo 1; só quando a notícia fala de uma HQ ou mangá com prévia oficial; o site só mostra páginas com licença)` },
  // #202: áudio (Spotify) e modelo 3D (Sketchfab) citados na fonte, montados pelo código; player só sob demanda.
  Audio: { primitive: 'media', intents: ['mostrar'], niches: ALL, origem: 'codigo', interactive: true, value: 0.2,
    props: { provedor: 'spotify', tipo: 'episode|track|show|album|playlist', midia: 'string (id no Spotify)', titulo: 'string', autor: 'string', capa: 'string (url i.scdn.co)' } },
  Modelo3D: { primitive: 'media', intents: ['mostrar'], niches: ALL, origem: 'codigo', interactive: true, value: 0.3,
    props: { provedor: 'sketchfab', midia: 'string (32 hex)', titulo: 'string', autor: 'string', capa: 'string (url media.sketchfab.com)' } },
  // Douglas, 15/12: post público do Instagram citado/embutido na fonte é reproduzido na matéria. Só código (link no
  // HTML da fonte); autor e legenda vêm da página de embed oficial; o post aparece pelo embed oficial (iframe lazy).
  Instagram: { primitive: 'media', intents: ['mostrar'], niches: ALL, origem: 'codigo', interactive: true, value: 0.15,
    props: { provedor: 'instagram', tipo: 'p|reel|tv', midia: 'string (shortcode)', autor: 'string (@ sem arroba)', legenda: 'string (legenda do post, com crédito)' } },
  // Douglas, 17/12: post de outras redes citado na fonte (X, Bluesky, TikTok, Reddit, Threads). Só código; o provedor
  // confirma o post (social.mjs) e o site mostra o embed oficial (iframe lazy).
  Social: { primitive: 'media', intents: ['mostrar'], niches: ALL, origem: 'codigo', interactive: true, value: 0.15,
    props: { provedor: 'x|bluesky|tiktok|reddit|threads', midia: 'string (id do post no provedor)', autor: 'string (@ sem arroba)', nome: 'string', texto: 'string (texto do post, com crédito)' } },
  Trailer: { primitive: 'media', intents: ['mostrar'], niches: ALL, origem: 'codigo', interactive: false, v1: true, value: 0,
    props: { videoId: 'string', titulo: 'string' } },
  Galeria: { primitive: 'gallery', intents: ['mostrar'], niches: ALL, origem: 'codigo', interactive: false, value: 13,
    props: { titulo: 'string', imagens: 'object[]{url,alt,credito,licenca}' } },
  // Ilustração (Douglas, 14/12): imagem oficial (TMDB, Steam, trailer) no meio do texto, logo depois do parágrafo
  // que fala do assunto dela. Só código; até LIMITS.maxIlustracoes por matéria, fora da conta de blocos visíveis.
  Ilustracao: { primitive: 'media', intents: ['mostrar'], niches: ALL, origem: 'codigo', interactive: false, value: 0.1,
    props: { imagem: 'object{url,alt,credito,licenca,pagina}', legenda: 'string' } },
  // Composição declarativa: agrupa 2 a 4 blocos num dos LAYOUTS (#196); quantos filhos, quem vai em cada slot e
  // em que largura os filhos ficam lado a lado é do layout. "lista" (#82) é lida como "stack".
  // container.kind: 'layout' (tudo visível) ou 'navegacao' (um painel por vez); contem: o que pode ir dentro.
  Secao: { primitive: 'grid', intents: [], niches: ALL, origem: 'ia', interactive: false, value: 99,
    container: { kind: 'layout', min: 2, max: 4, contem: ['folha'], layouts: ['grid', 'stack', 'row', 'split', 'bento', 'overlay'] },
    props: { titulo: 'string', layout: 'grid|stack|row|split|bento|overlay', proporcao: '1:1|2:1|1:2|3:2|2:3 (split)', quebra: 'estreita|media|larga', alinhar: 'inicio|centro|esticar', filhos: 'blocks' } },
  // #197: abas de informação. Cada aba é um bloco ou uma Secao (composição completa); rótulo decidido pelo código.
  // SSR com rádios + CSS (sem JS): todo o conteúdo vai no HTML, abas inativas incluídas.
  Abas: { primitive: 'selector', intents: [], niches: ALL, origem: 'ia', interactive: false, value: 99,
    container: { kind: 'navegacao', min: 2, max: 4, contem: ['folha', 'layout'], visivel: 'primeiro', rotulo: 'codigo' },
    estado: { liga: { aba: 'opcao' } },
    props: { titulo: 'string', filhos: 'blocks (2 a 4 painéis: bloco ou Secao)' },
    prompt: '{"component":"Abas","titulo":"Sobre <obra>","filhos":[2 a 4 blocos de referência sobre a mesma obra, como Sinopse, Elenco, OndeAssistir, FichaTitulo ou FichaJogo, Episodios, Requisitos, Notas; um painel pode ser uma Secao]} (quando a notícia é sobre um filme, série, anime ou jogo e tem dado para 2 ou mais abas; o site põe o nome de cada aba; nunca Abas dentro de Abas)' },
};

export const CONTAINERS = new Set(Object.keys(COMPONENTS).filter((k) => COMPONENTS[k].container));
export const containerOf = (name) => (Object.hasOwn(COMPONENTS, name) ? COMPONENTS[name].container : undefined);
export const isLayout = (name) => containerOf(name)?.kind === 'layout';
export const isNav = (name) => containerOf(name)?.kind === 'navegacao';
// Pode `filho` ir dentro de `pai`? Folha em qualquer container; layout só em navegação; navegação nunca aninha.
export function podeConter(pai, filho) {
  const c = containerOf(pai);
  if (!c) return false;
  const tipo = containerOf(filho)?.kind === 'layout' ? 'layout' : containerOf(filho) ? 'navegacao' : 'folha';
  return c.contem.includes(tipo);
}
export const CODE_ONLY = new Set(Object.keys(COMPONENTS).filter((k) => COMPONENTS[k].origem === 'codigo'));
export const V1_COMPONENTS = new Set(Object.keys(COMPONENTS).filter((k) => COMPONENTS[k].v1));
export const LEAVES = Object.keys(COMPONENTS).filter((k) => !CONTAINERS.has(k));

// Árvore de blocos validados (containers guardam os filhos em `filhos`).
export const leaves = (blocks) => (Array.isArray(blocks) ? blocks : []).flatMap((b) => (b && CONTAINERS.has(b.component) ? leaves(b.filhos) : b ? [b] : []));
// Folhas que o leitor vê sem clicar: em navegação, só o 1º painel.
// Painel i de um container aparece sem clicar? Layout: sempre; navegação: conforme `visivel` (primeiro, nenhum).
export const painelVisivel = (name, i) => (isNav(name) ? (containerOf(name).visivel ?? 'primeiro') === 'primeiro' && i === 0 : true);
export const visibleLeaves = (blocks) => (Array.isArray(blocks) ? blocks : []).flatMap((b) => (!b ? [] : CONTAINERS.has(b.component) ? visibleLeaves((b.filhos || []).filter((_, i) => painelVisivel(b.component, i))) : [b]));
// Aplica fn em cada folha, mantendo a árvore (ex.: tirar foto/slug que a IA mandou dentro de uma Secao ou aba).
export const mapLeaves = (blocks, fn) => (Array.isArray(blocks) ? blocks : []).map((b) => (b && CONTAINERS.has(b.component) && Array.isArray(b.filhos) ? { ...b, filhos: mapLeaves(b.filhos, fn) } : fn(b)));

// Rótulo de cada aba (Secao layout "abas"), decidido pelo código a partir do componente: a IA não escreve rótulo.
export const ABA_ROTULO = {
  Sinopse: 'Sinopse', Elenco: 'Elenco', OndeAssistir: 'Onde assistir', FichaTitulo: 'Ficha técnica', FichaJogo: 'Ficha técnica',
  Episodios: 'Episódios', Personagens: 'Personagens', Requisitos: 'Requisitos', Notas: 'Crítica', Precos: 'Preços',
  Cronologia: 'Cronologia', Calendario: 'Datas', Patches: 'Atualizações', Premiacao: 'Prêmios', Objetos: 'Universo',
  ImagemAnotada: 'Detalhes', ComparacaoImagens: 'Antes e depois', Camadas: 'Versões', Storyboard: 'Quadro a quadro', Panorama: 'Panorama', Quadrinhos: 'Prévia', Audio: 'Ouça', Modelo3D: 'Em 3D', Instagram: 'Instagram', Social: 'Redes',
  Numeros: 'Números', Destaques: 'Resumo', Recomendacoes: 'Parecidos', Maratona: 'Ordem', Citacao: 'Citação', Rumores: 'Rumores',
  Codigo: 'Código', Terminal: 'Terminal', Formula: 'Conta', Telas: 'Tela', Gamut: 'Cores', Memoria: 'Memória', Tokens: 'Tokens', Especificacoes: 'Especificações',
  // #197: todo bloco tem rótulo de painel (acordeão e passos podem receber qualquer bloco).
  Barras: 'Gráfico', Serie: 'Evolução', Tabela: 'Tabela', Comparacao: 'Comparação', Ranking: 'Ranking', Variacao: 'Variação',
  Proporcao: 'Proporção', Simulador: 'Simulador', Diagrama: 'Como funciona', Guia: 'Guia', TierList: 'Tier list', Cenas: 'Cenas',
  HistoricoPrecos: 'Histórico de preço', Mapa: 'Mapa', Contagem: 'Contagem', Quiz: 'Teste', Enquete: 'Enquete', Galeria: 'Imagens', Ilustracao: 'Imagem', Trailer: 'Trailer',
  Chaveamento: 'Chaveamento', Draft: 'Draft',
  Checklist: 'Checklist', Decisao: 'Qual escolher',
  // #198: painéis de dados (gráficos em Abas, ver chart-plan.mjs).
  Barras: 'Por item', Serie: 'No tempo', Variacao: 'Antes e depois', Proporcao: 'Fatias', Tabela: 'Tabela', Ranking: 'Ranking',
  Linhas: 'Evolução', Radar: 'Perfil', MapaCalor: 'Mapa de calor', Treemap: 'Divisão', Dispersao: 'Relação', Cascata: 'Da origem ao resultado', Histograma: 'Distribuição',
  CustoDetalhado: 'Custos', Fluxos: 'Fluxos', Produto: 'Produto', Medidor: 'Nota', BarrasEmpilhadas: 'Por parte',
  Glossario: 'Glossário', Spoiler: 'Spoiler',
};
export const abaRotulo = (component) => (Object.hasOwn(ABA_ROTULO, component) ? ABA_ROTULO[component] : '');

// Componentes (folha) que um nicho usa, por ordem de valor.
export const nicheComponents = (niche) =>
  LEAVES.filter((k) => COMPONENTS[k].origem === 'ia' && COMPONENTS[k].niches.includes(niche))
    .sort((a, b) => COMPONENTS[a].value - COMPONENTS[b].value);

// #199: figuras (imagens essenciais) de um bloco de mídia, resolvidas ou pedidas.
export const figurasOf = (b) => [b?.figura, ...(Array.isArray(b?.camadas) ? b.camadas.map((k) => k?.figura) : []), ...(Array.isArray(b?.quadros) ? b.quadros.map((q) => q?.figura) : []), ...(Array.isArray(b?.paginas) ? b.paginas : [])].filter(Boolean);
export const valueOf = (name) => COMPONENTS[name]?.value ?? 100;
export const intentsOf = (name) => COMPONENTS[name]?.intents ?? [];

// Quantos itens um bloco consome do orçamento.
export const itemCount = (b) =>
  ['itens', 'passos', 'categorias', 'onde', 'niveis', 'linhas', 'eventos', 'pessoas', 'perguntas', 'imagens', 'opcoes', 'pontos', 'entradas', 'constantes', 'nos', 'angulos', 'termos', 'picks', 'resultados', 'series', 'faixas', 'eixos', 'fluxos', 'especificacoes', 'camadas', 'quadros', 'grupos', 'arquivos', 'variaveis', 'comandos']
    .reduce((n, k) => n + (Array.isArray(b?.[k]) ? b[k].length : 0), 0)
    + (Array.isArray(b?.fases) ? b.fases.reduce((n, f) => n + (Array.isArray(f?.partidas) ? f.partidas.length : 0), 0) : 0);

// Descrição pública do catálogo (servida em /a2ui/catalog/v2): versão, limites, primitivos e props.
export function catalogDocument() {
  return {
    catalogId: CATALOG_ID,
    version: CATALOG_VERSION,
    spec: 'A2UI v1.0 (createSurface)',
    limits: LIMITS,
    mediaSlot: [...MEDIA_SLOT],
    layouts: LAYOUTS,
    figura: [...FIGURA_BLOCKS],
    primitives: PRIMITIVES,
    intents: INTENTS,
    components: Object.fromEntries(Object.entries(COMPONENTS).map(([k, c]) => [k, {
      primitive: c.primitive, intents: c.intents, niches: c.niches, origem: c.origem, interactive: c.interactive, props: c.props,
      ...(c.container ? { container: c.container } : {}),
      ...(c.estado ? { estado: c.estado } : {}),
    }])),
  };
}
