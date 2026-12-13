# Motor editorial independente do modelo (Free First)

Diretriz do Douglas (13/12): a qualidade visual não pode depender da inteligência do LLM. A IA entende e escreve; o
motor editorial (código) seleciona, compõe, calcula, valida e faz fallback. Nenhuma IA na visita do leitor.

## Auditoria (13/12, antes da mudança)

| Ponto | Estado encontrado |
|---|---|
| Provedor | Só NVIDIA, chamado direto em `rewriteOnce`/`askText` (fill-news), `cover-check`, `ai-cover.ts`. Sem fallback entre provedores; troca de modelo só no início (`pickModel`). |
| Chamadas por matéria | 1 a 4 de redação (JSON inválido -> 12k tokens; cópia/clichê -> refaz), 1 de "notícia repetida", 0-1 de assunto do trailer, visão de capa, agente de aprovação. Backfill de blocos: +1 por rascunho. |
| Catálogo no prompt | `BLOCOS_GUIDE` (~9,8 mil caracteres, ~2,5 mil tokens) com **todos** os componentes em **toda** chamada de redação e de blocos. |
| Seleção de componentes | Já é do código: `validBlocks` (fatos contra a fonte), `planBlocks` (nicho, valor, redundância, posição), `buildSurface` (schema, limites). A IA propõe; o código decide. |
| Fallback visual sem IA | Só Trailer, Galeria, fotos de elenco (código). Se a IA não propõe blocos, a matéria fica sem visual. #137 começa o fallback determinístico (quant-extract). |
| Cache | Só lista de links descartados. Nada por conteúdo. |
| Telemetria | Só logs soltos. Sem tokens, custo, modelo por matéria. |
| Evals | `eval:corpus` (46 casos A2UI), `eval:artigos` (fixtures + banco). Nenhum compara modelos. |
| Visita | SSR do documento salvo; zero IA por visita (ok). |

## Arquitetura

- `scripts/llm.mjs`: roteador. Cadeia grátis (NVIDIA, OpenRouter :free) -> barata (DeepSeek) -> premium (só com `LLM_PREMIUM=1`). Gemini fora da cadeia padrão (cobra; Douglas 13/12).
  Cai para o próximo em 429 (espera pelo Retry-After), 5xx, timeout, 401/403/404/410 (modelo fora para a execução) e
  saída inválida (validador do chamador). `preferTier` escala por qualidade (ex.: reescrita grátis copiou a fonte).
  Teto de custo por matéria (`LLM_MAX_USD`, padrão US$ 0,02). Cache por conteúdo + versão do prompt (7 dias).
  Preços do OpenRouter lidos da API; os outros vêm da tabela (`LLM_CHAIN` sobrescreve).
- Telemetria por matéria: modelo/provedor, tokens, custo estimado, tempo, componentes, propostos x rejeitados,
  fallbacks, falhas. Sempre no log (`[telemetria] {...}`); no banco com `LLM_TELEMETRY_DB=1` (tabela `llm_runs`).

## Próximos passos

1. Catálogo dinâmico: gerar o guia de blocos a partir do registro (`a2ui-catalog.mjs`), só com os componentes das
   intenções prováveis da matéria (detecção por código), em formato compacto.
2. Fallback visual determinístico ligado ao caminho "IA falhou ou A2UI inválido" (builders da #137-#143).
3. Corpus de 100 matérias reais (todos os nichos) + `eval:modelos` rodando o mesmo corpus em grátis, barato e premium.
4. Indicadores agregados no /admin a partir de `llm_runs`.
