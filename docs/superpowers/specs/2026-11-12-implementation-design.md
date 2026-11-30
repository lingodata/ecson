# ECSON: reference implementation (design)

Design written on 2026-11-12 by the coordinator (the agent of the LingoData spec review session), based on decisions by the author, Gustavo Gondim. Intended for the agent that will plan and build the packages of this repository.

## 1. Intent and rationale

ECSON (ECMAScript Object Notation) is a serialization on top of JSON that preserves the JavaScript types JSON cannot express (dates, BigInt, special numbers, Set, Map, binary data, Temporal and others), with inline `$` tags, unconditional escaping and extensible type sets. It is the type foundation of the whole **LingoData** family (UnQuery and CRUD API depend on it). The spec has been reviewed and is in `spec/` (version `0.2.0`, status draft). It now needs a reference implementation in TypeScript that proves the spec, serves as the base for UnQuery and CRUD, and produces conformance vectors reusable by implementations in other languages.

## 2. Goals, non-goals and anti-goals

### Goals

1. Package `@ecson/core`: ECSON serialization and deserialization at the **Core level** (spec section 8.1): typed values (section 1), escaping (section 2), all types in section 3 (including `$number`, `$undefined`, `$regexp`, `$symbol`, `$set`, `$map`, `$bytes` and the 8 Temporal types), type definitions and processing limits (section 5), plain JSON form (section 5.3), tag ownership and namespaces (section 6), unknown tags (section 7), canonical mode per RFC 8785, JSON5 reading (section 8.2, SHOULD) and media type (section 8.3).
2. Package `@ecson/bson`: the BSON type set (section 4.1), identical to MongoDB Extended JSON v2 canonical.
3. Package `@ecson/references`: the References type set (`$rel`, section 4.2).
4. API to register application types with a namespace (e.g. `$acme.money`), following the abstract type definition model of section 5.1 (tag, serialized form, validation, plain JSON form).
5. Conformance vectors and a coverage report (common constraints).

### Non-goals

- Implementations in other languages.
- Streaming, binary encoding (non-goals of the spec itself, section 9).
- Publishing to npm and documentation on a site (the family site is `lingodata/site`).

### Anti-goals

- Do not reproduce the API of the old code (`ECSON.stringify`, `addType`, `mode` options, `verbose`/`compact`): spec 0.2 removed modes and does not define signatures; the new API is the builder's decision, guided by the spec.
- Do not use `JSON.stringify` as the plain JSON form: the spec defines the form (section 5.3), and `JSON.stringify` loses `Set`, `Map`, `RegExp` and fails on `BigInt`.

## 3. Decisions already made (by the author, in the reviews)

