# ECSON: ECMAScript Object Notation

Especificação e implementação de referência do **ECSON**, parte da família **LingoData** de especificações abertas para interoperabilidade de dados.

- `spec/`: a especificação (Markdown + YAML, um arquivo por seção), licença Apache 2.0 (`spec/LICENSE`). É a fonte da verdade.
- `packages/`: implementação de referência em TypeScript (`@ecson/*`), licença Apache 2.0.
- `conformance/`: vetores de conformidade em JSON, independentes de linguagem, cada um ligado a um código de regra da spec.


Design da implementação: `docs/superpowers/specs/`.

Os pacotes estão publicados no npm (versão 0.1.0, ESM, Node >= 24): `npm install @ecson/core` (ou `bun add @ecson/core`).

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
bun run verify          # build, typecheck, testes e conformidade
bun run test            # testes unitários em Bun e Node
bun run test:deno       # os mesmos testes no Deno
bun run typecheck
bun run build           # dist/ de cada pacote (JS, .d.ts)
bun run conformance     # vetores de conformidade (Bun); conformance:node no Node
bun run conformance:schema  # vetores do ESType para o @ecson/schema; conformance:schema:node no Node
```

Formato dos vetores e linguagem de descrição de valores: [`conformance/README.md`](conformance/README.md). Relatório de cobertura: [`conformance/coverage.md`](conformance/coverage.md). Vetores do `@ecson/schema` (regras do ESType, seção 4): [`conformance/estype/`](conformance/estype/README.md). O `@ecson/schema` depende do `@estype/convert` (npm, `^0.1.0`; veja `docs/decisions.md`). Decisões: [`docs/decisions.md`](docs/decisions.md). Problemas da spec: [`docs/spec-issues.md`](docs/spec-issues.md).

### Desenvolvimento entre repositórios

Até os pacotes estarem no npm, e para testar mudanças entre repositórios, o `bun install` não resolve os pacotes dos outros repositórios LingoData. Use `bun run link-local` (`scripts/link-local.sh`): ele instala as dependências do registro, liga por links simbólicos os pacotes dos outros repositórios a partir de cópias vizinhas e os compila. O ECSON precisa do ESType (para o `@ecson/schema`), por padrão em `../estype`; o caminho pode ser trocado com a variável `ESTYPE_DIR` (`ECSON_DIR` e `UNQUERY_DIR` valem para os demais repositórios). O `package.json` e o `bun.lock` não mudam, e um `bun install` posterior desfaz os links.

Para desenvolver no repositório, os pacotes têm a condição personalizada `@ecson/source`, que aponta para `src/` e só funciona dentro deste monorepo (o `src/` não vai para o pacote npm).

### Versões e publicação

`bun scripts/release.ts set-version <versão>` muda a versão de todos os pacotes. A publicação é feita pelo workflow do GitHub Actions `.github/workflows/release.yml` (veja `docs/changelog/`).
