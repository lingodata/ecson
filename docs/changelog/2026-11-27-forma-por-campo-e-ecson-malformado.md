# 2026-11-27: forma por campo e forma ECSON malformada no `@ecson/schema`

Sessão curta do agente construtor, a pedido do coordenador ("Backlog das specs Lingo Data"), depois de duas regras novas na spec do ESType (main `24d08e5`, seção 4), decididas pelo autor a partir do spec-issue 27. Branch `schema-malformed-ecson` (a partir de `main` `10f7ce9`), worktree `~/repos/lingodata/.worktrees/ecson-schema-malformed-ecson`, não integrado. Spec não alterada.

## Regras

- `CONVERT_FORM_PER_FIELD`: a forma de cada valor (ECSON ou JSON puro) é decidida por campo; um documento pode misturar as duas. Já era o comportamento nos dois modos de entrada; agora tem vetores e está documentada.
- `CONVERT_MALFORMED_ECSON`: um valor na forma ECSON malformado é o erro `TYPEDEF_VALIDATE` do ECSON, com o caminho do valor.

## O que mudou

- **Dependência do ESType:** cópia congelada nova em `~/repos/lingodata/.worktrees/estype-convert-a89cb93` (ESType `a89cb93`, branch `convert-form-malformed`; worktree destacada com `pack/*.tgz` gerados por `bun pm pack` depois do `build`, como a `e06c106`, que continua no disco). Nesse commit, o `@estype/convert` relata a forma ECSON malformada como `EcsonError` com o caminho do valor e reexporta `EcsonError`.
- **`@ecson/schema`:** um valor tipado malformado num campo com `estype` é `EcsonError` `TYPEDEF_VALIDATE` com o caminho do campo (`["total"]`) nos dois modos. Antes: na entrada ECSON, caminho do ECSON (`["total", "$bigint"]`); na entrada JSON, `CONVERT_FAIL`. Na entrada ECSON o codec continua decodificando o documento antes do schema; quando falha com `TYPEDEF_VALIDATE`, uma segunda passada do conversor sobre a árvore crua acha o campo e o erro dela substitui o do codec se for a mesma falha (mesmo código, caminho prefixo). Fora de campos com `estype`, fica o erro do leitor do ECSON.
- **Vetores:** 11 novos em `conformance/estype/core.json` e 2 antigos reescritos (citavam o comportamento antigo); executor compara `error.path` também para `EcsonError` e conhece as duas regras novas.
- **Docs:** spec-issue 27 marcado como resolvido; `docs/decisions.md` (segunda passada; cópia `a89cb93`); README do pacote e dos vetores.

## Números

- Testes unitários: 648 (2 novos, 1 reescrito), Bun 1.2.19 e Node 24.19.0; Deno 2.7.12: 72 passam (648 passos).
- Vetores do `@ecson/schema`: 74/74 em Bun e Node; 5/5 regras da seção 4 do ESType.
- Vetores do ECSON: 2580 passam, 0 falham, 5 pulados (Bun e Node); Deno 2584/0/1; 62/62 regras testáveis (inalterado).

## Aprendizados e limites

- O decodificador do ECSON relata `TYPEDEF_VALIDATE` no nó da forma serializada (inclui a tag e o caminho dentro dela); a spec do ESType pede o caminho do valor. O caminho de dentro da forma fica em `cause`. Pergunta registrada no item 15 do `docs/spec-issues.md` do ESType.
- Limite da segunda passada: chaves escapadas (`"$$total"`) no caminho até o campo não casam com o schema na árvore crua; o erro fica com o caminho do ECSON.

## Pendências

- Integrar no `main` depois do ESType (`convert-form-malformed`), e trocar os tarballs por versões do npm quando os pacotes forem publicados.
