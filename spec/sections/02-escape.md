---
spec: ecson
section: "2"
title: Escape convention
reviewed: 2026-11-30
---

# 2. Escape convention

Plain objects in user data may contain keys starting with `$`. To keep them distinguishable from typed values, ECSON escapes every such key, regardless of which tags are registered.

```yaml rule
code: ESCAPE_SERIALIZE
requirement: MUST
text: >
  When serializing a plain object, every key starting with `$`
  MUST be prefixed with an additional `$`.
```

```yaml rule
code: ESCAPE_DESERIALIZE
requirement: MUST
text: >
  When deserializing a plain object, every key starting with `$$`
  MUST have one leading `$` removed.
```

```yaml rule
code: ESCAPE_NOT_TYPED
requirement: MUST
text: >
  An object whose single key starts with `$$` MUST be treated as an
  escaped plain object, never as a typed value.
```

```yaml rule
code: DUPLICATE_KEYS
requirement: MUST
text: >
  When a JSON object has the same key more than once, the last one MUST
  be used, as ECMAScript `JSON.parse` does. This happens before
  `TYPED_VALUE` and `TYPED_PLAIN_OTHERWISE` count the keys, so
  `{ "$date": 0, "$date": 1 }` is a typed value with the form `1`.
```

```yaml rule
code: ESCAPE_COLLISION
requirement: MUST
text: >
  When two keys of a plain object become equal after removing the escape
  (such as `$$a` and `$a`), deserialization MUST fail.
```

```yaml rule
code: PROTO_OWN_PROPERTY
requirement: MUST
text: >
  In hosts where the key `__proto__` sets the prototype of an object, such
  as ECMAScript, a deserialized key `__proto__` MUST become an own
  property, never the prototype.
```

:::tip[Example]
| Value | Serialized |
|---|---|
| `{ "$price": 10 }` (plain object) | `{ "$$price": 10 }` |
| `{ "$$price": 10 }` (plain object) | `{ "$$$price": 10 }` |
| `{ "$price": 10, "name": "x" }` (plain object) | `{ "$$price": 10, "name": "x" }` |
| `new Date(0)` (typed value) | `{ "$date": "1970-01-01T00:00:00.000Z" }` |
:::

