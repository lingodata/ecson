# @ecson/core

Reference implementation of [ECSON](../../spec/) (ECMAScript Object Notation) 0.3.0, **Core + References + Error** conformance level: typed values, escape convention, every built-in type (section 3), type definitions, processing limits, plain JSON form, application classes (`$class`), values outside the model, tag ownership, unknown tags, canonical mode (RFC 8785) and JSON5 input, plus the References (`$rel`, section 4.2) and Error (`$error`, section 4.3) type sets, active by default. The BSON type set is a separate package, [`@ecson/bson`](../bson/).

Runtime independent TypeScript (standard APIs only), tested on Node 24, Bun and Deno. No runtime dependencies. ESM only, Node >= 24.

## Conformance

The default codec declares **Core + References + Error** (spec section 8.1), exported as `conformance`:

```ts
import { conformance } from '@ecson/core';
conformance.level;    // 'Core + References + Error'
conformance.temporal; // 'native' when the runtime has Temporal, otherwise 'opaque'
```

Core is Structural (sections 1, 2, 5, 6 and 7) plus every type of section 3. On runtimes without a native `Temporal` (Node 24, Bun), Temporal values are `OpaqueTemporal` objects: strings validated against the format of their type (`TYPE_TEMPORAL_OPAQUE`). The level follows the sets of each codec: `createCodec({ types: [bson] })` declares `Core + BSON + References + Error`, and `createCodec({ typeSets: { references: false, error: false } })` declares `Core` (see [Default type sets](#default-type-sets-references-and-error)).

## Install

```sh
npm install @ecson/core
# or: bun add @ecson/core
```

The npm package contains only `dist/` (JS and `.d.ts`), this README and the license. For development in this repository, tooling that understands the custom condition `@ecson/source` (for example `bun --conditions=@ecson/source`, `node --conditions=@ecson/source`, `deno --conditions=@ecson/source`, or `customConditions` in `tsconfig.json`) reads the TypeScript sources directly, without a build. The condition points to `src/`, which is not part of the npm package, so it only works inside the monorepo.

## API

### Text

```ts
import { stringify, parse } from '@ecson/core';

const text = stringify({ at: new Date(0), big: 10n, tags: new Set(['a']), $price: 1 });
// {"at":{"$date":"1970-01-01T00:00:00.000Z"},"big":{"$bigint":"10"},"tags":{"$set":["a"]},"$$price":1}

parse(text); // { at: Date, big: 10n, tags: Set { 'a' }, $price: 1 }

stringify(value, { canonical: true }); // CANONICAL_JCS: RFC 8785 form of the ECSON tree
stringify(value, { space: 2 });        // indentation, as in JSON.stringify
parse(json5Text, { json5: true });     // JSON5_INPUT, never detected automatically
```

### Trees (embedding ECSON in a larger JSON)

```ts
import { encode, decode, isTypedValue } from '@ecson/core';

encode(new Date(0));                  // { $date: '1970-01-01T00:00:00.000Z' }  (a JSON value)
const doc = JSON.parse('{"filter":{"@gt":{"$date":"2024-01-15T00:00:00.000Z"}}}');
decode(doc.filter['@gt']);            // Date
isTypedValue(doc.filter['@gt']);      // true: one key starting with a single "$"
```

`decode` takes a tree produced by `JSON.parse` (or by any JSON parser that keeps `__proto__` as an own key). It never mutates the tree.

### Plain JSON form (spec section 5.3)

```ts
import { toPlain, stringifyPlain, parsePlain } from '@ecson/core';

stringifyPlain({ at: new Date(0), n: 12345678901234567890n, u: undefined, $ref: 1 });
// {"at":"1970-01-01T00:00:00.000Z","n":12345678901234567890,"$ref":1}

toPlain(value);    // PlainJsonValue tree; integers from $bigint stay exact as bigint
parsePlain(text);  // PLAIN_FORM_READ: plain JSON (-0 read as 0), "$" keys are plain, no typed values
```

`stringifyPlain` has its own emitter: `JSON.stringify` loses `Set`, `Map` and `RegExp` and fails on `BigInt`.

### Codecs and options

The top-level functions use a default codec with the core, References and Error type sets. `createCodec` builds a codec with more types and options:

```ts
import { createCodec } from '@ecson/core';

const codec = createCodec({
  types: [moneyType],          // application types and official sets (e.g. @ecson/bson)
  typeSets: { error: { stack: true } }, // default sets: References and Error (see below)
  allowTags: ['$date', '$set'],// TAG_ALLOWLIST: other tags are read as unknown, writing them fails
  unknownTags: 'error',        // UNKNOWN_ERROR_MODE (default 'preserve')
  maxDepth: 100,               // DEPTH_LIMIT on the ECSON tree: finite integer, default 1000
  maxBigIntDigits: 5000,       // BIGINT_LIMIT, both ways: digits without the sign, default 10000
  maxSymbolKeyLength: 64,      // SYMBOL_REGISTRY_LIMIT: length of a Symbol.for key read, default 256
  maxRegisteredSymbols: 0,     // SYMBOL_REGISTRY_LIMIT: distinct Symbol.for keys per decode, default 100
  temporal: 'opaque',          // always OpaqueTemporal (default 'auto')
  classes: { 'acme.Money': Money },          // CLASS_FORM: application classes without a tag (see below)
  onOutOfModel: (e) => console.warn(e.path, e.reason), // OUT_OF_MODEL_REPORT (see below)
});
codec.stringify(value); codec.parse(text); codec.encode(value); codec.decode(tree);
codec.toPlain(value); codec.stringifyPlain(value); codec.conformance; codec.tags;
```

### Limits for untrusted input

Some values cost the reader more than their size in the text, so the codec limits them by default (spec section 5.2). An invalid value makes `createCodec` throw `RangeError`.

- `maxDepth` (`DEPTH_LIMIT`, default 1000): nesting depth of the ECSON tree, an integer of at least 1.
- `maxBigIntDigits` (`BIGINT_LIMIT`, default 10000): digits of a `$bigint`, without the `-`, on reading and writing. Converting a long text to an integer takes time that grows faster than the text on some runtimes, and Bun cannot hold integers above about 315 thousand digits; 10000 digits covers a 16384-bit RSA modulus (4933 digits). Reading counts the digits before the conversion; writing compares the value with 10^n, without converting it to text.
- `maxSymbolKeyLength` and `maxRegisteredSymbols` (`SYMBOL_REGISTRY_LIMIT`, defaults 256 and 100): `{"$symbol": {"for": key}}` calls `Symbol.for(key)`, which adds the key to the global symbol registry of the process, which V8 (Node, Deno) never releases. The first limit is the length of the key (UTF-16 code units); the second, the number of distinct keys in one `parse` or `decode`. A key over a limit fails before it reaches the registry. Each of these three is an integer (at least 1 for `maxBigIntDigits`, at least 0 for the other two) or `Infinity`, which turns it off. For input from outside, consider `maxRegisteredSymbols: 0`, which rejects every registered symbol; writing is not limited.

### Default type sets: References and Error

Every codec, the default one included, knows `$rel` (References, spec section 4.2) and `$error` (Error, section 4.3): `parse`, `stringify`, `encode`, `decode`, `toPlain` and `stringifyPlain` read and write them with no setup. The specification leaves these sets optional (`TYPESET_OPTIONAL`); turning them on by default is a choice of this implementation (see `docs/decisions.md`).

The option `typeSets` turns them off or configures them:

```ts
import { createCodec } from '@ecson/core';

// A proxy that forwards documents unchanged: $rel and $error stay UnknownTag values, written back as they came (UNKNOWN_PRESERVE).
const passthrough = createCodec({ typeSets: { references: false, error: false } });
passthrough.conformance.level; // 'Core'

// Stack traces in $error (ERROR_STACK_OPT_IN).
const debug = createCodec({ typeSets: { error: { stack: true } } });
```

- `typeSets.references`: `true` (default) or `false`.
- `typeSets.error`: `true` (default), `false`, or the options of the Error set (`{ stack: true }`).
- A set of the same kind given in `types` replaces the default one (`types: [createErrorSet({ stack: true })]` works as `typeSets: { error: { stack: true } }`), and is registered even when `typeSets` turns the default off. Code written for the former packages (`types: [references, error]`) keeps working.
- The tags stay reserved when a set is off: applications cannot define `$rel` or `$error` (`TAG_RESERVED`).

### References (`$rel`, spec section 4.2)

A reference from one value to another resource: links to anything addressable by URI (URLs, URNs, `Link` header values, link objects) and references to resources of the same data source (collection objects). The set supports every rule of section 4.2 (`REF_TAG`, `REF_STRING_FORMS`, `REF_OBJECT_FORMS`, `REF_ARRAY`, `REF_COLLECTION_DATA`); `REF_COLLECTION_SAME_SOURCE` depends on the data source of the value and is outside the serializer. Vectors: `conformance/vectors/references.json`.

```ts
import { Rel, references, parseLinkHeader, isAbsoluteUri, isUri, isUriReference } from '@ecson/core';
```

- `references`: the official type set (`TypeSet`, name `references`) with one definition, `$rel`. Active by default; pass it in `types` only to bring it back after `typeSets: { references: false }`.
- `Rel`: the host value of `$rel`. Immutable.
  - `new Rel(value)`: `value` is the serialized form (`null`, string, link object, collection object or array), with nested values (ids, `data`, attribute values) as host values. It is validated like deserialization and throws `EcsonError` with code `TYPEDEF_VALIDATE` (and the violated `REF_*` rule in `error.rule`) when malformed.
  - `rel.value`: a deep frozen copy of the plain objects and arrays of the input. Member order is kept.
  - `rel.kind`: `'empty' | 'uri' | 'linkHeader' | 'link' | 'collection' | 'array'`.
  - `rel.withoutData()`: a copy without the `data` snapshots (`REF_COLLECTION_DATA`: writers that store references MUST ignore `data`; use this before saving).
- `parseLinkHeader(text)`: parses a `Link` header field value (RFC 8288, section 3) into `Link[]` (`{ href, params: { name, value }[] }`). Parameter names are lowercased, quoted strings are unescaped, a parameter without `=` has `value: undefined`. Returns `undefined` when the text is not valid.
- `isAbsoluteUri(text)`, `isUri(text)`, `isUriReference(text)`: validators for `absolute-URI` (RFC 3986, section 4.3, no fragment), `URI` (section 3, fragment allowed) and `URI-reference` (section 4.1).

| Form | Value | Kind |
|---|---|---|
| Empty | `null` | `empty` |
| URI | URI string (RFC 3986, section 3), URL or URN, with an optional fragment | `uri` |
| Link header | string starting with `<`, a `Link` field value with at least one link | `linkHeader` |
| Link object | object with `href` | `link` |
| Collection object | object with `collection` | `collection` |
| Array | array of URI strings, link objects and collection objects | `array` |

```ts
import { createCodec, parse, stringify, Rel } from '@ecson/core';
import { bson } from '@ecson/bson';

parse('{"$rel":"urn:isbn:9780262033848"}');          // Rel { kind: 'uri' }
parse('{"$rel":{"href":"https://api.example.com/users/42","rel":"author","title":"Ana"}}');
parse('{"$rel":{"collection":"tags","ids":["promo","delivery"]}}');
parse('{"$rel":["https://example.com/a",{"collection":"products","id":"p1"}]}');

// Nested values go through the codec (RECURSION): typed values and escaped keys work inside ids and data,
// and escaped keys in link attribute names.
const codec = createCodec({ types: [bson] });
const rel = codec.parse('{"$rel":{"collection":"users","id":{"$oid":"507f1f77bcf86cd799439011"},"data":{"$$k":1}}}') as Rel;
(rel.value as { data: unknown }).data; // { $k: 1 }
codec.stringify(rel);                  // the same text

stringify({ author: new Rel({ href: 'https://example.com/u/1', rel: 'author' }) });
// {"author":{"$rel":{"href":"https://example.com/u/1","rel":"author"}}}

codec.stringify(rel.withoutData());    // {"$rel":{"collection":"users","id":{"$oid":"..."}}}
codec.stringifyPlain(rel);             // plain JSON form: the serialized form, keys unescaped
```

Plain JSON form: `$rel` has no custom plain form, so it is the serialized form in plain JSON form (a string stays a string, a collection object stays an object, and so on).

Validation choices (the specification leaves some details open):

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

### Error (`$error`, spec section 4.3)

ECMAScript error objects, serialized under the tag `$error` and read back as native errors. Vectors: `conformance/vectors/error.json` (host value description `error` and option `errorStack`, see `conformance/README.md`).

```ts
import { parse, stringify, stringifyPlain } from '@ecson/core';

const text = stringify(new TypeError('amount must be a string', { cause: new Error('invalid input') }));
// {"$error":{"name":"TypeError","message":"amount must be a string",
//  "cause":{"$error":{"name":"Error","message":"invalid input"}}}}

const back = parse(text) as TypeError;
back instanceof TypeError; // true
(back.cause as Error).message; // 'invalid input'

stringifyPlain({ failure: new RangeError('too big') });
// {"failure":{"name":"RangeError","message":"too big"}}
```

- `error`: the type set (`TypeSet` named `error`), without stack traces. Active by default; pass it in `types` only to bring it back after `typeSets: { error: false }`.
- `createErrorSet(options?)`: creates the same set. With `{ stack: true }`, `stack` is serialized (see below). `createErrorSet()` behaves as `error`.

Form: `{ "$error": { "name": <string>, "message": <string>, "cause"?: <ECSON value>, "errors"?: [<ECSON value>, ...], "stack"?: <string>, "props"?: { <key>: <ECSON value>, ... } } }` (`ERROR_FORM`).

Writing:

- Any value for which `Error.isError` is true (or `instanceof Error` on runtimes without `Error.isError`) is an error, subclasses included, except an `Error` subclass registered in the codec option `classes`, which is written as `$class` (`CLASS_OVER_ERROR`). Objects that only look like errors, such as `{ name, message }`, are not.
- Members are written in the order `name`, `message`, `cause`, `errors`, `stack`, `props`. A `name` or `message` that is not a string is converted with `String()`.
- `cause` is written only when it is an own property of the error, whatever its value (`undefined` becomes `{ "$undefined": true }`). It is any ECSON value: other errors, dates, objects with keys starting with `$` (escaped as usual).
- `errors` is written for `AggregateError` instances, each item as an ECSON value, and for any other error whose own `errors` property is an array, enumerable or not (`ERROR_FORM`; the reader restores it, `ERROR_ERRORS_READ`, so the round trip keeps it).
- `props` holds the other own enumerable string-keyed properties of the error, such as `code` or `status`, in their order, as an object serialized as ECSON (a `Date` becomes `$date`, a key `$ref` is escaped as `$$ref`). `name`, `message`, `cause`, `errors` and `stack` never go in `props`; functions are omitted, and `props` is not written when it would be empty. Symbol keys and non-enumerable properties are left out.
- An error that is its own cause fails with `CIRCULAR_FAIL`, like any circular reference.

Reading:

- The form must be an object with a string `name` and a string `message`. `cause` may be any ECSON value, `errors` must be an array, `stack` a string and `props` an object (not a typed value). Any other member, or a member of the wrong type, fails with `EcsonError` code `TYPEDEF_VALIDATE` and rule `ERROR_FORM`. Members may come in any order.
- `ERROR_NATIVE`: for `Error`, `EvalError`, `RangeError`, `ReferenceError`, `SyntaxError`, `TypeError` and `URIError` the native error is created; for `AggregateError`, a native `AggregateError` with `errors`; an `AggregateError` without `errors` fails with `TYPEDEF_VALIDATE` and rule `ERROR_ERRORS_READ`. Any other name, such as `HttpError`, creates an `Error` whose own `name` property is the received name. Names are compared exactly: `typeerror` or `toString` create an `Error`. Constructors come from `globalThis`, never from data.
- `cause` is passed to the constructor, so it is an own property only when it was in the form. `errors` on a name other than `AggregateError` (`ERROR_ERRORS_READ`), and `stack` (`ERROR_STACK_READ`, in place of the local one), become own non-enumerable properties.
- `ERROR_PROPS`: each member of `props` becomes an own enumerable property of the error (a key `__proto__` too, never the prototype). A `props` member named `name`, `message`, `cause`, `errors` or `stack` fails with `TYPEDEF_VALIDATE` and rule `ERROR_PROPS_KEYS`: the form has its own member for each of them. An empty `props` is valid.

Plain JSON form (spec section 5.3): the serialized form without the tag, for example `{ "name": "TypeError", "message": "...", "props": { "code": "E" } }`, with nested values in their plain form.

**Stack traces (`ERROR_STACK_OPT_IN`).** By default `stack` is never sent. To send it, configure the set:

```ts
const debugCodec = createCodec({ typeSets: { error: { stack: true } } });
debugCodec.stringify(new Error('x'));
// {"$error":{"name":"Error","message":"x","stack":"Error: x\n    at ..."}}
```

> **Security.** Stack traces expose file paths and the internal structure of the sender. Send them only to trusted receivers, for example between services of the same system or in development, never in responses to clients.

`stack` is written only when it is a string. Reading always accepts `stack`, with or without the option, and sets it on the created error in place of the local stack.

**What is lost.** The form keeps `name`, `message`, `cause`, `errors` (for `AggregateError`, or an own `errors` array), the other own enumerable properties (`props`) and, on request, `stack`. Everything else is dropped: non-enumerable and symbol-keyed own properties; the class of subclasses (a `class HttpError extends Error` with `name` `HttpError` comes back as an `Error` named `HttpError`, and a subclass of `TypeError` that keeps the name `TypeError` comes back as a plain `TypeError`); an own `errors` property that is not an array, on errors that are not `AggregateError`. When these matter, register the class with `toJSON` and a static `fromJSON` in the codec option `classes` (a registered `Error` subclass is written as `$class`, not `$error`, `CLASS_OVER_ERROR`), or define an application type for the class: application types are tried before the official sets, so a `defineType` that recognizes the same error class wins over `$error` and over `$class`:

```ts
import { createCodec, defineType } from '@ecson/core';

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const httpError = defineType<HttpError>({
  tag: '$acme.httpError',
  is: (value) => value instanceof HttpError,
  serialize: (value) => ({ status: value.status, message: value.message }),
  deserialize: (form, ctx) => {
    const f = form as { status?: unknown; message?: unknown };
    if (typeof f.status !== 'number' || typeof f.message !== 'string') return ctx.malformed('expected { status, message }');
    return new HttpError(f.status, f.message);
  },
});

const codec = createCodec({ types: [httpError] });
codec.stringify([new HttpError(404, 'not found'), new Error('x')]);
// [{"$acme.httpError":{"status":404,"message":"not found"}},{"$error":{"name":"Error","message":"x"}}]
```

### Application types and classes (spec sections 5.1, 5.4 and 6)

An application has two ways to send its own classes. Both need a namespace with a `.`, so that libraries do not collide.

**1. A type definition with a tag** (`defineType`), such as `$acme.money`. The application chooses the serialized form, validates it when reading and may declare a plain JSON form. Use it when the type is part of the data contract.

```ts
import { createCodec, defineType } from '@ecson/core';

class Money { constructor(public amount: string, public currency: string) {} }

const moneyType = defineType<Money>({
  tag: '$acme.money',                       // needs a namespace (TAG_UNNAMESPACED_RESERVED) and non-empty segments without white space, control or format characters nor lone surrogates (TAG_GRAMMAR)
  is: (value) => value instanceof Money,    // recognizes host values when serializing
  serialize: (m) => ({ amount: m.amount, currency: m.currency }),
  deserialize(form, ctx) {                  // validate, or fail with TYPEDEF_VALIDATE
    if (typeof form !== 'object' || form === null || Array.isArray(form)
      || typeof form.amount !== 'string' || typeof form.currency !== 'string') {
      return ctx.malformed('$acme.money needs amount and currency strings');
    }
    return new Money(form.amount, form.currency);
  },
  // plain: (m, ctx) => `${m.amount} ${m.currency}`, // optional PLAIN_FORM_CUSTOM (return OMIT to drop a member)
});

const codec = createCodec({ types: [moneyType] });
codec.stringify(new Money('9.90', 'BRL'));
// {"$acme.money":{"amount":"9.90","currency":"BRL"}}
```

For nested values inside a type, call `ctx.encode(value)` in `serialize`, `ctx.decode(form)` in `deserialize` and `ctx.plain(value)` in `plain`, so that escaping and typed values apply. Core and official tags cannot be redefined (`TAG_RESERVED`); `defineTypeSet(name, types)` groups types.

**2. A registered class with `toJSON` and `fromJSON`** (the `$class` form, section 5.4), for classes that already have these methods and no tag. Register each class under an identifier that the application declares: the runtime name (`Money.name`) is never used, because minifiers rename classes (`CLASS_IDENTIFIER`).

```ts
class Money {
  constructor(public amount: string, public currency: string) {}
  toJSON() { return { amount: this.amount, currency: this.currency }; }
  static fromJSON(v: { amount: string; currency: string }) { return new Money(v.amount, v.currency); }
}

const codec = createCodec({ classes: { 'acme.Money': Money } });
const text = codec.stringify(new Money('9.90', 'BRL'));
// {"$class":{"ctor":"acme.Money","value":{"amount":"9.90","currency":"BRL"}}}
codec.parse(text); // Money.fromJSON({ amount: '9.90', currency: 'BRL' })
```

- `value` is the result of `toJSON(key)` serialized as ECSON (`key` as `JSON.stringify` gives it: the member name, the array index as a string, `''` at the root and inside `$set` and `$map`, `TOJSON_CALL`); dates, sets and other types inside keep their types. The result itself never takes the `$class` form and its `toJSON` is not called again (`TOJSON_RESULT`); its members go through the whole order. A `toJSON` that returns the instance itself is not a circular reference: the instance goes on to the remaining steps, so a registered `Array` subclass has its elements as `value`, a `Map` subclass its `$map`, a `Date` subclass its `$date` and a plain class its own enumerable properties. Only the instance inside its own members fails (`CIRCULAR_FAIL`). `fromJSON` receives it deserialized.
- The plain JSON form of a registered class is the plain JSON form of `value`, what `JSON.stringify` would write (section 5.3); a `$class` with an unregistered identifier is an unknown tag, whose plain JSON form is the raw `{ ctor, value }` (`PLAIN_FORM_UNKNOWN`).
- A `$class` whose `ctor` does not follow the grammar of identifiers, without `value`, or with members other than `ctor` and `value`, fails with `TYPEDEF_VALIDATE` (rule `CLASS_READ_FORM`).
- Only registered classes are instantiated (`CLASS_REGISTERED_ONLY`): a `$class` with another identifier is read as an `UnknownTag` and written back unchanged. Nothing is looked up by name.
- The identifier follows the grammar of tags without the `$` (`TAG_GRAMMAR`): a namespace, a `.` and a class name (`acme.Money`), with no white space (Unicode `White_Space`), control or invisible format characters (`Cc`, `Cf`, such as U+200B and U+202E) nor lone surrogates in any segment; non-ASCII letters are allowed (`ação.Dinheiro`). Registration fails with `CLASS_IDENTIFIER` otherwise, and with `CLASS_FORM` when the class lacks `toJSON` or a static `fromJSON`.
- Only instances of the registered class itself use `$class` (`CLASS_EXACT`); an instance of a subclass goes on to the type sets (a subclass of a registered `Map` subclass is a `$map`) or else to its inherited `toJSON`, and loses its class.
- If an error thrown by `fromJSON` is not an `EcsonError`, it becomes `TYPEDEF_VALIDATE` (rule `CLASS_REGISTERED_ONLY`, original error in `cause`).

**Priority** (`SERIALIZE_ORDER`): application types (`defineType`) come first, then registered classes, then the core and official type sets. A registered class is written as `$class` even when it is also an array or a `Map`, `Date`, `Error` or other type of a type set (`CLASS_OVER_ERROR`): a registered `Array` subclass is not an array, a registered `Map` subclass is not a `$map`, and a registered `Error` subclass is not an `$error`, even though the Error set is active. Instances of such types that are not registered keep their form (array or type set). An application type that recognizes the instance still wins over `$class`.

### Host values

| Tag | Host value (serialize) | Host value (deserialize) |
|---|---|---|
| `$date` | `Date` (invalid dates too) | `Date` |
| `$bigint` | `bigint` | `bigint` |
| `$number` | `NaN`, `±Infinity`, `-0` | same; a JSON number that converts to zero, such as `-0`, `-0.0`, `-1e-400` or, in JSON5, `-0x0`, is read as `+0` (`TYPE_NUMBER_ZERO_READ`), also in `parsePlain` |
| `$undefined` | `undefined` (also array holes) | `undefined` |
| `$regexp` | `RegExp` | `RegExp` |
| `$symbol` | `symbol` (not well-known) | new `Symbol(description)` or `Symbol.for(key)` |
| `$set`, `$map` | `Set`, `Map` | `Set`, `Map` |
| `$bytes` | `ArrayBuffer`, `Buffer`, typed arrays | same kind (`Buffer` outside Node becomes `Uint8Array`) |
| Temporal tags | `Temporal.*` or `OpaqueTemporal` (`PlainYearMonth` and `PlainMonthDay` only in the ISO calendar) | `Temporal.*` when native, else `OpaqueTemporal` |
| `$class` | instance of a class registered in `classes` | `fromJSON` of the registered class |
| unknown tags | `UnknownTag` (a known tag is validated first) | `UnknownTag { tag, value }`, raw and opaque, also for malformed tags (`TAG_MALFORMED_READ`) and the tag `$` (`TAG_DOLLAR_ONLY`); JSON5 `NaN`/`Infinity`/`-Infinity` inside fail with `UNKNOWN_PRESERVE` (`UNKNOWN_NOT_JSON`), other JSON5 numbers are written back in JSON syntax |

Plain objects are objects whose prototype is `Object.prototype` or `null`. Keys `__proto__` are own properties, never prototypes (`PROTO_OWN_PROPERTY`). With duplicate keys in the input, the last one wins (`DUPLICATE_KEYS`); two keys that become equal after unescaping (`$$a` and `$a`) fail with `ESCAPE_COLLISION`.

### Values outside the model (spec section 5.5)

Serialization tries, in order (`SERIALIZE_ORDER`): application types; the `$class` form of a registered class; the official sets and the core type set; the result of a `toJSON` method, without the class; and, for anything else, what `JSON.stringify` does (`OUT_OF_MODEL_JSON`). It does not fail:

| Value | Written as |
|---|---|
| instance of a class with `toJSON` (not registered, no tag) | the result of `toJSON(key)`, serialized as ECSON, but never as `$class` and without calling its `toJSON` again (`TOJSON_RESULT`); a registered class returned by `toJSON` is written by its own enumerable properties (`TOJSON_CALL`: the key is the member name, the array index as a string, `''` at the root and inside `$set` and `$map`) |
| other class instance, `WeakMap`, `Promise`, `DataView`, `Error` with the Error set turned off (`typeSets: { error: false }`) | a plain object with its own enumerable string-keyed properties (often `{}`) |
| boxed primitive (`new String('x')`) | the primitive, serialized as ECSON |
| function, class constructor | omitted as a member of an object; `null` elsewhere, including the root and the arrays of `$set` and `$map` (`FUNCTION_NOT_SERIALIZED`: the source is never written, and a function is not serialized even with a `toJSON` method, which is never called) |
| symbol keys of an object | left out |

Plain objects and arrays are in the model, so their `toJSON` member is not called. Members of converted objects still go through ECSON (a `Date` member stays `$date`). The plain JSON form follows the same order.

To know what was converted, pass `onOutOfModel` (`OUT_OF_MODEL_REPORT`): it receives `{ path, reason, value }` for each value, without failing. Reasons: `function`, `toJSON`, `boxed`, `object`, `symbol-key`.

```ts
const codec = createCodec({ onOutOfModel: (e) => console.warn(e.path, e.reason) });
codec.stringify({ save() {}, at: new Date(0) }); // {"at":{"$date":"1970-01-01T00:00:00.000Z"}}; warns ['save'] 'function'
```

Deserialization never evaluates code (`CODE_NOT_EVALUATED`): a tag such as `{"$function": "..."}` is an unknown tag.

### Errors

Every failure is an `EcsonError` with:

- `code`: the rule code (`TYPEDEF_VALIDATE`, `CIRCULAR_FAIL`, `DEPTH_LIMIT`, `BIGINT_LIMIT`, `SYMBOL_REGISTRY_LIMIT`, `UNKNOWN_ERROR_MODE`, `TYPE_SYMBOL_WELL_KNOWN`, `TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY`, `TAG_ALLOWLIST`, `TAG_RESERVED`, `TAG_UNNAMESPACED_RESERVED`, `TAG_GRAMMAR`, `CLASS_FORM`, `CLASS_IDENTIFIER`, `ESCAPE_COLLISION`, `UNKNOWN_PRESERVE`, `CANONICAL_JCS`) or an implementation code (`JSON_SYNTAX`, `VALUE_OUT_OF_MODEL` for `decode` of a tree that is not JSON, `TAG_INVALID`, `TAG_DUPLICATE`);
- `category`: `syntax`, `malformed`, `unsupported`, `circular`, `limit`, `unknown-tag` or `registry`;
- `rule`: for `TYPEDEF_VALIDATE`, the rule of the expected form (for example `TYPE_BIGINT`);
- `path`: keys and indexes from the root to the failing value;
- `pointer`: `path` as a JSON Pointer (RFC 6901), such as `/orders/1/at` (`''` at the root).

### Constants

`MEDIA_TYPE` (`application/vnd.ecson+json`), `SPEC_VERSION` (`0.3.0`), `CORE_TAGS`.

## License

Apache 2.0. Copyright 2026 Gustavo Gondim. See [LICENSE](LICENSE).
