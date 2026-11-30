# @ecson/schema

Reading [ECSON](../../spec/README.md) or plain JSON with a JSON Schema that uses the [ESType](https://github.com/lingodata/estype) vocabulary. Every field whose subschema has `estype` becomes the native value of its ES type, whether it arrives in the ECSON form (`{ "$bigint": "42" }`) or in the plain JSON form (`42`): ESType 0.1.0, rule `CONVERT_ECSON_WITH_SCHEMA` (section 4).

The conversion itself is the one of [`@estype/convert`](https://github.com/lingodata/estype/tree/main/packages/convert); this package wires it to the ECSON codec. Standard ECMAScript only.

## Install

```sh
npm install @ecson/core @ecson/schema
```

ESM only, Node >= 24.

## Usage

```ts
import { parse, decode } from '@ecson/schema';

const schema = {
  properties: {
    total: { estype: 'bigint' },
    createdAt: { estype: 'date' },
    tags: { estype: 'set', items: { estype: 'date' } },
  },
};

parse('{ "total": 42, "createdAt": "2026-11-27T10:00:00.000Z" }', { schema });
// { total: 42n, createdAt: Date }

parse('{ "total": { "$bigint": "42" }, "createdAt": { "$date": "2026-11-27T10:00:00.000Z" } }', { schema });
// the same

decode({ tags: ['2026-11-27T10:00:00.000Z', { $date: '2026-11-28T10:00:00.000Z' }] }, { schema });
// { tags: Set { Date, Date } }: a plain set may mix plain and ECSON members
```

`parse(text, options)` reads text; `decode(tree, options)` reads a JSON value already parsed (for example a member of a larger JSON document). `createReader(options)` prepares one schema for many documents (its `$ref` targets are indexed once) and returns `{ parse, decode }`.

The schema may be the original one or the output of `compile` of `@estype/core`: both read alike. `$ref` to the ESType definitions document (`https://lingodata.dev/estype/defs/0.1#/$defs/<type>`) works without registering it.

## Options

- `schema` (required): JSON Schema 2020-12 with `estype`.
- `codec`: an ECSON codec from `createCodec` of `@ecson/core`, with the type sets (`@ecson/bson`, `@ecson/references`, `@ecson/error`), application types, classes and options the document needs. The same codec decodes the document and converts the fields. Default: the core type set.
- `input`: `'ecson'` (default) or `'json'` (see below).
- `json5` (in `parse`): read the text as JSON5 (`JSON5_INPUT`).
- `schemas`, `load`, `validate`: passed to `@estype/convert` (other schema documents for `$ref`, a loader for missing ones, and a validator for conditional applicators; without it, `anyOf`, `oneOf`, `if` and `contains` are decided by an approximate check).

```ts
import { createCodec } from '@ecson/core';
import { bson } from '@ecson/bson';
import { parse } from '@ecson/schema';

const codec = createCodec({ types: [bson] });
parse('{ "id": "507f1f77bcf86cd799439011" }', { schema: { properties: { id: { estype: 'oid' } } }, codec });
// { id: ObjectId }
```

## ECSON input and plain JSON input

With `input: 'ecson'` (default) the text is ECSON. The codec decodes the whole document first: typed values in any position become native values, unknown tags are preserved, and escaped keys are unescaped (`"$$price"` is the key `$price`, so `properties: { "$price": ... }` applies). Then the schema is applied to the host value:

- a field with `estype` T that came in the ECSON form of T is already native and is kept;
- a field in the plain JSON form of T is converted; typed values inside a plain form (members of a plain `set`, entries of a plain `map`, the `cause` of a plain `error`) are native already and are kept inside the converted value;
- nested subschemas apply to the members after conversion, in either form (ESType `CONVERT_NESTED`): `items` of a `set` converts the members of `{ "$set": [...] }` and of a plain array, and `items: { prefixItems: [<key>, <value>] }` of a `map` converts its `[key, value]` pairs;
- anything else in a field with `estype` fails with `CONVERT_FAIL`, including the ECSON form of another type (`{ "$date": ... }` in a `bigint` field).

With `input: 'json'` the text is plain JSON (ECSON section 5.3, `PLAIN_FORM_READ`): only the fields with `estype` are converted, from the plain JSON form or from the ECSON form, and everything else stays JSON, keys with `$` included. Use it for documents written as plain JSON, where `{ "$meta": ... }` is an ordinary member.

In both modes the form of each field with `estype` is decided on its own, so one document may mix them (ESType `CONVERT_FORM_PER_FIELD`): `{ "createdAt": { "$date": "2026-11-27T10:00:00.000Z" }, "paidAt": "2026-11-27T11:00:00.000Z" }` gives two `Date` values.

A plain JSON document without keys that start with `$` reads the same in both modes.

## Errors

- When the reader is created (`createReader`, and so `parse` and `decode` before reading), a schema that ESType rejects fails with `EstypeError`, before any document: `ESTYPE_KEYWORD` (an `estype` that names no ES type), `ESTYPE_CONFLICT` (two different `estype` values apply to the same value), `ESTYPE_EXCLUDED` (`estype: "class"`), `SCHEMA_INVALID` (a subschema that is not an object or a boolean). `path` is the path in the schema (`['properties', 'a']`).
- `EstypeError` (re-exported from `@estype/convert`) with `code`:
  - `CONVERT_FAIL` (category `malformed`): a value cannot be converted to the ES type of its field; `path` is the path of the value (`['orders', 1, 'at']`), and `pointer` the same path as a JSON Pointer (`/orders/1/at`). For a member of a set or map (`CONVERT_NESTED`): in the plain form, the index in the array (`['tags', 0]`) in both modes; in the ECSON form, `['tags', 0]` in ECSON input (the document is decoded first, so the path is the index in the `Set`) and `['tags', '$set', 0]` in JSON input (the raw form is converted).
  - `CONVERT_UNSUPPORTED` (category `unsupported`): the codec does not know the type (for example `oid` without `@ecson/bson`, or an application type without its definition), also when the codec fails on unknown tags (`unknownTags: 'error'`, ECSON `UNKNOWN_ERROR_MODE`).
  - `REF_UNRESOLVED`: a `$ref` that cannot be resolved; pass the document in `schemas` or a `load` function.
- `EcsonError` (from `@ecson/core`): the text or tree is not valid ECSON, for example `JSON_SYNTAX`, or `TYPEDEF_VALIDATE` for a malformed typed value (`{ "$bigint": "x" }`). Like `EstypeError`, it has `path` and `pointer`, the same path as a JSON Pointer (ESType `CONVERT_PATH_POINTER`).
  - In a field with `estype` (ESType `CONVERT_MALFORMED_ECSON`), in both modes: `TYPEDEF_VALIDATE` with the path of the field (`['total']`), not a path inside the typed value; `rule` is the ECSON rule (`TYPE_BIGINT`) and `cause` the error of the ECSON reader. In ECSON input the document is decoded before the schema applies, so the reader fails first; then the conversion runs on the raw tree to find the field, only on this error path.
  - Elsewhere (ECSON input only; in JSON input it is an ordinary member): the error of the ECSON reader, with its path (`['meta', 'x', '$date']`).
  - Limit: with escaped keys (`"$$total"`) on the way to the field, the raw tree does not match the schema, and the error keeps the ECSON path.

`null` in a field with `estype` is kept (nullable fields, ESType `CONVERT_NULL`). Besides the plain JSON form, each field accepts the serialized form from inside the tag, such as a `bigint` as a string of digits or a `date` as an integer epoch (ESType `CONVERT_ACCEPTED_FORMS`).

## Conformance

`@ecson/schema` makes an ECSON implementation meet ESType `CONVERT_ECSON_WITH_SCHEMA` (and `CONVERT_PLAIN_SHOULD`, `CONVERT_FAIL`, `CONVERT_FORM_PER_FIELD`, `CONVERT_MALFORMED_ECSON`) for the types its codec knows: the core types with `@ecson/core` alone; BSON, References, `error` and application types with a codec that has their sets or definitions. Vectors: `conformance/estype/` (`bun run conformance:schema`).

## Dependencies

`@ecson/core` and `@estype/convert` (which brings `@estype/core`). `@estype/convert` takes `@ecson/core` as a peer dependency, so it uses the same copy as this package and recognizes its errors and unknown tags.

## License

Apache 2.0. Copyright 2026 Gustavo Gondim. See [LICENSE](LICENSE).
