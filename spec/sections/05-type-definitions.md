---
spec: ecson
section: "5"
title: Type definitions and processing
reviewed: 2026-11-30
---

# 5. Type definitions and processing

This section defines the abstract model that every implementation follows. It does not define a programming interface: function names and signatures are left to each implementation.

ECSON is a serialization for transport. The types defined by ECSON form a model of values; ECSON serializes them without loss, and the plain JSON form (section 5.3) serializes them with loss, for receivers that do not use ECSON. Applications and data stores keep values in their own native types, not as ECSON.

Sections 5.4 and 5.5 name ECMAScript mechanisms: the `toJSON` method, the static `fromJSON` method and the behavior of `JSON.stringify`. Implementations in other host languages use the equivalent mechanism of their language and state which one (`CONFORMANCE_DECLARE`). The serialized forms are the same in every language, such as `$class` with `ctor` and `value`.

## 5.1 Type definitions

A **type definition** describes one tag. It consists of:

- the **tag**, a string starting with a single `$`;
- the **serialized form**: the JSON value that represents an instance of the type;
- the **validation** of the serialized form, which states when a value under that tag is malformed;
- the **plain JSON form**: the JSON value used when the value is sent without ECSON (section 5.3).

Each type in sections 3 and 4 is a type definition. The `$class` form (section 5.4) is also a type definition, defined by this section and outside any type set. Applications MAY add their own type definitions, following the namespace rules in section 6.

```yaml rule
code: TYPEDEF_VALIDATE
requirement: MUST
text: >
  When deserializing a typed value whose tag is known, an implementation
  MUST fail if the serialized form does not match the type definition.
```

:::tip[Example]
`{ "$bigint": "12.5" }` is malformed (`TYPE_BIGINT` allows only decimal digits) and deserialization fails. `{ "$acme.unknown": 1 }`, with an unknown tag, does not fail and is preserved (section 7).
:::

## 5.2 Processing limits

```yaml rule
code: CIRCULAR_FAIL
requirement: MUST
text: >
  Serialization MUST fail when the value contains a circular reference,
  including one reached through the result of a `toJSON` method.
```

```yaml rule
code: DEPTH_LIMIT
requirement: MAY
text: >
  An implementation MAY limit the nesting depth it serializes or
  deserializes. The depth is counted in the JSON text of the ECSON form,
  where each array and object, including the root, is one level, so
  `{ "$set": [] }` has two levels. When the limit is exceeded, the
  implementation MUST fail, rather than truncate.
```

```yaml rule
code: BIGINT_LIMIT
requirement: MAY
since: 0.3.0
text: >
  An implementation MAY limit the number of digits of a `$bigint` it
  serializes or deserializes, counted without the leading `-`. When the
  limit is exceeded, the implementation MUST fail, rather than truncate
  or round the value.
```

```yaml rule
code: SYMBOL_REGISTRY_LIMIT
requirement: MAY
since: 0.3.0
text: >
  An implementation MAY limit the registered symbols
  (`TYPE_SYMBOL_REGISTERED`) it deserializes: the length of each registry
  key, counted in UTF-16 code units, and the number of distinct registry
  keys in one deserialization, a limit that MAY be zero. When a limit is
  exceeded, deserialization MUST fail without adding the key that exceeds
  it to the global symbol registry.
```

:::note[Rationale]
Both limits protect a receiver of untrusted input. Converting a decimal string to a `BigInt` costs more than linear time in some runtimes, so a single long `$bigint` can stall a process; its form has no leading zeros (`TYPE_BIGINT`), so the number of digits is the size of the integer. A key added to the global symbol registry by `Symbol.for` is never released in some engines (V8), so every new registry key read from input stays in memory until the process ends. A length limit bounds what one key costs and a count limit bounds what one deserialization adds; a limit of zero keeps input from adding anything to the registry. The limits are on deserializing registered symbols only, because serializing one never adds a key.
:::

:::tip[Example]
With a limit of 3 digits, `{ "$bigint": "-999" }` is read and `{ "$bigint": "1000" }` fails. With a limit of one registry key, `[{ "$symbol": { "for": "a" } }, { "$symbol": { "for": "a" } }]` is read (one distinct key) and `[{ "$symbol": { "for": "a" } }, { "$symbol": { "for": "b" } }]` fails. Unique symbols (`{ "$symbol": "a" }`) never count.
:::

```yaml rule
code: TAG_ALLOWLIST
requirement: MAY
text: >
  An implementation MAY let users restrict processing to a list of tags.
  Typed values with tags outside the list MUST then be handled as unknown
  tags (section 7) when deserializing, and serializing a native value
  whose tag would be outside the list MUST fail. Unknown typed values
  preserved under `UNKNOWN_PRESERVE` are written back unchanged.
```

## 5.3 Plain JSON form

The plain JSON form lets a value be sent to a receiver that reads only JSON. It keeps the data that JSON can carry and drops the type information.

```yaml rule
code: PLAIN_FORM_DEFAULT
requirement: MUST
text: >
  The plain JSON form of a typed value MUST be its serialized form,
  itself in plain JSON form, without the tag, except for the types in the
  table below.
```

