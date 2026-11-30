# Problemas encontrados na spec ECSON 0.2.0

Ambiguidades, lacunas e contradições encontradas durante a implementação de referência. A spec não foi alterada pela implementação. Cada item: arquivo, regra, problema, interpretação seguida (a mais conservadora, marcada no código pelo código da regra) e proposta. Itens resolvidos pelo autor na spec têm a linha **Status**.

## 1. Seção 6 fora dos níveis de conformidade

- **Arquivo:** `08-conformance.md`, `06-tag-ownership.md`
- **Regras:** `CONFORMANCE_DECLARE`, `TAG_RESERVED`, `TAG_UNNAMESPACED_RESERVED`, `TAG_NAMESPACE`
- **Problema:** o nível Structural cita as seções 1, 2, 5 e 7; Core acrescenta a 3. A seção 6 não entra em nenhum nível.
- **Interpretação:** seção 6 faz parte do Core (orientação do coordenador).
- **Proposta:** incluir a seção 6 no nível Structural ("All rules in sections 1, 2, 5, 6 and 7").
- **Status:** resolvido pela spec em 2026-11-13 (`08-conformance.md`, 8.1: Structural cita as seções 1, 2, 5, 6 e 7). A declaração de conformidade e os READMEs foram ajustados.

## 2. Valores fora do modelo

- **Arquivo:** `03-built-in-types.md`, `05-type-definitions.md`
- **Regras:** nenhuma (lacuna)
- **Problema:** a spec não diz o que fazer com valores que não são JSON, nem tipos conhecidos, nem objetos comuns: funções, instâncias de classes, `Error`, `WeakMap`, `DataView`, objetos com chave `Symbol`, primitivos embrulhados (`new String`). Também não diz se `toJSON` vale.
- **Interpretação:** a serialização falha (código de implementação `VALUE_OUT_OF_MODEL`). Objeto comum é o de protótipo `Object.prototype` ou `null`. `toJSON` é ignorado.
- **Proposta:** regra `VALUE_OUT_OF_MODEL` (MUST fail) e definição de "plain object" do lado do host na seção 0.3.
- **Status:** resolvido pela spec em 2026-11-13, com outra decisão: seções 5.4 (`CLASS_FORM`, `CLASS_IDENTIFIER`, `CLASS_REGISTERED_ONLY`) e 5.5 (`SERIALIZE_ORDER`, `OUT_OF_MODEL_JSON`, `OUT_OF_MODEL_REPORT`, `FUNCTION_NOT_SERIALIZED`) e o conjunto `$error` (4.3). A serialização não falha mais: segue a ordem e, no fim, o comportamento do `JSON.stringify`. `VALUE_OUT_OF_MODEL` ficou só para o `decode` de árvores que não são JSON. Pontos abertos da nova redação nos itens 23 a 26.

## 3. Tags desconhecidas: o valor interno é cru

- **Arquivo:** `07-unknown-tags.md`, `05-type-definitions.md`
- **Regras:** `UNKNOWN_PRESERVE`, `PLAIN_FORM_CUSTOM`, `RECURSION`
- **Problema:** `RECURSION` manda aplicar o escape em todo objeto comum "inside typed values"; para uma tag desconhecida, o leitor não sabe o que é objeto comum dentro dela. Desescapar `$$` dentro dela e reescapar depois funcionaria para objetos, mas não para formas que usem `$$` com outro sentido, e interpretaria tags internas que podem não ser ECSON.
- **Interpretação:** o valor interno é preservado cru e opaco: sem desescapar `$$`, sem interpretar tags internas. A forma em JSON puro de uma tag desconhecida é esse valor cru.
- **Proposta:** dizer em `UNKNOWN_PRESERVE` que o valor serializado é preservado "as is, without unescaping or interpreting nested values", e em `PLAIN_FORM_CUSTOM` que a forma em JSON puro de uma tag desconhecida é o valor cru.
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `07-unknown-tags.md`: `UNKNOWN_RAW`; `PLAIN_FORM_CUSTOM` já mandava tags desconhecidas usarem a forma padrão). A implementação já seguia a regra; vetores marcados com `UNKNOWN_RAW`.

## 4. `$date`: leitura estrita de RFC 3339

- **Arquivo:** `03-built-in-types.md`
- **Regras:** `TYPE_DATE_READ`, `TYPE_DATE_STRING`
- **Problema:** "accept the RFC 3339 string form" não diz se offsets diferentes de `Z`, frações com mais de 3 dígitos, minúsculas (`t`, `z`) ou segundo bissexto (`:60`) são aceitos.
- **Interpretação:** RFC 3339 seção 5.6 estrita: qualquer offset, fração de qualquer tamanho truncada (não arredondada) em milissegundos, `t`/`z` minúsculos aceitos (nota da RFC), espaço no lugar de `T` rejeitado, segundo `60` rejeitado (o `Date` não representa). O instante resultante precisa caber em ±8,64e15 ms.
- **Proposta:** explicitar essas escolhas em `TYPE_DATE_READ`.
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `03-built-in-types.md`: `TYPE_DATE_READ_STRICT`), com a mesma escolha: `date-time` da RFC 3339 seção 5.6, qualquer offset, `t`/`z` minúsculos, fração truncada, sem `:60` e sem espaço. Nada mudou no código além do código da regra nos erros.

## 5. `$date`: epoch fora da faixa ou não inteiro

- **Arquivo:** `03-built-in-types.md`
- **Regras:** `TYPE_DATE_READ`, `TYPE_DATE_EPOCH`
- **Problema:** não diz o que fazer com epoch não inteiro (`1.5`) ou fora da faixa de tempo do ECMAScript (±8,64e15).
- **Interpretação:** falha (`TYPEDEF_VALIDATE`).
- **Proposta:** "an integer within the ECMAScript time value range".
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `TYPE_DATE_READ_STRICT`: epoch não inteiro ou fora de ±8,64e15 ms falha). Nada mudou no código além do código da regra nos erros.

## 6. Chaves duplicadas e `__proto__`

