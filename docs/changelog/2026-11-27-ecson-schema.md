# 2026-11-27: pacote `@ecson/schema` (leitura com schema ESType)

Sessão do agente construtor, a pedido do coordenador ("Backlog das specs Lingo Data"). Branch `ecson-schema` (a partir de `main` `c94d306`), worktree `~/repos/lingodata/.worktrees/ecson-schema`, não integrado. Spec não alterada.

## O que foi feito

- **Pacote `@ecson/schema`** (`packages/schema/`, MIT): `parse(text, { schema })`, `decode(tree, { schema })` e `createReader(options)`. Campos com `estype` viram valores nativos venha o campo na forma ECSON ou na forma em JSON puro (ESType `CONVERT_ECSON_WITH_SCHEMA`), com a conversão do `@estype/convert`. Opções: `codec` (conjuntos, tipos de aplicação), `input` (`ecson`, padrão, ou `json`), `json5`, `schemas`, `load`, `validate`.
- **Como funciona:** na entrada ECSON, o codec decodifica o documento inteiro e o `@estype/convert` percorre o valor do host com o schema. Assim chaves escapadas são desescapadas antes de `properties`, valores tipados fora dos campos com `estype` são decodificados e o percurso não desce em valores tipados. Um nativo de outro tipo num campo com `estype` falha com `CONVERT_FAIL` (checagem nova no `@estype/convert`). Na entrada JSON, só os campos com `estype` convertem.
- **Vetores:** `conformance/estype/` (formato comum, `spec: "estype"`), 63 casos em 4 arquivos (núcleo, BSON, References, Error), executor `scripts/conformance-schema.ts` e relatório `conformance/estype/coverage.md`. As 3 regras da seção 4 do ESType cobertas.
- **Executor principal:** carregamento dos conjuntos e descrições de extensão movidos para `scripts/conformance/sets.ts` (compartilhado), sem mudança de resultado.
- **Docs:** README do pacote e dos vetores, `docs/decisions.md` (seção do `@ecson/schema`), `docs/spec-issues.md` item 27, README da raiz.

## Números

- Testes unitários: 646 (15 novos), Bun 1.2.19 e Node 24.19.0; os do `@ecson/schema` também no Deno 2.7.12.
- Vetores do `@ecson/schema`: 63/63 em Bun, Node e Deno.
- Vetores do ECSON: 2580 passam, 0 falham, 5 pulados; 62/62 regras testáveis (inalterado).

## Dependência do ESType

`@estype/convert` e `@estype/core` vêm de tarballs (`bun pm pack`) da cópia congelada do ESType em `~/repos/lingodata/.worktrees/estype-convert-e06c106` (branch `ecson-c94d306-plain-allof` do ESType), com `overrides` na raiz para o `@estype/core`. Uma dependência `file:` de pasta não serve: o Bun instala links simbólicos e o `@estype/convert` resolveria o `@ecson/core` do repositório do ESType, uma segunda cópia (o `instanceof EcsonError` falhava e `TYPEDEF_VALIDATE` saía sem virar `CONVERT_FAIL`). Detalhes em `docs/decisions.md`.

## Pendências

- spec-issues 27: o ESType precisa dizer se a forma é por campo ou por documento e como relatar um valor tipado malformado num campo com `estype`.
- Integrar no `main` depois do ESType: o `@ecson/schema` depende do branch `ecson-c94d306-plain-allof` do ESType (checagem de nativos, `@ecson/core` como peer).
