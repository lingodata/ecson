# Conformance vectors (common format)

Language-independent test vectors for the LingoData specifications. This document defines the **common format** shared by ECSON and UnQuery (ECSON owns it; UnQuery adopts it). Version of the format: `1`.

Every vector cites the rule code it tests. A runner in any language reads the vectors, runs each case against its implementation and reports pass, fail or skip per case, plus a coverage report: the rules of the specification (read from `spec/sections/*.md`) without vectors.

## 1. Files

- Vectors live in `conformance/vectors/**/*.json`, grouped by area (for example `escape.json`, `types/date.json`, `bson.json`).
- Each file is a JSON object:

```json
{
  "format": 1,
  "spec": "ecson",
  "specVersion": "0.3.0",
  "title": "Escape convention (section 2)",
  "typeSets": [],
  "cases": [ ... ]
}
```

- `format`: version of this format (`1`).
- `spec`: specification id (`ecson`, `unquery`).
- `specVersion`: version of the specification the vectors follow.
- `title`: free text.
- `typeSets` (optional): extension sets every case of the file needs (ECSON: `bson`, `references`, `error`). A runner without them skips the file and reports it. The codec of the file has exactly these sets: a file without `typeSets` runs with the core type set only, so `$rel` and `$error` are unknown tags there. The reference implementation has References and Error on by default (`@ecson/core`); its runner turns off the ones the file does not declare (`createCodec({ typeSets: { references: false, error: false } })`).
- `cases`: array of cases (section 2).

## 2. Cases

```json
{
  "name": "bigint with leading zero is malformed",
  "rule": "TYPE_BIGINT",
  "op": "deserialize",
  "input": "{\"$bigint\":\"01\"}",
  "error": { "rule": "TYPEDEF_VALIDATE", "category": "malformed" }
}
```

| Member | Required | Meaning |
|---|---|---|
| `name` | yes | Unique in the file, free text. |
| `rule` | yes | Rule code tested, or an array of codes. The first one is the main rule; the coverage report counts all of them. |
| `op` | yes | Operation to run (section 3). Each specification defines its own operations. |
| `input` | yes | Input of the operation. Its encoding depends on `op`. |
| `expect` | one of | Expected output. Its encoding depends on `op`. |
| `error` | one of | Expected failure: `{ "rule": <code>, "category"?: <category> }`. |
| `options` | no | Options of the operation (section 3). |
| `requires` | no | Capabilities the case needs (section 5). Runners without them skip the case with a warning. |
| `note` | no | Free text. |

Exactly one of `expect` and `error` is present (`roundtrip` may omit both, section 3).

### Errors

`error.rule` is the code the implementation exposes on the failure: the code of the violated rule (for example `TYPEDEF_VALIDATE`, `CIRCULAR_FAIL`, `DEPTH_LIMIT`, `UNKNOWN_PRESERVE` when an unknown tag holds a value JSON output cannot carry unchanged) or, for failures the specification does not name, an implementation code shared by all implementations (`JSON_SYNTAX`). `error.category` is one of `syntax`, `malformed`, `unsupported`, `circular`, `limit`, `unknown-tag`, `registry`. Messages are free and never compared.

When the case tests a type rule whose violation surfaces as `TYPEDEF_VALIDATE` (for example `TYPE_BIGINT`), `rule` of the case names the type rule and `error.rule` is `TYPEDEF_VALIDATE`.

## 3. ECSON operations

Texts (ECSON, JSON, JSON5) are JSON strings inside the vector. Host values use the host value description language (section 4).

| `op` | `input` | `expect` |
|---|---|---|
| `serialize` | host value | ECSON text |
| `deserialize` | ECSON text | host value |
| `roundtrip` | ECSON text | ECSON text; when omitted, the input itself. Deserialize, then serialize. |
| `plain` | host value | plain JSON text (section 5.3 of the spec) |
| `plainFromEcson` | ECSON text | plain JSON text: deserialize, then plain JSON form |
| `readPlain` | plain JSON text | host value, read as plain JSON (`PLAIN_FORM_READ`) |
| `defineType` | `{ "tag": "<tag>" }` | `true` when an application may define the tag; otherwise `error` |
| `defineClass` | `{ "ctor": "<identifier>" }` | `true` when an application may register a class under the identifier (`CLASS_IDENTIFIER`); otherwise `error` |
| `serializeReport` | host value | `{ "text": <ECSON text>, "report": [{ "path": [...], "reason": "<reason>" }, ...] }`: serialize, collecting the out-of-model report (`OUT_OF_MODEL_REPORT`) |

