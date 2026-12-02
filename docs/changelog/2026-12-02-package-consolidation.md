# Package consolidation (0.2.0)

Session 2026-12-02, request from the coordinator ("Lingo Data specs backlog"), on behalf of the author. Branch `chore/consolidate-packages`, worktree `~/repos/lingodata/.worktrees/consolidate-ecson`, from `origin/main`. Nothing was published: the release workflow is dispatched by the author, ECSON 0.2.0 first, then ESType 0.2.0.

## Decisions

1. `@ecson/references` and `@ecson/error` become part of `@ecson/core`. A first version of this session exported them as subpaths (`@ecson/core/references`, `@ecson/core/error`), still registered through `types`; the author then changed the decision: they go into the main entry of `@ecson/core`, and every codec has them on by default.
2. `createCodec({ typeSets: { references?: boolean, error?: boolean | ErrorSetOptions } })` turns them off (for example a proxy that must keep `$rel` and `$error` raw) or configures them (`error: { stack: true }`). Implementation choice; the spec keeps the sets optional (`TYPESET_OPTIONAL`). Details and discarded alternatives in `docs/decisions.md`, "Package consolidation".
3. `@ecson/bson` stays a separate package, registered through `types`.
4. `@ecson/schema` moves to ESType as `@estype/core/read`, with its 21 tests and the 91 vectors of `conformance/estype/`. ECSON no longer depends on ESType.
5. Version 0.2.0 for `@ecson/core` and `@ecson/bson`.

## What changed

- `packages/core/src/references/` and `packages/core/src/error/`: the sources of the former packages. They import the internal modules (`typedef.ts`, `official.ts`, `json.ts`, `errors.ts`), not the entry, because `codec.ts` now imports them (no circular import).
- `codec.ts`: option `typeSets` (type `TypeSetOptions`); the default sets are added after `types`, so a set of the same kind in `types` wins (`types: [createErrorSet({ stack: true })]` keeps working). The conformance level lists the sets in the order of section 4 (`Core + BSON + References + Error`), no longer in the order of `types`.
- `index.ts`: exports `Rel`, `references`, `parseLinkHeader`, `isUri`, `isUriReference`, `isAbsoluteUri`, `Link`, `RelKind`, `error`, `createErrorSet`, `ErrorSetOptions`, `TypeSetOptions`. The top-level functions and `conformance` use the default codec, now `Core + References + Error`.
- Tests: the 49 Error tests and the 93 References tests moved to `packages/core/test/` and import from `@ecson/core`. Tests that relied on a default codec without the sets now turn them off (`OUT_OF_MODEL_JSON` for an `Error`, unknown `$rel` and `$error`, Core level). New tests: the top-level functions read and write `$rel` and `$error`; a set from `createErrorSet` in `types` replaces the default one. `@ecson/bson` tests: level `Core + BSON + References + Error`, and `Core + BSON` with both off.
- Conformance runner: the vector files did not change. `typeSets` of a file is the exact list of official sets of its codec: BSON goes through `types`, References and Error come from the defaults and are turned off when the file does not declare them (core files, including the unknown tag and out-of-model cases). `errorStack` became `typeSets: { error: { stack: true } }`. `scripts/conformance-schema.ts` and `conformance/estype/` left with `@ecson/schema`.
- `package.json`: `build` with core and bson only, no `conformance:schema` scripts, `release.verify` without it. `release.yml` needs no change: `scripts/release.ts` reads the packages from `packages/*`.
- `scripts/release.ts` (the same change in ESType): `publish` writes the `workspace:` dependencies at the version of this checkout, and `checkTarball` fails when an internal dependency differs. Reason: `bun pm pack` takes the version recorded in `bun.lock`, and `bun install` does not refresh it when only the version changes (the lock still said 0.1.1 after `set-version 0.2.0`), so `@ecson/bson` 0.2.0 would have gone out depending on `@ecson/core` `^0.1.1`. `bun.lock` now records the workspaces at 0.2.0 (edited by hand: regenerating it from scratch would also move `@types/node`; `bun install --frozen-lockfile` accepts it).
- Docs: root README (packages, conformance, examples, former packages), `packages/core/README.md` (default type sets, References and Error sections, from the former READMEs), `packages/bson/README.md` (level), `conformance/README.md` (`typeSets` of a file and the runner), `docs/decisions.md`.

## Results

| | Before (`origin/main`, 0.1.1) | After |
|---|---|---|
| Unit tests, Bun / Node / Deno | 677 / 677 / 677 (15 files) | 659 / 659 / 659 (14 files): 677, minus the 21 `@ecson/schema` tests (now in ESType), plus 3 |
| Conformance, Bun | 2912 pass, 5 skip, 93/93 testable rules | 2912 pass, 5 skip, 93/93 |
| Conformance, Deno | 2916 pass, 1 skip | 2916 pass, 1 skip |
| Conformance, Node (local v23.6.1) | | 2904 pass, 13 skip (capabilities: `float16array`, `temporal-native`, `exact-json-numbers`) |
| `@ecson/schema` vectors | 91 pass, 8/8 rules | moved to ESType (91 pass there) |
| Line coverage (`bun test --coverage`) | 99.22 % (functions 99.04 %) | 99.19 % (functions 99.00 %): the same per file; the total drops only because `packages/schema/src/index.ts` (100 %) left. `codec.ts` functions 94.44 % to 94.55 % |

- `bun run verify` passes. `bun scripts/release.ts publish --dry-run --packages core,bson` (npm 11.6.2 through the Volta binaries, see the 2026-11-30 learnings) packs and checks both tarballs: `exports` only with `types` and `default` under `./dist/`, no `@ecson/source`, every target in the tarball; `@ecson/bson` depends on `@ecson/core` `^0.2.0`.
- The two tarballs installed with npm in an empty project: `import { createCodec, Rel, error } from '@ecson/core'` and `@ecson/bson` round trip `$error`, `$rel` and `$oid` on Node, Bun and Deno.
- The README claims (levels, `typeSets`, examples of `$rel`, `$error`, stack traces, `TAG_RESERVED` with a set off) checked by a script.

## Learnings

- `bun pm pack` replaces `workspace:^` with the version of the workspace in `bun.lock`, and `bun install` keeps that version when only `package.json` changes. A release that relies on it ships stale internal ranges; the packed manifest is now written by `scripts/release.ts` and checked.

## Impact on the other repositories

ESType (same session) moves to `@ecson/core` `^0.2.0` and takes `@ecson/schema`. UnQuery and CRUD were not changed; what they need is in the final report of the session (imports of `@ecson/references`, and code that relies on a default codec without `$rel` or `$error`).

## Next steps

- Author: dispatch `release.yml` for ECSON 0.2.0 (`@ecson/core`, `@ecson/bson`), then ESType; run `~/repos/lingodata/.worktrees/npm-deprecate.sh` (2FA) for the four former packages.
- After publication: `bun install` in the other repositories to refresh `bun.lock`.
