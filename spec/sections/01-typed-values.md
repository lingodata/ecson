---
spec: ecson
section: "1"
title: Typed values
reviewed: 2026-11-30
---

# 1. Typed values

ECSON represents values that JSON cannot express natively (dates, big integers, sets, maps, binary data and others) as **typed values**: small JSON objects whose single key names the type.

## 1.1 Output format

```yaml rule
code: OUTPUT_JSON
requirement: MUST
text: >
  Every ECSON serialization MUST be a valid JSON text as defined in
  [RFC 8259](https://www.rfc-editor.org/rfc/rfc8259).
```

## 1.2 Definition

```yaml rule
code: TYPED_VALUE
requirement: MUST
text: >
  A JSON object with exactly one key, where that key starts with a single
  `$` (and not with `$$`), MUST be interpreted as a typed value. The key is
  the **tag** and its value is the serialized form of the type.
```

```yaml rule
code: TYPED_PLAIN_OTHERWISE
requirement: MUST
text: >
  Any other JSON object (with zero or more than one key, or whose single
  key does not start with a single `$`) MUST be interpreted as a plain
  object, never as a typed value.
```

:::tip[Example]
| JSON | Interpretation |
|---|---|
| `{ "$date": "2024-01-15T00:00:00.000Z" }` | typed value, tag `$date` |
| `{ "$date": "2024-01-15T00:00:00.000Z", "x": 1 }` | plain object with keys `$date` (escaped on output, see section 2) and `x` |
| `{ "$$date": "text" }` | escaped plain object with key `$date` (see section 2) |
| `{ "date": "2024-01-15" }` | plain object |
:::

## 1.3 Recursion

```yaml rule
code: RECURSION
requirement: MUST
text: >
  Serialization and deserialization MUST be recursive: typed values MAY
  contain other typed values and plain objects, and the escape convention
  (section 2) MUST be applied to every plain object at any depth, including
  plain objects inside typed values.
```

:::tip[Example]
```json
{
  "$map": [
    ["createdAt", { "$date": "2024-01-15T00:00:00.000Z" }],
    ["tags",      { "$set": ["a", "b"] }],
    ["meta",      { "$$source": "import" }]
  ]
}
```
:::

## 1.4 Key order and canonical form

```yaml rule
code: KEY_ORDER_PRESERVE
requirement: MUST
text: >
  When serializing a plain object, an implementation MUST emit its keys in
  the enumeration order of the source object in the host language.
```

```yaml rule
code: CANONICAL_JCS
requirement: MAY
text: >
  An implementation MAY offer a canonical serialization mode. In canonical
  mode, the output MUST follow the JSON Canonicalization Scheme (JCS)
  defined in [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785), applied
  after ECSON serialization, and MUST fail for strings, including object
  keys, with lone UTF-16 surrogates, which RFC 8785 does not allow.
```