`options` (all optional):

- `json5` (boolean): read the input text as JSON5 (`deserialize`, `roundtrip`, `plainFromEcson`, `readPlain`).
- `canonical` (boolean): canonical output, RFC 8785 (`serialize`, `roundtrip`).
- `maxDepth` (integer): nesting limit of arrays and objects in the ECSON tree (`DEPTH_LIMIT`). A top-level `[]` or `{}` has depth 1.
- `maxBigIntDigits` (integer): limit of digits of a `$bigint`, without the sign, both ways (`BIGINT_LIMIT`).
- `maxSymbolKeyLength` (integer): limit of the length of the registry key of a registered symbol read, in UTF-16 code units (`SYMBOL_REGISTRY_LIMIT`).
- `maxRegisteredSymbols` (integer): limit of distinct registry keys of registered symbols in one deserialization, `0` included (`SYMBOL_REGISTRY_LIMIT`).

A case without one of these limit options runs with the implementation's default, which the specification leaves open: vectors never test a default, and none goes past the defaults of the reference implementation.
- `allowTags` (array of tags): `TAG_ALLOWLIST`.
- `unknownTags` (`"preserve"` or `"error"`): `UNKNOWN_ERROR_MODE`.
- `temporal` (`"opaque"`): keep Temporal values opaque (`TYPE_TEMPORAL_OPAQUE`).
- `errorStack` (boolean): use the error type set that serializes `stack` (`ERROR_STACK_OPT_IN`; in `@ecson/core`, `typeSets: { error: { stack: true } }`); files with `"typeSets": ["error"]`.
- `classes` (array of identifiers): register the test class of each identifier (description `class`, section 4) for the `$class` form (`CLASS_FORM`).
- `errorClasses` (array of identifiers): register the test class of each identifier that extends `Error` (description `errorClass`, `CLASS_OVER_ERROR`), next to those of `classes`.
- `mapClasses`, `arrayClasses` and `dateClasses` (arrays of identifiers): register the test class of each identifier that extends `Map`, `Array` or `Date` (descriptions `mapClass`, `arrayClass` and `dateClass`, `CLASS_OVER_ERROR`), next to those of `classes`.

### Out-of-model report

`serializeReport` compares the report in order. Each entry has the `path` of the host value (object keys and array indexes; inside a typed value, the index used by its serialized form, so the key and the value of a `$map` entry both have the entry index) and one of these reasons:

- `function`: a function, omitted from an object or written as `null` (`FUNCTION_NOT_SERIALIZED`);
- `toJSON`: an object written as the result of its `toJSON` method, without the class;
- `boxed`: a boxed primitive, written as the primitive;
- `object`: an object written as a plain object with its own enumerable string-keyed properties;
- `symbol-key`: a plain object whose symbol keys were left out.

### Comparing texts

ECSON and JSON texts are compared as **token sequences**, not as strings:

- insignificant whitespace is ignored;
- strings are compared by their decoded value (so `"A"` equals `"A"`);
- numbers are compared by value: two integers written without fraction or exponent are compared exactly (any size); otherwise as IEEE 754 doubles;
- object members are compared **in order** (key order is significant, `KEY_ORDER_PRESERVE`).

For canonical output (`options.canonical`), texts are compared byte for byte.

Every ECSON text produced by `serialize` and `roundtrip` must also be valid RFC 8259 JSON (`OUTPUT_JSON`); runners check that on every case.

### Comparing host values

Host values are compared structurally: `NaN` equals `NaN`; `-0` differs from `0`; dates by time value (invalid dates are equal to each other); unique symbols by description, and they must not be registered; registered symbols by key; bytes by kind and bytes; sets and maps in order; arrays in order; plain objects by members, regardless of order (some hosts reorder keys); unknown tags by tag and raw JSON value (members in any order).

## 4. Host value description language

A JSON notation for host values, independent of ECSON, so that the implementation under test is not the oracle. A description is a JSON value:

- `null`, booleans, strings and finite numbers other than `-0` describe themselves.
- A JSON array describes an array of the described values.
- A JSON object is always a description with a `type` member:

| Description | Host value |
|---|---|
| `{ "type": "object", "entries": [["k", <d>], ...] }` | plain object with members in that order (keys may start with `$`, may be `__proto__`) |
| `{ "type": "object", "value": { "k": <d>, ... } }` | shorthand: plain object with the members of `value`, in document order |
| `{ "type": "array", "values": [<d>, ...] }` | array (long form, used with `id`) |
| `{ "type": "undefined" }` | `undefined` |
| `{ "type": "number", "value": "NaN" }` | `NaN`; also `"Infinity"`, `"-Infinity"`, `"-0"` |
| `{ "type": "bigint", "value": "-42" }` | big integer |
| `{ "type": "date", "value": "2024-01-15T00:00:00.000Z" }` | date; `value` is the ECMAScript `toISOString` form (expanded years such as `+275760-09-13T00:00:00.000Z` allowed), or `null` for an invalid date |
| `{ "type": "regexp", "source": "^a", "flags": "gi" }` | regular expression |
| `{ "type": "symbol", "description": "id" }` | new unique symbol; `"description": null` for a symbol without description |
| `{ "type": "symbol", "registry": "app.key" }` | registered symbol (`Symbol.for`) |
| `{ "type": "symbol", "wellKnown": "iterator" }` | well-known symbol (`Symbol.iterator`) |
| `{ "type": "set", "values": [<d>, ...] }` | set, in order |
| `{ "type": "map", "entries": [[<d>, <d>], ...] }` | map, in order |
| `{ "type": "bytes", "kind": "Float32Array", "base64": "AACAPw==" }` | binary data of that kind (`TYPE_BYTES_TYPES`) whose bytes, in little-endian order, are `base64` |
| `{ "type": "temporal", "kind": "PlainDate", "value": "2024-01-15" }` | Temporal value of that kind, from its string; native or opaque |
| `{ "type": "unknown", "tag": "$oid", "value": <JSON> }` | unknown typed value, with its raw serialized value (a JSON value, not a description) |
| `{ "type": "ref", "ref": "a" }` | the value described elsewhere with `"id": "a"` (shared or circular reference) |
| `{ "type": "host", "name": "function" }` | a host value outside the ECSON model (section 4.1) |
| `{ "type": "class", "ctor": "acme.Money", "value": <d> }` | an instance of the test class of the identifier `ctor`: `toJSON()` returns the described value and the static `fromJSON(v)` returns a new instance holding `v`. Its runtime class name differs from the identifier (the TypeScript runner uses `o`). Registered only when `options.classes` lists the identifier; compared by class and value |
| `{ "type": "toJSON", "value": <d> }` | an instance of an unregistered class, without a tag, whose `toJSON()` returns the described value |
| `{ "type": "errorClass", "ctor": "acme.Problem", "value": <d> }` | an instance of the test class of the identifier `ctor` that extends `Error` (message `x`): `toJSON()` returns the described value and the static `fromJSON(v)` returns a new instance holding `v`. Registered only when `options.errorClasses` lists the identifier (`CLASS_OVER_ERROR`); compared by class and value |
| `{ "type": "mapClass", "ctor": "acme.Registry", "entries": [[<d>, <d>], ...], "value": <d> }` | an instance of the test class of the identifier `ctor` that extends `Map`, holding the described entries (optional): `toJSON()` returns the described value and the static `fromJSON(v)` returns a new instance holding `v`, without entries. Registered only when `options.mapClasses` lists the identifier (`CLASS_OVER_ERROR`); compared by class and value |
| `{ "type": "arrayClass", "ctor": "acme.Vec", "items": [<d>, ...], "value": <d> }` | an instance of the test class of the identifier `ctor` that extends `Array`, whose elements are the described items (optional): `toJSON()` returns the described value and the static `fromJSON(v)` returns a new instance holding `v`, without items. Methods that create arrays from it create plain arrays (`Symbol.species`). Registered only when `options.arrayClasses` lists the identifier (`CLASS_OVER_ERROR`); compared by class and value |
| `{ "type": "dateClass", "ctor": "acme.Day", "epoch": <ms>, "value": <d> }` | an instance of the test class of the identifier `ctor` that extends `Date`, at the time `epoch` (optional, default `0`): `toJSON()` returns the described value and the static `fromJSON(v)` returns a new instance holding `v`, at epoch `0`. Registered only when `options.dateClasses` lists the identifier (`CLASS_OVER_ERROR`); compared by class and value |
| `"toJSON": "this"` | optional member of `class`, `errorClass`, `mapClass`, `arrayClass` and `dateClass`: `toJSON()` returns the instance itself instead of the described value (`TOJSON_RESULT`). With `"id"`, the entries of `mapClass` and the items of `arrayClass` can refer to the instance (`CIRCULAR_FAIL`) |
| `{ "type": "toJSONKey" }` | only as the `value` of `class`, `errorClass`, `mapClass`, `arrayClass`, `dateClass` and `toJSON`: `toJSON(key)` returns the key it gets, a string (`TOJSON_CALL`). Serialize only |
| `{ "type": "subclass", "ctor": "acme.Money", "value": <d> }` | an instance of a subclass of the test class of `ctor` (same `toJSON`, inherited), never registered itself (`CLASS_EXACT`). Serialize only |
| `{ "type": "instance", "value": <object d> }` | an instance of a class that is not a known type and has no `toJSON`, whose own enumerable properties are the members of the described object, in order. Serialize only |