- ECSON is only a transport envelope: the value model is the types; ECSON serializes without loss and plain JSON with loss (section 5.2). Applications keep values in native types.
- Unconditional escaping of every key with `$` in plain objects; unknown tags preserved on reserialization.
- Output is always valid JSON (RFC 8259); host order preserved; optional canonical mode per RFC 8785.
- Temporal in the core (ES2026); BSON identical to MongoDB Extended JSON v2; tags without `.` reserved for the spec, application tags with a namespace.
- JSON5 reading is SHOULD ("if languages do not have reliable parsers, that is their problem").
- Package names: `@ecson/core` and `@ecson/<set>` (author's decision on 2026-11-12).

## 4. What is left to the builder

- Shape of the API (functions, classes, options), as long as it covers the rules and the plain JSON form.
- How to represent Temporal in runtimes without native `Temporal` (the spec allows an opaque value, `TYPE_TEMPORAL_OPAQUE`) and whether to use a polyfill.
- JSON5 parser (dependency or own) and implementation of RFC 8785.
- Exact format of the conformance vectors, as long as each case cites the rule code and is language independent (see also the UnQuery design, which uses the same format; keep them compatible).
- **Delivery priority:** UnQuery depends on `@ecson/core` (operands are read as ECSON). Deliver early, in a stable commit, the deserialization and serialization of the core with a documented API, and say so in the final summary. Since nothing is published, UnQuery will consume the package locally; document how (for example, `bun link` or a `file:` dependency on `~/repos/lingodata/ecson/packages/core`).

## Common constraints (ECSON and UnQuery)

- **The spec is the source of truth.** The `spec/` folder of this repository (Markdown + YAML, rules in ` ```yaml rule ` blocks with `code`, `requirement`, `text`) defines the behavior. Do not change the spec: if you find an ambiguity, contradiction or gap, record it in `docs/spec-issues.md` (file, rule code, problem, proposal) and proceed with the most conservative interpretation, marked in the code with the rule code.
- **Old code only as inspiration.** The previous repository (`~/repos/scaleblocks/<repo>/packages/`) was made before the spec review and diverges from it; the author considers it confusing and incomplete. You may read it for ideas; do not copy structure or names out of inertia.
- **Runtime-independent TypeScript:** standard APIs only (no `node:*` in library code), working on Node 24, Bun (1.3.3 or newer) and Deno; Bun as the development tool. Tests running at least on Node and Bun. No unnecessary dependencies; each dependency justified in `docs/decisions.md`.
- **Packages:** monorepo with workspaces in `packages/`, MIT license per package (the spec remains Apache 2.0). Nothing is published to npm now: the `@ecson` and `@unquery` scopes still need to be created by the author on npm. Versions `0.0.0` until the first publication.
- **Conformance as the central piece.** A `conformance/` folder at the root with **vectors in JSON**, language independent, one or more per testable rule: each case has a name, the rule code (`rule`), the input and the expected output or expected error. A TypeScript runner runs the vectors against the implementation; a coverage report lists the spec rules (read from `spec/sections/*.md`) without a vector. `MAY` rules can stay without a vector if the implementation does not support them, but this shows in the report. Unit tests complement the vectors, without replacing them.
- **Conformance declaration:** the implementation declares, in the README and in an export, the conformance level it reaches, as the spec requires.
- **Workflow:** superpowers (`writing-plans` and then `subagent-driven-development`, `test-driven-development`, `using-git-worktrees`). Worktrees at the absolute path `~/repos/lingodata/.worktrees/`. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. **Do not push**, do not create anything on GitHub or npm; the coordinator integrates and publishes.
- **Working with the coordinator:** go from the plan straight to execution. Stop to ask only when the answer would change what is built and is not in this document. When finished, leave everything on a non-integrated branch and deliver a summary: what works, commands, conformance level reached, vector coverage report, `docs/spec-issues.md` and pending items.

## References

- Spec: `spec/sections/` (00 to 10). Review records: `~/repos/scaleblocks/archive/_research/2026-11-04-ressurreicao-crud-spec/07-revisao-ecson.md`, `16-tipos-ecson-json-puro.md` and `20-revisao-manual-ecson.md`.
- RFC 8259 (JSON), RFC 8785 (JCS), RFC 3339, RFC 9557, RFC 4648; ECMAScript Temporal; MongoDB Extended JSON v2: https://github.com/mongodb/specifications/blob/master/source/extended-json/extended-json.md ; JSON5: https://spec.json5.org/

## 5. Answers to the builder's check (from the coordinator)

The builder's check (superpowers) raised the questions below; the coordinator answered from the principles of the family. The builder may push back.

1. **Vector format and owner.** This design (ECSON) is the **owner of the common vector format**; UnQuery adopts it. The format is documented in `conformance/README.md`. For inputs and outputs that JSON cannot express, use a **neutral language for describing host values**, in JSON and independent of ECSON (for example `{ "type": "date", "value": "2026-11-12T00:00:00.000Z" }`, `{ "type": "number", "value": "NaN" }`, `{ "type": "map", "entries": [[k, v]] }`, `{ "type": "bytes", "kind": "Float16Array", "base64": "..." }`), so that the thing under test is not used as the oracle. Deserialization and round trip vectors can compare ECSON text with ECSON text.
2. **Expected errors** are the **code of the violated rule** (for example `TYPEDEF_VALIDATE`, `CIRCULAR_FAIL`), plus a short category; messages are free. The API exposes this code in errors.
3. **MAY rules:** implement all those of the core: `DEPTH_LIMIT`, `TAG_ALLOWLIST`, `UNKNOWN_ERROR_MODE`, `CANONICAL_JCS` and epoch reading. Writing as epoch happens **only** when the date is outside the years 0000 to 9999 (`TYPE_DATE_EPOCH_RANGE`), never by option (there are no modes). `BSON_READ_CANONICAL_DATE` goes in `@ecson/bson` through a hook the core offers **only to the official sets** to add reading forms to core tags; applications do not have this access.
4. **Temporal:** no polyfill as a dependency. Use native `Temporal` when the runtime has it; otherwise an opaque value (`TYPE_TEMPORAL_OPAQUE`), **validating** the string format of each type (RFC 9557, `TYPEDEF_VALIDATE`). Text vectors always run; vectors with a Temporal host value run only when `Temporal` is present, with a warning. The conformance declaration says "Core" and explains the opaque mode.
5. **Values outside the model** (functions, `Symbol` as a key, instances of classes that are not known types, `Error`, `WeakMap` etc.): serialization **fails** with a clear error. Plain objects are those with prototype `Object.prototype` or `null`. `toJSON` is ignored. Record in `docs/spec-issues.md`.
6. **Unknown tags:** the inner value is preserved **raw and opaque**, without processing (no unescaping of `$$` and no interpreting inner tags). The plain JSON form of an unknown tag is this raw value. Record the interpretation in `docs/spec-issues.md`.
7. **Tree API:** yes. Besides text to value and value to text, offer conversion between host value and an already parsed JSON tree, in both directions (UnQuery needs to read operands inside a larger JSON). The plain JSON form needs its own text emitter (for example, `$bigint` as a number of any size).
8. **BSON and References:** own small classes for ObjectId, Decimal128, Timestamp, Binary, MinKey, MaxKey and references, **without** depending on MongoDB's `bson` package; document how to convert to the driver. The official sets register tags without `.` through an internal path, not exposed to applications. Validate `$rel` by the spec rules: absolute URI by RFC 3986 syntax and Link header text by the RFC 8288 grammar.
9. **Packaging:** packages ship with a build (JS, `.d.ts` and `exports`), including in the early delivery of `@ecson/core`, because Node does not strip types from files in `node_modules`. The test runner is the builder's choice, as long as it runs on Node and Bun.
10. **Strict reading:** `$date` in a string with its own strict RFC 3339 parser (offset allowed; fraction of any length, truncated to milliseconds; record in `spec-issues.md`); epoch only an integer within ±8.64e15, otherwise an error. Never allow prototype pollution (`__proto__`); duplicate keys: the last one wins, as in `JSON.parse` (record it). JSON5 by explicit option, no automatic detection; JSON5 `NaN`, `Infinity` and hexadecimal become the corresponding numbers.
11. **Rules without observable behavior** (`OUTPUT_JSON` when covered indirectly, `CONFORMANCE_DECLARE`, `MEDIA_TYPE`, tag naming rules): an explicit "not testable" list with justification in `conformance/README.md`; the report shows them as not testable, not as failures.

Drafting points: the `since` field no longer exists in the rules (`spec/README.md` was fixed); `requirement` includes `MUST NOT`; section 6 (tags) does not belong to any level of section 8.1: treat it as part of Core and record it in `spec-issues.md`; the conformance declaration is per set (`@ecson/core` declares Core; with `@ecson/bson`, "Core + BSON").
