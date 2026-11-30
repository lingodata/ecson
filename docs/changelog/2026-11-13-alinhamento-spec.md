# 2026-11-13: implementação alinhada às mudanças da spec

Sessão do agente construtor, pedida pelo coordenador. Spec em `main` 5b10548 (commits 4460255 e 5b10548 do autor). Branch `feat/spec-2026-11-13`, não integrado, sem push. Plano: `docs/superpowers/plans/2026-11-13-alinhamento-spec.md`.

## O que mudou

- **Seção 6 no Structural** (`08-conformance.md`, 8.1): a nota da declaração de conformidade e os READMEs deixam de dizer que a seção 6 é "tratada como parte do Core".
- **Valores fora do modelo** (seção 5.5): a serialização não falha mais com `VALUE_OUT_OF_MODEL`. Segue `SERIALIZE_ORDER`: tipos; `$class`; `toJSON` (só para objetos fora do modelo); e o comportamento do `JSON.stringify` (objeto vira objeto comum com as propriedades próprias enumeráveis; primitivos embrulhados são desembrulhados; funções omitidas em objetos e `null` no resto; chaves `Symbol` ignoradas). Opção de codec `onOutOfModel` (`OUT_OF_MODEL_REPORT`) com caminho, motivo e valor. A forma em JSON puro segue a mesma ordem.
- **Classes de aplicação** (seção 5.4): opção de codec `classes: { 'acme.Money': Money }`. Forma `$class` com `ctor` e `value`; identificador declarado com namespace, nunca o nome de runtime; só classes registradas são instanciadas; `$class` desconhecido é tag desconhecida. `defineType` continua e tem prioridade.
- **Temporal ISO**: `$plainyearmonth` e `$plainmonthday` recusam anotação de calendário na leitura e falham na escrita de valor nativo em outro calendário.
- **`$rel` com fragmento**: forma string e URIs de arrays pela produção `URI` da RFC 3986 seção 3.
- **Novo pacote `@ecson/error`** (seção 4.3): `error` e `createErrorSet({ stack })`, conformidade "Core + Error". Feito por um subagente, no padrão do `@ecson/bson`.

## Mudanças de API (`@ecson/core`)

- Novas opções de `createCodec`: `classes`, `onOutOfModel`. Novos tipos exportados: `SerializableClass`, `OutOfModelEntry`, `OutOfModelReason`.
- Novos códigos de erro: `CLASS_FORM`, `CLASS_IDENTIFIER` (registro, categoria `registry`), `TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY` (escrita, categoria `unsupported`).
- **Quebra de comportamento:** `stringify`, `encode`, `toPlain` e `stringifyPlain` não lançam mais `VALUE_OUT_OF_MODEL` para funções, instâncias de classe, `Error`, `WeakMap`, primitivos embrulhados ou chaves `Symbol`; escrevem como o `JSON.stringify`. Quem dependia da falha (por exemplo, a UnQuery) precisa usar `onOutOfModel` para detectar. `VALUE_OUT_OF_MODEL` só aparece no `decode` de árvores que não são JSON.
- **Quebra de comportamento:** `OpaqueTemporal('PlainYearMonth' | 'PlainMonthDay', ...)` com anotação de calendário lança `TypeError`.
- `codec.tags` inclui `$class`. `RESERVED_TAGS` inclui `$class` e `$error`.

## Testes, vetores e cobertura

- Testes unitários: 631 passando em Bun 1.2.19, Node 24 e Deno 2.7 (novos: `classes.test.ts`, `out-of-model.test.ts`, `error.test.ts`, mais casos em `codec.test.ts`, `temporal-*.test.ts`, `rel.test.ts`).
- Vetores: 2585 casos (antes 2395). Novos arquivos `core/classes.json` (53), `core/out-of-model.json` (60) e `error.json` (84); 30 casos de falha em `core/model.json` substituídos pelo novo arquivo; 6 casos Temporal não ISO trocados por 21; 3 casos de fragmento em `references.json` trocados por 11.
- Executor: descrições `class`, `toJSON` e `error`; nomes de host novos; opções `classes` e `errorStack`; operações `defineClass` e `serializeReport`.
- Cobertura (Node 24): 62 de 62 regras testáveis cobertas, 8 não testáveis; 5 casos pulados no Node e no Bun (4 exigem Temporal nativo e rodam no Deno; 1 exige números JSON exatos).

## Revisão independente

Um subagente revisou o diff e confirmou 7 problemas, todos corrigidos com testes de regressão: `toPlain` de tipos sem `plain` passava por `decode` (chamava `fromJSON` e falhava com `unknownTags: 'error'`); caminho do relatório com `$class`; `UnknownTag('$class')` escrito chamava `fromJSON` e falhava em modo `error`; `toJSON` do resultado do `toJSON` chamado no passo `$class`; `cause` função escrita como `null`; subclasse de `Array` aceita no registro; anotação crítica `[!u-ca=...]` com regra errada. Também: erro lido sem `stack` não carrega mais o stack local do leitor.

## Decisões e lacunas

Registradas em `docs/decisions.md` e `docs/spec-issues.md`. Itens 1, 2, 16 e 17 marcados como resolvidos pela spec. Novos itens:

- 23: funções na raiz e dentro de `$set`/`$map` viram `null` (um `Set` com duas funções gera forma que a leitura recusa).
- 24: alcance dos passos 3 e 4 de `SERIALIZE_ORDER` (objetos comuns fora do `toJSON`, valores aninhados pelo ECSON, desembrulhar primitivos, chave do `toJSON`).
- 25: forma em JSON puro de `$class` (hoje `{ ctor, value }`), `$error` antes de `$class`, identificador inválido na leitura é malformado.
- 26: forma do `$error` fechada; `errors` só para `AggregateError`.

## Aprendizados

- O compressor de saída do shell (rtk) corta palavras de `cat` e `grep`; para ler arquivos com exatidão, usar a ferramenta de leitura ou `/usr/bin/grep`.
- O transpilador do Bun renomeia classes de expressão (`{ o: class {} }.o.name` vira o nome da variável); o teste de nome minificado usa `Object.defineProperty(cls, 'name', ...)`.
- Os vetores do núcleo usam um caso por linha; `temporal.json`, `references.json`, `bson.json` e `error.json` usam JSON indentado. Regravar com `json.dump` reformata e gera diff enorme: editar no formato de cada arquivo.

## Próximos passos

- Coordenador: revisar e integrar o branch; avisar a UnQuery da quebra de comportamento de `VALUE_OUT_OF_MODEL` (a worktree `ecson-core-32d7af2` não foi tocada).
- Autor: decidir os itens 23 a 26 de `spec-issues.md`.
