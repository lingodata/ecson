# Plano: implementação de referência do ECSON

Plano escrito em 2026-11-12 pelo agente construtor, a partir do design `docs/superpowers/specs/2026-11-12-implementation-design.md`. Execução direta, sem aprovação (pedido do coordenador). Branch `feat/reference-impl`, worktree `~/repos/lingodata/.worktrees/ecson-impl`.

## Objetivo

Pacotes `@ecson/core`, `@ecson/bson` e `@ecson/references` em TypeScript independente de runtime, com vetores de conformidade em JSON, executor e relatório de cobertura. Marco antecipado: `@ecson/core` com serialização, desserialização, build e API documentada, mais `conformance/README.md` com o formato comum dos vetores.

## Arquitetura

- Um **codec** (`createCodec(options)`) com registro de definições de tipo (spec 5.1). Funções de topo (`stringify`, `parse`, `encode`, `decode`, `toPlain`, `stringifyPlain`, `parsePlain`) usam o codec padrão, só com o conjunto do núcleo.
- Três camadas: texto ⇄ árvore JSON ⇄ valor do host. Texto para árvore: `JSON.parse` (JSON) ou parser próprio de JSON5 (opção `json5: true`). Árvore para texto: `JSON.stringify` ou emissor JCS (opção `canonical: true`).
- Definição de tipo: `{ tag, is(value), serialize(value, ctx), deserialize(form, ctx), plain?(value, ctx) }`. Os tipos do núcleo usam a mesma interface. Detecção na serialização: primitivos JSON, depois tipos (núcleo, oficiais, aplicação), depois arrays e objetos comuns, senão erro `VALUE_OUT_OF_MODEL`.
- Forma em JSON puro calculada sobre valores do host (`toPlain`); `plainFromEcson(tree)` é `toPlain(decode(tree))`. Emissor próprio para `bigint` como número de qualquer tamanho.
- Conjuntos oficiais registram tags sem `.` e ganchos de leitura de tags do núcleo pelo subcaminho `@ecson/core/internal` (reservado, documentado como não público).
- Erros: `EcsonError` com `code` (código da regra ou código de implementação), `category`, `rule` e `path`.

## Pilha

TypeScript 7 (`tsc` só para build e checagem), Bun como ferramenta, testes com `node:test` e `bun:test` pelo mesmo arquivo (`test-support/harness.ts`), Deno como verificação extra. Sem dependências de runtime.

## Tarefas

### Fase 1: marco do `@ecson/core`

1. Scaffold do monorepo, harness de testes, `EcsonError`, tipos JSON. (feito)
2. Módulos-folha com TDD (subagentes em paralelo): `json5.ts`; `rfc3339.ts`, `temporal-format.ts`, `base64.ts`, `jcs.ts`.
3. `types/*.ts`: definições do núcleo (`$date`, `$bigint`, `$number`, `$undefined`, `$regexp`, `$symbol`, `$set`, `$map`, `$bytes`, 8 Temporal) com validação estrita; `UnknownTag`; `OpaqueTemporal`.
4. `codec.ts`: encode, decode, escape, recursão, circularidade, profundidade, lista de tags permitidas, modo de erro para tags desconhecidas, registro com `TAG_RESERVED` e `TAG_UNNAMESPACED_RESERVED`, forma em JSON puro.
5. `index.ts`: API pública, `MEDIA_TYPE`, declaração de conformidade.
6. Testes unitários por regra (TDD), build (`dist/` com `.d.ts`), README do pacote com a API.
7. `conformance/README.md`: formato comum dos vetores e linguagem de descrição de valores do host.
8. Commit do marco e mensagem ao coordenador.

### Fase 2: conformidade

9. Vetores JSON por seção (`conformance/vectors/*.json`) e schema (`conformance/schema/vectors.schema.json`).
10. Executor TypeScript (`scripts/conformance.ts`) com relatório de cobertura lido de `spec/sections/*.md`, lista de regras não testáveis, avisos de Temporal.

### Fase 3: conjuntos oficiais

11. `@ecson/bson`: `ObjectId`, `Decimal128`, `Binary`, `Timestamp`, `MinKey`, `MaxKey`, gancho `BSON_READ_CANONICAL_DATE`, vetores, conversão para o driver documentada.
12. `@ecson/references`: `Rel` (URI, Link header, link object, collection object, array, vazio), validadores RFC 3986 e RFC 8288, vetores.

### Fase 4: fechamento

13. Testes em Node, Bun e Deno; README da raiz com declaração de conformidade; `docs/decisions.md`, `docs/spec-issues.md`.
14. Changelog da sessão, rebase sobre `main`, resumo final ao coordenador.

## Verificação

- `bun run test` (Bun e Node), `bun run test:deno`, `bun run typecheck`, `bun run build`, `bun run conformance`.