`object`, `array`, `set` and `map` descriptions may carry an `id` (string), so that `ref` can point to them, for example a circular object:

```json
{ "type": "object", "id": "a", "entries": [["self", { "type": "ref", "ref": "a" }]] }
```

Extension sets add their own descriptions (ECSON BSON: `bson.objectId`, `bson.binary`, `bson.decimal128`, `bson.timestamp`, `bson.minKey`, `bson.maxKey`; References: `rel`; Error: `error`), documented in the vector files that use them.

- `{ "type": "error", "name": "TypeError", "message": "x", "cause"?: <d>, "errors"?: [<d>, ...], "stack"?: "...", "props"?: { "<key>": <d>, ... } }`: the native error of that name (`Error`, `EvalError`, `RangeError`, `ReferenceError`, `SyntaxError`, `TypeError`, `URIError`, `AggregateError`), or an `Error` whose own `name` is `name`; `stack`, when present, replaces the stack of the error; each member of `props` is an own enumerable property. Compared by exact prototype, `name`, `message`, presence and value of `cause`, `errors`, `stack` when described, and own enumerable properties, which must be exactly the members of `props`.

### 4.1 Values outside the model

`{ "type": "host", "name": <name> }`, where `name` is one of: `function`, `function-with-tojson` (a function with a `toJSON` property), `class-constructor`, `class-instance` (instance of a class that is not a known type, with one own property `x` equal to `1`), `error` (`new Error("x")`), `weakmap`, `weakset`, `dataview`, `boxed-string` (`new String("x")`), `boxed-number` (`new Number(2)`), `boxed-boolean` (`new Boolean(false)`), `symbol-key-object` (plain object with a symbol key), `promise`, `array-with-tojson` (the array `[1]` with an own `toJSON` function property). Runners for languages without an equivalent skip the case.

Serialization does not fail for these values: it follows `SERIALIZE_ORDER` and `OUT_OF_MODEL_JSON` (spec section 5.5), as `JSON.stringify` does. Vectors: `conformance/vectors/core/out-of-model.json`.

## 5. Capabilities (`requires`)

- `temporal-native`: the host has native Temporal values (cases that build or compare Temporal host values in native form).
- `float16array`: the host has `Float16Array`.
- `buffer`: the host has Node.js `Buffer`.
- `exact-json-numbers`: the host JSON parser keeps numbers outside the IEEE 754 double range exactly (JavaScript `JSON.parse` does not).

Cases with text input and text output never require `temporal-native`: they run in opaque mode too.

## 6. Rules without vectors

The coverage report lists every rule of the specification with its vector count. Rules listed below are reported as **not testable** (never as failures):

| Rule | Why |
|---|---|
| `CONFORMANCE_DECLARE` | A statement in documentation and in an export (`conformance`), not behavior; checked by unit tests. |
| `MEDIA_TYPE` | Labeling of content in protocols such as HTTP; outside the serializer. |
| `SPEC_SEMVER` | Versioning of the specification document itself, not behavior of implementations. |
| `TAG_NAMESPACE` | Naming advice (SHOULD) for applications; the testable part is `TAG_UNNAMESPACED_RESERVED`. |
| `TYPESET_OPTIONAL` | Packaging choice (MAY); whole-set support is checked by the vectors of each set. |
| `TYPE_REGEXP_OPAQUE` | MAY for hosts without ECMAScript regular expressions; not applicable to JavaScript. |
| `TYPE_BYTES_FALLBACK` | MAY for hosts without some binary kind; the JavaScript runtimes tested have every kind. |
| `REF_COLLECTION_SAME_SOURCE` | Depends on the data source of the value, outside the serializer. |

`OUTPUT_JSON` is tested implicitly: every `serialize` and `roundtrip` case checks that the output is valid JSON, and some cases also cite it.

## 7. Running (TypeScript)

```sh
bun run conformance          # Bun
bun run conformance:node     # Node 24
bun run conformance:deno     # Deno (native Temporal)
```

The runner prints failures, skips with reasons and the coverage report; it exits with a non-zero code when a case fails.