- **Arquivo:** `01-typed-values.md`, `02-escape.md`
- **Regras:** `TYPED_VALUE`, `ESCAPE_DESERIALIZE`
- **Problema:** RFC 8259 permite chaves duplicadas com comportamento indefinido. `{"$date":0,"$date":1}` tem uma ou duas chaves? E `{"$$a":1,"$a":2}` vira um objeto com duas chaves `$a`.
- **Interpretação:** a última chave duplicada vale (como `JSON.parse`), então `{"$date":0,"$date":1}` é um valor tipado com `1`. Chaves que colidem depois de desescapar falham, com o código `ESCAPE_DESERIALIZE` (escolha: falhar a perder dados em silêncio). `__proto__` sempre vira propriedade própria, nunca protótipo.
- **Proposta:** regra sobre chaves duplicadas (seguir I-JSON, RFC 7493: MUST NOT emitir; leitor pode falhar) e sobre colisão após desescape.
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `02-escape.md`: `DUPLICATE_KEYS`): a última chave vale, chaves que colidem depois do desescape falham com `ESCAPE_DESERIALIZE` e `__proto__` vira propriedade própria, como a implementação já fazia.

## 7. `$set` e `$map` com duplicatas

- **Arquivo:** `03-built-in-types.md`
- **Regras:** `TYPE_SET`, `TYPE_MAP`
- **Problema:** `{"$set":[1,1]}` e `{"$map":[["a",1],["a",2]]}` não são formas que um escritor produz; a spec não diz se são malformadas.
- **Interpretação:** malformadas (`TYPEDEF_VALIDATE`), porque aceitar perderia dados. Igualdade segue a do host (SameValueZero): objetos distintos nunca são duplicatas.
- **Proposta:** "values MUST be distinct (SameValueZero after deserialization), otherwise the form is malformed".
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `TYPE_SET_MAP_DUPLICATES`, igualdade por `SameValueZero`). Nada mudou no código além do código da regra nos erros.

## 8. Lista de tags permitidas na escrita

- **Arquivo:** `05-type-definitions.md`
- **Regra:** `TAG_ALLOWLIST`
- **Problema:** a regra fala só da leitura ("handled as unknown tags").
- **Interpretação:** na escrita, um valor cujo tipo está fora da lista falha com `TAG_ALLOWLIST`.
- **Proposta:** dizer o comportamento na escrita.
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `05-type-definitions.md`: `TAG_ALLOWLIST` diz que a escrita falha). A implementação já falhava com `TAG_ALLOWLIST`.

## 9. `$regexp`: flags repetidas e combinações inválidas

- **Arquivo:** `03-built-in-types.md`
- **Regra:** `TYPE_REGEXP`
- **Problema:** "flags containing only the characters d, g, i, m, s, u, v and y" aceita `gg` e `uv`, que o ECMAScript rejeita.
- **Interpretação:** malformado se a flag repete ou se o ECMAScript rejeita a combinação ou o `source` (`TYPEDEF_VALIDATE`).
- **Proposta:** "each at most once, forming valid ECMAScript flags".
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `TYPE_REGEXP_VALID`). Nada mudou no código além do código da regra nos erros.

## 10. `$bytes`: tamanho incompatível com o tipo

- **Arquivo:** `03-built-in-types.md`
- **Regras:** `TYPE_BYTES`, `TYPE_BYTES_TYPES`
- **Problema:** `{"type":"Uint16Array","data":"AQID"}` tem 3 bytes, que não formam elementos de 2 bytes.
- **Interpretação:** malformado (`TYPEDEF_VALIDATE`). Base64 com espaços, sem padding ou com bits de padding diferentes de zero também é malformado.
- **Proposta:** "the number of bytes MUST be a multiple of the element size".
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `TYPE_BYTES_VALID`: Base64 com padding, sem espaços e com bits de padding zerados; tamanho múltiplo do elemento). Nada mudou no código além do código da regra nos erros.

## 11. `$symbol` bem conhecido registrado

- **Arquivo:** `03-built-in-types.md`
- **Regras:** `TYPE_SYMBOL_REGISTERED`, `TYPE_SYMBOL_WELL_KNOWN`
- **Problema:** nenhum; registro para confirmar: símbolos bem conhecidos nunca estão no registro global, então as regras não colidem.
- **Status:** aberto: a spec não mudou. O item só registra que as regras não colidem; não há o que decidir.

## 12. Temporal: o que conta como forma válida

- **Arquivo:** `03-built-in-types.md`
- **Regras:** `TYPE_TEMPORAL`, `TYPE_TEMPORAL_OPAQUE`, `TYPEDEF_VALIDATE`
- **Problema:** a forma é "o que `toString()` produz com opções padrão", mas a validação na leitura não é definida. `Temporal.PlainDate.from` aceita muito mais (por exemplo `20240115`, datas com hora, anotações críticas `!`).
- **Interpretação:** só strings com a sintaxe que `toString()` padrão produz são válidas, nos dois modos (nativo e opaco), para que leitores com e sem Temporal concordem. No modo nativo, depois da checagem de sintaxe, o `from()` também precisa aceitar.
- **Proposta:** uma gramática ABNF por tipo, subconjunto da RFC 9557.
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `TYPE_TEMPORAL_SYNTAX`: exatamente a sintaxe do `toString()` padrão, com e sem Temporal nativo), sem gramática ABNF. A implementação já fazia isso; vetores marcados com `TYPE_TEMPORAL_SYNTAX`.

## 13. Profundidade: o que conta como nível

- **Arquivo:** `05-type-definitions.md`
- **Regra:** `DEPTH_LIMIT`
- **Problema:** "nesting depth" não diz se conta níveis do valor do host ou da árvore JSON (um `Set` dentro de um `Set` tem 2 níveis no host e 4 na árvore).
- **Interpretação:** conta na árvore ECSON (arrays e objetos JSON), igual na leitura e na escrita.
- **Proposta:** definir a unidade.
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `DEPTH_LIMIT`: conta arrays e objetos da árvore JSON), como a implementação já contava.

## 14. Forma em JSON puro de `undefined` na raiz e em `$set`/`$map`

