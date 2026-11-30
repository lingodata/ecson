# @ecson/references

Reference implementation of the References type set of [ECSON](../../spec/) 0.2.0 (spec section 4.2): the tag `$rel`, a reference from one value to another resource. It covers links to anything addressable by URI (URLs, URNs, `Link` header values, link objects) and references to resources of the same data source (collection objects).

Runtime independent TypeScript (standard ECMAScript only, no `node:*` imports). The only dependency is [`@ecson/core`](../core/).

## Install

```sh
npm install @ecson/core @ecson/references
```

ESM only, Node >= 24.

## Conformance

Loading the set makes the codec conform to **Core + References**:

```ts
import { createCodec } from '@ecson/core';
import { references } from '@ecson/references';

const codec = createCodec({ types: [references] });
codec.conformance.level; // 'Core + References'
```

The set supports every rule of section 4.2 (`REF_TAG`, `REF_STRING_FORMS`, `REF_OBJECT_FORMS`, `REF_ARRAY`, `REF_COLLECTION_DATA`). `REF_COLLECTION_SAME_SOURCE` depends on the data source of the value and is outside the serializer. Conformance vectors: `conformance/vectors/references.json`.

## API

```ts
import { Rel, references, parseLinkHeader, isAbsoluteUri, isUri, isUriReference } from '@ecson/references';
```

- `references`: the official type set (`TypeSet`, name `references`) with one definition, `$rel`. Pass it to `createCodec({ types: [references] })`. Without it, `$rel` stays an `UnknownTag`.
- `Rel`: the host value of `$rel`. Immutable.
  - `new Rel(value)`: `value` is the serialized form (`null`, string, link object, collection object or array), with nested values (ids, `data`, attribute values) as host values. It is validated like deserialization and throws `EcsonError` with code `TYPEDEF_VALIDATE` (and the violated `REF_*` rule in `error.rule`) when malformed.
  - `rel.value`: a deep frozen copy of the plain objects and arrays of the input. Member order is kept.
  - `rel.kind`: `'empty' | 'uri' | 'linkHeader' | 'link' | 'collection' | 'array'`.
  - `rel.withoutData()`: a copy without the `data` snapshots (`REF_COLLECTION_DATA`: writers that store references MUST ignore `data`; use this before saving).
- `parseLinkHeader(text)`: parses a `Link` header field value (RFC 8288, section 3) into `Link[]` (`{ href, params: { name, value }[] }`). Parameter names are lowercased, quoted strings are unescaped, a parameter without `=` has `value: undefined`. Returns `undefined` when the text is not valid.
- `isAbsoluteUri(text)`, `isUri(text)`, `isUriReference(text)`: validators for `absolute-URI` (RFC 3986, section 4.3, no fragment), `URI` (section 3, fragment allowed) and `URI-reference` (section 4.1).

## Forms

| Form | Value | Kind |
|---|---|---|
| Empty | `null` | `empty` |
| URI | URI string (RFC 3986, section 3), URL or URN, with an optional fragment | `uri` |
| Link header | string starting with `<`, a `Link` field value with at least one link | `linkHeader` |
| Link object | object with `href` | `link` |
| Collection object | object with `collection` | `collection` |
| Array | array of URI strings, link objects and collection objects | `array` |

```ts
codec.parse('{"$rel":"urn:isbn:9780262033848"}');          // Rel { kind: 'uri' }
codec.parse('{"$rel":{"href":"https://api.example.com/users/42","rel":"author","title":"Ana"}}');
codec.parse('{"$rel":{"collection":"tags","ids":["promo","delivery"]}}');
codec.parse('{"$rel":["https://example.com/a",{"collection":"products","id":"p1"}]}');

// Nested values go through the codec (RECURSION): typed values and escaped keys work inside ids and data,
// and escaped keys in link attribute names.
const rel = codec.parse('{"$rel":{"collection":"users","id":{"$oid":"507f1f77bcf86cd799439011"},"data":{"$$k":1}}}') as Rel;
(rel.value as { data: unknown }).data; // { $k: 1 }
codec.stringify(rel);                  // the same text

codec.stringify({ author: new Rel({ href: 'https://example.com/u/1', rel: 'author' }) });
// {"author":{"$rel":{"href":"https://example.com/u/1","rel":"author"}}}

codec.stringify(rel.withoutData());    // {"$rel":{"collection":"users","id":{"$oid":"..."}}}
codec.stringifyPlain(rel);             // plain JSON form: the serialized form, keys unescaped
```

