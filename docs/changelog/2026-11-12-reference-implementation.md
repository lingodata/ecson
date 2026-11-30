# 2026-11-12: ECSON reference implementation

Session of the builder agent, from the design `docs/superpowers/specs/2026-11-12-implementation-design.md` and the plan `docs/superpowers/plans/2026-11-12-ecson-reference-impl.md`. Branch `feat/reference-impl` (worktree `~/repos/lingodata/.worktrees/ecson-impl`), no push.

## Main events

1. Read the design and the spec (sections 0 to 10); environment check: Node 24.19 and Bun 1.2.19 without native `Temporal`, Deno 2.7 with `Temporal`.
2. Monorepo with workspaces, TypeScript 7 only for build and checking, a single test harness for Bun, Node and Deno.
3. Leaf modules built by subagents in parallel, with TDD: iterative JSON5 parser (official json5-tests corpus), strict RFC 3339, Temporal syntax, Base64 and JCS (RFC 8785).
4. Core codec, section 3 types, plain JSON form, application types, tag ownership, unknown tags.
5. **Milestone** at `b10ef6b`: stable `@ecson/core`, with build, documented API and `conformance/README.md` (common vector format). Frozen and built copy at `~/repos/lingodata/.worktrees/ecson-core-b10ef6b`, passed on by the coordinator to UnQuery.
6. Conformance runner with host value description, token-based comparison and a coverage report read from the spec.
7. `@ecson/bson` and `@ecson/references` (subagents), with their own vectors.
8. Core vectors (subagents): 2395 cases in total at the end of the session, covering the 51 testable rules (59 rules in the spec after the rebase onto `a8b236e`, with `SPEC_SEMVER` among the 8 not testable).
9. Running the vectors on Deno (native `Temporal`) revealed 6 vectors with non-ISO calendar strings that the real `toString()` does not produce; fixed and recorded (`spec-issues.md` item 16).
10. Independent code review (subagent) with 3 confirmed bugs and 6 observations, all fixed in `6ba5538` and `d08e416`:
    - the Temporal validator accepted strings that `toString()` does not produce (`12:30:00.500`, `P0D`, `[u-ca=iso8601]`, offsets with seconds), and native and opaque readers diverged; now only canonical forms, checked against Deno's `Temporal` by a property test;
    - JSON5 `NaN`/`Infinity` inside unknown tags silently became `null`; now they fail with `UNKNOWN_PRESERVE`;
    - the runner turned a broken set package into skipped cases; now it is a failure, and coverage only counts executed cases;
    - minor: `decode` accepted nodes that are not JSON, `maxDepth: Infinity` overflowed the stack, `Date` subclasses changed the form, `$rel` had its own depth limit, loose runner comparisons (`-0` equal to `0`).

## Decisions

They are in `docs/decisions.md`. The main ones:

- No runtime dependencies; own JSON5, RFC 3339, Base64 and JCS.
- API: `createCodec(options)` plus top-level functions (`stringify`, `parse`, `encode`, `decode`, `toPlain`, `stringifyPlain`, `parsePlain`); three layers (text, JSON tree, host value).
- Official sets register tags without `.` through `@ecson/core/internal`, marked with `Symbol.for` to work with duplicated copies of the package.
- Temporal: native when it exists, otherwise validated `OpaqueTemporal`; no polyfill.
- Errors with rule code, category, form rule and path.

## Learnings

- `bun:test` imported dynamically only registers the tests of the first file; `Bun.jest(path)` fixes it.
- Node 24 does not accept TypeScript parameter properties without a build (`erasableSyntaxOnly` avoids them).
- Inside `bun run`, Volta's PATH may point to another Node (23.6.1 on this machine); running `node` directly uses 24.19.
- The `toString()` format of Temporal with a non-ISO calendar depends on the calendar: only a runtime with native `Temporal` checks these vectors.
- `JSON.parse` loses integers beyond 2^53 even inside unknown tags; recorded as a host limitation (capability `exact-json-numbers` in the vectors).

## Changes in `@ecson/core` since the milestone (`b10ef6b`)

No signature changed. Behavior changes, all stricter:

- Temporal strings outside the canonical form of `toString()` are now malformed (`TYPEDEF_VALIDATE`);
- `decode` fails with `VALUE_OUT_OF_MODEL` for nodes that are not JSON (before, a `Date` became `{}`);
- `createCodec({ maxDepth })` requires a finite integer (before it accepted `Infinity`);
- `new UnknownTag(tag, value)` requires a JSON value; unknown tags with `NaN`/`Infinity` (only possible via JSON5) fail with the new code `UNKNOWN_PRESERVE`;
- `UnknownTag` with a known tag is validated before being written;
- `conformance.level` uses the set label (`Core + BSON`).

## Gaps and pending items

- 22 items in `docs/spec-issues.md` for the author to decide.
- Big-endian: the code swaps bytes on big-endian hosts, but there is no test on a big-endian host.
- `@ecson/core` only recognizes values with `instanceof` for `UnknownTag`/`OpaqueTemporal`; two copies of the package in the same process do not recognize each other's instances (the official sets work).
- Nothing published on npm (the `@ecson` scope is still to be created).

## Next steps

- Author: decide the items in `spec-issues.md` and, if needed, review the spec.
- Coordinator: integrate the branch and tell UnQuery about the changes since the milestone.
- Publish on npm when the scope exists.
