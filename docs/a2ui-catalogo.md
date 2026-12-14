# Catálogo A2UI do PopCrash (v2)

Os blocos visuais das matérias usam o formato A2UI v1.0 (`createSurface`) com o catálogo
`https://popcrash.com.br/a2ui/catalog/v2`, publicado em `/a2ui/catalog/v2` (JSON gerado do registro).

## Arquitetura (#82)

- **Registro único**: `scripts/a2ui-catalog.mjs`. Cada componente declara o primitivo do design system
  (card, grid, gallery, chart, selector, timeline, form, state, media), as intenções editoriais, os nichos,
  a origem (`ia` ou `codigo`), se tem interação e as props.
- **Validação factual**: `scripts/a2ui.mjs` (um validador por componente; número ligado à entidade e à unidade
  na fonte, via `scripts/evidence.mjs`). Bloco sem suporte na fonte é descartado e nunca é "consertado".
- **Plano visual**: `scripts/visual-plan.mjs` escolhe por intenção (no máximo 2 blocos da mesma intenção),
  por valor informativo, sem redundância, com até 4 blocos planejados por matéria.
- **Renderização**: `src/components/A2uiBlocks.tsx`, em HTML semântico no servidor (SSR). Só a interação
  (tabela ordenável, cronologia navegável, quiz, enquete) fica em `A2uiInteractive.tsx`, hidratada à parte.
  Sem JS, o conteúdo continua legível.
- **Persistência**: a superfície é gerada na produção editorial (fill-news) e gravada no começo do `content`
  como `<!--a2ui:BASE64URL-->`. Não há LLM por visita.

Para adicionar um componente: entrada no registro, validador e renderizador. O teste
`src/lib/a2ui-catalog.test.ts` falha se um dos três faltar.

## Abas de informação, Sinopse e OndeAssistir (#197)

Contrato de composição (containers, limites revistos, regras para componentes novos): `docs/a2ui-composicao.md`.

`Abas` é um container de navegação: 2 a 4 painéis, cada um um bloco (Sinopse, Elenco, OndeAssistir, FichaTitulo/FichaJogo,
Episodios, Requisitos, Notas...) ou uma `Secao`. O rótulo de cada aba vem do código (`ABA_ROTULO`), não da IA. Renderiza
com rádios + CSS: sem JS funciona, e todo o conteúdo (abas inativas incluídas) está no HTML do servidor. O plano visual
agrupa sozinho 3+ blocos de referência da mesma obra em Abas.
`Sinopse`: 1 a 4 frases com as palavras da IA; cada frase precisa de uma frase da fonte com pelo menos 3 e metade das
palavras dela (e os mesmos números); frase sem apoio cai. `OndeAssistir`: serviço citado; região e data só se citadas.

## Composição: `Secao`

Agrupa 2 ou 3 blocos que se completam, lado a lado (`grid`) ou em pilha (`lista`).

```json
{ "component": "Secao", "titulo": "Hades II em números", "layout": "grid", "filhos": [
  { "component": "FichaJogo", "nome": "Hades II", "plataformas": ["PC", "Nintendo Switch"] },
  { "component": "Numeros", "itens": [{ "valor": "1 milhão", "rotulo": "cópias" }, { "valor": "300 mil", "rotulo": "jogadores simultâneos" }] }
] }
```

Na superfície, a Secao vira um componente com `children` (ids), como o `Column` raiz.

Limites (`LIMITS`):
- profundidade 2 (raiz > Secao > bloco); Secao dentro de Secao é descartada;
- até 3 filhos por Secao; com 1 filho válido, ela vira o próprio filho; sem filhos válidos, some;
- até 6 blocos folha por matéria, um de cada componente;
- até 60 itens (itens, linhas, eventos, pessoas, perguntas, imagens, opções) por matéria.

Exemplos inválidos: Secao aninhada; filho com número que não está na fonte (cai só o filho);
id de filho repetido ou em ciclo na superfície gravada (ignorado na leitura).