| Tag | Plain JSON form |
|---|---|
| `$date` | the RFC 3339 string of `TYPE_DATE_STRING`; for years outside 0000 to 9999, the expanded year string of ECMAScript `Date.prototype.toISOString` (for example `+275760-09-13T00:00:00.000Z`); `null` for an invalid date |
| `$bigint` | a JSON number |
| `$number` | `null`, and `0` for negative zero |
| `$undefined` | omitted as a member of an object; `null` elsewhere, including at the root and inside `$set` and `$map` |
| `$class` | for a registered class, the plain JSON form of `value`; for an unregistered identifier, the raw object with `ctor` and `value`, as for any unknown tag (`CLASS_REGISTERED_ONLY`, `PLAIN_FORM_UNKNOWN`) |
| `$regexp` | the string `/source/flags` |
| `$symbol` | the description string, or the registry key for a registered symbol |
| `$bytes` | the Base64 string of `data` |
| `$binary` (BSON) | the Base64 string of `base64` |
| `$minKey`, `$maxKey` (BSON) | `null` |

:::tip[Example]
| ECSON | Plain JSON form |
|---|---|
| `{ "$date": "2026-11-06T12:00:00.000Z" }` | `"2026-11-06T12:00:00.000Z"` |
| `{ "$set": [1, 2] }` | `[1, 2]` |
| `{ "$map": [[{ "$date": "2026-11-06T12:00:00.000Z" }, "a"]] }` | `[["2026-11-06T12:00:00.000Z", "a"]]` |
| `{ "$bigint": "42" }` | `42` |
| `{ "$acme.money": { "amount": "9.90", "currency": "BRL" } }` | `{ "amount": "9.90", "currency": "BRL" }` |
| `{ "$error": { "name": "TypeError", "message": "bad amount", "props": { "code": "E1" } } }` | `{ "name": "TypeError", "message": "bad amount", "props": { "code": "E1" } }` |
:::

```yaml rule
code: PLAIN_FORM_CUSTOM
requirement: MAY
text: >
  A type definition outside this specification MAY declare another plain
  JSON form.
```

```yaml rule
code: PLAIN_FORM_UNKNOWN
requirement: MUST
text: >
  The plain JSON form of an unknown tag (section 7) MUST be its raw
  serialized value, without the tag: keys inside it are not unescaped and
  typed values inside it are not converted (`UNKNOWN_RAW`).
```

```yaml rule
code: PLAIN_FORM_NO_ESCAPE
requirement: MUST
text: >
  In the plain JSON form, keys of plain objects MUST NOT be escaped
  (section 2): a key `$ref` is written as `$ref`.
```

```yaml rule
code: PLAIN_FORM_READ
requirement: MUST
text: >
  A JSON text received in the plain JSON form MUST be read as plain JSON:
  keys starting with `$` are plain keys, and no object is interpreted as a
  typed value.
```

