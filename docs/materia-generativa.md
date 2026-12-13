# Matéria generativa: documento editorial (#93)

A matéria deixa de ser "texto + widgets" e vira um **documento declarativo** (`scripts/article-doc.mjs`),
gerado na produção editorial (fill-news) e nunca por visita.

## Schema v1

```json
{
  "kind": "popcrash.article",
  "version": 1,
  "intencao": "noticia | lancamento | trailer | analise | comparacao | lista | bastidores",
  "secoes": [
    { "papel": "abertura | contexto | evidencia | comparacao | explicacao | conclusao",
      "titulo": "opcional (vira <h2>)",
      "blocos": [
        { "tipo": "texto", "html": "inline: strong/em/b/i/br" },
        { "tipo": "subtitulo", "texto": "..." },
        { "tipo": "citacao", "html": "...", "autor": "opcional" },
        { "tipo": "lista", "ordenada": false, "itens": ["..."] },
        { "tipo": "nota", "html": "crédito da imagem, etc." },
        { "tipo": "a2ui", "bloco": { "component": "Numeros", "itens": [] } }
      ] }
  ]
}
```

- `version` é obrigatório; versão desconhecida = documento ignorado (fallback).
- Blocos `a2ui` usam o catálogo A2UI (`scripts/a2ui.mjs`) e são **revalidados na leitura**; um de cada componente, até 6.
- Sem texto = documento inválido. Tipo desconhecido, atributo HTML ou tag fora da lista caem.

## Persistência e fallback (sem mudança de schema)

- O documento vai no **fim** do `content` como `<!--pcdoc:BASE64URL-->` (`withDoc`).
- O resto do `content` continua sendo o HTML legado (com `<!--a2ui:...-->` no começo). O site atual, busca,
  newsletter e anti-cópia leem o `content` como sempre.
- `readDoc(content)`: documento válido → `origem: 'documento'`; sem marcador ou corrompido → migra o legado na hora
  (`origem: 'legado'`).

## Planejador editorial

`composeDoc({ intencao, blocos, a2ui })` distribui o texto pelas seções da **gramática da intenção**
(ex.: comparacao = abertura → comparacao → evidencia → conclusao). Subtítulo abre seção. Bloco A2UI com
`apos` entra depois daquele parágrafo; sem posição, vai para a seção do seu papel natural (Barras/Tabela →
comparacao, Ficha/Numeros → evidencia, Cronologia → contexto, Destaques → conclusao). Crédito vai no fim.

## Migração do legado

`fromLegacy(content, { title })` converte HTML + superfície A2UI em documento sem perder texto (testado:
`docText(doc)` = texto do HTML original). A intenção é inferida do título/blocos (`guessIntencao`).

## Gravação pelo fill-news

O rewrite pede `intencao` à IA (validada contra a lista). Na gravação, `formatFor({ key: source_url, niche })`
(`GJ_MODE`, padrão `off`) decide: `generativo` grava o documento (`applyFormat`), `sombra` só monta e loga, `legado` não mexe.

Próximos passos: renderer SSR do documento (#96), layouts por papel/intenção (#94), gravação pelo fill-news.

Testes: `node --test src/lib/article-doc.test.ts` (fixtures rotuladas, não são matérias reais).
