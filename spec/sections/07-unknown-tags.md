---
spec: ecson
section: "7"
title: Unknown tags
reviewed: 2026-11-30
---

# 7. Unknown tags

A reader may receive a typed value whose tag it does not know, for example a client without BSON support receiving `{ "$oid": "..." }`.

```yaml rule
code: UNKNOWN_IGNORE_DEFAULT
requirement: MUST
text: >
  By default, an implementation MUST NOT fail when deserializing a
  typed value with an unknown tag, except as stated in `UNKNOWN_NOT_JSON`.
```

```yaml rule
code: UNKNOWN_PRESERVE
requirement: MUST
text: >
  When an unknown tag is ignored, the implementation MUST preserve the
  tag and its serialized value, so that serializing the result again
  produces the same typed value.
```

```yaml rule
code: UNKNOWN_RAW
requirement: MUST
text: >
  The serialized value of an unknown tag MUST be preserved as it is: keys
  inside it MUST NOT be unescaped and typed values inside it MUST NOT be
  interpreted.
```

```yaml rule
code: UNKNOWN_NOT_JSON
requirement: MUST
text: >
  When deserializing, an unknown tag whose value contains `NaN`, `Infinity`
  or `-Infinity`, which JSON5 input allows and JSON cannot represent, MUST
  fail, because it could not be written back unchanged
  (`UNKNOWN_PRESERVE`). Other JSON5 numbers inside it, such as `+1`, `.5`,
  `0x10` and `-0`, keep their value and are written back in JSON syntax
  (`1`, `0.5`, `16` and `0`, see `TYPE_NUMBER_ZERO_READ`).
```

```yaml rule
code: UNKNOWN_ERROR_MODE
requirement: MAY
text: >
  An implementation MAY offer a mode that fails when deserializing a
  typed value with an unknown tag.
```

:::note[Rationale]
With unconditional escaping (section 2), turning an unknown typed value into a plain object would corrupt it: on the next serialization its key would be escaped (`$oid` becomes `$$oid`) and it would stop being a typed value. Preserving unknown typed values lets intermediaries (proxies, providers, caches) pass data they do not understand without changing it.
:::

:::tip[Example]
A reader without BSON support receives `{ "id": { "$oid": "507f1f77bcf86cd799439011" } }`, keeps `id` as an opaque unknown typed value, and later serializes it back as `{ "id": { "$oid": "507f1f77bcf86cd799439011" } }`.
:::

:::note
Hosts whose JSON parser reads numbers as IEEE 754 doubles, such as ECMAScript `JSON.parse`, cannot preserve integers outside the range [-(2^53)+1, (2^53)-1] inside unknown tags ([RFC 8259, section 6](https://www.rfc-editor.org/rfc/rfc8259#section-6)). This is a limit of the host, not of ECSON.
:::
