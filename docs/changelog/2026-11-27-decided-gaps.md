# 2026-11-27: implementação alinhada às lacunas decididas pelo autor

Sessão do agente construtor, a pedido do coordenador ("Backlog das specs Lingo Data"), depois das regras novas da spec do ECSON (main `656e5d5`, a partir das lacunas de `docs/spec-issues.md`) e da `TAG_GRAMMAR` (main `1720161`), e das decisões sobre os itens 28 a 30 (main `dd98a99`). Branch `feat/spec-gaps-656e5d5` (rebaseado em `main` `dd98a99`), worktree `~/repos/lingodata/.worktrees/ecson-spec-gaps`, não integrado. Spec não alterada.

## Regras conferidas

A maioria registra o que a implementação já fazia; os vetores existentes foram marcados com a regra nova e, quando faltava caso, ganharam vetores novos:

- `DUPLICATE_KEYS` (a última chave vale; colisão depois do desescape falha; `__proto__` próprio);
- `TYPE_DATE_READ_STRICT`, `TYPE_REGEXP_VALID`, `TYPE_SET_MAP_DUPLICATES`, `TYPE_BYTES_VALID`, `TYPE_TEMPORAL_SYNTAX`;
- `UNKNOWN_RAW` (inclusive a tag `$` sozinha, que ganhou vetores) e `UNKNOWN_NOT_JSON`;
- `DEPTH_LIMIT`, `TAG_ALLOWLIST`, `OUT_OF_MODEL_JSON` e `CANONICAL_JCS` com texto ampliado: já cobertos;
- `SERIALIZE_ORDER_SCOPE` e `CLASS_EXACT`: comportamento igual, vetores novos com as descrições `instance` e `subclass` e o valor `array-with-tojson`;
- `BSON_DECIMAL_CANONICAL`: conferido; reescreve na string canônica (`1e3` vira `1E+3`) e falha quando exigiria arredondamento.

## Mudanças de comportamento

- **`$class` em JSON puro** (tabela da seção 5.3): a forma em JSON puro do `value`. Antes era `{ ctor, value }`. Um `$class` não registrado continua tag desconhecida, com o valor cru (item 29).
- **`props` no `$error`** (`ERROR_FORM`, `ERROR_PROPS`, `@ecson/error`): as outras propriedades próprias enumeráveis do erro (por exemplo `code`) vão num membro `props`, serializado como ECSON, e voltam como propriedades próprias enumeráveis na leitura. Antes se perdiam. Outros membros continuam falhando. Chaves com nome de membro em `props` falham com a regra `ERROR_PROPS_KEYS` (item 30).
- **`TAG_GRAMMAR`** (seção 6): definir uma tag com namespace fora da gramática (`$acme.`, `$.money`, `$a..b`) falha com o código `TAG_GRAMMAR` (categoria `registry`). Na leitura, uma tag malformada é tag desconhecida (item 28).
- **Códigos de regra nos erros:** `rule` dos erros de leitura agora traz a regra mais específica (`TYPE_DATE_READ_STRICT`, `TYPE_REGEXP_VALID`, `TYPE_SET_MAP_DUPLICATES`, `TYPE_BYTES_VALID`, `TYPE_TEMPORAL_SYNTAX`, `BSON_DECIMAL_CANONICAL`, `ERROR_PROPS`); o `code` continua `TYPEDEF_VALIDATE`. `CANONICAL_JCS` passou de código de implementação a código de regra.

## `@ecson/schema` com o ESType `55fa392`

A pedido do coordenador, depois da integração do ESType (main `55fa392`, `CONVERT_NESTED` e `EstypeError.pointer`):

- **Dependência:** `@estype/convert` e `@estype/core` passam a vir dos tarballs da cópia congelada `~/repos/lingodata/.worktrees/estype-convert-55fa392/pack/` (as cópias congeladas não foram alteradas). O tarball do `@estype/convert` mantém `"@estype/core": "workspace:*"`; instala só por causa do `overrides` da raiz.
- **`CONVERT_NESTED`:** `items` de um `set` (e `items: { prefixItems: [<chave>, <valor>] }` de um `map`) agora convertem os membros também na forma ECSON. O teste "nested schemas ... inside an ECSON form the schema does not apply" foi reescrito (recebe `Date`), e o vetor equivalente de `conformance/estype/core.json` também.
- **Caminhos de erro de membros:** forma ECSON, entrada ECSON: `["tags", 0]` (o documento é decodificado antes, o conversor vê o `Set`); forma ECSON, entrada JSON: `["tags", "$set", 0]` (forma crua); forma em JSON puro: `["tags", 0]` nos dois modos. Registrado em `decisions.md`, no README do pacote, num teste e em vetores.
- **Regras novas da seção 4 do ESType no executor:** `CONVERT_ACCEPTED_FORMS`, `CONVERT_NULL`, `CONVERT_NESTED`, com 11 vetores novos.

## Números

- Vetores do ECSON: 2663 casos (eram 2585), 2658 passam, 0 falham, 5 pulados em Bun 1.2.19 e Node 24.19.0; Deno 2.7.12: 2662 passam, 1 pulado. Regras: 85, testáveis 77, cobertas 77 (eram 62/62 antes das 15 regras novas).
- Testes unitários: 655 (eram 648), Bun e Node; Deno: 72 passam (655 passos). Typecheck limpo.
- Vetores do `@ecson/schema`: 85/85 em Bun e Node (eram 74); regras da seção 4 do ESType: 8/8 (eram 5).

## Ferramentas da sessão

- Os vetores têm quatro estilos de arquivo (uma linha por caso; cabeçalho em linhas e casos compactos; cabeçalho indentado e casos compactos, em `conformance/estype/`; JSON indentado). A sessão usou scripts temporários que carregam o arquivo, mudam os casos e regravam no mesmo estilo; a regravação sem mudança foi conferida byte a byte em todos os arquivos antes de usar.

## `docs/spec-issues.md`

- Resolvidos pela spec: 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 19, 20, 22, 23, 26.
- Parcialmente: 21 (fica o número JSON `-0` na entrada), 24 (ficam a chave passada ao `toJSON`, o `toJSON` de funções e se o `toJSON` do resultado é chamado de novo), 25 (ficam a prioridade de `$error` sobre `$class` e o `toJSON` do resultado).
- Abertos: 11 (só registro, sem decisão a tomar) e 18 (`$rel`; a seção 4.2 não mudou).
- Novos: 28 (`TAG_GRAMMAR` na leitura), 29 (forma em JSON puro de `$class` não registrado), 30 (`props` com chaves de membros e `props` vazio).
- 28 a 30 resolvidos pela spec em seguida (main `dd98a99`): `TAG_MALFORMED_READ`, tabela da seção 5.3 com o `$class` não registrado cru e `ERROR_PROPS_KEYS`, todos iguais à interpretação da implementação. O branch foi rebaseado nesse commit; a falha de `props` com chave de membro passou a citar `ERROR_PROPS_KEYS`.

## Pendências

- Decisão do autor sobre as partes abertas de 21, 24 e 25.
- Integrar no `main` depois da revisão.
