# Plan: ECSON reference implementation

Plan written on 2026-11-12 by the builder agent, from the design `docs/superpowers/specs/2026-11-12-implementation-design.md`. Direct execution, without approval (request from the coordinator). Branch `feat/reference-impl`, worktree `~/repos/lingodata/.worktrees/ecson-impl`.

## Goal

Packages `@ecson/core`, `@ecson/bson` and `@ecson/references` in runtime-independent TypeScript, with conformance vectors in JSON, a runner and a coverage report. Early milestone: `@ecson/core` with serialization, deserialization, build and documented API, plus `conformance/README.md` with the common vector format.

## Architecture

- One **codec** (`createCodec(options)`) with a registry of type definitions (spec 5.1). Top-level functions (`stringify`, `parse`, `encode`, `decode`, `toPlain`, `stringifyPlain`, `parsePlain`) use the default codec, with the core set only.
- Three layers: text ⇄ JSON tree ⇄ host value. Text to tree: `JSON.parse` (JSON) or a custom JSON5 parser (option `json5: true`). Tree to text: `JSON.stringify` or a JCS emitter (option `canonical: true`).
- Type definition: `{ tag, is(value), serialize(value, ctx), deserialize(form, ctx), plain?(value, ctx) }`. The core types use the same interface. Detection on serialization: JSON primitives, then types (core, official, application), then plain arrays and objects, otherwise error `VALUE_OUT_OF_MODEL`.
- Plain JSON form computed over host values (`toPlain`); `plainFromEcson(tree)` is `toPlain(decode(tree))`. Custom emitter for `bigint` as a number of any size.
- Official sets register tags without `.` and hooks for reading core tags through the subpath `@ecson/core/internal` (reserved, documented as non-public).
- Errors: `EcsonError` with `code` (rule code or implementation code), `category`, `rule` and `path`.

## Stack

TypeScript 7 (`tsc` only for build and checking), Bun as tooling, tests with `node:test` and `bun:test` through the same file (`test-support/harness.ts`), Deno as an extra check. No runtime dependencies.

## Tasks

### Phase 1: `@ecson/core` milestone

1. Monorepo scaffold, test harness, `EcsonError`, JSON types. (done)
2. Leaf modules with TDD (subagents in parallel): `json5.ts`; `rfc3339.ts`, `temporal-format.ts`, `base64.ts`, `jcs.ts`.
3. `types/*.ts`: core definitions (`$date`, `$bigint`, `$number`, `$undefined`, `$regexp`, `$symbol`, `$set`, `$map`, `$bytes`, 8 Temporal) with strict validation; `UnknownTag`; `OpaqueTemporal`.
4. `codec.ts`: encode, decode, escape, recursion, circularity, depth, allowed tags list, error mode for unknown tags, registry with `TAG_RESERVED` and `TAG_UNNAMESPACED_RESERVED`, plain JSON form.
5. `index.ts`: public API, `MEDIA_TYPE`, conformance declaration.
6. Unit tests per rule (TDD), build (`dist/` with `.d.ts`), package README with the API.
7. `conformance/README.md`: common vector format and host value description language.
8. Milestone commit and message to the coordinator.

### Phase 2: conformance

9. JSON vectors per section (`conformance/vectors/*.json`) and schema (`conformance/schema/vectors.schema.json`).
10. TypeScript runner (`scripts/conformance.ts`) with a coverage report read from `spec/sections/*.md`, list of untestable rules, Temporal warnings.

### Phase 3: official sets

11. `@ecson/bson`: `ObjectId`, `Decimal128`, `Binary`, `Timestamp`, `MinKey`, `MaxKey`, hook `BSON_READ_CANONICAL_DATE`, vectors, documented conversion to the driver.
12. `@ecson/references`: `Rel` (URI, Link header, link object, collection object, array, empty), RFC 3986 and RFC 8288 validators, vectors.

### Phase 4: wrap-up

13. Tests on Node, Bun and Deno; root README with conformance declaration; `docs/decisions.md`, `docs/spec-issues.md`.
14. Session changelog, rebase onto `main`, final summary to the coordinator.

## Verification

- `bun run test` (Bun and Node), `bun run test:deno`, `bun run typecheck`, `bun run build`, `bun run conformance`.
