---
spec: ecson
section: "3"
title: Built-in types
reviewed: 2026-11-30
---

# 3. Built-in types

Built-in types are the native JavaScript types that every full ECSON implementation supports. They form the **core type set**. Other types are added through extension type sets (section 4).

Each built-in type has a single serialized form, except where a type explicitly defines alternatives (such as `$date`). There are no global serialization modes.

## 3.1 `$date`

Represents a `Date` object.

```yaml rule
code: TYPE_DATE_STRING
requirement: SHOULD
text: >
  A valid date SHOULD be serialized as a string in the
  [RFC 3339](https://www.rfc-editor.org/rfc/rfc3339) format, in UTC, with
  millisecond precision and the `Z` suffix (`YYYY-MM-DDTHH:mm:ss.sssZ`).
```

```yaml rule
code: TYPE_DATE_EPOCH
requirement: MAY
text: >
  A valid date MAY be serialized as an integer number of milliseconds
  since the [Unix epoch](https://tc39.es/ecma262/#sec-time-values-and-time-range).
```

```yaml rule
code: TYPE_DATE_EPOCH_RANGE
requirement: MUST
text: >
  A valid date whose year is outside the range 0000 to 9999 MUST be
  serialized as an integer number of milliseconds since the Unix epoch,
  because RFC 3339 cannot represent it.
```

```yaml rule
code: TYPE_DATE_READ
requirement: MUST
text: >
  When deserializing `$date`, an implementation MUST accept both the
  RFC 3339 string form and the integer epoch form.
```

```yaml rule
code: TYPE_DATE_READ_STRICT
requirement: MUST
text: >
  When deserializing `$date`, the string form MUST follow the `date-time`
  production of RFC 3339, section 5.6, with these differences: a leap
  second (`:60`) MUST fail, and fractions longer than milliseconds MUST be
  truncated, not rounded. Any UTC offset is accepted, and `t` and `z` are
  accepted in lowercase. A space instead of `T`, an epoch that is not an
  integer, and an epoch outside plus or minus 8.64e15 milliseconds (the
  ECMAScript time range) MUST fail (`TYPEDEF_VALIDATE`).
```

```yaml rule
code: TYPE_DATE_INVALID
requirement: MUST
text: >
  An invalid date (a `Date` whose time value is `NaN`) MUST be serialized
  as `{ "$date": null }`, and `{ "$date": null }` MUST be deserialized as
  an invalid date.
```

:::tip[Example]
```json
{ "$date": "2024-01-15T00:00:00.000Z" }
{ "$date": 1705276800000 }
{ "$date": 8640000000000000 }
{ "$date": null }
```
The third value is the largest JavaScript date (year 275760), which only the epoch form can represent.
:::

## 3.2 `$bigint`

Represents a `BigInt` value.

```yaml rule
code: TYPE_BIGINT
requirement: MUST
text: >
  A `BigInt` MUST be serialized as a string of decimal digits, with an
  optional leading `-`, no leading `+` and no leading zeros (the value
  zero is `"0"`).
```

:::tip[Example]
`{ "$bigint": "9007199254740993" }`, `{ "$bigint": "-42" }`, `{ "$bigint": "0" }`
:::

