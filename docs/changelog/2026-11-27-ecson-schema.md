# 2026-11-27: `@ecson/schema` package (reading with an ESType schema)

Builder agent session, requested by the coordinator ("Backlog das specs Lingo Data"). Branch `ecson-schema` (from `main` `c94d306`), worktree `~/repos/lingodata/.worktrees/ecson-schema`, not integrated. Spec not changed.

## What was done

- **`@ecson/schema` package** (`packages/schema/`, MIT): `parse(text, { schema })`, `decode(tree, { schema })` and `createReader(options)`. Fields with `estype` become native values whether the field comes in the ECSON form or in the plain JSON form (ESType `CONVERT_ECSON_WITH_SCHEMA`), using the conversion from `@estype/convert`. Options: `codec` (sets, application types), `input` (`ecson`, the default, or `json`), `json5`, `schemas`, `load`, `validate`.
- **How it works:** on ECSON input, the codec decodes the whole document and `@estype/convert` walks the host value with the schema. This way escaped keys are unescaped before `properties`, typed values outside the fields with `estype` are decoded and the walk does not descend into typed values. A native of another type in a field with `estype` fails with `CONVERT_FAIL` (a new check in `@estype/convert`). On JSON input, only the fields with `estype` are converted.
- **Vectors:** `conformance/estype/` (common format, `spec: "estype"`), 63 cases in 4 files (core, BSON, References, Error), runner `scripts/conformance-schema.ts` and report `conformance/estype/coverage.md`. The 3 rules of ESType section 4 are covered.
- **Main runner:** loading of the sets and extension descriptions moved to `scripts/conformance/sets.ts` (shared), with no change in result.
- **Docs:** README of the package and of the vectors, `docs/decisions.md` (`@ecson/schema` section), `docs/spec-issues.md` item 27, root README.

## Numbers

- Unit tests: 646 (15 new), Bun 1.2.19 and Node 24.19.0; those of `@ecson/schema` also on Deno 2.7.12.
- `@ecson/schema` vectors: 63/63 on Bun, Node and Deno.
- ECSON vectors: 2580 pass, 0 fail, 5 skipped; 62/62 testable rules (unchanged).

## ESType dependency

`@estype/convert` and `@estype/core` come from tarballs (`bun pm pack`) of the frozen copy of ESType in `~/repos/lingodata/.worktrees/estype-convert-e06c106` (ESType branch `ecson-c94d306-plain-allof`), with `overrides` at the root for `@estype/core`. A `file:` dependency on a folder does not work: Bun installs symbolic links and `@estype/convert` would resolve `@ecson/core` from the ESType repository, a second copy (`instanceof EcsonError` failed and `TYPEDEF_VALIDATE` came out without becoming `CONVERT_FAIL`). Details in `docs/decisions.md`.

## Open items

- spec-issues 27: ESType needs to say whether the form is per field or per document and how to report a malformed typed value in a field with `estype`.
- Integrate into `main` after ESType: `@ecson/schema` depends on the ESType branch `ecson-c94d306-plain-allof` (check for natives, `@ecson/core` as a peer).