- **Arquivo:** `05-type-definitions.md`
- **Regra:** `PLAIN_FORM_DEFAULT`
- **Problema:** "omitted as a member of an object; null elsewhere": dentro de um `$set` ou de um par de `$map` (que viram arrays) vale `null`; isso só fica implícito.
- **Interpretação:** `null` em qualquer posição que não seja membro de objeto comum, inclusive na raiz.
- **Proposta:** nenhuma mudança necessária; talvez um exemplo.
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, tabela da seção 5.3: `null` fora de membro de objeto, inclusive na raiz e em `$set` e `$map`).

## 15. Modo canônico e strings sem representação JCS

- **Arquivo:** `01-typed-values.md`
- **Regra:** `CANONICAL_JCS`
- **Problema:** a RFC 8785 exige I-JSON (sem surrogates isolados); ECSON aceita qualquer string do host.
- **Interpretação:** o modo canônico falha com surrogates isolados (código de implementação `CANONICAL_JCS`); o modo normal escapa como `JSON.stringify` (`\udXXX`), o que é JSON válido.
- **Proposta:** mencionar que o modo canônico pode falhar para strings fora do I-JSON.
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `01-typed-values.md`: `CANONICAL_JCS` falha com surrogates isolados). O erro, que era código de implementação, agora é o código da regra.

## 16. Temporal com calendário não ISO: modo opaco e nativo divergem

- **Arquivo:** `03-built-in-types.md`
- **Regras:** `TYPE_TEMPORAL`, `TYPE_TEMPORAL_OPAQUE`
- **Problema:** para `PlainYearMonth` e `PlainMonthDay` com calendário não ISO, o `toString()` escreve um dia ISO de referência calculado pelo calendário (`Temporal.PlainYearMonth.from("2024-01-15[u-ca=hebrew]").toString()` é `2024-01-11[u-ca=hebrew]`). Um leitor opaco não tem como calcular esse dia: aceita `2024-01-15[u-ca=hebrew]` e o reescreve igual, enquanto um leitor nativo o reescreve como `2024-01-11[u-ca=hebrew]`. A ida e volta depende do runtime.
- **Interpretação:** os dois modos aceitam a sintaxe; o modo nativo normaliza pelo `Temporal`. Os vetores só usam strings que o `toString()` realmente produz (conferido no Deno, que tem `Temporal` nativo).
- **Proposta:** dizer que, para esses tipos com calendário não ISO, a forma serializada é a do `toString()` e que leitores opacos preservam a string recebida; ou restringir esses dois tipos ao calendário ISO.
- **Status:** resolvido pela spec em 2026-11-13 (`TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY`: só calendário ISO). A leitura recusa qualquer anotação de calendário nesses dois tipos; `[u-ca=iso8601]` também, porque o `toString()` padrão nunca a escreve (item 12). A escrita de valor nativo em outro calendário falha.

## 17. `$rel`: URI absoluta sem fragmento, mas `href` e Link header com fragmento

- **Arquivo:** `04-extension-types.md`
- **Regras:** `REF_STRING_FORMS`, `REF_OBJECT_FORMS`, `REF_ARRAY`
- **Problema:** a forma URI cita "absolute URI (RFC 3986, section 4.3)", produção `absolute-URI`, que proíbe fragmento (`https://x/doc#sec` é inválido). O link object diz só "an `href` URI" e o Link header usa `URI-Reference` (RFC 8288), que aceita fragmento e referências relativas. Links para fragmentos são comuns.
- **Interpretação:** leitura literal e estrita: forma string e URIs de arrays sem fragmento; `href` pela produção `URI` (absoluta, fragmento permitido); Link header pela gramática da RFC 8288 (`URI-Reference`).
- **Proposta:** decidir se fragmentos são permitidos na forma string; se sim, citar a produção `URI` (RFC 3986 seção 3) em vez da 4.3.
- **Status:** resolvido pela spec em 2026-11-13 (forma URI pela produção `URI` da RFC 3986 seção 3, fragmento permitido). Forma string e URIs de arrays aceitam fragmento.

## 18. `$rel`: tipos de `id`, array vazio e atributos de link object

- **Arquivo:** `04-extension-types.md`
- **Regras:** `REF_OBJECT_FORMS`, `REF_ARRAY`, `REF_COLLECTION_DATA`
- **Problema:** a spec não diz o tipo de `id`/`ids` (string? número? `ObjectId`?), se `[]` e `ids: []` são válidos, nem o tipo dos atributos do link object (a RFC 9264 usa arrays; o exemplo da spec usa strings).
- **Interpretação:** ver `decisions.md` (`@ecson/references`).
- **Proposta:** definir `id` como "any ECSON value other than null, boolean, array or plain object"; dizer se arrays vazios são válidos; aceitar atributos como string ou na forma da RFC 9264.
- **Status:** resolvido pela spec em 2026-11-27 (main `cfa6508`, `04-extension-types.md`): `REF_COLLECTION_ID` (`id` e `ids`: qualquer valor ECSON menos `null`, booleano, array e objeto comum), `REF_EMPTY` (`[]` e `ids: []` são zero referências, diferentes de `null`; com `ids` vazio, `data` é `[]`) e `REF_LINK_ATTRIBUTES` (tipos da RFC 9264 seção 4.2). **Mudança de comportamento** nos atributos: antes qualquer atributo aceitava string ou array de strings e objetos; agora `title`, `type` e `media` são strings, os terminados em `*` são arrays de objetos `value`/`language` e `hreflang` e os de extensão são arrays de strings (`{"x-ext":"a"}` passou a ser malformado). Os erros citam os códigos novos. Lacunas da nova redação no item 31.

## 19. Decimal128: arredondamento e normalização

- **Arquivo:** `04-extension-types.md`
- **Regra:** `BSON_FORMS`
- **Problema:** o MongoDB Extended JSON aceita strings Decimal128 que exigem arredondamento ou ajuste de expoente, e o driver as normaliza ao reescrever (`1e3` vira `1E+3`). A spec diz "identical to the canonical format", mas não diz se o leitor normaliza nem se aceita arredondamento.
- **Interpretação:** sem arredondamento (falha); ajustes exatos permitidos; reescrita na string canônica do algoritmo "To String" (então `{"$numberDecimal":"1e3"}` volta como `"1E+3"`).
- **Proposta:** citar a spec decimal128 do MongoDB para a validação e dizer que a reescrita é canônica.
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `04-extension-types.md`: `BSON_DECIMAL_CANONICAL`): sem arredondamento, reescrita na string canônica (`1e3` vira `1E+3`). A implementação já fazia isso; os erros de Decimal128 inválido ou inexato trazem agora a regra `BSON_DECIMAL_CANONICAL`.

