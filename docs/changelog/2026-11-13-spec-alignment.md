# 2026-11-13: implementation aligned with the spec changes

Builder agent session, requested by the coordinator. Spec at `main` 5b10548 (commits 4460255 and 5b10548 by the author). Branch `feat/spec-2026-11-13`, not integrated, not pushed. Plan: `docs/superpowers/plans/2026-11-13-spec-alignment.md`.

## What changed

- **Section 6 in Structural** (`08-conformance.md`, 8.1): the conformance declaration note and the READMEs no longer say that section 6 is "treated as part of Core".
- **Values outside the model** (section 5.5): serialization no longer fails with `VALUE_OUT_OF_MODEL`. It follows `SERIALIZE_ORDER`: types; `$class`; `toJSON` (only for objects outside the model); and the behavior of `JSON.stringify` (an object becomes a plain object with its own enumerable properties; boxed primitives are unwrapped; functions omitted in objects and `null` elsewhere; `Symbol` keys ignored). Codec option `onOutOfModel` (`OUT_OF_MODEL_REPORT`) with path, reason and value. The plain JSON form follows the same order.
- **Application classes** (section 5.4): codec option `classes: { 'acme.Money': Money }`. `$class` form with `ctor` and `value`; declared identifier with a namespace, never the runtime name; only registered classes are instantiated; an unknown `$class` is an unknown tag. `defineType` remains and has priority.
- **ISO Temporal**: `$plainyearmonth` and `$plainmonthday` refuse a calendar annotation on read and fail on writing a native value in another calendar.
- **`$rel` with fragment**: string form and array URIs by the `URI` production of RFC 3986 section 3.
- **New package `@ecson/error`** (section 4.3): `error` and `createErrorSet({ stack })`, conformance "Core + Error". Done by a subagent, following the pattern of `@ecson/bson`.

## API changes (`@ecson/core`)

- New `createCodec` options: `classes`, `onOutOfModel`. New exported types: `SerializableClass`, `OutOfModelEntry`, `OutOfModelReason`.
- New error codes: `CLASS_FORM`, `CLASS_IDENTIFIER` (registry, category `registry`), `TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY` (write, category `unsupported`).
- **Behavior break:** `stringify`, `encode`, `toPlain` and `stringifyPlain` no longer throw `VALUE_OUT_OF_MODEL` for functions, class instances, `Error`, `WeakMap`, boxed primitives or `Symbol` keys; they write like `JSON.stringify`. Whoever depended on the failure (for example, UnQuery) must use `onOutOfModel` to detect it. `VALUE_OUT_OF_MODEL` only appears in `decode` of trees that are not JSON.
- **Behavior break:** `OpaqueTemporal('PlainYearMonth' | 'PlainMonthDay', ...)` with a calendar annotation throws `TypeError`.
- `codec.tags` includes `$class`. `RESERVED_TAGS` includes `$class` and `$error`.

## Tests, vectors and coverage

- Unit tests: 631 passing on Bun 1.2.19, Node 24 and Deno 2.7 (new: `classes.test.ts`, `out-of-model.test.ts`, `error.test.ts`, plus cases in `codec.test.ts`, `temporal-*.test.ts`, `rel.test.ts`).
- Vectors: 2585 cases (before, 2395). New files `core/classes.json` (53), `core/out-of-model.json` (60) and `error.json` (84); 30 failure cases in `core/model.json` replaced by the new file; 6 non ISO Temporal cases replaced by 21; 3 fragment cases in `references.json` replaced by 11.
- Runner: `class`, `toJSON` and `error` descriptions; new host names; `classes` and `errorStack` options; `defineClass` and `serializeReport` operations.
- Coverage (Node 24): 62 of 62 testable rules covered, 8 not testable; 5 cases skipped on Node and Bun (4 require native Temporal and run on Deno; 1 requires exact JSON numbers).

## Independent review

A subagent reviewed the diff and confirmed 7 problems, all fixed with regression tests: `toPlain` of types without `plain` went through `decode` (called `fromJSON` and failed with `unknownTags: 'error'`); report path with `$class`; a written `UnknownTag('$class')` called `fromJSON` and failed in `error` mode; `toJSON` of the result of `toJSON` called in the `$class` step; a function `cause` written as `null`; a subclass of `Array` accepted in the registry; a critical annotation `[!u-ca=...]` with the wrong rule. Also: an error read without `stack` no longer carries the reader's local stack.

## Decisions and gaps

Recorded in `docs/decisions.md` and `docs/spec-issues.md`. Items 1, 2, 16 and 17 marked as resolved by the spec. New items:

- 23: functions at the root and inside `$set`/`$map` become `null` (a `Set` with two functions generates a form that the reader refuses).
- 24: scope of steps 3 and 4 of `SERIALIZE_ORDER` (plain objects outside `toJSON`, values nested by ECSON, unwrapping primitives, the `toJSON` key).
- 25: plain JSON form of `$class` (today `{ ctor, value }`), `$error` before `$class`, an invalid identifier on read is malformed.
- 26: `$error` form closed; `errors` only for `AggregateError`.

## Lessons learned

- The shell output compressor (rtk) cuts words from `cat` and `grep`; to read files exactly, use the read tool or `/usr/bin/grep`.
- Bun's transpiler renames expression classes (`{ o: class {} }.o.name` becomes the variable name); the minified name test uses `Object.defineProperty(cls, 'name', ...)`.
- The core vectors use one case per line; `temporal.json`, `references.json`, `bson.json` and `error.json` use indented JSON. Rewriting with `json.dump` reformats and produces a huge diff: edit in each file's format.

## Next steps

- Coordinator: review and integrate the branch; warn UnQuery of the `VALUE_OUT_OF_MODEL` behavior break (the `ecson-core-32d7af2` worktree was not touched).
- Author: decide items 23 to 26 of `spec-issues.md`.
