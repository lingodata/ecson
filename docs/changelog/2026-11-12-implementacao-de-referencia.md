# 2026-11-12: implementação de referência do ECSON

Sessão do agente construtor, a partir do design `docs/superpowers/specs/2026-11-12-implementation-design.md` e do plano `docs/superpowers/plans/2026-11-12-ecson-reference-impl.md`. Branch `feat/reference-impl` (worktree `~/repos/lingodata/.worktrees/ecson-impl`), sem push.

## Eventos principais

1. Leitura do design e da spec (seções 0 a 10); checagem do ambiente: Node 24.19 e Bun 1.2.19 sem `Temporal` nativo, Deno 2.7 com `Temporal`.
2. Monorepo com workspaces, TypeScript 7 só para build e checagem, harness de testes único para Bun, Node e Deno.
3. Módulos-folha feitos por subagentes em paralelo, com TDD: parser JSON5 iterativo (corpus oficial json5-tests), RFC 3339 estrita, sintaxe Temporal, Base64 e JCS (RFC 8785).
4. Codec do núcleo, tipos da seção 3, forma em JSON puro, tipos de aplicação, propriedade das tags, tags desconhecidas.
5. **Marco** em `b10ef6b`: `@ecson/core` estável, com build, API documentada e `conformance/README.md` (formato comum dos vetores). Cópia congelada e compilada em `~/repos/lingodata/.worktrees/ecson-core-b10ef6b`, repassada pelo coordenador à UnQuery.
6. Executor de conformidade com descrição de valores do host, comparação por tokens e relatório de cobertura lido da spec.
7. `@ecson/bson` e `@ecson/references` (subagentes), com vetores próprios.
8. Vetores do núcleo (subagentes): 2395 casos no total ao fim da sessão, cobrindo as 51 regras testáveis (59 regras na spec após o rebase sobre `a8b236e`, com `SPEC_SEMVER` entre as 8 não testáveis).
9. Rodar os vetores no Deno (`Temporal` nativo) revelou 6 vetores com strings de calendário não ISO que o `toString()` real não produz; corrigidos e registrados (`spec-issues.md` item 16).
10. Revisão independente do código (subagente) com 3 bugs confirmados e 6 observações, todos corrigidos em `6ba5538` e `d08e416`:
    - o validador Temporal aceitava strings que o `toString()` não produz (`12:30:00.500`, `P0D`, `[u-ca=iso8601]`, offsets com segundos), e leitores nativos e opacos divergiam; agora só formas canônicas, conferidas contra o `Temporal` do Deno por um teste de propriedade;
    - `NaN`/`Infinity` de JSON5 dentro de tags desconhecidas viravam `null` em silêncio; agora falham com `UNKNOWN_PRESERVE`;
    - o executor transformava um pacote de conjunto quebrado em casos pulados; agora é falha, e a cobertura só conta casos executados;
    - menores: `decode` aceitava nós que não são JSON, `maxDepth: Infinity` estourava a pilha, subclasses de `Date` mudavam a forma, `$rel` tinha limite de profundidade próprio, comparações do executor frouxas (`-0` igual a `0`).

## Decisões

Estão em `docs/decisions.md`. As principais:

- Sem dependências de runtime; JSON5, RFC 3339, Base64 e JCS próprios.
- API: `createCodec(options)` mais funções de topo (`stringify`, `parse`, `encode`, `decode`, `toPlain`, `stringifyPlain`, `parsePlain`); três camadas (texto, árvore JSON, valor do host).
- Conjuntos oficiais registram tags sem `.` por `@ecson/core/internal`, marcados com `Symbol.for` para funcionar com cópias duplicadas do pacote.
- Temporal: nativo quando existe, senão `OpaqueTemporal` validado; sem polyfill.
- Erros com código da regra, categoria, regra da forma e caminho.

## Aprendizados

- `bun:test` importado dinamicamente só registra os testes do primeiro arquivo; `Bun.jest(path)` resolve.
- O Node 24 não aceita parameter properties do TypeScript sem build (`erasableSyntaxOnly` evita).
- Dentro de `bun run`, o PATH do Volta pode apontar para outro Node (23.6.1 nesta máquina); rodar `node` direto usa o 24.19.
- O formato `toString()` do Temporal com calendário não ISO depende do calendário: só um runtime com `Temporal` nativo confere esses vetores.
- `JSON.parse` perde inteiros além de 2^53 até dentro de tags desconhecidas; registrado como limitação do host (capacidade `exact-json-numbers` nos vetores).

## Mudanças no `@ecson/core` desde o marco (`b10ef6b`)

Nenhuma assinatura mudou. Mudanças de comportamento, todas mais estritas:

- strings Temporal fora da forma canônica do `toString()` agora são malformadas (`TYPEDEF_VALIDATE`);
- `decode` falha com `VALUE_OUT_OF_MODEL` para nós que não são JSON (antes um `Date` virava `{}`);
- `createCodec({ maxDepth })` exige inteiro finito (antes aceitava `Infinity`);
- `new UnknownTag(tag, value)` exige valor JSON; tags desconhecidas com `NaN`/`Infinity` (só possível via JSON5) falham com o novo código `UNKNOWN_PRESERVE`;
- `UnknownTag` com tag conhecida é validado antes de ser escrito;
- `conformance.level` usa o rótulo do conjunto (`Core + BSON`).

## Gaps e pendências

- 22 itens em `docs/spec-issues.md` para o autor decidir.
- Big-endian: o código troca bytes em hosts big-endian, mas não há teste num host big-endian.
- `@ecson/core` só reconhece valores com `instanceof` para `UnknownTag`/`OpaqueTemporal`; duas cópias do pacote no mesmo processo não reconhecem as instâncias uma da outra (os conjuntos oficiais funcionam).
- Nada publicado no npm (escopo `@ecson` ainda por criar).

## Próximos passos

- Autor: decidir os itens de `spec-issues.md` e, se for o caso, revisar a spec.
- Coordenador: integrar o branch e avisar a UnQuery sobre as mudanças desde o marco.
- Publicação no npm quando o escopo existir.
