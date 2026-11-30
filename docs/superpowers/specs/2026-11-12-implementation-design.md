# ECSON: implementação de referência (design)

Design escrito em 2026-11-12 pelo coordenador (agente da sessão de revisão das specs LingoData), a partir das decisões do autor, Gustavo Gondim. Destinado ao agente que vai planejar e construir os pacotes deste repositório.

## 1. Intenção e porquê

ECSON (ECMAScript Object Notation) é uma serialização sobre JSON que preserva os tipos de JavaScript que JSON não expressa (datas, BigInt, números especiais, Set, Map, dados binários, Temporal e outros), com tags `$` inline, escape incondicional e conjuntos de tipos extensíveis. É a base de tipos de toda a família **LingoData** (UnQuery e CRUD API dependem dela). A spec foi revisada e está em `spec/` (versão `0.2.0`, status draft). Agora precisa de uma implementação de referência em TypeScript que prove a spec, sirva de base para a UnQuery e para a CRUD, e produza vetores de conformidade reutilizáveis por implementações em outras linguagens.

## 2. Objetivos, não objetivos e anti-objetivos

### Objetivos

1. Pacote `@ecson/core`: serialização e desserialização ECSON do **nível Core** (spec seção 8.1): valores tipados (seção 1), escape (seção 2), todos os tipos da seção 3 (inclusive `$number`, `$undefined`, `$regexp`, `$symbol`, `$set`, `$map`, `$bytes` e os 8 tipos Temporal), definições de tipo e limites de processamento (seção 5), forma em JSON puro (seção 5.3), propriedade das tags e namespaces (seção 6), tags desconhecidas (seção 7), modo canônico pela RFC 8785, leitura de JSON5 (seção 8.2, SHOULD) e media type (seção 8.3).
2. Pacote `@ecson/bson`: o conjunto de tipos BSON (seção 4.1), idêntico ao MongoDB Extended JSON v2 canônico.
3. Pacote `@ecson/references`: o conjunto de tipos References (`$rel`, seção 4.2).
4. API para registrar tipos de aplicação com namespace (ex.: `$acme.money`), seguindo o modelo abstrato de definição de tipo da seção 5.1 (tag, forma serializada, validação, forma em JSON puro).
5. Vetores de conformidade e relatório de cobertura (restrições comuns).

### Não objetivos

- Implementações em outras linguagens.
- Streaming, codificação binária (não objetivos da própria spec, seção 9).
- Publicação no npm e documentação em site (o site da família é `lingodata/site`).

### Anti-objetivos

- Não reproduzir a API do código antigo (`ECSON.stringify`, `addType`, opções `mode`, `verbose`/`compact`): a spec 0.2 removeu modos e não define assinaturas; a API nova é decisão do construtor, guiada pela spec.
- Não usar `JSON.stringify` como forma em JSON puro: a spec define a forma (seção 5.3), e o `JSON.stringify` perde `Set`, `Map`, `RegExp` e falha em `BigInt`.

## 3. Decisões já tomadas (pelo autor, nas revisões)

- ECSON é só envelope de transporte: o modelo de valores são os tipos; ECSON serializa sem perda e o JSON puro com perda (seção 5.2). Aplicações guardam valores nos tipos nativos.
- Escape incondicional de toda chave com `$` em objetos comuns; tags desconhecidas preservadas na reserialização.
- Saída sempre JSON válido (RFC 8259); ordem do host preservada; modo canônico opcional pela RFC 8785.
- Temporal no núcleo (ES2026); BSON idêntico ao MongoDB Extended JSON v2; tags sem `.` reservadas para a spec, tags de aplicação com namespace.
- Leitura de JSON5 é SHOULD ("se as linguagens não têm parsers confiáveis, problema delas").
- Nomes de pacote: `@ecson/core` e `@ecson/<conjunto>` (decisão do autor em 2026-11-12).

## 4. O que fica com o construtor

- Forma da API (funções, classes, opções), desde que cubra as regras e a forma em JSON puro.
- Como representar Temporal em runtimes sem `Temporal` nativo (a spec permite valor opaco, `TYPE_TEMPORAL_OPAQUE`) e se usa polyfill.
- Parser de JSON5 (dependência ou próprio) e implementação da RFC 8785.
- Formato exato dos vetores de conformidade, desde que cada caso cite o código da regra e seja independente de linguagem (ver também o design da UnQuery, que usa o mesmo formato; mantenham compatíveis).
- **Prioridade de entrega:** a UnQuery depende do `@ecson/core` (operandos são lidos como ECSON). Entregue cedo, num commit estável, a desserialização e a serialização do núcleo com API documentada, e avise no resumo final. Como nada é publicado, a UnQuery vai consumir o pacote localmente; documente como (por exemplo, `bun link` ou dependência `file:` para `~/repos/lingodata/ecson/packages/core`).

