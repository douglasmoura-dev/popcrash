# A2UI composicional: contratos compartilhados (#196 a #200)

Este documento é o contrato que todas as frentes seguem. Quem muda o contrato muda este arquivo no mesmo PR.

## 1. Auditoria (14/12): existente, parcial, ausente

| Issue | Existe | Parcial | Ausente |
|---|---|---|---|
| #196 Layout | Secao grid/lista (Row/Column), slot de imagem (#148) | Stack (= lista), alinhamento e proporção fixos no CSS | BentoGrid, SplitView, Overlay, slots nomeados, breakpoints por bloco |
| #197 Navegação | **Abas (este PR)**, spoiler em `<details>` (Episodios, Guia) | Accordion/ExpandableSection (só spoiler), FilterChips (filtro do Recomendacoes), Stepper (Cronologia navegável) | Carousel, SegmentedControl, Drawer, Popover, Tooltip |
| #198 Dados | Barras, Serie, Variacao, Proporcao, Tabela, Notas, HistoricoPrecos; **entregue (#198/#207)**: Linhas (multilinha/área), Radar, MapaCalor, Treemap, Dispersao, Cascata, Histograma, Fluxos, CustoDetalhado, Produto, Download | — | — |
| #199 Mídia | Galeria, Trailer, Cenas (minutagem), Objetos, slot de imagem resolvido (#148, #145-#147); **ImagemAnotada, ComparacaoImagens, Camadas, Storyboard, zoom (PR #199)** | | |
| #200 DS | Classes `.a2ui-*` em `globals.css`, Numeros (~StatCard), Notas (~Rating), Destaques (~Callout), status do Rumores (~Badge), foto do Elenco (~Avatar) | ProgressBar (progresso do Guia), LinkCard (Recomendacoes) | Chip, Divider, Icon, Skeleton, EmptyState, tokens nomeados (hoje cores soltas no CSS) |

## 2. Árvore de composição (já no código)

