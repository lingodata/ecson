# ECSON: ECMAScript Object Notation

Especificação e implementação de referência do **ECSON**, parte da família **LingoData** de especificações abertas para interoperabilidade de dados.

- `spec/`: a especificação (Markdown + YAML, um arquivo por seção), licença Apache 2.0 (`spec/LICENSE`). É a fonte da verdade.
- `packages/`: implementação de referência em TypeScript (`@ecson/*`), licença Apache 2.0.
- `conformance/`: vetores de conformidade em JSON, independentes de linguagem, cada um ligado a um código de regra da spec.


Design da implementação: `docs/superpowers/specs/`.

## Pacotes

| Pacote | Conteúdo | Conformidade |
|---|---|---|
| [`@ecson/core`](packages/core/) | Núcleo: valores tipados, escape, os 17 tipos da seção 3, definições de tipo, limites, forma em JSON puro, classes de aplicação (`$class`), valores fora do modelo, tags, tags desconhecidas, modo canônico (RFC 8785), JSON5 | **Core** |
| [`@ecson/bson`](packages/bson/) | Conjunto BSON (seção 4.1), idêntico ao MongoDB Extended JSON v2 canônico | **Core + BSON** (com o núcleo) |
| [`@ecson/references`](packages/references/) | Conjunto References (`$rel`, seção 4.2) | **Core + References** (com o núcleo) |
| [`@ecson/error`](packages/error/) | Conjunto Error (`$error`, seção 4.3) | **Core + Error** (com o núcleo) |
| [`@ecson/schema`](packages/schema/) | Leitura com JSON Schema do vocabulário [ESType](https://github.com/lingodata/estype): campos com `estype` viram valores nativos, na forma ECSON ou em JSON puro, com o `@estype/convert` | ESType `CONVERT_ECSON_WITH_SCHEMA` (para os tipos do codec) |

Declaração de conformidade (`CONFORMANCE_DECLARE`): `@ecson/core` atinge o nível **Core** da ECSON 0.2.0 (Structural, que reúne as seções 1, 2, 5, 6 e 7, mais todos os tipos da seção 3). Em runtimes sem `Temporal` nativo (Node 24, Bun), os valores Temporal ficam opacos (`OpaqueTemporal`, `TYPE_TEMPORAL_OPAQUE`): strings validadas pelo formato de cada tipo. Com `@ecson/bson`, `@ecson/references` e `@ecson/error`, o codec declara `Core + BSON + References + Error`. A mesma declaração está no export `conformance` de cada codec.

## Desenvolvimento

Requer Bun (testado no 1.2.19), Node 24 e, opcionalmente, Deno 2.

```sh
bun install
bun run test            # testes unitários em Bun e Node
bun run test:deno       # os mesmos testes no Deno
bun run typecheck
bun run build           # dist/ de cada pacote (JS, .d.ts)
bun run conformance     # vetores de conformidade (Bun); conformance:node no Node
bun run conformance:schema  # vetores do ESType para o @ecson/schema; conformance:schema:node no Node
```

Formato dos vetores e linguagem de descrição de valores: [`conformance/README.md`](conformance/README.md). Relatório de cobertura: [`conformance/coverage.md`](conformance/coverage.md). Vetores do `@ecson/schema` (regras do ESType, seção 4): [`conformance/estype/`](conformance/estype/README.md). O `@ecson/schema` depende do `@estype/convert` por tarballs de uma cópia congelada do ESType (`docs/decisions.md`). Decisões: [`docs/decisions.md`](docs/decisions.md). Problemas da spec: [`docs/spec-issues.md`](docs/spec-issues.md).
