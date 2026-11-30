# 2026-11-27: implementation aligned with the gaps decided by the author

Builder agent session, requested by the coordinator ("Backlog das specs Lingo Data"), after the new rules in the ECSON spec (main `656e5d5`, from the gaps in `docs/spec-issues.md`) and `TAG_GRAMMAR` (main `1720161`), and the decisions on items 28 to 30 (main `dd98a99`). Branch `feat/spec-gaps-656e5d5` (rebased onto `main` `dd98a99`), worktree `~/repos/lingodata/.worktrees/ecson-spec-gaps`, not integrated. Spec not changed.

## Rules checked

Most record what the implementation already did; the existing vectors were marked with the new rule and, where a case was missing, got new vectors:

- `DUPLICATE_KEYS` (the last key wins; a collision after unescaping fails; own `__proto__`);
- `TYPE_DATE_READ_STRICT`, `TYPE_REGEXP_VALID`, `TYPE_SET_MAP_DUPLICATES`, `TYPE_BYTES_VALID`, `TYPE_TEMPORAL_SYNTAX`;
- `UNKNOWN_RAW` (including the lone `$` tag, which got vectors) and `UNKNOWN_NOT_JSON`;
- `DEPTH_LIMIT`, `TAG_ALLOWLIST`, `OUT_OF_MODEL_JSON` and `CANONICAL_JCS` with expanded text: already covered;
- `SERIALIZE_ORDER_SCOPE` and `CLASS_EXACT`: same behavior, new vectors with the descriptions `instance` and `subclass` and the value `array-with-tojson`;
- `BSON_DECIMAL_CANONICAL`: checked; rewrites to the canonical string (`1e3` becomes `1E+3`) and fails when it would require rounding.

## Behavior changes

- **`$class` in plain JSON** (section 5.3 table): the plain JSON form of `value`. Before it was `{ ctor, value }`. An unregistered `$class` remains an unknown tag, with the raw value (item 29).
- **`props` in `$error`** (`ERROR_FORM`, `ERROR_PROPS`, `@ecson/error`): the other own enumerable properties of the error (for example `code`) go in a `props` member, serialized as ECSON, and come back as own enumerable properties on read. Before they were lost. Other members still fail. Keys named like a member inside `props` fail with the rule `ERROR_PROPS_KEYS` (item 30).
- **`TAG_GRAMMAR`** (section 6): defining a namespaced tag outside the grammar (`$acme.`, `$.money`, `$a..b`) fails with the code `TAG_GRAMMAR` (category `registry`). On read, a malformed tag is an unknown tag (item 28).
- **Rule codes in errors:** `rule` of the read errors now carries the most specific rule (`TYPE_DATE_READ_STRICT`, `TYPE_REGEXP_VALID`, `TYPE_SET_MAP_DUPLICATES`, `TYPE_BYTES_VALID`, `TYPE_TEMPORAL_SYNTAX`, `BSON_DECIMAL_CANONICAL`, `ERROR_PROPS`); the `code` is still `TYPEDEF_VALIDATE`. `CANONICAL_JCS` went from an implementation code to a rule code.

## `@ecson/schema` with ESType `55fa392`

Requested by the coordinator, after the ESType integration (main `55fa392`, `CONVERT_NESTED` and `EstypeError.pointer`):

- **Dependency:** `@estype/convert` and `@estype/core` now come from the tarballs of the frozen copy `~/repos/lingodata/.worktrees/estype-convert-55fa392/pack/` (the frozen copies were not changed). The `@estype/convert` tarball keeps `"@estype/core": "workspace:*"`; it installs only because of the root `overrides`.
- **`CONVERT_NESTED`:** `items` of a `set` (and `items: { prefixItems: [<key>, <value>] }` of a `map`) now convert the members in the ECSON form as well. The test "nested schemas ... inside an ECSON form the schema does not apply" was rewritten (it receives a `Date`), and so was the equivalent vector in `conformance/estype/core.json`.
- **Member error paths:** ECSON form, ECSON input: `["tags", 0]` (the document is decoded first, the converter sees the `Set`); ECSON form, JSON input: `["tags", "$set", 0]` (raw form); plain JSON form: `["tags", 0]` in both modes. Recorded in `decisions.md`, in the package README, in a test and in vectors.
- **New rules from ESType section 4 in the runner:** `CONVERT_ACCEPTED_FORMS`, `CONVERT_NULL`, `CONVERT_NESTED`, with 11 new vectors.

## Numbers

- ECSON vectors: 2663 cases (were 2585), 2658 pass, 0 fail, 5 skipped on Bun 1.2.19 and Node 24.19.0; Deno 2.7.12: 2662 pass, 1 skipped. Rules: 85, testable 77, covered 77 (were 62/62 before the 15 new rules).
- Unit tests: 655 (were 648), Bun and Node; Deno: 72 pass (655 steps). Typecheck clean.
- `@ecson/schema` vectors: 85/85 on Bun and Node (were 74); ESType section 4 rules: 8/8 (were 5).

## Session tooling

- The vectors have four file styles (one line per case; header in lines and compact cases; indented header and compact cases, in `conformance/estype/`; indented JSON). The session used temporary scripts that load the file, change the cases and rewrite in the same style; rewriting without changes was checked byte by byte on all files before use.

## `docs/spec-issues.md`

- Resolved by the spec: 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 19, 20, 22, 23, 26.
- Partially: 21 (the JSON number `-0` on input remains), 24 (the key passed to `toJSON`, the `toJSON` of functions and whether the `toJSON` of the result is called again remain), 25 (the priority of `$error` over `$class` and the `toJSON` of the result remain).
- Open: 11 (record only, no decision to make) and 18 (`$rel`; section 4.2 did not change).
- New: 28 (`TAG_GRAMMAR` on read), 29 (plain JSON form of an unregistered `$class`), 30 (`props` with member keys and empty `props`).
- 28 to 30 resolved by the spec soon after (main `dd98a99`): `TAG_MALFORMED_READ`, section 5.3 table with the unregistered `$class` raw and `ERROR_PROPS_KEYS`, all equal to the implementation's interpretation. The branch was rebased onto that commit; the failure of `props` with a member key now cites `ERROR_PROPS_KEYS`.

## Open items

- Author's decision on the open parts of 21, 24 and 25.
- Integrate into `main` after review.
