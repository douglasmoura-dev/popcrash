# Inteligência visual (#145–#150)

Contratos em `scripts/visual/contracts.mjs`. Tudo roda na geração (fill-news, /admin, tarefas do Coolify). Nada de IA na visita do leitor.

## 1. Auditoria: o que já existe

| Peça | Onde | Decisão |
|---|---|---|
| Busca oficial (Steam, Xbox, Nintendo, PS Store, TMDB, AniList) | `scripts/official-art.mjs` (`officialArt`, `steamScreenshots`, `tmdbStills`) | **Reaproveitar** como adaptadores do agente (#145), devolvendo `candidate()` |
| Commons com licença livre | `fill-news.mjs` (`commonsCover`, `commonsPick`) | **Mover** para adaptador `commons`; regra de licença vira `rightsFor` |
| Bancos livres (Openverse, Pexels, Unsplash) | `official-art.mjs` (`freeStock`) | Adaptador `stock`, só se `constraints.allowStock` |
| Busca do /admin (mesmas fontes, em TS) | `src/lib/cover-search.ts` | Duplicada do `official-art.mjs`. Fica, mas o /admin passa a mostrar a biblioteca primeiro (#149) |
| Filtro de nome (ícone, logo, mapa) | `scripts/cover-filter.mjs` | Regra do validador (#146, `quality`) |
| Visão NVIDIA (corresponde ao assunto?) | `scripts/cover-check.mjs` (`coverMatches`, `askVision`) | Último degrau do validador, só em ambiguidade |
| Tamanho mínimo e leitura parcial | `scripts/image-size.mjs` | Checagem `resolution` |
| SSRF | `scripts/safe-url.mjs` (`isPublicHttps`, `assertPublicHost`) | Obrigatório em todo download |
| Capa dupla/tripla | `scripts/multi-cover.mjs`, `src/lib/cover-montage.ts` | Vira a direção `comparison`/`collage` do motor de capas (#149) |
| Arte genérica do R2 e IA | `scripts/fallback-covers.mjs`, `src/lib/ai-cover.ts` | `own` / `ai_illustration`, sempre rotulada |
| Ampliação | `scripts/upscale.mjs` (Real-ESRGAN CPU) | Mantém como último recurso (`allowUpscale`) |
| Fotos de elenco, galeria | `scripts/cast-photos.mjs`, `scripts/gallery.mjs` | Passam a pedir ao agente (`purpose: avatar/gallery`) |
| Plano visual e catálogo | `scripts/visual-plan.mjs`, `scripts/a2ui-catalog.mjs` (`Secao`, `LIMITS`) | #148 estende com slot de imagem, sem componente novo por assunto |
| Roteador de LLM free-first | `scripts/llm.mjs` (PR #152) | O agente usa ele só para planejar buscas (opcional) |
| Evals | `scripts/evals/visual-eval.mjs`, `cover-eval.mjs`, `corpus.json` | #150 amplia para 100+ matérias |

**Lacunas reais:** nenhuma memória entre matérias (toda capa é buscada do zero), nenhuma detecção de duplicata visual, direitos só como texto em `cover_license`, sem pedido estruturado (só `image_query` livre), visão chamada cedo demais, sem custo por matéria.

## 2. Fluxo

```
motor editorial / A2UI / capas
   └─ visualRequest({ entity, context, purpose, framing, ratio, count, constraints, budget })
        └─ research()  (#145)
             1. biblioteca (#147): entidade+versão+enquadramento, ativos, direito publicável
             2. cache de busca (visual_searches), inclusive abstenção recente
             3. planner (opcional, LLM barato): só gera CONSULTAS e aliases, nunca URL
             4. adaptadores em ordem: official -> commons -> stock (se permitido) -> upscale
             5. validate() (#146) em cada candidato até completar count
             6. upsert na biblioteca + recordUse
        └─ VisualResult { assets, abstained, reason, cost }
```

## 3. Interfaces (cada issue implementa a sua)

```js
// #147 scripts/visual/library.mjs  (db injetado)
findAssets(db, request) -> Asset[]
upsertAsset(db, candidate, verdict, { bytes, store }) -> Asset
recordUse(db, assetId, postId, role)
revoke(db, assetId, reason)            // some de findAssets, matérias que usam são listadas para trocar
getSearch(db, key) / putSearch(db, key, result, ttlDays)
variants(bytes, widths) -> {width: Buffer}   // Sharp, WebP+JPEG

// #145 scripts/visual/research.mjs
research(request, { db, adapters, validate, planner?, ledger }) -> VisualResult
adapters: { name, kind, search(query, request, ctx) -> Candidate[] }

// #146 scripts/visual/validate.mjs
validate(candidate, request, { fetchImage, known: {phashes}, vision?, clip? }) -> Verdict
dhash(bytes) -> hex64 ; hamming(a, b) -> int

// #148 A2UI: prop `imagem` em componentes com slot de mídia
imagem: { pedido: VisualRequest (sem budget) }  --resolvido na geração-->  imagem: resolvedImage(asset)

// #149 scripts/visual/cover-engine.mjs
directionFor(post, entities) -> COVER_DIRECTIONS[i]
composeCover({ direction, assets, title, niche }) -> { main: Buffer, og: Buffer, mobile: Buffer, spec }

// #150 scripts/evals/visual-pipeline-eval.mjs
```

## 4. Direitos

`rights` é decidido por código (`rightsFor`), nunca pela IA. Publica só `licensed`, `press_kit`, `stock`, `own` e `ai_illustration` com crédito e página de origem (`canPublish`). `unknown` e `revoked` nunca vão ao ar. Ilustração de IA só com `constraints.allowAi` e crédito "Ilustração gerada por IA".

## 5. Free First e custo

- Ordem de custo: regra (grátis) -> hash -> CLIP/SigLIP ONNX na CPU (opcional) -> visão NVIDIA grátis -> modelo pago só com flag.
- `budget` por pedido (chamadas externas, visão, timeout) e `ledger()` por matéria, gravado com a telemetria do #152.
- Biblioteca e cache reduzem busca externa a cada matéria (meta: cache hit medido nas evals).

## 6. Flags

`VISUAL_AGENT=off|shadow|on` (padrão off). Em `shadow`, o agente roda ao lado do caminho atual e só registra o que escolheria (para as evals compararem).

## 7. Frentes

| Frente | Depende de | Arquivos |
|---|---|---|
| A. #147 biblioteca + migração | contratos | `scripts/visual/library.mjs`, `db/visual.sql` |
| B. #146 validador | contratos | `scripts/visual/validate.mjs`, `phash` |
| C. #145 agente + adaptadores | contratos (A e B por interface, com stubs) | `scripts/visual/research.mjs`, `scripts/visual/adapters/*` |
| D. #149 motor de capas | contratos (usa A/C quando prontos) | `scripts/visual/cover-engine.mjs`, /admin |
| E. #148 A2UI composável | contratos; coordenar com #144 | `a2ui-catalog.mjs`, `a2ui.mjs`, `A2uiBlocks.tsx` |
| F. #150 evals | contratos; roda de verdade depois de A-C | `scripts/evals/visual-*` |

Integração no `fill-news.mjs` (troca de `findCover`/`coverFor` por `research` atrás da flag) fica para o fim, num PR só, para não conflitar.