## 20. Números além da precisão dupla em tags desconhecidas

- **Arquivo:** `07-unknown-tags.md`, `01-typed-values.md`
- **Regras:** `UNKNOWN_PRESERVE`
- **Problema:** `UNKNOWN_PRESERVE` exige reescrever o mesmo valor tipado, mas hosts cujo parser JSON converte números em IEEE 754 double (o `JSON.parse` do JavaScript) alteram `{"$acme.big":12345678901234567890}` para `...567000`. O mesmo vale para qualquer número fora da faixa interoperável da RFC 8259 seção 6, em qualquer lugar do documento.
- **Interpretação:** limitação do host, não da implementação; o vetor correspondente exige a capacidade `exact-json-numbers` e é pulado em JavaScript.
- **Proposta:** uma nota em `UNKNOWN_PRESERVE` dizendo que a preservação vale dentro do modelo numérico do host e que números fora da faixa interoperável devem usar `$bigint`.
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, nota no fim de `07-unknown-tags.md`: limite do host). O vetor continua pedindo `exact-json-numbers`.

## 21. Tag `$` sozinha e `-0` como número JSON

- **Arquivo:** `01-typed-values.md`, `03-built-in-types.md`
- **Regras:** `TYPED_VALUE`, `TYPE_NUMBER_PLAIN`
- **Problema:** `{"$":1}` tem uma chave que começa com um único `$`, logo é valor tipado com tag `$`, que nenhuma regra proíbe nem define. E um número JSON `-0` na entrada não é dito: vira zero negativo (e é reescrito como `{"$number":"-0"}`) ou zero?
- **Interpretação:** `$` é uma tag desconhecida, preservada; `-0` lido como número JSON segue o parser do host (no JavaScript, zero negativo, reescrito como `$number`).
- **Proposta:** exigir pelo menos um caractere depois do `$` na tag; dizer que o número JSON `-0` é lido como zero.
- **Status:** resolvido pela spec em 2026-11-27: a tag `$` sozinha é tag desconhecida (main `656e5d5`, `UNKNOWN_RAW`), como a implementação já fazia; o número JSON `-0` é lido como zero (main `cfa6508`, `03-built-in-types.md`: `TYPE_NUMBER_ZERO_READ`; zero negativo só de `{"$number":"-0"}`). **Mudança de comportamento**: antes `-0` virava zero negativo e era reescrito como `$number`; agora `[-0]` volta como `[0]`. JSON5 e a leitura em JSON puro estão no item 31.

## 22. Tags desconhecidas com valores que o JSON de saída não carrega

- **Arquivo:** `07-unknown-tags.md`, `08-conformance.md`
- **Regras:** `UNKNOWN_PRESERVE`, `JSON5_INPUT`, `OUTPUT_JSON`
- **Problema:** com entrada JSON5, uma tag desconhecida pode conter `NaN`, `Infinity` ou `-0` (`{x:{"$acme.x":[Infinity]}}`). Fora de tags desconhecidas esses números viram `$number`; dentro, o valor é cru e a saída precisa ser JSON (`OUTPUT_JSON`), então não há como reescrever o mesmo valor tipado.
- **Interpretação:** `NaN` e `Infinity` dentro de uma tag desconhecida fazem a leitura falhar com o código `UNKNOWN_PRESERVE` (falhar é melhor que alterar em silêncio); `-0` vira `0`, a única grafia JSON desse valor. Um `UnknownTag` montado à mão com uma tag que o codec conhece é validado pela definição antes de ser escrito (`TYPEDEF_VALIDATE`).
- **Proposta:** dizer que, em entrada JSON5, valores sem representação JSON dentro de tags desconhecidas tornam o documento não preservável.
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `UNKNOWN_NOT_JSON`: falha com `UNKNOWN_PRESERVE`), como a implementação já fazia. O `UnknownTag` montado à mão com tag conhecida continua validado (`TYPEDEF_VALIDATE`), escolha da implementação.

## 23. Funções fora de membros de objeto: raiz e formas de `$set` e `$map`

- **Arquivo:** `05-type-definitions.md`
- **Regras:** `OUT_OF_MODEL_JSON`, `FUNCTION_NOT_SERIALIZED`, `TYPE_SET`, `TYPE_MAP`
- **Problema:** "functions ... are omitted from objects and become `null` in arrays". Na raiz, o `JSON.stringify` não produz texto (devolve `undefined`), e a saída ECSON precisa ser JSON (`OUTPUT_JSON`). Dentro de `$set` e `$map`, a forma serializada é um array, então uma função vira `null`; um `Set` com duas funções vira `{"$set":[null,null]}`, que a leitura recusa por duplicata (item 7), e um `Map` com duas funções como chave, idem.
- **Interpretação:** `null` em qualquer posição que não seja membro de objeto, inclusive a raiz e os arrays de `$set` e `$map` (mesma escolha do item 14 para `$undefined`). A escrita não confere duplicatas criadas por essa troca; a leitura continua falhando.
- **Proposta:** dizer o que acontece na raiz (`null`) e se funções em `Set`/`Map` são omitidas (o que evitaria formas malformadas) ou viram `null`.
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `OUT_OF_MODEL_JSON`: `null` fora de membro de objeto, inclusive na raiz e em `$set` e `$map`). A escrita continua sem conferir duplicatas criadas pela troca (`{"$set":[null,null]}`), que a leitura recusa (`TYPE_SET_MAP_DUPLICATES`); a spec não fala disso.

## 24. Passos 3 e 4 de `SERIALIZE_ORDER`: alcance

