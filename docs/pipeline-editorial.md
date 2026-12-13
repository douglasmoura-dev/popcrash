# Pipeline editorial (issue #95)

Fluxo da matéria: fontes → plano narrativo → composição A2UI → validação → revisão no /admin → publicação SSR.

## O que já existe (este PR)
- `scripts/editorial.mjs`: funções puras, sem mudança de schema.
  - `provenance(bloco)`: `codigo` (Trailer/Galeria, montados e conferidos pelo código), `evidencia` (trechos da fonte em `@metadata.evidencias`) ou `ilustracao` (sem evidência; não é fato verificado).
  - `editorialChecks(post)`: **bloqueia** sem título, capa, crédito da capa (coluna ou linha "Imagem:" no fim) ou link da fonte; **avisa** texto curto, sem linha fina, bloco factual sem evidência e posição de bloco fora do texto.
  - `editBlocks` / `editContent`: subir, descer, remover e mudar a posição (`apos`) de um bloco. A superfície é remontada por `buildSurface`, que revalida o catálogo e mantém as evidências.
- `/admin/posts/[id]`: painel de checagem, editor de blocos com selo de proveniência, e preview como antes.
- "Aprovar e publicar" recusa no servidor quando a checagem bloqueia.
- Edição com trava otimista (md5 do content): se o fill-news mudou a matéria, a edição não sobrescreve.

## Próximos passos
- Plugar o schema do documento editorial da #93 (plano narrativo, blocos de texto/mídia de primeira classe).
- (feito) Fonte/licença por bloco: ver abaixo.
- Edição do conteúdo dos blocos A2UI no /admin.

## Documento editorial (#93)
- O preview mostra a estrutura do documento (`readDoc`): intenção, seções com papel e blocos, e se é documento gravado ou migrado do texto.
- Editar blocos numa matéria com `<!--pcdoc:-->` recompõe o documento com a mesma intenção (`fromLegacy`), para não ficar desatualizado.

## Edição de texto
- "Editar texto" no /admin: título, linha fina e corpo (HTML simples, mesmo `cleanHtml` do site). `editText` mantém blocos A2UI, crédito "Imagem:" e recompõe o documento editorial se houver. Trava otimista igual à dos blocos.

## Fonte e licença por bloco
- `@metadata.fonte` (link https da matéria de origem) e `@metadata.licenca` em cada componente A2UI. O fill-news carimba ao gravar (`stampProvenance`); a releitura e a edição no /admin mantêm. Padrões: Trailer = vídeo oficial no YouTube; Galeria = crédito por imagem; com evidência = fatos da fonte reescritos; sem evidência = ilustração editorial.
- Matérias antigas não têm o campo: o /admin mostra "Licença não gravada" e a fonte da matéria continua no rodapé.