## Critérios de seleção (intenção → componente)

| Intenção | Quando | Componentes |
|---|---|---|
| ficha | um jogo/filme/série é o assunto | FichaJogo, FichaTitulo |
| comparar | 2+ itens com o mesmo atributo | Barras, Tabela, Comparacao |
| quantificar | 2+ números relevantes | Numeros, Barras |
| cronologia | datas ou lançamentos | Cronologia, Calendario |
| pessoas | elenco, dubladores, equipe | Elenco |
| resumir | sempre que couber | Destaques |
| mostrar | vídeo/imagens conferidos pelo código | Trailer, Galeria |
| interagir | fatos bons para teste ou tema de opinião | Quiz, Enquete |
| ficha/comparar | requisitos oficiais de PC | Requisitos |
| recomendar | lista do que jogar/assistir ou títulos parecidos | Recomendacoes (notas da crítica: Notas) |
| cronologia/ficha | episódios ou onde assistir série/anime | Episodios |
| ordenar/resumir | indicados ou vencedores de prêmio | Premiacao |
| quantificar/cronologia | preço do mesmo produto em datas diferentes | HistoricoPrecos (preço atual por loja: Precos) |
| ordenar/interagir | guia com missões, chefes ou conquistas | Guia |
| cronologia | atualizações, patches e DLCs | Patches |
| interagir | 3+ itens que o leitor gostaria de ranquear | TierList |
| ficha/pessoas | armaduras, naves, armas ou equipamentos de um universo | Objetos (personagens e relações: Personagens) |
| mostrar/cronologia | análise de trailer ou episódio com minutagens | Cenas |
| apurar | rumor, vazamento, teoria de fãs ou desmentido | Rumores |
| quantificar/comparar | mesmo número em dois momentos ou versões (antes/depois, ano a ano, benchmark) | Variacao |
| quantificar | percentuais de um mesmo total | Proporcao |
| quantificar/cronologia | 2 a 4 itens com o mesmo número em vários períodos (área: acumulado de 1 ou 2) | Linhas |
| comparar/avaliar | notas ou atributos de 1 a 3 itens nos mesmos critérios | Radar |
| quantificar/comparar | grade linhas x colunas do mesmo número (região x mês, dia x horário) | MapaCalor |
| quantificar | partes de um total em valor absoluto | Treemap (em dinheiro, partes de um preço: CustoDetalhado) |
| comparar | duas medidas de 4 a 20 itens que a notícia relaciona | Dispersao |
| quantificar/explicar | valor que vira outro somando e tirando partes | Cascata |
| quantificar | faixas numéricas de um mesmo total (horas, estrelas, idade) | Histograma |
| explicar | quanto vai de onde para onde | Fluxos |
| ficha | produto à venda com preço datado / arquivo oficial com link na notícia | Produto / Download |

### Rumores (#85)

Cada item é uma afirmação escrita pela IA com suas palavras. O código acha a frase da fonte que a sustenta
(pelo menos 2 palavras e metade das palavras da afirmação; números iguais) e decide o status pelas palavras dessa frase:
desmentido ("negou", "desmentiu"), rumor ("teria", "segundo fontes", "vazamento", "não confirmado"),
especulação ("teoria", "fãs acreditam") ou confirmado ("confirmou", "anunciou"). A IA não escolhe o status.
Sem frase ou sem palavra de status, o item cai. Fonte e data só se estão na mesma frase. Percentual de chance é rejeitado.
Exemplo válido: `{"component":"Rumores","itens":[{"afirmacao":"GTA 6 terá modo online separado","status":"rumor"}]}`
com a fonte "Segundo fontes próximas da Rockstar, GTA 6 teria um modo online separado.".

Nada é forçado: sem dado na fonte, a matéria fica só com o texto.

### Requisitos (#86)