- Registro: `scripts/a2ui-catalog.mjs`. Container = componente com `container: { kind, min, max, contem, layouts? }`.
  - `kind: 'layout'` (tudo visível): `Secao`. Layout novo (#196) entra em `container.layouts` da Secao, **não** vira componente novo.
  - `kind: 'navegacao'` (um painel por vez): `Abas` (4), `Acordeao` (5, tudo fechado, `<details>`), `Carrossel` (6, só folhas, scroll-snap) e `Passos` (8, rádios numerados com "Próximo").
    `container.visivel` diz o que conta como visível (`primeiro` ou `nenhum`, via `painelVisivel`); `container.rotulo` diz de onde vem o rótulo do painel (`codigo` = `ABA_ROTULO`, `titulo` = título do filho, com fallback no código; `rotuloNoContainer`). Rótulo repetido cai.
    SegmentedControl e FilterChips = `Controle` (#208); Popover/Tooltip ficam no #206; Drawer não entra (sem JS não tem ganho sobre o acordeão).
  - `contem`: `folha`, `layout`. Regra fixa: layout só contém folha; navegação contém folha ou layout; navegação nunca aninha.
- Helpers: `leaves`, `visibleLeaves`, `mapLeaves`, `podeConter`, `containerOf`, `isNav` (registro) e `rotuloPainel` (a2ui.mjs).
  Nada de `component === 'Secao'` novo no código: use `CONTAINERS.has(...)` / `isNav(...)`.
- Validação: `container()` em `scripts/a2ui.mjs` é genérica; vale na gravação e na leitura. Fallback: com 1 filho válido vira o filho; sem filho, some.
- Superfície A2UI: containers guardam `children` (ids). Leitura recursiva com proteção de ciclo e id repetido.

## 3. Limites (revistos)

| Limite | Antes | Agora | Por quê |
|---|---|---|---|
| `maxDepth` | 2 | 3 | root > navegação > layout > bloco (aba com composição completa) |
| `maxBlocks` (folhas visíveis) | 6 | 6 | o que o leitor vê de uma vez continua igual (CWV, ritmo #144) |
| `maxLeaves` (total) | 6 | 12 | painel fechado não pesa na vista; HTML continua no SSR |
| `maxItems` | 60 | 120 total, 60 visíveis | idem |
| filhos por container | 3 | do registro (`Secao` até 4, mas o layout manda: bento 3-4, split/overlay 2, grid/stack/row 2-3; `Abas` 4) | cada container e cada layout dizem o seu |

No plano visual (`visual-plan.mjs`), um container de navegação ocupa **1 lugar** do orçamento por parágrafos.
Blocos que só estouraram o orçamento (não repetidos nem redundantes; até 4, mínimo 2, sem Destaques/Quiz/Enquete) vão para um `Acordeao` "Mais detalhes" no fim da matéria, em vez de sumir.

Revisão #196 (14/12): `maxBlocks` 6 visíveis fica. Com layouts, 6 folhas já dão uma matéria rica (ex.: bento de 3 + split
de 2 + 1 solto) e o orçamento por parágrafos (#144, até 5 lugares) segura o ritmo e o CWV; o que cresce é o arranjo, não a
quantidade. Profundidade 3 basta: layout só contém folha, então "Secao dentro de Secao" não acrescenta nada que um bento não
faça, e evita árvore que o leitor não percebe.

## 4. Regras para todo componente novo

1. Entrada no registro (primitivo, intenções, nichos, `prompt` com o formato para a IA), validador em `a2ui.mjs` e
   renderizador SSR em `A2uiBlocks.tsx`. O teste do catálogo falha se faltar um dos três.
2. Fato, número, data e nome só da fonte (`inSource`, `evidence.mjs`). Cálculo é do código (`quant.mjs`), nunca da IA.
   Texto livre da IA entra em `TEXTO_DO_BLOCO` (anti-cópia). Coordenada de imagem nunca vem da IA (código ou /admin).
3. SSR: conteúdo essencial no HTML do servidor, inclusive painel inativo. Sem JS o bloco funciona (CSS/rádio/`<details>`)
   ou degrada para lista/tabela legível. Interação só em `A2uiInteractive.tsx`, hidratada à parte. Sem lib de gráfico nova:
   SVG inline + `<table>` acessível com os mesmos dados.
4. Acessibilidade: teclado, foco visível, rótulo de texto (não só cor), contraste AA. Mobile primeiro (375px).
5. Free First: nada de IA por visita. Tudo é decidido na geração (fill-news) e gravado na superfície.
6. Seleção automática: gatilho em `TRIGGERS` (`prompts.mjs`), intenção no registro e, quando fizer sentido, regra no
   plano visual (exemplo: `emAbas` agrupa 3+ blocos de referência da mesma obra em Abas). O PR só fecha a issue se o eval
   mostrar o motor escolhendo o componente sozinho.
7. Evals: casos em `scripts/evals/a2ui-cases.json` (metas: ≥95% acerto, 100% validade, 0 inventados, 0 duplicação),
   teste de composição (o componente dentro de Secao e de Abas) e screenshots desktop e mobile com `scripts/evals/page-eval.mjs`.
8. Design System (#200): markup repetido usa as primitivas de `src/components/a2ui/ui.tsx` (Badge, Avatar, Chip,
   ProgressBar, Rating, Callout, Divider, Icon, EmptyState, StatCard, LinkCard; Skeleton só para conteúdo assíncrono).
   Cada primitiva gera o mesmo elemento HTML de antes; o estilo comum fica em `.a2ui-<primitiva>`. Cor, raio, foco e alvo
   de toque só por token (`:root` da seção #200 em `globals.css`); `src/lib/a2ui-ds.test.ts` falha com cor solta.

## 5. Arquivos compartilhados (evitar conflito)

Só **acrescentar** em: `COMPONENTS` e `ABA_ROTULO` (registro), `VALIDATORS` e `TEXTO_DO_BLOCO` (a2ui.mjs), `CATALOG`
(A2uiBlocks.tsx), `TRIGGERS`/`GUIDE_ORDER` (prompts.mjs), `a2ui-cases.json`, `globals.css` (uma seção por issue).
`CATALOG_VERSION`: suba o minor; no rebase, fique com o maior. Mudança em `container()`, `withinBudget` ou nos limites é do
dono do #196 e passa por este documento.

## 6. Frentes

| Frente | Dono | Escopo |
|---|---|---|
| Contratos + Abas | thread "Adicionar bloco de abas no A2UI" | este PR; depois o resto do #197 (Accordion, Carousel, Stepper, SegmentedControl, Drawer, Popover, Tooltip, FilterChips) |
| #196 Layout | thread própria | layouts da Secao (bento, split, stack, row, overlay), slots, proporções, breakpoints |
| #198 Dados | thread própria | Radar, Heatmap, Treemap, Scatter, área, multilinha, waterfall, histograma, reusando Serie/Barras/Variacao/Proporcao/Notas |
| #199 Mídia | thread própria | AnnotatedImage, ComparisonSlider, LayerExplorer, Storyboard, zoom, reusando Galeria/Cenas/Objetos e #145-#147 |
| #200 DS | thread própria | `src/components/a2ui/ui.tsx` (Badge, Avatar, Chip, ProgressBar, Rating, Callout, Divider, Icon, EmptyState, StatCard, LinkCard) + tokens; troca o markup repetido dos renderizadores por eles sem mudar o HTML semântico |

## 7. Comunicação entre componentes (#208)

Nada de JS da IA. A superfície declara dados; um runtime único do site interpreta.

- **Quem publica**: bloco com `estado.publica` no registro (ex.: `{ tipo: 'numero' }`) pode ter a prop `var` (id
  `/^[a-z][a-z0-9_]{0,23}$/`). Ex.: Controle publica o valor escolhido, Checklist publica o total feito, Decisao publica o
  resultado. A variável nasce do bloco que publica; não há estado solto na superfície. No máximo 16 variáveis por matéria.
- **Quem lê**: bloco com `estado.liga` no registro (ex.: `{ entrada: 'numero', filtro: 'opcao' }`) pode ter a prop
  `ligacoes: { <prop>: "<var>" }`. O tipo da variável tem que bater com o tipo da prop.
- **Eventos**: o registro diz o que o bloco emite em `estado.emite` (ex.: `['alterar']`, `['escolher']`). A ação é sempre
  `set` da variável do próprio bloco; ações extras (`resetar`, `irPara` painel) só pelo código do runtime.
- **Validação** (`scripts/a2ui-state.mjs`, `ligaEstado(blocks)`, roda no fim de `buildSurface` e de `surfaceBlocks`):
  variável sem quem publica, tipo errado, id repetido ou ciclo (A lê B que lê A) derrubam só a ligação, nunca o bloco.
  Bloco que só existe para publicar (Controle) sem nenhum leitor some.
- **Contas**: só `formula.mjs` (+ − × ÷ e parênteses). Sem `eval`/`Function`.
- **Cliente**: `src/components/A2uiEstado.tsx` (client): `EstadoProvider` (envolve a matéria em `MateriaBody`),
  `useVar(id)` (lê; `undefined` sem provider, ex.: /admin) e `usePublica(id, valor)` (publica). Estado só na página,
  isolado por matéria, nada vai para o servidor.
- **SSR**: tudo renderiza com o valor inicial; sem JS o leitor vê esse estado completo.
- **Primeiro par entregue (PR do #208)**: `Controle` (número ou opção, só publica) ligado a `Tabela.filtro`,
  `Simulador.<entrada>` e `Abas.aba`. O motor cria sozinho o filtro de uma Tabela com coluna de categoria
  (`filtroAuto` no plano visual: Secao em pilha com Controle + Tabela).
- **Limite conhecido**: o documento editorial (#93, `ArticleDoc`) valida cada bloco sozinho, então ligações entre
  blocos ainda não valem lá (o Controle cai e a Tabela fica completa). Vale no corpo legado com `MateriaBody`.

## 8. Issues #202 a #208: onde cada uma entra

| Issue | Encaixe | Frente |
|---|---|---|
| #208 Runtime (estado, eventos, simulação, mapas, código) | contrato da seção 7; base de #203 e da parte interativa de #205. Mapas: folha `Mapa` (seção 11). Animação e conteúdo técnico ficam no #203 | esta thread |
| #207 Quantitativo e comércio | Radar/Waterfall/Sankey/CostBreakdown = #198; ProductCard/DownloadCard = folhas novas com preço datado | thread #198 |
| #202 Mídia audiovisual | BeforeAfter/Hotspot = #199; player, capítulos, 360, 3D, quadrinhos = folhas de mídia | thread #199 |
| #206 Narrativa e ao vivo | **feito** (seção 9): AoVivo, Spoiler, Perspectivas, Glossario; Calendario, Cronologia e Citacao estendidos | thread própria |
| #205 Descoberta e coleções | reusa Tabela, Guia, TierList, Recomendacoes, Enquete; filtros via runtime #208 | thread nova |
| #204 Grafos e competições | **feito**: Diagrama ganhou `hierarquia` (TreeView), `rede` (NetworkGraph, relações tipadas) e `habilidades` (SkillTree, build com pré-requisitos); Personagens com 3+ relações desenha o grafo; folhas novas Chaveamento (TournamentBracket) e Draft (DraftSimulator). Ver seção 11 | thread #204 |
| #203 Simulações e técnico | reusa Simulador, Diagrama; depende do runtime #208 | thread nova, depois do contrato #208 |

## 9. #205 Descoberta e coleções (auditoria e entrega)

| Capacidade | Antes | Agora |
|---|---|---|
| SortableTable | Tabela já ordena e filtra (ilha) | + "Restaurar tabela" e estado vazio no filtro |
| SearchableList | só a Tabela tinha filtro | `CampoBusca` (primitiva) em Tabela, Recomendacoes, Objetos e Checklist (6+ itens), com estado vazio e "Limpar filtros" |
| Checklist | Guia (só games) com progresso | folha **Checklist** (todos os nichos); progresso local compartilhado (`useProgressoLocal`) por Maratona, Guia, Checklist e coleção; "Desmarcar tudo" |
| TierListBuilder | TierList com #hash | + "Limpar lista" |
| DecisionTree | ausente | folha **Decisao**: perguntas → resultado citado; sem ciclo por construção (opção só aponta para pergunta posterior); SSR com 1ª pergunta e regras (caminho de cada resposta) em `<details>` |
| CollectibleTracker | Objetos sem interação | Objetos com `colecao` (IA pede, código exige 3+ itens): "Tenho", progresso local, busca e filtro por tipo, "Zerar coleção" |
| PollBattle | Enquete com votos reais (poll_votes, limite por IP, Origin) | 2 opções → `formato: "duelo"` decidido pelo código, mesma API |

Motor: gatilhos `Checklist`/`Decisao` e Objetos ampliado em `TRIGGERS`; formatos no registro e no guia; necessidades `escolha`, `preparo`
e `colecao` em `a2ui-score.mjs`. Estado interno a cada ilha; quando o runtime #208 sair, Decisao publica `texto` (`escolher`) e
Checklist publica `numero` (`alterar`).
## 10. Entregue em #198/#207 (o que mudou em código compartilhado)

- `itemCount` conta também `series`, `faixas`, `eixos`, `fluxos`, `especificacoes`.
- `toComponent`: `fonte` em texto (quem mediu, ex.: Comscore) fica nas props; só `fonte` URL vai em `@metadata` (antes o nome sumia na releitura).
- Plano visual: `blockNumbers`/`blockEntities` enxergam séries, faixas, pontos, passos e fluxos; `semSubconjunto` tira gráfico cujos
  números estão todos num gráfico maior; `emPainelDados` agrupa 3+ gráficos em Abas "Os números".
- Fallback de Serie por texto (`serieCandidates`) só com rótulos de período (antes "na China", "em arte" viravam série no tempo).
- `ABA_ROTULO`: rótulo de aba para os gráficos (Por item, No tempo, Evolução, Perfil, Mapa de calor, Divisão, Relação, Distribuição...).

## 11. Grafos e competições (#204)

- **Reuso, sem componente novo de grafo**: TreeView, NetworkGraph e SkillTree são tipos do `Diagrama`; a forma final é do
  código (`scripts/grafos.mjs`): hierarquia que não é árvore vira rede; habilidades com ciclo vira rede. NetworkGraph de
  personagens = `Personagens` (3+ relações citadas desenham o grafo). SVG compartilhado em `src/components/a2ui/grafo.tsx`
  (paisagem no desktop, retrato no celular, trocados por CSS) e sempre seguido da lista em texto.
- **Relação tipada**: lista fechada `RELACOES` (parente, aliado, rival, pertence, depende); o tipo só fica com pista na frase
  da fonte que liga os dois nós. Traço diferente + texto (nunca só cor).
- **Chaveamento**: a IA só diz quem enfrenta quem por fase. Vencedor ("A venceu B", "B perdeu para A", sem outro time no
  meio da frase), placar (o primeiro depois dos dois nomes, orientado pelo vencedor), estado (encerrada, agendada, a definir),
  eliminados e campeão são do código (`regrasChave`). Fallback do motor: `chaveamentoCandidates` (em `fromText`) monta o
  bloco sozinho quando a fonte tem 2+ fases com confrontos decididos.
- **Draft**: equipe + escolha na mesma frase; veto só com "baniu/vetou"; número só se citado; ordem pelo número ou pela
  posição na fonte. Ilha de replay (`DraftInterativo`); sem JS, a tabela inteira.
- **Plano visual**: Chaveamento e Draft soltos viram `Abas` (`emAbasCompeticao`), um lugar no orçamento.
- **Evals**: 11 casos no `a2ui-cases.json`; matérias completas `games-final-mundial` e `animes-boruto-quem-e-quem` no
  `articles.json` com as necessidades novas `competicao` e `relacoes` (`a2ui-score.mjs`).

## 12. Mídia interativa (#199, implementado)

- **figura**: imagem essencial do bloco de mídia (`FIGURA_BLOCKS`). Na gravação só `{pedido:{entidade,versao?,tipo,enquadramento,alt}}`
  com entidade e versão citadas; `withImages` resolve pela biblioteca/agente (#145-#147) e `aplicarImagens` grava a imagem
  resolvida (crédito, licença, dimensões). Pedido igual resolve uma vez. Orçamento: `LIMITS.maxFiguras` (8) por matéria.
- **Equivalência**: camadas de ComparacaoImagens/Camadas pedem o mesmo enquadramento; na leitura, proporção a até 8% da
  primeira e URLs distintas. Imagens boas mas não equivalentes viram **Galeria** (fallback estático); sem 2 imagens, o bloco cai.
- **Coordenadas**: `pontos[].x/y` (0 a 1) só na leitura; a IA nunca grava posição. O /admin grava pelo editor de pontos
  (`editBlocks` op `pontos`). Sem coordenada, a legenda numerada é o bloco inteiro.
- **SSR/sem JS**: Camadas e ComparacaoImagens com rádio + CSS (caixa de proporção fixa); slider (`SliderComparacao`) e zoom
  (`ZoomFigura`, `<dialog>`) são ilhas; zoom sem JS é link para o original. Storyboard é `<ol>`; minutagem vira link para o
  Trailer da mesma superfície (videoId só do código).
- **Motor**: `TRIGGERS` (prompts.mjs) e, no plano visual, `comMidia` empilha imagem + dado das mesmas entidades numa Secao
  (ComparacaoImagens/Camadas + Comparacao/Tabela/Variacao; ImagemAnotada + Objetos/Personagens).
- **Evals**: casos `midia-*` em a2ui-cases.json (com `imagens` = o que a biblioteca devolveria e `admin.pontos`); página
  `/a2ui/fixtures/[id]` (só com `A2UI_FIXTURES=1`) e `scripts/evals/a2ui-midia-shots.mjs` (screenshots desktop/celular, SSR, CLS,
  alt/dimensões, rádio, slider e zoom).

## 13. Mídia audiovisual (#202, implementado)

| Pedido na issue | Onde ficou |
|---|---|
| BeforeAfterSlider | ComparacaoImagens (#199) |
| HotspotExplorer | ImagemAnotada (#199), pontos pelo /admin |
| FullscreenViewer | `ZoomFigura` em toda imagem A2UI (#199) |
| VideoTimestamp / VideoChapter | minutagens de Cenas e Storyboard ganham o `videoId` do Trailer (código) e, com JS, abrem o player da página no segundo certo (evento `a2ui:video`); sem JS, link para o YouTube com `t=` |
| Player | Trailer com `PlayerVideo`: miniatura no SSR, iframe youtube-nocookie só no clique (caixa 16:9 fixa) |
| AudioPlayer | `Audio` (só código): faixa ou álbum do Spotify linkado no corpo da fonte e citado no texto (podcast e playlist não entram) + oEmbed oficial; cartão no SSR, player só no clique |
| ModelViewer3D | `Modelo3D` (só código): link do Sketchfab na fonte + oEmbed; prévia no SSR, viewer oficial só no clique. Nenhum arquivo 3D é carregado pelo site |
| InstagramPost | `Instagram` (só código): post público (p/reel/tv) citado ou embutido na fonte; @autor e legenda da página de embed oficial, com crédito; embed oficial direto na matéria (iframe com loading="lazy", altura fixa), link e crédito abaixo. Até 2 por matéria, fora da conta de blocos, depois do parágrafo que fala do post. Matérias antigas: `posts-admin instagram <ids>\|auto [dias]` (WRITE=1 grava) |
| Panorama360 | `Panorama`: figura 1,9:1 ou mais (biblioteca visual), faixa rolável (teclado/toque) e arrastável com JS |
| ComicReader | `Quadrinhos`: a IA pede N páginas da obra citada; só páginas com licença, equivalentes e distintas; leitura página a página por rádio + CSS, zoom em cada uma |

`scripts/embeds.mjs` (fill-news): links do corpo do RSS; a página da fonte só é baixada quando o texto fala de podcast/3D.

## 14. Mapas (#208)

| Pedido | Entrega |
|---|---|
| InteractiveMap | folha `Mapa`: SVG com a base `/a2ui/mundo.svg` (Natural Earth 1:110m, domínio público, equirretangular) recortada nos pontos (`scripts/mapa-vista.mjs`, mesmo cálculo no SSR e na ilha) |
| MapMarker | `locais[]`: nome citado na fonte, descrição só com apoio na frase do lugar, ponto numerado + lista numerada (alternativa em texto) |
| MapLayer | `camada` (só se citada); `estado.liga {camada:'opcao'}`; o plano cria sozinho o `Controle` "Mostrar" quando há 4+ lugares e 2 a 4 camadas (`FILTROS` em `visual-plan.mjs`) |
| SpatialExplorer | lista e mapa ligados (foco ou mouse no item destaca o ponto) |
| Coordenadas | só do código: `scripts/geo.mjs` busca no Wikidata (CC0) na geração (`withGeo` no `enrichSurface`), aceita o 1º item com rótulo igual ao nome e P625 na Terra; link do item no rodapé. IA nunca manda lat/lon (`stripGeo`). Menos de 2 pontos: o Mapa sai |
| Mapa fictício (mundo de jogo) | não é este bloco: imagem oficial com pontos do /admin (`ImagemAnotada`, #199) |

Sem tile externo nem chamada por visita: a base é um arquivo estático em cache. Necessidade `lugares` no `a2ui-score.mjs` (turnê, sedes, locações).

## 15. Simulações e conteúdo técnico (#203)

Auditoria: **existe** Simulador (#141) e Diagrama (#142); **parcial** Requisitos/FichaJogo (specs), Proporcao (uso de memória),
Abas (abas de código); **ausente** o resto. Para não duplicar, cada capacidade da issue virou folha nova só quando o dado é
outro; o que é variação vira modo ou prop:

| Capacidade da issue | Onde ficou |
|---|---|
| CodeBlock, CodeTabs, CodeDiff, CodeExecutionVisualizer | `Codigo` com `modo` bloco, abas (mesmo DS das Abas: rádios + CSS), diff (LCS do código) e passos (explicação linha a linha; nada é executado) |
| TerminalSimulator | `Terminal` (`comandos` citados; "$" é do site; reprodução linha a linha) |
| MathRenderer | `Formula` (formula.mjs em MathML nativo, valores citados, resultado do código, `confere` se bate com a fonte); o Simulador ganhou "Ver a conta" com o mesmo `FormulaMath` |
| PixelDensitySimulator + DevicePreview | `Telas` (diagonal e resolução citadas na mesma frase; PPI, proporção, cm, pixels por grau e lupa calculados; `ligacoes.distancia` lê um Controle) |
| ColorGamutExplorer | `Gamut` (cobertura citada; primárias oficiais e locus CIE 1931 são constantes do código; liga/desliga com checkbox + `:has`, sem JS) |
| MemoryVisualizer | `Memoria` (total e partes citados; sobra calculada) |
| TokenVisualizer | `Tokens` (divisão "real" só se a notícia mostra os tokens e cita a quantidade; senão divisão do código rotulada como ilustrativa) |
| SpecExplorer | `Especificacoes` (grupos em `<details>`) |
| InteractiveCanvas | `Simulador.grafico` (id da entrada): curva SVG calculada pela fórmula, ponto segue o leitor |
| Animation | capacidade transversal, não componente: CSS (digitação do Terminal, linha marcada do Codigo, ponto da curva), desligada em `prefers-reduced-motion` e sem mudar altura (sem CLS) |

Regras: código e comandos são texto escapado pelo React, cada linha conferida na fonte (espaços normalizados); nada roda.
Número solto na fórmula só se for conversão comum (2, 10, 1000, 1024...) ou estiver na fonte. Tudo que é derivado (diff, PPI,
sobra, resultado, divisão de tokens) é refeito na leitura; o que vem do banco não é confiável. Lógica pura em
`scripts/a2ui-tecnico.mjs`; renderizadores em `src/components/A2uiTecnico.tsx` e ilhas em `A2uiTecnicoInterativo.tsx`.

Motor: gatilhos em `TRIGGERS`, linha de tecnologia no guia (`GUIDE_INTRO`) e fallback sem IA (`tecnicoCandidates` em
`fromText`: Telas e Gamut saem do texto da fonte). Nichos: `tech_ai` e `games` (Formula em todos). Evals: 15 casos
`tec-*` em `a2ui-cases.json` (inventados plantados, composição em Abas/Secao/Controle, nicho que não usa) e 3 matérias
completas `tec-*` em `articles.json`.

## 16. Narrativa e ao vivo (#206)

| Capacidade | Como entrou | Reuso |
|---|---|---|
| Calendar / ReleaseTimeline | `Calendario` ganha `iso` (código), `<time datetime>`, "Já saiu"/"Hoje", horário no fuso do leitor (só fuso sem horário de verão ambíguo) e `.ics` gerado no navegador | Calendario, `datas.mjs` |
| ScrollNarrative | `Cronologia` com `modo: "narrativa"`: todos os eventos à vista e marcador fixo atualizado por IntersectionObserver. Quem liga é o plano visual (5+ eventos em matéria de 5+ parágrafos); nunca dentro de Secao/Abas | Cronologia |
| CitationPopover | `Citacao` com `contexto` e `data` na mesma frase do autor na fonte, em `<details>` (sem JS). Veículo de origem continua proibido (`semFonte`) | Citacao |
| SpoilerReveal | folha `Spoiler` (aviso do código por `tipo`), mesmo `<details>` dos resumos de Episodios | spoiler `<details>` |
| StoryExplorer | folha `Perspectivas`: 2 a 4 ângulos de lista fechada (`ANGULOS`), nas mesmas abas de rádio do `Abas` (`RadioTabs`) | Abas |
| InteractiveGlossary | folha `Glossario`: termo citado; definição só se uma frase da fonte com o termo a sustenta. `<dl>` com âncora `#g-termo`, busca com 5+ termos | — |
| LiveBlog | folha `AoVivo`: entradas sustentadas pela fonte, hora só da mesma frase; carimbos `em`/`inicio`/`atualizado` só do código (`scripts/ao-vivo.mjs`). O worker relê a fonte a cada `AO_VIVO_MIN` (5; 0 desliga) e encerra pela fonte ou depois de `AO_VIVO_HORAS` (12). Site: SSR + `/api/ao-vivo/<slug>` com ISR de 30 s (`revalidate`), aviso "N atualizações novas" (não empurra a leitura) e JSON-LD `LiveBlogPosting` | Cronologia, copy-check |

Texto livre da IA dos blocos novos está em `TEXTO_DO_BLOCO` (anti-cópia) e no `repeteTexto` do plano. Evals: 8 casos em
`a2ui-cases.json`, 4 matérias completas em `articles.json` (necessidades `aovivo`, `historia`, `spoiler` e `explicar` em
`a2ui-score.mjs`) e screenshots sem banco com `node scripts/evals/a2ui-shots.mjs` (desktop e celular, sem JS).

## 17. Layouts da Secao (#196)

Registro: `LAYOUTS` em `a2ui-catalog.mjs` (não são componentes; são valores de `layout` da Secao, em `container.layouts`).

| Layout | Filhos | Slots (por posição) | Quando o motor usa |
|---|---|---|---|
| `grid` | 2-3 | item | legado (#82) e compactos que não são cartões |
| `stack` | 2-3 | item | 2+ largos (o motor não compõe: pilha não ganha nada) |
| `row` | 2-3 | item | só compactos (números, citação, ficha) |
| `split` | 2 | principal, lateral | 1 largo + 1 compacto; `proporcao` 1:1, 2:1, 1:2, 3:2, 2:3 (padrão 2:1) |
| `bento` | 3-4 | destaque, apoio... | 1 largo + 2 ou 3 compactos (largo no destaque) |
| `overlay` | 2 | sobre, sobre | 2 cartões (`CARTOES`) + imagem resolvida da Secao; sem imagem ou com não cartão, o código troca o layout |

- Peso: `LARGOS` / `pesoDe` no registro (também usado pelo layout da matéria #94). `CARTOES`: compactos bons em fileira e sobre imagem.
- `escolherLayout(secao)`: o código decide layout, ordem dos slots, `proporcao`, `quebra` e `alinhar` pelos filhos. A IA pode mandar
  `layout`, mas o plano visual recalcula (inclusive Secao dentro de Abas). `ajustaLayout`: Secao que perdeu filho (orçamento, números
  fora da matéria, nicho) ou imagem troca de layout em vez de quebrar. `"lista"` (#82) é lido como `stack`.
- Composição automática (`comporSecoes`, plano visual): blocos soltos que caem no **mesmo parágrafo** viram uma Secao (nunca 2 largos,
  nunca Destaques/Quiz/Enquete/Trailer/Galeria/Simulador/TierList). Em Abas com mais blocos do que abas, os compactos que sobram entram
  no painel da ficha como Secao. Seleção e orçamento não mudam: só o arranjo.
- `quebra` (`estreita` 420, `media` 560, `larga` 720 px) é a largura do **container** (container query), não da tela: a mesma Secao
  funciona no corpo e dentro de uma aba. Abaixo da quebra, empilha (mobile primeiro). DOM = ordem visual (leitor de tela e teclado).
- Overlay sem posição absoluta: os blocos (opacos, contraste do próprio bloco) sobem sobre a base da imagem; no celular ficam abaixo dela.
- Imagem da Secao: agora validada como as das folhas (pedido na geração, resolvida na leitura); antes caía na validação.
- Evals: casos `layout-*` em `a2ui-cases.json` com `estrutura` (ex.: `Secao:bento(Barras+Numeros+Citacao)`, `Abas(...|Secao:row(...)|...)`)
  e `semContainer`. Vitrine: `/a2ui/vitrine/<id>` (só `A2UI_VITRINE=1`, noindex) renderiza o caso como matéria; screenshots desktop e
  celular com `EVAL_VITRINE='layout-*,vitrine-overlay' EVAL_SITE=http://localhost:3002 node scripts/evals/page-eval.mjs`. Outras frentes
  podem usar a vitrine para os seus casos (basta `conteudo` no caso).
