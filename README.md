# ECSON: ECMAScript Object Notation

Specification and reference implementation of **ECSON**, part of the **LingoData** family of open specifications for data interoperability.

- `spec/`: the specification (Markdown + YAML, one file per section), Apache 2.0 license (`spec/LICENSE`). It is the source of truth.
- `packages/`: reference implementation in TypeScript (`@ecson/*`), Apache 2.0 license.
- `conformance/`: conformance vectors in JSON, language independent, each one tied to a rule code of the spec.

Implementation design: `docs/superpowers/specs/`.

The packages are published on npm (ESM, Node >= 24): `npm install @ecson/core` (or `bun add @ecson/core`).

## Packages

| Package | Contents | Conformance |
|---|---|---|
| [`@ecson/core`](packages/core/) | Core: typed values, escaping, the 17 types of section 3, type definitions, limits, plain JSON form, application classes (`$class`), values outside the model, tags, unknown tags, canonical mode (RFC 8785), JSON5; plus the References (`$rel`, section 4.2) and Error (`$error`, section 4.3) sets, active by default | **Core + References + Error** |
| [`@ecson/bson`](packages/bson/) | BSON set (section 4.1), identical to MongoDB Extended JSON v2 canonical | **Core + BSON + References + Error** (with the core) |

```ts
import { parse, stringify, Rel } from '@ecson/core';           // $rel and $error with no setup
import { createCodec } from '@ecson/core';
import { bson } from '@ecson/bson';                             // BSON: registered in the codec

const codec = createCodec({ types: [bson] });
const raw = createCodec({ typeSets: { references: false, error: false } }); // $rel and $error kept as unknown tags
```

Conformance declaration (`CONFORMANCE_DECLARE`): `@ecson/core` reaches the **Core + References + Error** level of ECSON 0.2.0 (Structural, which gathers sections 1, 2, 5, 6 and 7, plus all the types of section 3, plus sections 4.2 and 4.3). On runtimes without native `Temporal` (Node 24, Bun), Temporal values stay opaque (`OpaqueTemporal`, `TYPE_TEMPORAL_OPAQUE`): strings validated by the format of each type. The specification keeps the extension sets optional (`TYPESET_OPTIONAL`); turning References and Error on by default is a choice of this implementation, and `createCodec({ typeSets: { references: false, error: false } })` declares **Core**. With `@ecson/bson`, the codec declares `Core + BSON + References + Error`. The same declaration is in the `conformance` export of each codec.

Up to 0.1.x, the References and Error sets were the packages `@ecson/references` and `@ecson/error`, and reading with an ESType schema was `@ecson/schema`. Since 0.2.0 the first two are in `@ecson/core` and the third is `@estype/core/read` in the [ESType](https://github.com/lingodata/estype) repository; the former packages are deprecated on npm.

## Development

Requires Bun (tested on 1.2.19), Node 24 and, optionally, Deno 2.

```sh
bun install
bun run verify          # build, typecheck, tests and conformance
bun run test            # unit tests on Bun and Node
bun run test:deno       # the same tests on Deno
bun run typecheck
bun run build           # dist/ of each package (JS, .d.ts)
bun run conformance     # conformance vectors (Bun); conformance:node and conformance:deno on Node and Deno
```

Vector format and value description language: [`conformance/README.md`](conformance/README.md). Coverage report: [`conformance/coverage.md`](conformance/coverage.md). Decisions: [`docs/decisions.md`](docs/decisions.md). Spec issues: [`docs/spec-issues.md`](docs/spec-issues.md).

### Development across repositories

ECSON depends on no other LingoData repository: `bun install` is enough. The other repositories (ESType, UnQuery) depend on ECSON; to test a change of ECSON there before it is on npm, run `bun run link-local` (`scripts/link-local.sh`) in that repository: it installs the dependencies from the registry and links `@ecson/*` from a neighboring copy (`../ecson`, or the `ECSON_DIR` variable). `package.json` and `bun.lock` do not change, and a later `bun install` undoes the links.

To develop in the repository, the packages have the custom condition `@ecson/source`, which points to `src/` and only works inside this monorepo (`src/` does not go into the npm package).

### Versions and publishing

`bun scripts/release.ts set-version <version>` changes the version of all packages. Publishing is done by the GitHub Actions workflow `.github/workflows/release.yml` (see `docs/changelog/`).
