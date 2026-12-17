// Catálogo visual da aba Blocos (Douglas, 16/12: "pra funcionar pra uma pessoa que não tem ideia de como mexer"):
// cada bloco com grupo, desenho (icone) e uma frase do que mostra para o leitor.
export type Icone = 'barras' | 'linhas' | 'pizza' | 'tabela' | 'ficha' | 'tempo' | 'citacao' | 'lista' | 'pessoas' | 'mapa'
  | 'quiz' | 'codigo' | 'passos' | 'radar' | 'numeros' | 'nota' | 'resumo' | 'comparar' | 'relogio' | 'preco' | 'diagrama' | 'video' | 'foto';
export type Info = { grupo: string; icone: Icone; desc: string };

export const GRUPOS = ['Números e gráficos', 'Comparar', 'Listas', 'Datas', 'Pessoas e obras', 'Destaques', 'Interativos', 'Técnico'] as const;

export const INFO: Record<string, Info> = {
  Barras: { grupo: 'Números e gráficos', icone: 'barras', desc: 'Barras com o mesmo número de vários itens (vendas, bilheteria).' },
  Linhas: { grupo: 'Números e gráficos', icone: 'linhas', desc: 'Linhas mostrando como 2 a 4 itens mudam ao longo do tempo.' },
  Serie: { grupo: 'Números e gráficos', icone: 'linhas', desc: 'Um número mudando com o tempo (semana a semana, ano a ano).' },
  Proporcao: { grupo: 'Números e gráficos', icone: 'pizza', desc: 'Pizza com as partes de um total em %.' },
  BarrasEmpilhadas: { grupo: 'Números e gráficos', icone: 'barras', desc: 'Barras divididas em partes (vendas por plataforma).' },
  Numeros: { grupo: 'Números e gráficos', icone: 'numeros', desc: 'Cartões com os números mais importantes da notícia.' },
  Variacao: { grupo: 'Números e gráficos', icone: 'numeros', desc: 'Um número antes e depois, com a diferença.' },
  Treemap: { grupo: 'Números e gráficos', icone: 'pizza', desc: 'Quadrados do tamanho de cada parte de um total.' },
  Histograma: { grupo: 'Números e gráficos', icone: 'barras', desc: 'Quantos ficam em cada faixa de valor.' },
  Dispersao: { grupo: 'Números e gráficos', icone: 'radar', desc: 'Pontos relacionando duas medidas de vários itens.' },
  Cascata: { grupo: 'Números e gráficos', icone: 'barras', desc: 'Como um valor vira outro somando e tirando partes.' },
  Fluxos: { grupo: 'Números e gráficos', icone: 'diagrama', desc: 'Quanto vai de onde para onde.' },
  MapaCalor: { grupo: 'Números e gráficos', icone: 'tabela', desc: 'Grade colorida com o mesmo número em linhas e colunas.' },
  CustoDetalhado: { grupo: 'Números e gráficos', icone: 'preco', desc: 'Para onde vai cada parte de um preço.' },
  HistoricoPrecos: { grupo: 'Números e gráficos', icone: 'linhas', desc: 'Preço do mesmo produto em datas diferentes.' },
  Medidor: { grupo: 'Números e gráficos', icone: 'nota', desc: 'Nota de agregador (Metacritic, IMDb) em mostrador.' },
  Radar: { grupo: 'Comparar', icone: 'radar', desc: 'Teia comparando notas ou atributos de até 3 itens.' },
  Tabela: { grupo: 'Comparar', icone: 'tabela', desc: 'Tabela comparando itens em colunas.' },
  Comparacao: { grupo: 'Comparar', icone: 'comparar', desc: 'Dois lados, um contra o outro.' },
  Precos: { grupo: 'Comparar', icone: 'preco', desc: 'Preços por loja, edição ou plano.' },
  Especificacoes: { grupo: 'Comparar', icone: 'tabela', desc: 'Ficha técnica de aparelho ou peça.' },
  Requisitos: { grupo: 'Comparar', icone: 'tabela', desc: 'Requisitos mínimos e recomendados de PC.' },
  Ranking: { grupo: 'Listas', icone: 'lista', desc: 'Lista em ordem (top 10, mais vendidos).' },
  Recomendacoes: { grupo: 'Listas', icone: 'lista', desc: 'Títulos parecidos para jogar ou assistir.' },
  TierList: { grupo: 'Listas', icone: 'lista', desc: 'Leitor arrasta e monta a própria tier list.' },
  Checklist: { grupo: 'Listas', icone: 'passos', desc: 'Lista do que fazer ou levar, com caixinhas.' },
  Guia: { grupo: 'Listas', icone: 'passos', desc: 'Passo a passo de missões, chefes ou conquistas.' },
  Patches: { grupo: 'Listas', icone: 'tempo', desc: 'Atualizações e DLCs com o que mudou.' },
  Glossario: { grupo: 'Listas', icone: 'lista', desc: 'Termos e siglas explicados.' },
  Cronologia: { grupo: 'Datas', icone: 'tempo', desc: 'Linha do tempo com as datas da história.' },
  Calendario: { grupo: 'Datas', icone: 'relogio', desc: 'Agenda de lançamentos ou estreias, com horário.' },
  Contagem: { grupo: 'Datas', icone: 'relogio', desc: 'Contagem regressiva até a data.' },
  Episodios: { grupo: 'Datas', icone: 'tempo', desc: 'Episódios com data e onde assistir.' },
  Maratona: { grupo: 'Datas', icone: 'lista', desc: 'Em que ordem ver ou jogar a franquia.' },
  Cenas: { grupo: 'Datas', icone: 'tempo', desc: 'Momentos de um trailer ou episódio, com minuto.' },
  FichaJogo: { grupo: 'Pessoas e obras', icone: 'ficha', desc: 'Ficha do jogo: plataformas, data, estúdio.' },
  FichaTitulo: { grupo: 'Pessoas e obras', icone: 'ficha', desc: 'Ficha do filme ou série: estreia, onde ver.' },
  Elenco: { grupo: 'Pessoas e obras', icone: 'pessoas', desc: 'Atores e papéis, com foto.' },
  Personagens: { grupo: 'Pessoas e obras', icone: 'pessoas', desc: 'Personagens e como se ligam.' },
  Premiacao: { grupo: 'Pessoas e obras', icone: 'nota', desc: 'Prêmios com indicados e vencedores.' },
  Notas: { grupo: 'Pessoas e obras', icone: 'nota', desc: 'Notas da crítica por veículo.' },
  OndeAssistir: { grupo: 'Pessoas e obras', icone: 'ficha', desc: 'Onde assistir, por serviço.' },
  Sinopse: { grupo: 'Pessoas e obras', icone: 'resumo', desc: 'Resumo da história, sem spoiler.' },
  Objetos: { grupo: 'Pessoas e obras', icone: 'ficha', desc: 'Armas, naves e itens do universo.' },
  Produto: { grupo: 'Pessoas e obras', icone: 'preco', desc: 'Produto à venda com preço datado.' },
  Mapa: { grupo: 'Pessoas e obras', icone: 'mapa', desc: 'Mapa com os lugares citados.' },
  Destaques: { grupo: 'Destaques', icone: 'resumo', desc: '"Em resumo": os pontos principais em frases curtas.' },
  Citacao: { grupo: 'Destaques', icone: 'citacao', desc: 'Frase de alguém, em destaque, com autor.' },
  Rumores: { grupo: 'Destaques', icone: 'citacao', desc: 'O que é rumor, o que foi confirmado.' },
  Perspectivas: { grupo: 'Destaques', icone: 'resumo', desc: 'Contexto, bastidores e próximos passos.' },
  Spoiler: { grupo: 'Destaques', icone: 'resumo', desc: 'Trecho escondido até o leitor tocar.' },
  Download: { grupo: 'Destaques', icone: 'ficha', desc: 'Botão para baixar o arquivo oficial.' },
  Quiz: { grupo: 'Interativos', icone: 'quiz', desc: 'Perguntas para o leitor testar o que sabe.' },
  Enquete: { grupo: 'Interativos', icone: 'quiz', desc: 'Enquete: o leitor vota e vê o resultado.' },
  Decisao: { grupo: 'Interativos', icone: 'diagrama', desc: 'Perguntas que levam à edição ou plano certo.' },
  Simulador: { grupo: 'Interativos', icone: 'numeros', desc: 'O leitor mexe e vê o custo mudar.' },
  Chaveamento: { grupo: 'Interativos', icone: 'diagrama', desc: 'Chaves de torneio, fase a fase.' },
  Draft: { grupo: 'Interativos', icone: 'lista', desc: 'Escolhas de um draft, uma a uma.' },
  Diagrama: { grupo: 'Técnico', icone: 'diagrama', desc: 'Desenho de como as partes se ligam.' },
  Formula: { grupo: 'Técnico', icone: 'codigo', desc: 'A conta que explica um número.' },
  Codigo: { grupo: 'Técnico', icone: 'codigo', desc: 'Código mostrado na notícia.' },
  Terminal: { grupo: 'Técnico', icone: 'codigo', desc: 'Comandos de terminal da notícia.' },
  Tokens: { grupo: 'Técnico', icone: 'codigo', desc: 'Tokens e contexto de modelo de IA.' },
  Telas: { grupo: 'Técnico', icone: 'ficha', desc: 'Tamanho e resolução de telas.' },
  Gamut: { grupo: 'Técnico', icone: 'pizza', desc: 'Cores que a tela alcança.' },
  Memoria: { grupo: 'Técnico', icone: 'barras', desc: 'Para onde vai a memória.' },
};

// Blocos que só o código monta (não entram no catálogo, mas aparecem na matéria).
const DO_CODIGO: Record<string, Info> = {
  Trailer: { grupo: 'Destaques', icone: 'video', desc: 'Trailer oficial do YouTube.' },
  Galeria: { grupo: 'Destaques', icone: 'foto', desc: 'Galeria de imagens com crédito.' },
  Ilustracao: { grupo: 'Destaques', icone: 'foto', desc: 'Foto no meio do texto.' },
  Instagram: { grupo: 'Destaques', icone: 'foto', desc: 'Post do Instagram da fonte.' },
  Social: { grupo: 'Destaques', icone: 'foto', desc: 'Post do X, Bluesky, TikTok, Reddit ou Threads da fonte.' },
};

const PADRAO: Info = { grupo: 'Destaques', icone: 'ficha', desc: 'Bloco visual do PopCrash.' };
export const infoDe = (name: string): Info => (Object.hasOwn(INFO, name) ? INFO[name] : Object.hasOwn(DO_CODIGO, name) ? DO_CODIGO[name] : PADRAO);
