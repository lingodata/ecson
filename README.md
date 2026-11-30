# ECSON: ECMAScript Object Notation

Specification and reference implementation of **ECSON**, part of the **LingoData** family of open specifications for data interoperability.

- `spec/`: the specification (Markdown + YAML, one file per section), Apache 2.0 license (`spec/LICENSE`). It is the source of truth.
- `packages/`: reference implementation in TypeScript (`@ecson/*`), Apache 2.0 license.
- `conformance/`: conformance vectors in JSON, language independent, each one tied to a rule code of the spec.

Implementation design: `docs/superpowers/specs/`.

The packages are published on npm (version 0.1.0, ESM, Node >= 24): `npm install @ecson/core` (or `bun add @ecson/core`).

## Packages

| Package | Contents | Conformance |
|---|---|---|
| [`@ecson/core`](packages/core/) | Core: typed values, escaping, the 17 types of section 3, type definitions, limits, plain JSON form, application classes (`$class`), values outside the model, tags, unknown tags, canonical mode (RFC 8785), JSON5 | **Core** |
| [`@ecson/bson`](packages/bson/) | BSON set (section 4.1), identical to MongoDB Extended JSON v2 canonical | **Core + BSON** (with the core) |
| [`@ecson/references`](packages/references/) | References set (`$rel`, section 4.2) | **Core + References** (with the core) |
| [`@ecson/error`](packages/error/) | Error set (`$error`, section 4.3) | **Core + Error** (with the core) |
| [`@ecson/schema`](packages/schema/) | Reading with a JSON Schema of the [ESType](https://github.com/lingodata/estype) vocabulary: fields with `estype` become native values, in ECSON form or plain JSON, with `@estype/convert` | ESType `CONVERT_ECSON_WITH_SCHEMA` (for the codec's types) |

Conformance declaration (`CONFORMANCE_DECLARE`): `@ecson/core` reaches the **Core** level of ECSON 0.2.0 (Structural, which gathers sections 1, 2, 5, 6 and 7, plus all the types of section 3). On runtimes without native `Temporal` (Node 24, Bun), Temporal values stay opaque (`OpaqueTemporal`, `TYPE_TEMPORAL_OPAQUE`): strings validated by the format of each type. With `@ecson/bson`, `@ecson/references` and `@ecson/error`, the codec declares `Core + BSON + References + Error`. The same declaration is in the `conformance` export of each codec.

## Development

Requires Bun (tested on 1.2.19), Node 24 and, optionally, Deno 2.

```sh
bun install
bun run verify          # build, typecheck, tests and conformance
bun run test            # unit tests on Bun and Node
bun run test:deno       # the same tests on Deno
bun run typecheck
bun run build           # dist/ of each package (JS, .d.ts)
bun run conformance     # conformance vectors (Bun); conformance:node on Node
bun run conformance:schema  # ESType vectors for @ecson/schema; conformance:schema:node on Node
```

Vector format and value description language: [`conformance/README.md`](conformance/README.md). Coverage report: [`conformance/coverage.md`](conformance/coverage.md). `@ecson/schema` vectors (ESType rules, section 4): [`conformance/estype/`](conformance/estype/README.md). `@ecson/schema` depends on `@estype/convert` (npm, `^0.1.0`; see `docs/decisions.md`). Decisions: [`docs/decisions.md`](docs/decisions.md). Spec issues: [`docs/spec-issues.md`](docs/spec-issues.md).

### Development across repositories

Until the packages are on npm, and to test changes across repositories, `bun install` does not resolve the packages of the other LingoData repositories. Use `bun run link-local` (`scripts/link-local.sh`): it installs the dependencies from the registry, links the packages of the other repositories by symbolic links from neighboring copies, and builds them. ECSON needs ESType (for `@ecson/schema`), by default at `../estype`; the path can be changed with the `ESTYPE_DIR` variable (`ECSON_DIR` and `UNQUERY_DIR` apply to the other repositories). `package.json` and `bun.lock` do not change, and a later `bun install` undoes the links.

To develop in the repository, the packages have the custom condition `@ecson/source`, which points to `src/` and only works inside this monorepo (`src/` does not go into the npm package).

### Versions and publishing

`bun scripts/release.ts set-version <version>` changes the version of all packages. Publishing is done by the GitHub Actions workflow `.github/workflows/release.yml` (see `docs/changelog/`).
