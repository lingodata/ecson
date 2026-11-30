---
spec: ecson
section: "8"
title: Conformance and interoperability
reviewed: 2026-11-30
---

# 8. Conformance and interoperability

## 8.1 Conformance levels

| Level | Requirements |
|---|---|
| **Structural** | All rules in sections 1, 2, 5, 6 and 7, with support for any subset of the core types |
| **Core** | Structural, plus every type in section 3 |
| **Type set** | Core, plus every type of one official extension type set (section 4), for example "Core + BSON", "Core + References" or "Core + Error" |

:::note
A structural implementation that knows no type at all still passes data through without changing it, because unknown typed values are preserved (section 7). This makes small implementations in other languages safe to use as intermediaries.
:::

:::note
The Structural level includes sections 5.4 and 5.5, which name ECMAScript mechanisms. Implementations in other languages meet them with the equivalent mechanisms of their language (section 5), and write and read the same forms, such as `$class` with `ctor` and `value`.
:::

```yaml rule
code: CONFORMANCE_DECLARE
requirement: MUST
text: >
  An implementation MUST state which conformance level it meets and, for
  the structural level, which core types it supports. An implementation
  in a host language other than ECMAScript MUST also state which
  mechanisms of its language stand for `toJSON`, the static `fromJSON`
  and the behavior of `JSON.stringify` (section 5).
```

## 8.2 JSON5 input

ECSON output is always standard JSON (`OUTPUT_JSON`). Input may also come from humans, for example in configuration files.

```yaml rule
code: JSON5_INPUT
requirement: SHOULD
text: >
  Deserializers SHOULD accept [JSON5](https://spec.json5.org/) input.
  Typed value detection and escaping MUST work identically for JSON and
  JSON5 input.
```

:::tip[Example]
```json5
{
  createdAt: { $date: "2024-01-15T00:00:00.000Z" }, // unquoted key, comment
  tags: { $set: ["a", "b",] },                       // trailing comma
}
```
:::

## 8.3 Media type

```yaml rule
code: MEDIA_TYPE
requirement: SHOULD
text: >
  ECSON content exchanged over protocols that carry media types (such as
  HTTP) SHOULD be labeled `application/vnd.ecson+json`.
```

:::note[Rationale]
The `+json` structured syntax suffix ([RFC 6839](https://www.rfc-editor.org/rfc/rfc6839)) tells generic clients that the content is valid JSON. The vendor tree (`vnd.`) does not require standardization; if ECSON becomes an IETF specification, the media type may become `application/ecson+json`.
:::

## 8.4 MongoDB Extended JSON

ECSON is not MongoDB Extended JSON, but they overlap:

- the core `$date` string form equals the MongoDB relaxed form for years 1970 to 9999;
- the BSON type set (section 4.1) uses the exact MongoDB canonical forms;
- MongoDB numeric wrappers (`$numberLong`, `$numberInt`, `$numberDouble`) are not ECSON tags and are preserved as unknown tags.

## 8.5 Versioning

```yaml rule
code: SPEC_SEMVER
requirement: MUST
text: >
  This specification MUST be versioned independently of the other
  specifications of the LingoData family, following
  [Semantic Versioning 2.0.0](https://semver.org/).
```

:::note
While this specification is in a `0.x` version, any release may contain incompatible changes, as allowed by Semantic Versioning. Version `1.0.0` is reserved for when the reference implementation and the conformance test suite validate the specification.
:::