- **Arquivo:** `05-type-definitions.md`
- **Regras:** `SERIALIZE_ORDER`, `OUT_OF_MODEL_JSON`
- **Problema:** a regra não diz (a) se o `toJSON` vale para objetos comuns e arrays, que estão no modelo; (b) se o resultado do `toJSON` e os membros de um objeto convertido passam pelo ECSON (um `Date` vira `$date`) ou pelo `JSON.stringify` (vira string); (c) se primitivos embrulhados são desembrulhados, como o `JSON.stringify` faz, e se o primitivo segue para o ECSON (`new Number(NaN)` vira `$number` ou `null`); (d) se o `toJSON` recebe a chave; (e) se `toJSON` de uma função conta.
- **Interpretação:** (a) não: objetos comuns e arrays estão no modelo, e um membro `toJSON` que é função é só uma função omitida; (b) passam pelo ECSON, porque a regra fala de serializar "as ECSON" e perder tipos sem necessidade contraria a seção 5; (c) sim, desembrulha e serializa o primitivo como ECSON; (d) sim, como o `JSON.stringify` (`''` na raiz); (e) não, por `FUNCTION_NOT_SERIALIZED`. O resultado de um `toJSON` não tem o seu `toJSON` chamado de novo, como no `JSON.stringify`.
- **Proposta:** dizer que os passos 2 a 4 valem só para valores fora do modelo e que os valores aninhados e o resultado do `toJSON` voltam ao passo 1.
- **Status:** parcialmente resolvido pela spec em 2026-11-27 (main `656e5d5`, `SERIALIZE_ORDER_SCOPE` e `OUT_OF_MODEL_JSON`): (a) o `toJSON` não vale para objetos comuns e arrays; (b) o resultado do `toJSON` e os membros de objetos convertidos passam pelo ECSON; (c) primitivos embrulhados são desembrulhados. (d) e (e) resolvidos pela spec em 2026-11-27 (main `cfa6508`, `05-type-definitions.md`): `TOJSON_CALL` (a chave como no `JSON.stringify`, `''` na raiz e dentro de `$set` e `$map`; o resultado do `toJSON` não tem o seu `toJSON` chamado) e `FUNCTION_NOT_SERIALIZED` (funções não são serializadas mesmo com `toJSON`). **Mudança de comportamento** só nos itens de `$set` e `$map`, que recebiam o índice (`"0"`, `"1"`) e agora recebem `''`; o `toJSON` do `$class` passou a receber a chave (antes, nenhuma). Vetores com as descrições `instance`, `toJSONKey` e o valor `array-with-tojson`.

## 25. `$class`: forma em JSON puro, prioridade sobre conjuntos e identificadores inválidos

- **Arquivo:** `05-type-definitions.md`
- **Regras:** `CLASS_FORM`, `CLASS_IDENTIFIER`, `CLASS_REGISTERED_ONLY`, `PLAIN_FORM_DEFAULT`, `SERIALIZE_ORDER`
- **Problema:** (a) `$class` não está na tabela da seção 5.3, então a forma em JSON puro é `{ "ctor": ..., "value": ... }`, quando um receptor de JSON puro esperaria o resultado do `toJSON` (o que o `JSON.stringify` escreveria); (b) uma subclasse de `Error` registrada como classe vira `$error` com o conjunto Error carregado, porque conjuntos vêm antes de `$class`; (c) a regra não diz se um `ctor` sem namespace na leitura é malformado ou tag desconhecida, nem se membros extras são permitidos; (d) não diz se subclasses de uma classe registrada usam o identificador dela; (e) não diz se o resultado do `toJSON` no `$class` tem o seu próprio `toJSON` chamado.
- **Interpretação:** (a) leitura literal: `{ ctor, value }`; (b) literal: `$error` vence; (c) `ctor` sem namespace e membros extras são malformados (`TYPEDEF_VALIDATE`); `ctor` válido e não registrado é tag desconhecida; (d) não: só a classe exata, porque o `fromJSON` da classe registrada perderia a subclasse; (e) não, como no passo 3 (item 24).
- **Proposta:** acrescentar `$class` à tabela da seção 5.3 com "the plain JSON form of `value`"; dizer que `ctor` segue a gramática de `CLASS_IDENTIFIER` e que outros membros tornam a forma malformada.
- **Status:** parcialmente resolvido pela spec em 2026-11-27 (main `656e5d5`): (a) a forma em JSON puro de `$class` é a do `value` (tabela da seção 5.3), **mudança de comportamento** (antes `{ ctor, value }`); (c) e (d) `CLASS_EXACT`: só a classe exata, e `ctor` sem namespace ou membros extras falham, como a implementação já fazia. (b) e (e) resolvidos pela spec em 2026-11-27 (main `cfa6508`): `CLASS_OVER_ERROR` (subclasse de `Error` registrada sai como `$class`, não `$error`; **mudança de comportamento**) e `TOJSON_CALL` (o resultado do `toJSON` não tem o seu `toJSON` chamado, como a implementação já fazia). Um tipo de aplicação que reconhece a classe continua antes do `$class` (a regra só tira o `$error` da frente; ver `decisions.md`). A forma em JSON puro de um `$class` não registrado está no item 29 (resolvido). Revisto pela spec `27bf066` (2026-11-30): `CLASS_OVER_ERROR` generalizado (toda classe registrada vence os conjuntos de tipos, não só `Error`), `CLASS_READ_FORM` para a leitura e `TOJSON_RESULT`; ver item 32.

## 26. `$error`: membros e propriedades fora da forma

- **Arquivo:** `04-extension-types.md`
- **Regras:** `ERROR_FORM`, `ERROR_NATIVE`
- **Problema:** a regra não diz o que fazer com membros extras na leitura, com `errors` num erro que não é `AggregateError`, nem com propriedades próprias do erro fora da forma (`code`, `status`).
- **Interpretação:** membros extras são malformados; `errors` é escrito só para `AggregateError` e, quando lido com outro `name`, vira propriedade própria não enumerável; outras propriedades se perdem (quem precisa delas define um tipo de aplicação); `cause` que é função é omitida, porque `cause` é membro de objeto da forma (`OUT_OF_MODEL_JSON`). Ver `decisions.md`, `@ecson/error`.
- **Proposta:** dizer se a forma é fechada, se `errors` vale para qualquer erro e o que acontece com `cause` sem forma ECSON (função).
- **Status:** resolvido pela spec em 2026-11-27 (main `656e5d5`, `ERROR_FORM` e `ERROR_PROPS`): a forma é fechada (outros membros falham) e ganhou `props`, com as outras propriedades próprias enumeráveis, restauradas na leitura; **mudança de comportamento** (antes elas se perdiam). Continuam sem texto na spec, com as escolhas acima: `errors` lido com outro `name` e `cause` que é função. Detalhes de `props` no item 30 (resolvido, `ERROR_PROPS_KEYS`). `errors` lido com outro `name` resolvido pela spec `27bf066` (2026-11-30, `ERROR_ERRORS_READ`: restaurado como propriedade própria, como a implementação fazia); a escrita desse `errors` ficou sem texto, ver item 33. `cause` que é função continua sem texto.

