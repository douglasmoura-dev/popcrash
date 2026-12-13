# Generative Journalism: evals e rollout (#97)

## Evals de matéria completa

`npm run eval:artigos` avalia a matéria inteira (não só os blocos A2UI), sem IA e de forma determinística.

| Dimensão | O que confere |
|---|---|
| narrativa | 4 a 7 parágrafos, lide direto, no máximo 1 clichê de IA (`ai-style.mjs`), sem parágrafo repetido |
| visual | bloco certo quando a matéria é elegível (números, trailer, vários assuntos), nenhum bloco gratuito, schema válido |
| composição | no máximo 1 bloco a cada 2 parágrafos, blocos não colados, dentro do texto, sem componente repetido |
| factualidade | números do texto estão na fonte, números dos blocos estão no texto, sem duplicação |
| acessibilidade | imagens e capa com alt, títulos em ordem (h2 primeiro, sem pular nível), vídeo com título |
| SEO | título 30-110, resumo 70-200, sem h1 no corpo, 120+ palavras |
| performance | até 6 blocos, até 2 interativos (hidratação), HTML até 30 KB |

No conjunto: diversidade de layouts (composições distintas entre matérias com blocos), por nicho e no total, sempre com denominador.

Metas (#97): ≥95% de adequação visual em elegíveis, 100% de schema válido, zero fatos inventados, zero duplicações.

### Fixtures

`scripts/evals/articles.json`: matérias **fictícias e rotuladas** (`fixture: true`) de games, filmes/séries, animes, HQs/cultura pop, tech e IA. Os casos `ruim: true` têm de ser reprovados na dimensão de `falha`. Cada fixture é avaliada em três formatos:

- `legado`: só o texto (blocos removidos);
- `atual`: texto + blocos A2UI;
- `generativo`: quando a fixture tiver o campo `generativo` (documento do #93), ele substitui os campos da matéria.

A linha de base versionada (`article-baseline.json`) é a do formato atual nas fixtures; `npm test` falha se houver regressão. Para regravar depois de uma mudança aceita: `EVAL_SAVE_BASELINE=1 npm run eval:artigos`.

### Matérias reais

No container do popcrash-news (tem `DATABASE_URL`):

```
node scripts/evals/article-eval.mjs banco                       # últimos 30 dias, legado x atual
EVAL_BASELINE=/tmp/base-prod.json node scripts/evals/article-eval.mjs banco   # 1ª vez grava, depois compara
```

## Rollout (`scripts/gj-rollout.mjs`)

| Env | Efeito |
|---|---|
| `GJ_MODE=off` (padrão) | só formato legado |
| `GJ_MODE=shadow` | gera e avalia o generativo, publica o legado |
| `GJ_MODE=canary` + `GJ_CANARY_PCT=10` | 10% das matérias (balde estável pela URL da fonte) no generativo |
| `GJ_MODE=on` | todas no generativo |
| `GJ_NICHES=games,tech_ai` | limita os nichos liberados |
| `GJ_KILL=1` | desliga tudo, vale mais que `GJ_MODE` |

Decisão do canário: `node scripts/evals/article-eval.mjs canario` compara o grupo do canário com o controle do mesmo período.

- **reverter**: schema inválido, fato inventado, duplicação, ou queda de narrativa/factualidade/acessibilidade/SEO/performance contra o legado (sai com código 1);
- **manter**: amostra menor que `GJ_MIN_SAMPLE` (padrão 20) ou adequação visual abaixo de 95%;
- **promover**: bate as metas sem regressão.

**Rollback**: `GJ_MODE=off` (ou `GJ_KILL=1`) no popcrash-news e na Vercel. O conteúdo legado nunca é apagado pelo generativo, então voltar não perde matéria. Sequência sugerida: shadow → canary 10% → 50% → on, um passo por vez, só com decisão "promover".

O engine (#93) e o renderer (#96) leem `formatFor({ key, niche })` para escolher o formato; até eles existirem, as flags ficam em `off` e nada muda em produção.