Plain JSON form: `$rel` has no custom plain form, so it is the serialized form in plain JSON form (a string stays a string, a collection object stays an object, and so on).

## Validation choices

The specification leaves some details open. This implementation chose as follows.

- **Fragments.** The string URI form, URI strings in arrays and the `href` of a link object follow the production `URI` of RFC 3986, section 3: a fragment (`#...`) is allowed (`REF_STRING_FORMS`). Link header URI references accept fragments, as in HTTP.
- **Relative references.** Not accepted in the URI form, in arrays or in `href`. Inside a Link header the `<URI-Reference>` may be relative (RFC 8288), but every reference is checked against the RFC 3986 grammar. IRIs (non ASCII characters) are rejected: percent-encode them.
- **Link header grammar.** `Link = #link-value` with the list rule of RFC 9110, section 5.6.1: empty elements and optional whitespace around commas and semicolons are accepted, and trailing whitespace is tolerated. At least one link is required. Quoted strings accept `qdtext` and `quoted-pair` of RFC 9110 (characters up to U+00FF); characters above that are rejected, because header values are bytes (use `title*` in a link object for other text).
- **Empty lists (`REF_EMPTY`).** `{ "$rel": [] }` and a collection object with `"ids": []` are zero references, not the empty reference `null`. With an empty `ids`, `data`, when present, is `[]`.
- **Link object `rel`.** A registered relation type name (`LOALPHA *( LOALPHA / DIGIT / "." / "-" )`) or an absolute URI (fragment allowed), a single value. Anything else is malformed.
- **Link object members (`REF_LINK_ATTRIBUTES`).** `href` and `rel` are strings (another type is malformed with rule `REF_LINK_ATTRIBUTES`; a string outside the forms above, with rule `REF_OBJECT_FORMS`). Every member other than `href` and `rel` is a target attribute with the JSON type of RFC 9264, section 4.2: `title`, `type` and `media` are strings; members whose name ends with `*` (such as `title*`) are arrays of objects with a string `value` and an optional string `language`, and no other members; `hreflang` and every other (extension) member are arrays of strings. Other types are malformed, typed values included. Member order is kept; language tags are not checked against RFC 5646.
- **Collection ids (`REF_COLLECTION_ID`).** `id` and every element of `ids` are any ECSON value other than `null`, `$undefined`, a boolean, an array or a plain object: a string, a number, or any value that is read from a typed value (an `ObjectId` with `@ecson/bson`, an `UnknownTag` such as `{"$uuid": "..."}` without it, a date, a bigint, an application type). `null`, `$undefined`, booleans, arrays and plain objects are malformed, and so are `undefined` and functions given to `new Rel`. `ids` may be empty (`REF_EMPTY`). Exactly one of `id` and `ids` is required.
- **Collection members.** Only `collection`, `id`, `ids` and `data` are allowed.
- **`data` snapshots.** With `id`: a plain object or `null`. With `ids`: an array as long as `ids`, with plain objects or `null`. A typed value (for example a date) is not a snapshot. Keys that start with `$` follow the escape convention, so `{"$$k":1}` is the host member `$k`.
- **Host values.** `new Rel(value)` applies the same rules to host values. The difference is that it receives host values, not an ECSON tree: a plain object such as `{ $date: '...' }` is only a plain object with a `$date` key, so it is valid as `data` and invalid as an id. Dates, bigints and other typed host values are valid ids.

## Build and test

In the repository (the `@ecson/source` condition reads `src/`, which is not part of the npm package):

```sh
bun run build                                                      # emits dist/
bun test --conditions=@ecson/source packages/references            # from the repository root
node --conditions=@ecson/source --test packages/references/test/*.test.ts
```