## 27. Leitura com schema (ESType `CONVERT_ECSON_WITH_SCHEMA`): forma de entrada e erros

- **Arquivo:** spec do ESType, `spec/sections/04-conversion.md` (a spec do ECSON não fala de schemas)
- **Regras:** `CONVERT_ECSON_WITH_SCHEMA`, `CONVERT_FAIL` (ESType); `PLAIN_FORM_READ`, `TYPEDEF_VALIDATE` (ECSON)
- **Problema:** (a) "whether the input is in the ECSON form or in the plain JSON form" pode ser lido por campo (cada campo com `estype` aceita as duas formas) ou por documento (texto ECSON ou texto em JSON puro). Num documento em JSON puro, uma chave com `$` fora dos campos com `estype` é chave comum; num documento ECSON, é valor tipado ou chave escapada. Um mesmo texto pode ser lido dos dois jeitos. (b) Não diz se um valor tipado malformado dentro de um campo com `estype` (`{ "total": { "$bigint": "x" } }`) é `CONVERT_FAIL` (com caminho) ou erro de leitura do ECSON.
- **Interpretação:** (a) as duas leituras: cada campo com `estype` aceita as duas formas, e o documento é ECSON por padrão, com a opção `input: 'json'` para documentos em JSON puro (`@ecson/schema`); sem detecção automática. (b) Na entrada ECSON, o documento é decodificado antes de o schema se aplicar, então o erro é do ECSON (`TYPEDEF_VALIDATE`, sem o caminho no formato do ESType); na entrada JSON, é `CONVERT_FAIL` com caminho.
- **Proposta:** o ESType dizer que a forma é por campo e que o documento é lido pelas regras do formato de entrada; e que um valor malformado na forma ECSON pode ser relatado pelo leitor do ECSON.
- **Status:** resolvido pela spec do ESType em 2026-11-27 (main `24d08e5`, seção 4): `CONVERT_FORM_PER_FIELD` (a forma é decidida por campo; um documento pode misturar as duas) e `CONVERT_MALFORMED_ECSON` (valor na forma ECSON malformado é o erro `TYPEDEF_VALIDATE` do ECSON, com o caminho do valor). (a) Os dois modos de entrada continuam (`input: 'ecson'` e `'json'`); nos dois a forma é por campo. (b) Um valor tipado malformado num campo com `estype` é `EcsonError` `TYPEDEF_VALIDATE` com o caminho do campo nos dois modos (antes: caminho do ECSON na entrada ECSON e `CONVERT_FAIL` na entrada JSON), com o `@estype/convert` da cópia congelada `a89cb93` e uma segunda passada na entrada ECSON (`docs/decisions.md`). Fora de campos com `estype`, fica o erro do leitor do ECSON com o caminho dele. Vetores em `conformance/estype/core.json`. O que a spec não diz (caminho de dentro da forma; outras falhas do ECSON) está no item 15 do `docs/spec-issues.md` do ESType.

## 28. `TAG_GRAMMAR`: tag malformada na leitura

- **Arquivo:** `06-tag-ownership.md`
- **Regras:** `TAG_GRAMMAR`, `UNKNOWN_IGNORE_DEFAULT`, `UNKNOWN_PRESERVE`
- **Problema:** a regra diz que `$acme.`, `$.money` e `$a..b` são malformadas, mas não diz o que um leitor faz com `{"$acme.": 1}`: falhar (`TYPEDEF_VALIDATE`) ou tratar como tag desconhecida.
- **Interpretação:** a regra vale para definir tags: definir uma tag com namespace fora da gramática falha com o código `TAG_GRAMMAR` (categoria `registry`). Na leitura, nenhum leitor conhece uma tag malformada, então ela é tag desconhecida e é preservada (`UNKNOWN_IGNORE_DEFAULT` proíbe falhar). Vetores em `conformance/vectors/core/tags.json`.
- **Proposta:** dizer se a leitura de um valor tipado com tag malformada falha ou segue a seção 7.
- **Status:** resolvido pela spec em 2026-11-27 (main `dd98a99`, `06-tag-ownership.md`: `TAG_MALFORMED_READ`, uma tag malformada lida é tag desconhecida), igual à interpretação acima. Vetores marcados com `TAG_MALFORMED_READ`.

## 29. Forma em JSON puro de `$class` não registrado

- **Arquivo:** `05-type-definitions.md`, `07-unknown-tags.md`
- **Regras:** `PLAIN_FORM_DEFAULT` (tabela da seção 5.3), `CLASS_REGISTERED_ONLY`, `UNKNOWN_RAW`
- **Problema:** a tabela diz que a forma em JSON puro de `$class` é a do `value`; `CLASS_REGISTERED_ONLY` manda tratar um identificador não registrado como tag desconhecida, cuja forma em JSON puro é o valor cru (`UNKNOWN_RAW`), isto é, `{ "ctor": ..., "value": ... }`. As duas leituras dão resultados diferentes.
- **Interpretação:** a classe registrada usa a tabela (forma em JSON puro do `value`); a não registrada é tag desconhecida e usa o valor cru, com `ctor` (leitura literal da seção 7). Vetor `unregistered identifier in the plain form uses the raw value` em `classes.json`.
- **Proposta:** dizer qual regra vale para `$class` não registrado.
- **Status:** resolvido pela spec em 2026-11-27 (main `dd98a99`, tabela da seção 5.3: identificador não registrado sai cru, com `ctor` e `value`), igual à interpretação acima. Código sem mudança.

## 30. `props` do `$error`: chaves que são membros da forma

