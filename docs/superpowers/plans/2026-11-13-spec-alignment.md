# Plano: alinhar a implementação às mudanças da spec de 2026-11-13

Spec em `main` 5b10548. Branch `feat/spec-2026-11-13`, worktree `~/repos/lingodata/.worktrees/ecson-spec-2026-11-13`. TDD: teste ou vetor primeiro, depois código.

## Tarefas

1. **Registro de tags.** `$class` (seção 5.4, Structural) e `$error` (conjunto oficial `Error`) entram em `RESERVED_TAGS`; `OFFICIAL_TAGS.Error = ['$error']`.
2. **Valores fora do modelo (5.5).** Ordem `SERIALIZE_ORDER` no `encode` e no `toPlain`:
   1. tipos (aplicação, conjuntos oficiais, núcleo);
   2. `$class` para classes registradas;
   3. `toJSON()` (só para objetos fora do modelo; o resultado não chama `toJSON` de novo);
   4. comportamento do `JSON.stringify`: objeto vira objeto comum com as propriedades próprias enumeráveis de chave string; primitivos embrulhados são desembrulhados; funções omitidas em objetos e `null` em arrays (e na raiz); chaves `Symbol` ignoradas.
   - Opção de codec `onOutOfModel(entry)` (`OUT_OF_MODEL_REPORT`): caminho, motivo e valor, sem falhar.
   - `VALUE_OUT_OF_MODEL` deixa de existir na serialização (continua no `decode` de árvores que não são JSON).
3. **Classes de aplicação (5.4).** Opção de codec `classes: { 'acme.Money': Money }`. Identificador com namespace e `.` (`CLASS_IDENTIFIER`), classe com `toJSON` e `fromJSON` estático (`CLASS_FORM`). Leitura: `fromJSON` só para identificadores registrados; o resto é tag desconhecida (`CLASS_REGISTERED_ONLY`). Tipos com tag continuam com prioridade.
4. **Temporal ISO.** `$plainyearmonth` e `$plainmonthday` só no calendário ISO: leitura falha com anotação de calendário; escrita falha para valor nativo em outro calendário.
5. **`$rel` com fragmento.** Forma string (e URIs em arrays) pela produção `URI` da RFC 3986 seção 3.
6. **`@ecson/error`.** Conjunto oficial `$error` (`ERROR_FORM`, `ERROR_NATIVE`, `ERROR_STACK_OPT_IN`), mesmo padrão do `@ecson/bson`; `stack` só com `createErrorSet({ stack: true })`.
7. **Conformidade.** Seção 6 no Structural (nota da declaração), vetores novos (`model.json`, `classes.json`, `error.json`, temporal, references), executor com as descrições `class`, `toJSON`, `error` e a operação `serializeReport`, relatório de cobertura.
8. **Documentação.** READMEs (as duas formas de tipos de aplicação com exemplos), `decisions.md`, `spec-issues.md` (1, 2, 16, 17 resolvidos; novas lacunas), changelog.