:::note
Reading the plain JSON form does not recover the types: a date arrives as a string. Recovering them needs information outside ECSON, such as a schema. JavaScript parsers round integers above 2^53 − 1, so a large `$bigint` can lose precision in its plain JSON form, although JSON allows integers of any size ([RFC 8259, section 6](https://www.rfc-editor.org/rfc/rfc8259#section-6)). Senders that must keep every value exact use ECSON.
:::

## 5.4 Application classes

Applications that own a type define it with a namespaced tag (sections 5.1 and 6), such as `$acme.money`, and register it in the implementation. For instances of application classes that have no registered tag, ECSON defines a generic form based on `toJSON` and `fromJSON`.

```yaml rule
code: CLASS_FORM
requirement: MUST
text: >
  An instance of a registered class MUST be serialized under the tag
  `$class` as an object with two members: `ctor`, the class identifier,
  and `value`, the result of `toJSON()` serialized as ECSON. A registered
  class is a class without a registered tag, with a `toJSON` method and a
  static `fromJSON` method, that the application registered under a class
  identifier.
```

```yaml rule
code: CLASS_IDENTIFIER
requirement: MUST
text: >
  The class identifier MUST be declared by the application when it
  registers the class, and MUST NOT be taken from the runtime name of the
  class. It MUST follow `TAG_GRAMMAR` without the leading `$`: a namespace,
  a `.` and a class name (for example `acme.Money`).
```

```yaml rule
code: CLASS_EXACT
requirement: MUST
text: >
  The `$class` form MUST apply only to instances of the registered class
  itself, not of its subclasses. An instance of a subclass that is not
  registered itself goes on to the next steps of `SERIALIZE_ORDER`: the
  type sets, when it is an instance of one of their types, or else the
  `toJSON` step, through the inherited `toJSON`. Either way it loses its
  class.
```

```yaml rule
code: CLASS_READ_FORM
requirement: MUST
text: >
  When deserializing, a `$class` value whose `ctor` does not follow the
  grammar of `CLASS_IDENTIFIER`, without `value`, or with members other
  than `ctor` and `value`, MUST fail (`TYPEDEF_VALIDATE`).
```

:::note[Rationale]
Minifiers rename classes: in a minified build, `Money.name` may become `"o"`, so data written by one build could not be read by another. Namespaces avoid collisions between libraries that use the same class name.
:::

```yaml rule
code: CLASS_REGISTERED_ONLY
requirement: MUST
text: >
  When deserializing a `$class` value, an implementation MUST call the
  static `fromJSON` method with the deserialized `value` only for classes
  registered by the application under that identifier, and MUST NOT look
  up classes by name in any other way. A `$class` value with an
  unregistered identifier MUST be handled as an unknown tag (section 7).
```

:::caution[Security]
Creating instances from a class name received in the data would let a sender run code of any class the receiver can reach. Only registered classes are instantiated.
:::

:::tip[Example]
An application registers the class `Money` as `acme.Money`. An instance whose `toJSON()` returns `{ amount: "9.90", currency: "BRL" }` is written as `{ "$class": { "ctor": "acme.Money", "value": { "amount": "9.90", "currency": "BRL" } } }`, and that value is read as `Money.fromJSON({ amount: "9.90", currency: "BRL" })`. A reader that did not register `acme.Money` keeps the value as an unknown tag (`CLASS_REGISTERED_ONLY`).
:::

## 5.5 Values outside the model

A value that is not JSON, not a known type and not a plain object (an object whose prototype is `Object.prototype` or `null`) is outside the model: for example a function, a `WeakMap` or an instance of an application class that has no registered tag and is not a registered class (section 5.4). `SERIALIZE_ORDER` decides how each one is written.

```yaml rule
code: SERIALIZE_ORDER
requirement: MUST
text: >
  Serialization MUST try, in order: (1) the registered application types;
  (2) the `$class` form (section 5.4); (3) the core type set and the
  extension type sets the implementation supports; (4) for a value that
  does not meet `CLASS_FORM`, the result of its `toJSON` method, except
  for functions (`FUNCTION_NOT_SERIALIZED`); and (5), for any other value,
  the behavior of ECMAScript `JSON.stringify` (`OUT_OF_MODEL_JSON`).
```

```yaml rule
code: CLASS_OVER_ERROR
requirement: MUST
text: >
  An instance of a registered class (`CLASS_FORM`) MUST be serialized in
  the `$class` form, even when it is also an array or an instance of a
  type of the core type set or of an extension type set, such as a
  subclass of `Array`, `Map`, `Date` or `Error`. An instance of such a type that is not a registered
  class keeps the form of its type set.
```

```yaml rule
code: SERIALIZE_ORDER_SCOPE
requirement: MUST
text: >
  The `toJSON` step MUST NOT apply to plain objects and arrays, which are
  in the model.
```

```yaml rule
code: TOJSON_CALL
requirement: MUST
text: >
  Every call to `toJSON`, in the `$class` form and in the `toJSON` step,
  MUST pass the key as `JSON.stringify` does: the member name, the array
  index as a string, and the empty string at the root. Inside `$set` and
  `$map`, which `JSON.stringify` does not serialize, the key MUST be the
  empty string.
```

```yaml rule
code: TOJSON_RESULT
requirement: MUST
text: >
  The result of `toJSON` MUST be serialized as ECSON, so that a `Date`
  inside it becomes `$date`, but it MUST NOT go through the `$class` and
  `toJSON` steps again: its own `toJSON` is never called. Its members go
  through the whole order.
```

```yaml rule
code: OUT_OF_MODEL_JSON
requirement: MUST
text: >
  Values that reach the last step of `SERIALIZE_ORDER` MUST be serialized
  as `JSON.stringify` does. A `Number`, `String`, `Boolean` or `BigInt`
  object is unboxed, and the primitive is serialized as ECSON (so
  `Object(1n)` becomes `$bigint`). Any other object becomes a plain object
  with its own enumerable string-keyed properties, whose values are
  serialized as ECSON, so that a `Date` inside it becomes `$date`. A
  function, or a symbol or `undefined` in an implementation that does not
  support `$symbol` or `$undefined`, is omitted as a member of an object
  and becomes `null` elsewhere, including at the root and inside `$set`
  and `$map`.
```

```yaml rule
code: OUT_OF_MODEL_REPORT
requirement: MAY
text: >
  An implementation MAY report the values handled by
  `OUT_OF_MODEL_JSON`, with their path and reason, without failing.
```

```yaml rule
code: FUNCTION_NOT_SERIALIZED
requirement: MUST NOT
text: >
  The source code of a function MUST NOT be serialized, and a `toJSON`
  method of a function MUST NOT be called.
```

```yaml rule
code: CODE_NOT_EVALUATED
requirement: MUST NOT
text: >
  When deserializing, an implementation MUST NOT evaluate code received in
  the data.
```

:::note[Rationale]
Serializing a function means writing its source code and evaluating it on the receiving side, which is remote code execution, and it would still lose the variables the function captures. `WeakMap`, `WeakSet`, `WeakRef` and `Promise` cannot be inspected, so there is nothing to serialize.
:::