- **Arquivo:** `04-extension-types.md`
- **Regras:** `ERROR_FORM`, `ERROR_PROPS`
- **Problema:** `props` tem "as outras propriedades próprias enumeráveis", mas a regra não diz o que fazer com uma propriedade própria enumerável chamada `name`, `message`, `cause`, `errors` ou `stack` (atribuições como `error.cause = x` criam propriedades enumeráveis), nem com um `props` recebido que tenha essas chaves, que sobrescreveriam os membros.
- **Interpretação:** na escrita, essas cinco chaves nunca vão para `props` (cada uma tem seu membro; `errors` continua só para `AggregateError`); na leitura, um `props` com uma delas é malformado (`TYPEDEF_VALIDATE`, regra `ERROR_PROPS`). `props` precisa ser um objeto JSON que não seja valor tipado; funções são omitidas e `props` vazio não é escrito; `props: {}` recebido é aceito. Os membros restaurados são propriedades próprias enumeráveis (inclusive `__proto__`, nunca o protótipo).
- **Proposta:** dizer que `props` não contém as chaves dos outros membros e se `props` vazio é permitido.
- **Status:** resolvido pela spec em 2026-11-27 (main `dd98a99`, `04-extension-types.md`: `ERROR_PROPS_KEYS`; `props` vazio é válido), igual à interpretação acima. A falha agora cita a regra `ERROR_PROPS_KEYS` em vez de `ERROR_PROPS`.

## 31. Regras da spec `cfa6508`: `-0` em JSON5 e em JSON puro, `$undefined` como `id`, objetos dos atributos com `*`

- **Arquivo:** `03-built-in-types.md`, `04-extension-types.md`, `05-type-definitions.md`
- **Regras:** `TYPE_NUMBER_ZERO_READ`, `JSON5_INPUT`, `PLAIN_FORM_READ`, `REF_COLLECTION_ID`, `REF_LINK_ATTRIBUTES`
- **Problema:** (a) `TYPE_NUMBER_ZERO_READ` fala de "a JSON number"; não diz se vale para o número `-0` de uma entrada JSON5 (`JSON5_INPUT`), que também é número literal. (b) A regra vale "when deserializing"; a leitura em JSON puro (`PLAIN_FORM_READ`) não é desserialização do ECSON, e não fica dito se `-0` ali vira zero. (c) `REF_COLLECTION_ID` exclui `null`, booleano, array e objeto comum; `$undefined` é valor ECSON e não está na lista, então `{"collection":"c","id":{"$undefined":true}}` é válido pela leitura literal, embora `undefined` seja ausência de valor. (d) `REF_LINK_ATTRIBUTES` diz "arrays of objects with `value` and an optional `language`", sem dizer o tipo de `value` e `language` nem se outros membros são permitidos; a RFC 9264 (seção 4.2.4.2) descreve os dois como strings.
- **Interpretação:** (a) vale para JSON5: `-0` lido como zero, inclusive em `[NaN, -0]`; zero negativo só de `$number`. (b) A leitura em JSON puro (`parsePlain`) devolve a árvore do parser do host sem mudança (no JavaScript, `-0` fica zero negativo), porque a regra cita a desserialização. (c) Leitura literal: `$undefined` é aceito como `id` e em `ids` (e `new Rel({ collection, id: undefined })` também). (d) `value` string obrigatória, `language` string opcional e nenhum outro membro; `language` não é conferida contra a RFC 5646.
- **Proposta:** (a) dizer "a JSON or JSON5 number"; (b) dizer se a leitura em JSON puro também lê `-0` como zero; (c) incluir `$undefined` na lista de exclusões de `REF_COLLECTION_ID` ou confirmar que vale; (d) dizer "objects with a string `value` and an optional string `language`, and no other members".
- **Status:** resolvido pela spec em 2026-11-27 (main `1836479`), com as propostas acima: `TYPE_NUMBER_ZERO_READ` vale para número JSON ou JSON5 e também na leitura da forma em JSON puro; `REF_COLLECTION_ID` exclui `$undefined`; `REF_LINK_ATTRIBUTES` pede `value` string, `language` string opcional e nenhum outro membro. (a) e (d) já eram assim. **Mudanças de comportamento**: (b) `parsePlain` passou a ler `-0` como zero (antes zero negativo); (c) `$undefined` como `id` ou em `ids` passou a ser malformado (`REF_COLLECTION_ID`), assim como `undefined` dado ao `new Rel`. Vetores: `core/json5.json` (`negative zero as a number is read as zero`), `core/plain-form.json` (`plain form read: -0 is zero` e outros três), `references.json` (`collection id $undefined is malformed`, `collection ids with $undefined is malformed`, `title* item with another member is malformed`).

## 32. Spec `27bf066`: `$class` antes dos conjuntos, resultado do `toJSON` e leitura de `$class`

