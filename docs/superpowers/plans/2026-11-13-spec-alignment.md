# Plan: align the implementation with the spec changes of 2026-11-13

Spec at `main` 5b10548. Branch `feat/spec-2026-11-13`, worktree `~/repos/lingodata/.worktrees/ecson-spec-2026-11-13`. TDD: test or vector first, then code.

## Tasks

1. **Tag registry.** `$class` (section 5.4, Structural) and `$error` (official set `Error`) go into `RESERVED_TAGS`; `OFFICIAL_TAGS.Error = ['$error']`.
2. **Out-of-model values (5.5).** `SERIALIZE_ORDER` order in `encode` and `toPlain`:
   1. types (application, official sets, core);
   2. `$class` for registered classes;
   3. `toJSON()` (only for out-of-model objects; the result does not call `toJSON` again);
   4. `JSON.stringify` behavior: an object becomes a plain object with its own enumerable string-keyed properties; boxed primitives are unwrapped; functions omitted in objects and `null` in arrays (and at the root); `Symbol` keys ignored.
   - Codec option `onOutOfModel(entry)` (`OUT_OF_MODEL_REPORT`): path, reason and value, without failing.
   - `VALUE_OUT_OF_MODEL` ceases to exist in serialization (it remains in `decode` of trees that are not JSON).
3. **Application classes (5.4).** Codec option `classes: { 'acme.Money': Money }`. Identifier with a namespace and `.` (`CLASS_IDENTIFIER`), class with `toJSON` and static `fromJSON` (`CLASS_FORM`). Reading: `fromJSON` only for registered identifiers; the rest is an unknown tag (`CLASS_REGISTERED_ONLY`). Types with a tag keep priority.
4. **ISO Temporal.** `$plainyearmonth` and `$plainmonthday` only in the ISO calendar: reading fails with a calendar annotation; writing fails for a native value in another calendar.
5. **`$rel` with a fragment.** String form (and URIs in arrays) by the `URI` production of RFC 3986 section 3.
6. **`@ecson/error`.** Official set `$error` (`ERROR_FORM`, `ERROR_NATIVE`, `ERROR_STACK_OPT_IN`), same pattern as `@ecson/bson`; `stack` only with `createErrorSet({ stack: true })`.
7. **Conformance.** Section 6 in Structural (declaration note), new vectors (`model.json`, `classes.json`, `error.json`, temporal, references), runner with the descriptions `class`, `toJSON`, `error` and the operation `serializeReport`, coverage report.
8. **Documentation.** READMEs (both forms of application types with examples), `decisions.md`, `spec-issues.md` (1, 2, 16, 17 resolved; new gaps), changelog.
