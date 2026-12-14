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
export const CATALOG_VERSION = '3.1.0';

// Primitivos do design system (classes .a2ui-* em globals.css).
export const PRIMITIVES = ['card', 'grid', 'gallery', 'chart', 'selector', 'timeline', 'form', 'state', 'media', 'diagram'];

// Intenções editoriais: o plano visual escolhe por intenção, não por widget.
export const INTENTS = ['ficha', 'comparar', 'quantificar', 'ordenar', 'avaliar', 'citar', 'apurar', 'recomendar', 'cronologia', 'pessoas', 'resumir', 'mostrar', 'interagir', 'explicar', 'narrar'];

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
};

// #148: componentes com slot de imagem (prop `imagem`), pedida pela IA e resolvida na geração; sem imagem, o bloco fica igual.
export const IMAGEM_PROMPT = 'Os blocos Secao, FichaJogo, FichaTitulo, Numeros, Citacao, Destaques, Variacao e Diagrama aceitam "imagem":{"pedido":{"entidade":"jogo, filme, pessoa ou produto citado","tipo":"game|film|series|anime|person|character|company|product|event|concept","enquadramento":"wide|portrait|closeup|product|group|scene|keyart","alt":"o que a imagem mostra"}} (no máximo 2 por matéria; nunca escreva URL, o site busca a imagem com crédito)';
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
    props: { titulo: 'string', pessoas: 'object[]{nome,papel,foto?:{url,credito,pagina} (só código, TMDB)}' } },
  Personagens: { primitive: 'grid', intents: ['pessoas'], niches: ['games', ...MIDIA], origem: 'ia', interactive: false, value: 7.5,
    props: { titulo: 'string', itens: 'object[]{nome,descricao,relacao?:{com,tipo}}' } },
  Comparacao: { primitive: 'grid', intents: ['comparar'], niches: ['games', 'filmes', 'animes', 'tech_ai'], origem: 'ia', interactive: false, v1: true, value: 8,
    props: { titulo: 'string', esquerda: 'object{rotulo,itens:string[]}', direita: 'object{rotulo,itens:string[]}' } },
  Numeros: { primitive: 'card', intents: ['quantificar'], niches: ALL, origem: 'ia', interactive: false, v1: true, value: 9,
    props: { itens: 'object[]{valor,rotulo}' } },
  // #138: impactos por público (o que muda, para quem, limitação) conferidos na fonte; dimensão decidida pelo código.
  Destaques: { primitive: 'card', intents: ['resumir'], niches: ALL, origem: 'ia', interactive: false, v1: true, value: 10,
    props: { titulo: 'string', itens: 'string[]', impactos: 'object[]{publico,muda,limitacao?,dimensao (só código)}' },
    prompt: '{"component":"Destaques","titulo":"Em resumo","itens":["2 a 5 frases curtas com os pontos principais, com suas palavras"],"impactos":[{"publico":"quem é afetado, como a notícia diz (ex.: assinantes do Game Pass)","muda":"o que muda para esse público, com suas palavras","limitacao":"restrição citada (só, exceto, a partir de), se houver"}]} (impactos opcionais, 2 a 4, só consequências que a notícia diz; não repita os itens)' },
  Quiz: { primitive: 'form', intents: ['interagir'], niches: ALL, origem: 'ia', interactive: true, value: 11,
    props: { titulo: 'string', perguntas: 'object[]{pergunta,opcoes:string[],correta:number,explicacao}' } },
  Enquete: { primitive: 'form', intents: ['interagir'], niches: ALL, origem: 'ia', interactive: true, value: 12,
    props: { pergunta: 'string', opcoes: 'string[]' } },
  Ranking: { primitive: 'chart', intents: ['ordenar'], niches: ALL, origem: 'ia', interactive: false, value: 2.5,
    props: { titulo: 'string', itens: 'object[]{nome,valor?}' } },
  // #143: escala, tipo (agregador/veículo), dimensões de um avaliador citado e média só com pesos da fonte (código).
  Notas: { primitive: 'card', intents: ['avaliar'], niches: ['games', 'filmes', 'animes', 'tech_ai'], origem: 'ia', interactive: false, value: 3.5,
    props: { titulo: 'string', itens: 'object[]{veiculo,nota,escala/pct/tipo (só código)}', avaliador: 'string', dimensoes: 'object[]{nome,nota,peso?}', media: 'number (só código)' },
    prompt: '{"component":"Notas","titulo":"Notas da crítica","itens":[{"veiculo":"site ou agregador citado","nota":"nota como está na notícia, ex.: 92 ou 9/10"}],"avaliador":"veículo das notas por critério, se houver","dimensoes":[{"nome":"critério citado (gráficos, jogabilidade)","nota":"nota do critério como na notícia","peso":"peso em %, só se a notícia der"}]} (só notas atribuídas a quem deu; nunca nota própria nem peso inventado)' },
  Precos: { primitive: 'grid', intents: ['comparar', 'quantificar'], niches: ['games', 'tech_ai', 'cultura_pop'], origem: 'ia', interactive: false, value: 4.5,
    props: { titulo: 'string', itens: 'object[]{rotulo,valor}' } },
  Citacao: { primitive: 'card', intents: ['citar'], niches: ALL, origem: 'ia', interactive: false, value: 9.5,
    // #206: contexto (ocasião) e data na mesma frase do autor na fonte, num popover sem JS (<details>).
    props: { texto: 'string', autor: 'string', cargo: 'string', contexto: 'string', data: 'string' } },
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
  // #91: premiações; indicados no trecho da categoria, vencedor só com "venceu/ganhou" na frase da fonte.
  Premiacao: { primitive: 'grid', intents: ['ordenar', 'resumir'], niches: ALL, origem: 'ia', interactive: false, value: 4.8,
    props: { titulo: 'string', evento: 'string', data: 'string', categorias: 'object[]{categoria,indicados:string[],vencedor?}' } },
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
  Objetos: { primitive: 'grid', intents: ['ficha', 'pessoas'], niches: ['games', ...MIDIA], origem: 'ia', interactive: false, value: 7.5,
    props: { titulo: 'string', universo: 'string', itens: 'object[]{nome,tipo?,descricao,dono?,aparece?}' } },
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
  // #141: simulador declarativo (fórmula só com + - * / e parênteses, formula.mjs); constantes citadas, entradas = premissas.
  Simulador: { primitive: 'form', intents: ['interagir', 'quantificar'], niches: ALL, origem: 'ia', interactive: true, value: 6.4,
    estado: { liga: { $entradas: 'numero' } },
    props: { titulo: 'string', constantes: 'object[]{id,rotulo,valor:number,unidade?}', entradas: 'object[]{id,rotulo,unidade?,padrao:number,min?,max?,passo?}', formula: 'string (+ - * / e parênteses sobre os ids)', resultado: 'object{rotulo,unidade?}', premissas: 'string[]', fonte: 'string' },
    prompt: '{"component":"Simulador","titulo":"Simule o custo","constantes":[{"id":"preco","rotulo":"preço por milhão de tokens","valor":3,"unidade":"US$"}],"entradas":[{"id":"milhoes","rotulo":"milhões de tokens por mês","padrao":10,"min":0,"max":1000}],"formula":"milhoes * preco","resultado":{"rotulo":"Custo por mês","unidade":"US$"},"premissas":["o que o leitor deve saber sobre a conta"]} (no máximo 1; só quando a notícia dá preço, consumo ou taxa que o leitor multiplicaria; constantes com valor citado; fórmula só com + - * / e parênteses)' },
  // #142: nós e conexões citados; níveis calculados pelo código; sem JS vira lista por etapa com <details>.
  Diagrama: { primitive: 'diagram', intents: ['explicar'], niches: ALL, origem: 'ia', interactive: false, value: 5.9,
    props: { titulo: 'string', tipo: 'fluxo|arquitetura', nos: 'object[]{id,rotulo,detalhe?,nivel (só código)}', conexoes: 'object[]{de,para,rotulo?}' },
    prompt: '{"component":"Diagrama","titulo":"Como funciona","tipo":"fluxo|arquitetura","nos":[{"id":"a","rotulo":"etapa ou parte citada na notícia","detalhe":"o que faz, com suas palavras"}],"conexoes":[{"de":"a","para":"b","rotulo":"verbo curto, opcional"}]} (3 a 10 nós e 2 a 15 conexões que a notícia descreve, como um processo, pipeline ou arquitetura; datas vão na Cronologia)' },
  // Abas de informação (Secao layout "abas"): sinopse com as palavras da IA, cada frase sustentada por uma frase da fonte.
  Sinopse: { primitive: 'card', intents: ['resumir'], niches: ['games', ...MIDIA], origem: 'ia', interactive: false, value: 4.1,
    props: { titulo: 'string', obra: 'string', texto: 'string (1 a 4 frases)' },
    prompt: '{"component":"Sinopse","obra":"filme, série, anime ou jogo citado","texto":"1 a 4 frases sobre a história ou a premissa, com suas palavras, só o que a notícia conta"} (sem spoiler que a notícia não dê; nunca copie frases)' },
  // Onde assistir: serviço, cinema ou canal citado; região e data só se citadas junto.
  OndeAssistir: { primitive: 'card', intents: ['ficha'], niches: MIDIA, origem: 'ia', interactive: false, value: 4.3,
    props: { titulo: 'string', obra: 'string', itens: 'object[]{servico,regiao?,data?}' },
    prompt: '{"component":"OndeAssistir","obra":"título citado","itens":[{"servico":"streaming, cinema ou canal citado","regiao":"se citada","data":"desde quando, se citada"}]} (1 a 6, só o que a notícia diz)' },
  // #208: controle do leitor (número ou opção) que publica uma variável lida por outros blocos (filtro da Tabela,
  // entrada do Simulador, aba das Abas). Sem leitor válido, some. Valores são premissas ou rótulos já conferidos.
  Controle: { primitive: 'form', intents: ['interagir'], niches: ALL, origem: 'ia', interactive: true, value: 6.3,
    estado: { publica: { tipoDe: 'tipo', inicialDe: 'inicial', opcoesDe: 'opcoes' }, emite: ['alterar'], soPublica: true },
    props: { rotulo: 'string', var: 'string (id)', tipo: 'numero|opcao', inicial: 'number|string', min: 'number', max: 'number', passo: 'number', unidade: 'string', opcoes: 'string[] (2 a 6)' },
    prompt: '{"component":"Controle","rotulo":"o que o leitor escolhe","var":"id_curto","tipo":"numero|opcao","inicial":10,"min":0,"max":100,"opcoes":["só no tipo opcao: 2 a 6 valores que aparecem numa coluna da Tabela ou nomes das Abas"]} (no máximo 1; só quando outro bloco lê o valor: na Tabela "ligacoes":{"filtro":"id_curto"}, no Simulador "ligacoes":{"<id da entrada>":"id_curto"}, nas Abas "ligacoes":{"aba":"id_curto"})' },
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
  Trailer: { primitive: 'media', intents: ['mostrar'], niches: ALL, origem: 'codigo', interactive: false, v1: true, value: 0,
    props: { videoId: 'string', titulo: 'string' } },
  Galeria: { primitive: 'gallery', intents: ['mostrar'], niches: ALL, origem: 'codigo', interactive: false, value: 13,
    props: { titulo: 'string', imagens: 'object[]{url,alt,credito,licenca}' } },
  // Composição declarativa: agrupa 2 ou 3 blocos lado a lado (grid) ou em pilha (lista).
  // container.kind: 'layout' (tudo visível) ou 'navegacao' (um painel por vez); contem: o que pode ir dentro.
  Secao: { primitive: 'grid', intents: [], niches: ALL, origem: 'ia', interactive: false, value: 99,
    container: { kind: 'layout', min: 2, max: 3, contem: ['folha'], layouts: ['grid', 'lista'] },
    props: { titulo: 'string', layout: 'grid|lista', filhos: 'blocks' } },
  // #197: abas de informação. Cada aba é um bloco ou uma Secao (composição completa); rótulo decidido pelo código.
  // SSR com rádios + CSS (sem JS): todo o conteúdo vai no HTML, abas inativas incluídas.
  Abas: { primitive: 'selector', intents: [], niches: ALL, origem: 'ia', interactive: false, value: 99,
    container: { kind: 'navegacao', min: 2, max: 4, contem: ['folha', 'layout'] },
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
export const visibleLeaves = (blocks) => (Array.isArray(blocks) ? blocks : []).flatMap((b) => (!b ? [] : isNav(b.component) ? visibleLeaves((b.filhos || []).slice(0, 1)) : CONTAINERS.has(b.component) ? visibleLeaves(b.filhos) : [b]));
// Aplica fn em cada folha, mantendo a árvore (ex.: tirar foto/slug que a IA mandou dentro de uma Secao ou aba).
export const mapLeaves = (blocks, fn) => (Array.isArray(blocks) ? blocks : []).map((b) => (b && CONTAINERS.has(b.component) && Array.isArray(b.filhos) ? { ...b, filhos: mapLeaves(b.filhos, fn) } : fn(b)));

// Rótulo de cada aba (Secao layout "abas"), decidido pelo código a partir do componente: a IA não escreve rótulo.
export const ABA_ROTULO = {
  Sinopse: 'Sinopse', Elenco: 'Elenco', OndeAssistir: 'Onde assistir', FichaTitulo: 'Ficha técnica', FichaJogo: 'Ficha técnica',
  Episodios: 'Episódios', Personagens: 'Personagens', Requisitos: 'Requisitos', Notas: 'Crítica', Precos: 'Preços',
  Cronologia: 'Cronologia', Calendario: 'Datas', Patches: 'Atualizações', Premiacao: 'Prêmios', Objetos: 'Universo',
  Numeros: 'Números', Destaques: 'Resumo', Recomendacoes: 'Parecidos', Maratona: 'Ordem', Citacao: 'Citação', Rumores: 'Rumores',
  Glossario: 'Glossário', Spoiler: 'Spoiler',
};
export const abaRotulo = (component) => (Object.hasOwn(ABA_ROTULO, component) ? ABA_ROTULO[component] : '');

// Componentes (folha) que um nicho usa, por ordem de valor.
export const nicheComponents = (niche) =>
  LEAVES.filter((k) => COMPONENTS[k].origem === 'ia' && COMPONENTS[k].niches.includes(niche))
    .sort((a, b) => COMPONENTS[a].value - COMPONENTS[b].value);

export const valueOf = (name) => COMPONENTS[name]?.value ?? 100;
export const intentsOf = (name) => COMPONENTS[name]?.intents ?? [];

// Quantos itens um bloco consome do orçamento.
export const itemCount = (b) =>
  ['itens', 'passos', 'categorias', 'onde', 'niveis', 'linhas', 'eventos', 'pessoas', 'perguntas', 'imagens', 'opcoes', 'pontos', 'entradas', 'constantes', 'nos', 'angulos', 'termos']
    .reduce((n, k) => n + (Array.isArray(b?.[k]) ? b[k].length : 0), 0);

// Descrição pública do catálogo (servida em /a2ui/catalog/v2): versão, limites, primitivos e props.
export function catalogDocument() {
  return {
    catalogId: CATALOG_ID,
    version: CATALOG_VERSION,
    spec: 'A2UI v1.0 (createSurface)',
    limits: LIMITS,
    mediaSlot: [...MEDIA_SLOT],
    primitives: PRIMITIVES,
    intents: INTENTS,
    components: Object.fromEntries(Object.entries(COMPONENTS).map(([k, c]) => [k, {
      primitive: c.primitive, intents: c.intents, niches: c.niches, origem: c.origem, interactive: c.interactive, props: c.props,
      ...(c.container ? { container: c.container } : {}),
      ...(c.estado ? { estado: c.estado } : {}),
    }])),
  };
}