- **Arquivo:** `05-type-definitions.md`
- **Regras:** `SERIALIZE_ORDER`, `CLASS_OVER_ERROR`, `CLASS_EXACT`, `CLASS_FORM`, `CLASS_READ_FORM`, `TOJSON_RESULT`
- **Problema:** (a) `CLASS_OVER_ERROR` passou a valer para "a type of the core type set or of an extension type set"; arrays são JSON (estão no modelo, `SERIALIZE_ORDER_SCOPE`), não tipo de conjunto, e a regra não diz se uma subclasse de `Array` registrada sai como `$class` ou como array. (b) `TOJSON_RESULT` tira o resultado do `toJSON` dos passos `$class` e `toJSON`; não diz que o resultado ainda passa pelos conjuntos, embora decorra de `SERIALIZE_ORDER` (passo 3). (c) `CLASS_READ_FORM` cobre `ctor` fora da gramática e membros extras; não diz qual regra vale para um `$class` que não é objeto ou não tem `value`.
- **Interpretação:** (a) registrar uma subclasse de `Array` continua falhando com `CLASS_FORM`, como antes: o array fica na forma de array e a falha aparece no registro, não em silêncio. (b) Sim: uma subclasse registrada de `Map` devolvida por `toJSON` sai `$map`, e um `Error` registrado devolvido por `toJSON` sai `$error`; o `value` do `$class` também é resultado do `toJSON`, então uma instância de classe registrada logo no `value` sai pelas propriedades próprias, enquanto os membros dele passam pela ordem inteira. (c) `TYPEDEF_VALIDATE` com regra `CLASS_FORM`, que define a forma (objeto com `ctor` e `value`).
- **Proposta:** (a) dizer em `CLASS_FORM` se classes cujas instâncias são arrays podem ser registradas; (b) acrescentar em `TOJSON_RESULT` "it still goes through the type sets"; (c) citar em `CLASS_READ_FORM` também o caso sem `value`.
- **Status:** resolvido pela spec em 2026-11-30 (main `bc5feea`): (a) `CLASS_OVER_ERROR` cobre arrays e subclasses de `Array`, ao contrário da interpretação: uma subclasse registrada de `Array` sai como `$class` (**mudança de comportamento**: o registro não falha mais com `CLASS_FORM`); (c) `CLASS_READ_FORM` cobre o `$class` sem `value` (a falha cita `CLASS_READ_FORM` em vez de `CLASS_FORM`; o `$class` que não é objeto continua com `CLASS_FORM`, que define a forma). (b) não mudou o texto de `TOJSON_RESULT`; o comportamento segue de `SERIALIZE_ORDER` (passo 3), como na interpretação. Vetores novos: `core/classes.json` (`registered Array subclass is written as $class` e mais 7 com a descrição `arrayClass`, `$class without value is malformed even when the class is not registered`, `$class with an empty object is malformed`, `$class with a null value is not missing its value`). Vetores anteriores: Vetores: `core/classes.json` (`result of toJSON that is a registered Map subclass goes through the type sets`, `value of $class that is a registered class is not written as $class`), `error.json` (`result of toJSON that is a registered Error subclass is written as $error`).

## 33. Spec `27bf066`: escrita de `errors` em erro que não é `AggregateError`

- **Arquivo:** `04-extension-types.md`
- **Regras:** `ERROR_FORM`, `ERROR_ERRORS_READ`
- **Problema:** `ERROR_ERRORS_READ` manda restaurar `errors` lido com outro `name` como propriedade própria, mas `ERROR_FORM` descreve `errors` como "an array of ECSON values, for `AggregateError`" e tira `errors` de `props` em qualquer erro. Sem texto para a escrita, um erro lido com `errors` e reenviado perderia o `errors` na segunda passagem, contra o princípio de serializar o modelo sem perda.
- **Interpretação:** o escritor escreve `errors` para `AggregateError` e para qualquer outro erro com `errors` próprio que seja array (enumerável ou não, como o que a leitura cria); um `errors` próprio que não é array continua fora da forma. **Mudança de comportamento** (antes só `AggregateError`). Vetores: `error.json` (`roundtrip keeps errors on a name other than AggregateError`, `serialize an own errors array on another error`).
- **Proposta:** dizer em `ERROR_FORM` que `errors` é escrito para todo erro com `errors` próprio que seja array, ou, ao contrário, que só `AggregateError` o escreve (e então `ERROR_ERRORS_READ` aceita perder o membro no reenvio).
- **Status:** resolvido pela spec em 2026-11-30 (main `bc5feea`, `04-extension-types.md`: `ERROR_FORM` escreve `errors` para `AggregateError` e para qualquer outro erro cujo `errors` próprio seja array), igual à interpretação acima; a lib já escrevia. Vetores novos em `error.json` citam `ERROR_FORM` (`serialize an own enumerable errors array on another error, not in props`, `serialize an own errors array on a custom name`, `an own errors that is not an array is not written`, `roundtrip keeps errors on a custom name`).

## 34. Spec `27bf066`: caracteres invisíveis em tags e class identifiers

- **Arquivo:** `06-tag-ownership.md`, `05-type-definitions.md`
- **Regras:** `TAG_GRAMMAR`, `CLASS_IDENTIFIER`, `CLASS_READ_FORM`
- **Problema:** `TAG_GRAMMAR` proíbe caracteres com a propriedade `White_Space` e da categoria `Cc` (na revisão de 2026-11-30, a opção escolhida tinha como motivo evitar tags com diferenças invisíveis), mas caracteres de formatação (categoria `Cf`), como U+200B (espaço de largura zero), U+200D, U+FEFF e U+202E (controle bidirecional), não são `White_Space` nem `Cc` e continuam permitidos; o mesmo vale para surrogates isolados (`Cs`), que o texto JSON aceita em escapes. `$acme.money` e `$acme.mo\u200bney` são tags diferentes que se veem iguais.
- **Interpretação:** leitura literal: `Cf` e `Cs` são permitidos (`\p{White_Space}` e `\p{Cc}` das expressões regulares do host, com a flag `u`). Vetores: `core/tags.json` (`tag with a zero width space (U+200B, not White_Space) is allowed`, `tag with a byte order mark (U+FEFF, not White_Space) is allowed`), `core/classes.json` (`class identifier with a zero width space (U+200B, not White_Space) is allowed`).
- **Proposta:** se o objetivo é evitar diferenças invisíveis, proibir também `Default_Ignorable_Code_Point` (que inclui os `Cf` acima) e surrogates isolados; senão, dizer na nota que só espaço e controle são proibidos.
- **Status:** resolvido pela spec em 2026-11-30 (main `bc5feea`, `06-tag-ownership.md`: segmentos sem `White_Space`, sem caracteres das categorias `Cc` e `Cf` e sem surrogates isolados; vale para tags e, pela gramática, para class identifiers), ao contrário da leitura literal acima: **mudança de comportamento**, definir tipo ou registrar classe com U+200B, U+FEFF, U+202E, U+00AD ou surrogate isolado falha (`TAG_GRAMMAR`, `CLASS_IDENTIFIER`), e na leitura uma tag assim é tag desconhecida (`TAG_MALFORMED_READ`) e um `ctor` assim é malformado (`CLASS_READ_FORM`). A spec não adotou `Default_Ignorable_Code_Point` inteiro; caracteres que não são `Cf` (como U+115F, `Lo`) continuam permitidos. Os três vetores acima foram trocados para falha; vetores novos em `core/tags.json` (U+202E, U+200D, U+00AD, surrogates isolados, par de surrogates e marca combinante permitidos, leitura como tag desconhecida) e `core/classes.json` (U+202E, surrogate isolado, par de surrogates, `ctor` com U+200B ou surrogate isolado).