Requisitos de PC por nível (Mínimo, Recomendado, Ultra...). O nome do nível tem que estar na fonte, e cada valor
(SO, CPU, GPU, RAM, VRAM, armazenamento, resolução, FPS) tem que estar no trecho desse nível: do nome dele até o próximo nível.
Precisa de CPU ou GPU e de pelo menos 2 campos; a fonte tem que falar em requisitos. FPS só se a fonte diz (sem benchmark estimado).
Comparação de edições usa os blocos que já existem (Tabela, Comparacao, Precos). Checador "meu PC roda?" e benchmarks interativos
ficam para depois, porque precisam de base de desempenho verificável.

### Recomendacoes (#89)

Títulos citados na fonte (2 a 8), cada um com o motivo escrito pela IA (resultado explicável; entra na checagem anti-cópia).
Gênero, duração e plataformas só se aparecem na mesma frase do título. Cada título linka para a busca interna (`/busca?q=`).
Sem JS a lista vem inteira; com JS, botões filtram por gênero ou plataforma. Notas atribuídas (ReviewAggregator) usam o bloco
Notas (#78): só veículo citado e nota dele, o PopCrash não dá nota própria.

### Episodios (#88)

Guia de episódios (2 a 12, títulos citados) e onde assistir (serviço citado, região e data só se citadas). A data tem que ser
do episódio certo na fonte. O resumo é da IA (anti-cópia) e, com `spoiler: true`, fica num `<details>` fechado: spoiler opt-in
que funciona sem JS. Recap de temporada, arcos/fillers, mangá vs anime e ordem de leitura ficam para os próximos PRs
(ordem de leitura/maratona já existe no bloco Maratona).

### Premiacao (#91)

Categorias citadas (1 a 8) com indicados que aparecem no trecho da categoria (do nome dela até a próxima categoria).
Vencedor só se uma frase da fonte tem o vencedor, a categoria e "venceu/ganhou/levou/eleito". Sem palpite de vencedor.
Evento e data só se citados. LiveBlog, chaveamento de eSports, agenda e mapa de estandes ficam para os próximos PRs,
porque precisam de atualização verificável depois da publicação (fora do fluxo de geração única).

### HistoricoPrecos (#92)

Preço de um produto em 2 a 12 datas. Cada ponto precisa de valor com moeda e data na mesma frase da fonte (loja também, se dada;
loja fora da fonte é removida). Todos os pontos na mesma moeda. O menor preço é calculado pelo código. O bloco diz que não são
ofertas ativas. Comparação por loja/edição continua no bloco Precos (#78). Alertas de oferta (precisam de consentimento e envio)
e montador de orçamento ficam para os próximos PRs. Não há links de afiliado nos blocos.

### Guia e Patches (#87)

Guia: 3 a 15 passos (missão, chefe, conquista) citados na fonte, dica opcional com as palavras da IA e spoiler opt-in em `<details>`.
Com JS, caixas marcam o progresso, salvo só no navegador (localStorage). Jogo, versão e plataforma só se citados.
Patches (ReleaseHistory): versão/DLC citada, data ligada à versão e mudanças que a frase da versão sustenta (2+ palavras em comum).
Árvore de habilidades, calculadora de builds e árvore de missões ficam para os próximos PRs: precisam de dados por jogo e versão.

### TierList (#90)

3 a 12 itens citados na notícia; o leitor escolhe S, A, B, C ou D para cada um. Nada é gravado no servidor: a escolha fica
no `#tl=` da URL e o botão copia o link para compartilhar. Sem dado pessoal, sem moderação a fazer, sem risco de abuso de voto.
Sem JS, o bloco mostra a lista. Batalhas de popularidade usam a Enquete (#81, resultado real). Ranking agregado da comunidade,
bolões sem aposta e desafios diários ficam para os próximos PRs (precisam de tabela nova e proteção contra abuso).

### Objetos (#83)

2 a 8 objetos citados (armadura, nave, arma, veículo, equipamento, artefato, lugar, traje), com descrição da IA (anti-cópia).
Dono e onde aparece só se estão na mesma frase do objeto. Relações entre personagens com evidência continuam no bloco
Personagens (#75), e comparação de personagens usa Comparacao/Tabela. Grafo de relações navegável, mapa de mundos fictícios
e filmografia ligada às matérias ficam para os próximos PRs (precisam do índice de entidades das matérias).

### Cenas (#84)

2 a 10 momentos de trailer ou episódio. A minutagem (m:ss) tem que estar na fonte, e a frase dela tem que sustentar a descrição
da IA (2+ palavras em comum). O tipo rotula o que é detalhe e o que é leitura (easter egg, referência, teoria): ilustração
nunca aparece como evidência. Imagem anotada com hotspots, galeria de evolução e colecionáveis ficam para os próximos PRs:
coordenadas não podem vir da IA e precisam ser marcadas pelo código ou no /admin sobre imagens com licença (Galeria, #77).

### Variacao e Proporcao (#137, Quantitative Visual Intelligence)

Reuso: Numeros (grid de KPIs), Barras (barras comparativas) e Comparacao continuam como estão. O que faltava era a
variação e a proporção, que agora são calculadas pelo motor (`scripts/quant.mjs`), nunca pela IA.

- **Variacao** (PercentageDelta/BeforeAfterMetric): 1 a 4 métricas, cada uma com valor antigo e novo citados na fonte, na mesma
  frase da métrica ou cada um ligado ao seu rótulo (ano, versão, produto). O código calcula: variação relativa
  `(novo - antigo) / antigo × 100`; com `%` na fonte, **pontos percentuais** (2% → 3% = +1 p.p., nunca +50%); tempo menor =
  "X% menos tempo (N× mais rápido)"; vazão (fps, tokens/s) = "+X% (N×)"; base zero = só diferença absoluta. A direção aparece
  como "Alta"/"Queda" em texto e símbolo, sem cor de bom/ruim. Unidade que a fonte não usa junto do número é removida;
  `%` declarado sem `%` na fonte derruba a métrica. A nota diz que os valores são citados e a variação é calculada.
- **Proporcao** (PercentageRing/PercentageBreakdown): 1 percentual vira anel; 2 a 8 viram barra empilhada com denominador comum
  (`base`, obrigatório). Cada percentual com `%` na fonte e ligado ao rótulo. Soma acima de 100% = denominadores diferentes (rejeita);
  abaixo de 100% ganha "Não detalhado", marcado como calculado.

**Fallback determinístico** (`scripts/quant-extract.mjs`, `fromText`/`comFallback`): se a IA não mandou Variacao, o motor procura
frases "X passou/subiu/caiu de A para B" na fonte e propõe a Variacao, que passa pelo mesmo validador (valores também no texto da
matéria). Unidades diferentes nos dois lados ("800 mil para 1,2 milhão") não viram comparação. Rótulos "Antes"/"Depois" são do motor.

Limitações: fontes conflitantes (dois valores diferentes para a mesma métrica) não são detectadas além da ligação valor-rótulo;
o fallback só cobre o padrão "de A para B" (distribuições ainda dependem da IA apontar os percentuais).

### Destaques com impacto (#138, ImpactSummary)

Destaques ganhou `impactos` (2 a 4): para quem muda (`publico`), o que muda (`muda`, com as palavras da IA) e a limitação, se houver.
Cada impacto precisa de uma frase da fonte que sustente a mudança (pelo menos 2 palavras e metade das palavras) e cite o público:
todas as palavras que o distinguem ("PlayStation", "Series S"), ou a palavra genérica se for só "jogadores". A dimensão
(preço, data, desempenho, acesso, conteúdo) é decidida pelo código a partir dessa frase. A limitação só fica se ela e a frase dela
têm uma palavra de restrição ("só", "exceto", "a partir de", "não terá"). Impacto que repete um item do resumo cai.
Sem impacto da fonte, nada é inventado: Destaques volta a ser só o resumo. Destaques com impacto conta como bloco informativo
no plano (não é só complemento). Limitação: não há fallback sem IA para impacto, porque exige entender a consequência.

### Série e histórico com tendência (#139, HistoricalMetric)

Reuso de Serie, Barras e HistoricoPrecos, sem componente novo. Serie ganhou:
- **tendência** calculada pelo código (`tendencia` em `quant.mjs`): direção (alta, queda, estável, oscila), variação do primeiro
  ao último ponto com as mesmas regras da #137 (pontos percentuais, base zero), pico, vale e número de lacunas;
- **lacunas**: ponto com `valor: null` é um período citado sem dado ("sem dado"), só no meio da série e até 1/3 dos pontos;
- **sparkline** SVG decorativa (aria-hidden) acima das colunas, quebrada nas lacunas; os valores continuam em texto.
HistoricoPrecos ganhou a variação do primeiro ao último preço citado.
Fallback determinístico: "4,7 milhões no episódio 1, 5,7 milhões no episódio 2 e 8,2 milhões no episódio 4" (3+ pontos na mesma
frase, mesma unidade) vira Serie sem IA, pelo mesmo validador. Limitação: séries espalhadas em várias frases ainda dependem da IA.

### Comparação inteligente (#140, SmartComparison)

Reuso de Tabela e Comparacao, sem componente novo. Tabela: célula sem dado ("—", "n/d") ou sem prova na fonte fica "não informado" (antes a linha inteira caía), nunca estimada; linha repetida ou só com ausentes sai;
`baseline` (nome de uma linha) é o item de referência. A análise é do código (`analiseTabela` em `quant.mjs`): colunas iguais em
todas as linhas (somem no botão "Só diferenças", com JS; sem JS a nota lista quais são iguais), maior e menor por coluna numérica
com unidades convertidas (KB/MB/GB/TB, MHz/GHz, ms/s/min/h, W/kW; moedas só com a mesma moeda) e variação de cada célula contra
a referência (percentual vira pontos percentuais). A tabela diz "maior"/"menor", nunca "melhor": vencedor precisa de critério.
Comparacao: o que está igual nos dois lados vai para "Em comum" (`<details>`), separado das diferenças.
Correção de evidência: na mesma posição, o nome mais longo é o dono do número ("Switch 2 tem 12 GB" é do Switch 2).

### Simulador (#141, InteractiveCalculator)

Fórmula declarativa (`scripts/formula.mjs`): só números, ids do bloco, `+ - * /` e parênteses; parser próprio, sem `eval`/`Function`,
até 160 caracteres. `constantes` (1 a 4) são valores citados (o número na frase do assunto do rótulo, unidade conferida);
`entradas` (1 a 3) são premissas do leitor, com padrão, mínimo, máximo e passo. A fórmula usa todas as constantes e pelo menos
uma entrada; divisão por zero com os padrões derruba o bloco. Sem JS: constantes, padrões e o resultado com eles (SSR). Com JS:
campos numéricos com rótulo, limites e `aria-live` no resultado; a conta roda no navegador e nada é enviado.
Fallback sem IA: "US$ 3 por milhão de tokens", "R$ 0,95 por kWh", "por mês/hora/GB/usuário" vira "Simule o custo"
(preço citado × quantidade). Exemplos nos testes e no eval: API de IA (entrada/saída), energia, preço único (sem simulador).
Limitação: sem funções (mín., máx., arredondamento) e sem condicionais; ficam para quando houver caso real.

### Diagrama (#142, InteractiveDiagram)

Primitivo novo `diagram` e intenção `explicar`. Nós (3 a 10) citados na fonte, com detalhe opcional da IA que precisa de uma frase
da fonte citando o nó; conexões (2 a 15) só com os dois nós na mesma frase. Nó sem conexão sai. Os níveis (etapas/camadas) são
calculados pelo código pela maior distância desde a raiz; ciclo não trava (os nós do ciclo vão para o fim e a nota avisa).
Renderização sem JS: colunas por nível, cada nó com as saídas em texto ("→ banco vetorial") e o detalhe em `<details>`
(teclado nativo); em tela estreita as colunas viram pilha na mesma ordem. Linha do tempo com datas continua na Cronologia e
passos de jogo no Guia. Limitação: sem fallback sem IA (relações entre partes pedem leitura do texto).

### Notas por critério (#143, ScoreBreakdown)

Reuso de Notas. Cada nota fica como a fonte escreve, com a escala e a posição nela calculadas (`escalaNota`: "9/10", "4/5", "92",
"8,5", "93%") para a barra. Agregadores (Metacritic, OpenCritic, Rotten Tomatoes, IMDb, Letterboxd, Steam...) aparecem como
"agregador", separados da crítica de um "veículo"; o PopCrash não dá nota. Dimensões (2 a 8) só de um `avaliador` citado, cada
nota na frase da dimensão. Pesos só se a fonte dá todos em % (com a dimensão na frase); aí a média ponderada é do código.
Peso faltando em uma dimensão = sem pesos e sem média. Com 3+ dimensões, radar SVG decorativo; as notas continuam em texto.
Ranking continua como estava (ordem da fonte); notas por critério de vários veículos ficam para quando houver caso real.

### Composição editorial (#144)

O plano visual (`scripts/visual-plan.mjs`) passa a compor a matéria inteira, de forma determinística:
- **orçamento visual** pelo tamanho do texto: 1 bloco a cada 2 parágrafos, entre 2 e 5 (sem texto, 5);
- **seleção por intenção e valor**, não por quantidade (já existia: até 2 por intenção, um de cada componente, sem redundância);
- **sem repetir o texto**: Destaques, Comparacao, Personagens, Recomendacoes e Objetos com metade ou mais dos itens (25+
  caracteres) escritos iguais na matéria saem. Citacao (fala entre aspas) e blocos de dados ficam;
- **ritmo e hierarquia**: um bloco por parágrafo; o de mais valor fica onde a IA ou o texto o pôs e os outros descem para o
  próximo parágrafo livre; Destaques continua no fim.
Limites da Secao revisados e mantidos (profundidade 2, até 3 filhos, 6 folhas, 60 itens): continuam sendo a proteção de render
e tamanho; a #148 acrescenta a imagem como slot, sem abrir mais profundidade.

### Imagem nos blocos (#148, Composable A2UI)

Contrato em `docs/inteligencia-visual.md`. Sem componente novo: Secao, FichaJogo, FichaTitulo, Numeros, Citacao, Destaques,
Variacao e Diagrama têm o slot `imagem` (`MEDIA_SLOT`). Na geração, a IA só pede
(`{"pedido":{"entidade","tipo","enquadramento","alt"}}`), com a entidade citada na fonte; URL escrita pela IA é ignorada.
`withImages(surface, resolver)` resolve os pedidos antes de gravar (no fill-news: biblioteca #147 com `VISUAL_AGENT=on|shadow`;
o agente #145 entra no mesmo resolver) usando `visualRequest` e `resolvedImage` (só asset publicável). Pedido sem asset some.
Na leitura só vale imagem resolvida: host permitido, alt, crédito e licença; página de origem só https. Até 2 imagens por matéria
(`LIMITS.maxImages`); as demais saem. Renderização: `<img>` com largura/altura (sem salto de layout), `loading="lazy"`,
`decoding="async"`, crédito com link e "Ilustração gerada por IA" quando for o caso; no desktop a imagem fica ao lado do bloco.
Limitação: sem a flag ligada, nenhum bloco ganha imagem (comportamento atual).

## Evals

`node scripts/evals/a2ui-eval.mjs` (metas da #54: acerto ≥95%, validade 100%, zero inventados e duplicações).
Os casos ficam em `scripts/evals/a2ui-cases.json`, incluindo composição válida e Secao aninhada/inventada.
O eval usa o mesmo caminho do fill-news, com os fallbacks do motor. Casos `quant-*` (#137): benchmark de GPU, tempo de IA,
bilheteria, vendas em queda, audiência, pontos percentuais, distribuição, unidades diferentes, sem comparação (falso positivo)
e rótulo/unidade inventados. Resultado em 13/12/2026: 57 casos, acerto 100%, validade 100%, 0 inventados, 0 duplicações.

### Visualizações de dados (#198) e quantitativo/comércio (#207)

Folhas `chart` com **SVG inline** (`role="img"` + resumo em `aria-label`) e os mesmos números em texto (tabela em
`<details>`, lista ou a própria tabela no MapaCalor/CustoDetalhado). Sem JS e sem lib. Renderizadores em
`src/components/a2ui/Graficos.tsx` e `Comercio.tsx`; cálculos em `scripts/quant-charts.mjs` (escala, níveis, treemap
squarified, correlação de Pearson, cascata, faixas do histograma). Série diferenciada por cor, traço e marcador.

| Componente | Regra de fato (validador) | Calculado pelo código |
|---|---|---|
| Linhas | valor ligado ao item e com o período na frase; sem prova = lacuna; série com < 2/3 dos pontos cai | tendência por série |
| Radar | valor ligado ao item e com o critério na frase; critério sem valor em algum item cai | escala (citada, ou 5/10/100) |
| MapaCalor | célula ligada à linha e com a coluna na frase; 60%+ das células com dado | 5 níveis de cor (valor sempre escrito) |
| Treemap | partes ligadas ao rótulo; total só em frase com "total/ao todo/soma" | %, "Outros (não detalhado)" |
| CustoDetalhado | como Treemap, com a moeda junto de cada número | %, parte não detalhada |
| Dispersao | as duas medidas ligadas ao item | correlação (5+ pontos), com "não indica causa" |
| Cascata | valores ligados ao rótulo; **sinal pela palavra junto do número** (caiu, custos x somou, receita) | acumulados e final; final citado tem que bater |
| Histograma | faixas citadas e ligadas ao valor; % somando > 100 cai | ordem das faixas, moda, mediana |
| Fluxos | origem, destino e valor na mesma frase; ciclo cai | níveis (colunas), diferença entrada/saída em texto |
| Produto | preço com moeda, ligado ao produto e **sempre datado**; specs citadas | — (sem link: loja/afiliado só pelo código) |
| Download | URL https copiada da fonte, sem credencial; só PDF/ZIP/EPUB/CSV/TXT/JSON/imagem/áudio/vídeo | tipo pela extensão, domínio escrito |

**Seleção automática** (`scripts/chart-plan.mjs`, chamado por `comFallback`): a partir do que a IA mandou, o motor propõe a
forma mais informativa com os mesmos números (Tabela itens x períodos → Linhas; Tabela de notas → Radar; Tabela 3x3+ →
MapaCalor; Tabela de 2 medidas com "relação" na fonte → Dispersao; Barras de faixas → Histograma; Barras com total citado →
Treemap ou CustoDetalhado). A candidata passa pela mesma validação; no plano, o gráfico de mais valor fica e o que repete os
números sai (`semSubconjunto` + redundância). Com 3+ gráficos sem números repetidos, o plano monta **Abas "Os números"**
(`emPainelDados`), que ocupa 1 lugar no orçamento. Gatilhos do prompt dinâmico em `TRIGGERS` (`prompts.mjs`).

**Evals**: 16 casos novos em `a2ui-cases.json` (matérias completas, fatos inventados plantados, composição em Secao e Abas com
`containers`). Screenshots desktop (1366px) e celular (390px) com `node scripts/evals/a2ui-shots.mjs` (render SSR real dos
componentes, sem banco nem site no ar; confere rolagem lateral, SVG rotulado, números em texto e zero JS).