:::note[Rationale]
A string is used instead of a JSON number because JSON parsers commonly convert numbers to IEEE 754 doubles, which lose precision beyond 2^53: only integers in the range [-(2^53)+1, (2^53)-1] are interoperable ([RFC 8259, section 6](https://www.rfc-editor.org/rfc/rfc8259#section-6)), and I-JSON recommends encoding larger integers as JSON strings ([RFC 7493, section 2.2](https://www.rfc-editor.org/rfc/rfc7493#section-2.2)).
:::

:::note
An implementation may limit the number of digits it accepts (`BIGINT_LIMIT`, section 5.2).
:::

## 3.3 `$number`

Represents the IEEE 754 values that JSON cannot express.

```yaml rule
code: TYPE_NUMBER_SPECIAL
requirement: MUST
text: >
  The number values `NaN`, `Infinity`, `-Infinity` and negative zero MUST
  be serialized as `{ "$number": "NaN" }`, `{ "$number": "Infinity" }`,
  `{ "$number": "-Infinity" }` and `{ "$number": "-0" }`, respectively.
```

```yaml rule
code: TYPE_NUMBER_PLAIN
requirement: MUST
text: >
  All other number values MUST be serialized as plain JSON numbers, never
  as `$number`.
```

```yaml rule
code: TYPE_NUMBER_ZERO_READ
requirement: MUST
text: >
  When deserializing ECSON or reading the plain JSON form, a JSON or JSON5
  number that converts to an IEEE 754 double equal to zero MUST be read as
  positive zero, including `-0`, `-0.0`, `-1e-400` and, in JSON5, `-0x0`.
  Negative zero is only read from `{ "$number": "-0" }`.
```

:::note
`TYPE_NUMBER_ZERO_READ` deliberately differs from ECMAScript `JSON.parse`, which returns negative zero for `-0` and for negative numbers that round to zero, such as `-1e-400`. ECSON writers never emit these numbers: negative zero is written as `{ "$number": "-0" }` (`TYPE_NUMBER_SPECIAL`).
:::

:::note
Scientific notation (for example `1e300` or `1.5E-7`) is already part of the JSON number grammar (RFC 8259, section 6) and needs no typed value.
:::

:::note[Rationale]
`JSON.stringify` turns `NaN` and `Infinity` into `null` and `-0` into `0`, silently changing the data. MongoDB Extended JSON solves the same problem with `$numberDouble`.
:::

## 3.4 `$undefined`

Represents `undefined`, including inside objects and arrays, where `JSON.stringify` would drop the property or replace the element with `null`.

```yaml rule
code: TYPE_UNDEFINED
requirement: MUST
text: >
  `undefined` MUST be serialized as `{ "$undefined": true }`.
```

:::tip[Example]
`{ "a": undefined, "list": [1, undefined] }` serializes as `{ "a": { "$undefined": true }, "list": [1, { "$undefined": true }] }`.
:::

## 3.5 `$regexp`

Represents a `RegExp` object.

```yaml rule
code: TYPE_REGEXP
requirement: MUST
text: >
  A `RegExp` MUST be serialized as an object with a `source` string,
  using the ECMAScript regular expression syntax, and a `flags` string
  containing only the characters `d`, `g`, `i`, `m`, `s`, `u`, `v` and `y`.
```

```yaml rule
code: TYPE_REGEXP_VALID
requirement: MUST
text: >
  When deserializing, a `$regexp` value whose `flags` repeat a character,
  or whose `source` and `flags` are rejected by ECMAScript (for example
  both `u` and `v`, or a `source` with an unbalanced `(`), MUST fail
  (`TYPEDEF_VALIDATE`), also under `TYPE_REGEXP_OPAQUE`.
```

```yaml rule
code: TYPE_REGEXP_OPAQUE
requirement: MAY
text: >
  An implementation whose host language cannot represent ECMAScript
  regular expressions MAY keep `$regexp` values as opaque values, without
  compiling `source`. It still validates `source` and `flags` against the
  ECMAScript syntax (`TYPE_REGEXP_VALID`), so that every reader accepts
  the same values.
```

:::tip[Example]
`{ "$regexp": { "source": "^foo", "flags": "i" } }`
:::

## 3.6 `$symbol`

Represents a `Symbol`.

```yaml rule
code: TYPE_SYMBOL_UNIQUE
requirement: MUST
text: >
  A symbol that is not in the global symbol registry MUST be serialized
  as a string with its description (`""` when it has none), and MUST be
  deserialized as a new symbol with that description.
```

```yaml rule
code: TYPE_SYMBOL_REGISTERED
requirement: MUST
text: >
  A symbol in the global symbol registry MUST be serialized as an object
  `{ "for": key }`, where `key` is its registry key, and MUST be
  deserialized as the registered symbol for that key (`Symbol.for(key)`).
```

```yaml rule
code: TYPE_SYMBOL_WELL_KNOWN
requirement: MUST
text: >
  Serializing a well-known symbol (such as `Symbol.iterator`) MUST fail.
```

:::tip[Example]
| Value | Serialized |
|---|---|
| `Symbol("id")` | `{ "$symbol": "id" }` |
| `Symbol()` | `{ "$symbol": "" }` |
| `Symbol.for("app.key")` | `{ "$symbol": { "for": "app.key" } }` |
:::

:::note
Deserializing a registered symbol adds its key to the global symbol registry, where some engines keep it until the process ends. An implementation may limit the length and the number of the registry keys it reads (`SYMBOL_REGISTRY_LIMIT`, section 5.2).
:::

## 3.7 `$set`

Represents a `Set`.

```yaml rule
code: TYPE_SET
requirement: MUST
text: >
  A `Set` MUST be serialized as an array of its values, serialized
  recursively, in iteration order. Deserialization MUST preserve that order.
```

:::tip[Example]
`{ "$set": ["a", "b", { "$date": "2024-01-15T00:00:00.000Z" }] }`
:::

## 3.8 `$map`

Represents a `Map`.

```yaml rule
code: TYPE_MAP
requirement: MUST
text: >
  A `Map` MUST be serialized as an array of `[key, value]` pairs, both
  serialized recursively, in iteration order. Keys MAY be any ECSON value.
  Deserialization MUST preserve that order.
```

```yaml rule
code: TYPE_SET_MAP_DUPLICATES
requirement: MUST
text: >
  When deserializing, a `$set` with two equal values, or a `$map` with two
  equal keys, MUST fail (`TYPEDEF_VALIDATE`). Equality is ECMAScript
  `SameValueZero` on the deserialized values: primitives compare by value
  (`$bigint`, `$undefined`, numbers, where `NaN` equals `NaN` and `-0`
  equals `0`, strings, booleans, `null`, and registered symbols with the
  same key), while objects (plain objects, arrays and every other typed
  value, such as `$date`, `$regexp`, `$set` and Temporal types) and unique
  symbols are never equal to each other.
```

:::tip[Example]
`{ "$map": [["key", 42], [{ "$date": "2024-01-15T00:00:00.000Z" }, "a date key"], [{ "id": 1 }, "an object key"]] }`

`{ "$set": [{ "$date": 0 }, { "$date": 0 }] }` is valid: the two dates are distinct objects. `{ "$set": [1, 1] }`, `{ "$set": [0, { "$number": "-0" }] }` and `{ "$set": [{ "$bigint": "1" }, { "$bigint": "1" }] }` fail.
:::

:::note
An implementation that keeps Temporal values as opaque strings (`TYPE_TEMPORAL_OPAQUE`) still treats them as distinct objects, so that its result does not depend on the host.
:::

## 3.9 `$bytes`

Represents binary data: `ArrayBuffer`, Node.js `Buffer` and the typed array family.

```yaml rule
code: TYPE_BYTES
requirement: MUST
text: >
  Binary data MUST be serialized as an object with a `type` string and a
  `data` string containing the bytes in Base64, as defined in
  [RFC 4648, section 4](https://www.rfc-editor.org/rfc/rfc4648#section-4),
  with padding.
```

```yaml rule
code: TYPE_BYTES_VALID
requirement: MUST
text: >
  A `$bytes` value whose `data` is not Base64 with padding (without spaces,
  and with zero padding bits), or whose number of bytes is not a multiple
  of the element size of its `type`, MUST fail (`TYPEDEF_VALIDATE`).
```

```yaml rule
code: TYPE_BYTES_TYPES
requirement: MUST
text: >
  `type` MUST be one of `ArrayBuffer`, `Buffer`, `Int8Array`, `Uint8Array`,
  `Uint8ClampedArray`, `Int16Array`, `Uint16Array`, `Int32Array`,
  `Uint32Array`, `Float16Array`, `Float32Array`, `Float64Array`,
  `BigInt64Array` or `BigUint64Array`.
```

```yaml rule
code: TYPE_BYTES_LITTLE_ENDIAN
requirement: MUST
text: >
  Typed arrays with elements larger than one byte MUST be serialized
  with each element in little-endian byte order, regardless of the host
  platform.
```

```yaml rule
code: TYPE_BYTES_FALLBACK
requirement: MAY
text: >
  An implementation that cannot represent the given `type` MAY
  deserialize the value as a plain byte sequence (for example, `Buffer`
  as `Uint8Array` outside Node.js).
```

:::tip[Example]
```json
{ "$bytes": { "type": "Uint8Array",   "data": "c3VyZS4=" } }
{ "$bytes": { "type": "Float32Array", "data": "AACAPw==" } }
```
The second value is `new Float32Array([1])`, whose bytes are `00 00 80 3F` in little-endian order.
:::

:::note[Rationale]
Typed arrays use the byte order of the host platform. Without a fixed byte order, the same `Float32Array` would serialize to different bytes on different machines.

`$binary` is intentionally not used as a tag here, to avoid collision with the MongoDB Extended JSON `$binary`, which carries BSON subtype semantics. BSON binary data is covered by the BSON type set (section 4).
:::

## 3.10 Temporal types

Represent the [ECMAScript Temporal](https://tc39.es/proposal-temporal/) types, part of ECMAScript since ES2026.

```yaml rule
code: TYPE_TEMPORAL
requirement: MUST
text: >
  Temporal values MUST be serialized as strings, using the tag for their
  type from the table below and the string format that ECMAScript
  Temporal's `toString()` produces with default options, which follows
  [RFC 9557](https://www.rfc-editor.org/rfc/rfc9557).
```

| Temporal type | Tag | Example |
|---|---|---|
| `Temporal.Instant` | `$instant` | `{ "$instant": "2024-01-15T00:00:00Z" }` |
| `Temporal.ZonedDateTime` | `$zoneddatetime` | `{ "$zoneddatetime": "2024-01-15T12:30:00-03:00[America/Sao_Paulo]" }` |
| `Temporal.PlainDateTime` | `$plaindatetime` | `{ "$plaindatetime": "2024-01-15T12:30:00" }` |
| `Temporal.PlainDate` | `$plaindate` | `{ "$plaindate": "2024-01-15" }` |
| `Temporal.PlainTime` | `$plaintime` | `{ "$plaintime": "12:30:00" }` |
| `Temporal.PlainYearMonth` | `$plainyearmonth` | `{ "$plainyearmonth": "2024-01" }` |
| `Temporal.PlainMonthDay` | `$plainmonthday` | `{ "$plainmonthday": "01-15" }` |
| `Temporal.Duration` | `$duration` | `{ "$duration": "P1Y2M3DT4H5M6S" }` |

:::tip[Example: canonical strings]
| Tag | Accepted | Rejected |
|---|---|---|
| `$instant` | `2024-01-15T00:00:00Z`, `2024-01-15T00:00:00.5Z` | `2024-01-15T00:00:00.000Z`, `2024-01-15T00:00:00.500Z`, `2024-01-15T00:00:00+00:00` |
| `$plaindate` | `2024-01-15`, `2024-01-15[u-ca=hebrew]` | `20240115`, `2024-01-15[u-ca=iso8601]` |
| `$plainyearmonth` | `2024-01` | `2024-01-01`, `2024-01[u-ca=iso8601]` |
| `$duration` | `PT0S`, `PT1.5S` | `P0D`, `PT1.50S` |
:::

```yaml rule
code: TYPE_TEMPORAL_OPAQUE
requirement: MAY
text: >
  An implementation whose host language has no equivalent for a Temporal
  type MAY keep its value as an opaque string.
```

```yaml rule
code: TYPE_TEMPORAL_SYNTAX
requirement: MUST
text: >
  When deserializing, a Temporal string MUST be a string that `toString()`
  with default options can produce for its type, whether the
  implementation has native Temporal or keeps opaque strings. Other
  strings that `Temporal.*.from()` accepts, such as `20240115` for a
  `$plaindate` or `2024-01-15T00:00:00.000Z` for an `$instant`, MUST fail
  (`TYPEDEF_VALIDATE`).
```

```yaml rule
code: TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY
requirement: MUST
text: >
  `$plainyearmonth` and `$plainmonthday` values MUST use the ISO 8601
  calendar. Serialization MUST fail for values in other calendars, and
  deserialization MUST fail for strings with any calendar annotation,
  including `[u-ca=iso8601]`, which `toString()` never writes.
```

:::note[Rationale]
For these two types in a non-ISO calendar, `toString()` writes a reference ISO day (`$plainyearmonth`, for example `2024-01-11[u-ca=hebrew]`) or a reference ISO year (`$plainmonthday`, for example `1972-09-22[u-ca=chinese]`) computed by the calendar, which an implementation that keeps Temporal values as opaque strings cannot compute. Restricting them to the ISO calendar keeps the round trip identical in every implementation. Other Temporal types keep any calendar.
:::

:::note
Non-ISO calendars appear as an annotation, for example `2024-01-15[u-ca=hebrew]` (except for `$plainyearmonth` and `$plainmonthday`, see `TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY`). Values keep the full precision of Temporal (up to nanoseconds).
:::

