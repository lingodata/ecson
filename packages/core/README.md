# @ecson/core

Reference implementation of [ECSON](../../spec/) (ECMAScript Object Notation) 0.2.0, **Core** conformance level: typed values, escape convention, every built-in type (section 3), type definitions, processing limits, plain JSON form, application classes (`$class`), values outside the model, tag ownership, unknown tags, canonical mode (RFC 8785) and JSON5 input.

Runtime independent TypeScript (standard APIs only), tested on Node 24, Bun and Deno. No runtime dependencies. Not published to npm yet.

## Conformance

`@ecson/core` declares **Core** (spec section 8.1), exported as `conformance`:

```ts
import { conformance } from '@ecson/core';
conformance.level;    // 'Core'
conformance.temporal; // 'native' when the runtime has Temporal, otherwise 'opaque'
```

Core is Structural (sections 1, 2, 5, 6 and 7) plus every type of section 3. On runtimes without a native `Temporal` (Node 24, Bun), Temporal values are `OpaqueTemporal` objects: strings validated against the format of their type (`TYPE_TEMPORAL_OPAQUE`). With an official extension set the level becomes, for example, `Core + BSON` (`createCodec({ types: [bson] }).conformance.level`).

## Install (local, until published)

```sh
# in this repository
bun install
cd packages/core && bun run build   # emits dist/ (JS, .d.ts, source maps)
```

In the consuming project, depend on the folder:

```json
{ "dependencies": { "@ecson/core": "file:../ecson/packages/core" } }
```

The package `exports` point to `dist/`. Tooling that understands the custom condition `@ecson/source` (for example `bun --conditions=@ecson/source`, `node --conditions=@ecson/source`, `deno --conditions=@ecson/source`, or `customConditions` in `tsconfig.json`) reads the TypeScript sources directly, without a build.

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

The top-level functions use a default codec with the core type set. `createCodec` builds a codec with more types and options:

```ts
import { createCodec } from '@ecson/core';

const codec = createCodec({
  types: [moneyType],          // application types and official sets (e.g. @ecson/bson)
  allowTags: ['$date', '$set'],// TAG_ALLOWLIST: other tags are read as unknown, writing them fails
  unknownTags: 'error',        // UNKNOWN_ERROR_MODE (default 'preserve')
  maxDepth: 100,               // DEPTH_LIMIT on the ECSON tree: finite integer, default 1000
  temporal: 'opaque',          // always OpaqueTemporal (default 'auto')
  classes: { 'acme.Money': Money },          // CLASS_FORM: application classes without a tag (see below)
  onOutOfModel: (e) => console.warn(e.path, e.reason), // OUT_OF_MODEL_REPORT (see below)
});
codec.stringify(value); codec.parse(text); codec.encode(value); codec.decode(tree);
codec.toPlain(value); codec.stringifyPlain(value); codec.conformance; codec.tags;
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

**Priority** (`SERIALIZE_ORDER`): application types (`defineType`) come first, then registered classes, then the core and official type sets. A registered class is written as `$class` even when it is also an array or a `Map`, `Date`, `Error` or other type of a type set (`CLASS_OVER_ERROR`): a registered `Array` subclass is not an array, a registered `Map` subclass is not a `$map`, and a registered `Error` subclass is not an `$error`, even with `@ecson/error` loaded. Instances of such types that are not registered keep their form (array or type set). An application type that recognizes the instance still wins over `$class`.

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
| other class instance, `WeakMap`, `Promise`, `DataView`, `Error` without `@ecson/error` | a plain object with its own enumerable string-keyed properties (often `{}`) |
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

- `code`: the rule code (`TYPEDEF_VALIDATE`, `CIRCULAR_FAIL`, `DEPTH_LIMIT`, `UNKNOWN_ERROR_MODE`, `TYPE_SYMBOL_WELL_KNOWN`, `TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY`, `TAG_ALLOWLIST`, `TAG_RESERVED`, `TAG_UNNAMESPACED_RESERVED`, `TAG_GRAMMAR`, `CLASS_FORM`, `CLASS_IDENTIFIER`, `ESCAPE_COLLISION`, `UNKNOWN_PRESERVE`, `CANONICAL_JCS`) or an implementation code (`JSON_SYNTAX`, `VALUE_OUT_OF_MODEL` for `decode` of a tree that is not JSON, `TAG_INVALID`, `TAG_DUPLICATE`);
- `category`: `syntax`, `malformed`, `unsupported`, `circular`, `limit`, `unknown-tag` or `registry`;
- `rule`: for `TYPEDEF_VALIDATE`, the rule of the expected form (for example `TYPE_BIGINT`);
- `path`: keys and indexes from the root to the failing value;
- `pointer`: `path` as a JSON Pointer (RFC 6901), such as `/orders/1/at` (`''` at the root).

### Constants

`MEDIA_TYPE` (`application/vnd.ecson+json`), `SPEC_VERSION` (`0.2.0`), `CORE_TAGS`.

## License

Apache 2.0. Copyright 2026 Gustavo Gondim. See [LICENSE](LICENSE).