## Restrições comuns (ECSON e UnQuery)

- **A spec é a fonte da verdade.** A pasta `spec/` deste repositório (Markdown + YAML, regras em blocos ` ```yaml rule ` com `code`, `requirement`, `text`) define o comportamento. Não altere a spec: se encontrar ambiguidade, contradição ou lacuna, registre em `docs/spec-issues.md` (arquivo, código da regra, problema, proposta) e siga com a interpretação mais conservadora, marcada no código com o código da regra.
- **Código antigo só como inspiração.** O repositório anterior (`~/repos/scaleblocks/<repo>/packages/`) foi feito antes da revisão da spec e diverge dela; o autor o considera confuso e incompleto. Pode ler para ideias; não copie estrutura nem nomes por inércia.
- **TypeScript independente de runtime:** só APIs padrão (sem `node:*` no código de biblioteca), funcionando em Node 24, Bun (1.3.3 ou mais recente) e Deno; Bun como ferramenta de desenvolvimento. Testes rodando pelo menos em Node e Bun. Sem dependências desnecessárias; cada dependência justificada em `docs/decisions.md`.
- **Pacotes:** monorepo com workspaces em `packages/`, licença MIT por pacote (a spec continua Apache 2.0). Nada é publicado no npm agora: os escopos `@ecson` e `@unquery` ainda precisam ser criados pelo autor no npm. Versões `0.0.0` até a primeira publicação.
- **Conformidade como peça central.** Pasta `conformance/` na raiz com **vetores em JSON**, independentes de linguagem, um ou mais por regra testável: cada caso tem um nome, o código da regra (`rule`), a entrada e a saída esperada ou o erro esperado. Um executor TypeScript roda os vetores contra a implementação; um relatório de cobertura lista as regras da spec (lidas de `spec/sections/*.md`) sem vetor. Regras `MAY` podem ficar sem vetor se a implementação não as suportar, mas isso aparece no relatório. Testes unitários complementam, sem substituir os vetores.
- **Declaração de conformidade:** a implementação declara, no README e num export, o nível de conformidade que atinge, como a spec exige.
- **Fluxo:** superpowers (`writing-plans` e depois `subagent-driven-development`, `test-driven-development`, `using-git-worktrees`). Worktrees em caminho absoluto `~/repos/lingodata/.worktrees/`. Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. **Não faça push**, não crie nada no GitHub nem no npm; o coordenador integra e publica.
- **Trabalho com o coordenador:** siga do plano direto para a execução. Só pare para perguntar quando a resposta mudar o que será construído e não estiver neste documento. Ao terminar, deixe tudo num branch não integrado e entregue um resumo: o que funciona, comandos, nível de conformidade atingido, relatório de cobertura dos vetores, `docs/spec-issues.md` e pendências.

## Referências

- Spec: `spec/sections/` (00 a 10). Registros da revisão: `~/repos/scaleblocks/archive/_research/2026-11-04-ressurreicao-crud-spec/07-revisao-ecson.md`, `16-tipos-ecson-json-puro.md` e `20-revisao-manual-ecson.md`.
- RFC 8259 (JSON), RFC 8785 (JCS), RFC 3339, RFC 9557, RFC 4648; ECMAScript Temporal; MongoDB Extended JSON v2: https://github.com/mongodb/specifications/blob/master/source/extended-json/extended-json.md ; JSON5: https://spec.json5.org/

## 5. Respostas da checagem do construtor (chamadas do coordenador)

A checagem do construtor (superpowers) levantou as perguntas abaixo; o coordenador respondeu a partir dos princípios da família. O construtor pode questionar.

1. **Formato dos vetores e dono.** Este design (ECSON) é o **dono do formato comum de vetores**; a UnQuery o adota. O formato fica documentado em `conformance/README.md`. Para entradas e saídas que JSON não expressa, use uma **linguagem neutra de descrição de valores do host**, em JSON e independente de ECSON (por exemplo `{ "type": "date", "value": "2026-11-12T00:00:00.000Z" }`, `{ "type": "number", "value": "NaN" }`, `{ "type": "map", "entries": [[k, v]] }`, `{ "type": "bytes", "kind": "Float16Array", "base64": "..." }`), para não usar a coisa testada como oráculo. Vetores de desserialização e de ida e volta podem comparar texto ECSON com texto ECSON.
2. **Erros esperados** são o **código da regra** violada (por exemplo `TYPEDEF_VALIDATE`, `CIRCULAR_FAIL`), mais uma categoria curta; mensagens são livres. A API expõe esse código nos erros.
3. **Regras MAY:** implemente todas as do núcleo: `DEPTH_LIMIT`, `TAG_ALLOWLIST`, `UNKNOWN_ERROR_MODE`, `CANONICAL_JCS` e a leitura de epoch. A escrita em epoch acontece **só** quando a data está fora dos anos 0000 a 9999 (`TYPE_DATE_EPOCH_RANGE`), nunca por opção (não há modos). `BSON_READ_CANONICAL_DATE` entra no `@ecson/bson` por um gancho que o núcleo oferece **só aos conjuntos oficiais** para acrescentar formas de leitura a tags do núcleo; aplicações não têm esse acesso.
4. **Temporal:** sem polyfill como dependência. Use o `Temporal` nativo quando o runtime tiver; senão, valor opaco (`TYPE_TEMPORAL_OPAQUE`), **validando** o formato da string de cada tipo (RFC 9557, `TYPEDEF_VALIDATE`). Vetores de texto rodam sempre; vetores com valor do host Temporal rodam só quando houver `Temporal`, com aviso. A declaração de conformidade diz "Core" e explica o modo opaco.
5. **Valores fora do modelo** (funções, `Symbol` como chave, instâncias de classes que não são tipos conhecidos, `Error`, `WeakMap` etc.): a serialização **falha** com erro claro. Objetos comuns são os de protótipo `Object.prototype` ou `null`. `toJSON` é ignorado. Registre em `docs/spec-issues.md`.
6. **Tags desconhecidas:** o valor interno é preservado **cru e opaco**, sem processar (sem desescapar `$$` nem interpretar tags internas). A forma em JSON puro de uma tag desconhecida é esse valor cru. Registre a interpretação em `docs/spec-issues.md`.
7. **API em árvore:** sim. Além de texto para valor e valor para texto, ofereça conversão entre valor do host e árvore JSON já parseada, nos dois sentidos (a UnQuery precisa ler operandos dentro de um JSON maior). A forma em JSON puro precisa de emissor de texto próprio (por exemplo, `$bigint` como número de qualquer tamanho).
8. **BSON e References:** classes próprias e pequenas para ObjectId, Decimal128, Timestamp, Binary, MinKey, MaxKey e referências, **sem** depender do pacote `bson` do MongoDB; documente como converter para o driver. Os conjuntos oficiais registram tags sem `.` por um caminho interno, não exposto às aplicações. Valide `$rel` pelas regras da spec: URI absoluta pela sintaxe da RFC 3986 e texto de Link header pela gramática da RFC 8288.
9. **Empacotamento:** os pacotes saem com build (JS, `.d.ts` e `exports`), inclusive na entrega antecipada do `@ecson/core`, porque o Node não remove tipos de arquivos em `node_modules`. O executor de testes é escolha do construtor, desde que rode em Node e Bun.
10. **Leitura estrita:** `$date` em string com parser próprio e estrito de RFC 3339 (offset permitido; fração de qualquer tamanho, truncada em milissegundos; registre em `spec-issues.md`); epoch só inteiro dentro de ±8,64e15, senão erro. Nunca permita poluição de protótipo (`__proto__`); chaves duplicadas: a última vale, como no `JSON.parse` (registre). JSON5 por opção explícita, sem detecção automática; `NaN`, `Infinity` e hexadecimal do JSON5 viram os números correspondentes.
11. **Regras sem comportamento observável** (`OUTPUT_JSON` quando coberta indiretamente, `CONFORMANCE_DECLARE`, `MEDIA_TYPE`, regras de nomenclatura de tags): lista explícita de "não testável" com justificativa em `conformance/README.md`; o relatório as mostra como não testáveis, não como falha.

Pontos de redação: o campo `since` não existe mais nas regras (o `spec/README.md` foi corrigido); `requirement` inclui `MUST NOT`; a seção 6 (tags) não pertence a nenhum nível da seção 8.1: trate como parte do Core e registre em `spec-issues.md`; a declaração de conformidade é por conjunto (`@ecson/core` declara Core; com `@ecson/bson`, "Core + BSON").
