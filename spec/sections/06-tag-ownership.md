---
spec: ecson
section: "6"
title: Tag ownership and namespaces
reviewed: 2026-11-30
---

# 6. Tag ownership and namespaces

Every tag must mean the same thing to every reader. This section defines who may define a tag.

```yaml rule
code: TAG_RESERVED
requirement: MUST NOT
text: >
  A tag defined by the core type set, by an official extension type set or
  by section 5 (`$class`) MUST NOT be redefined, overridden or given
  another form by any other type set or application.
```

```yaml rule
code: TAG_UNNAMESPACED_RESERVED
requirement: MUST NOT
text: >
  Applications MUST NOT define tags without a `.` (such as `$money`):
  those tags are reserved for this specification.
```

```yaml rule
code: TAG_NAMESPACE
requirement: SHOULD
text: >
  Application-defined tags SHOULD use a namespace followed by `.` and the
  type name, such as `$acme.money`, where the namespace identifies the
  application or organization.
```

```yaml rule
code: TAG_GRAMMAR
requirement: MUST
text: >
  A tag that contains a `.` MUST be `$` followed by two or more non-empty
  segments separated by `.`, and its first segment MUST NOT start with `$`
  (a key starting with `$$` is never a tag, `ESCAPE_NOT_TYPED`). Segments
  MUST NOT contain white space (Unicode property `White_Space`), control
  or invisible format characters (general categories `Cc` and `Cf`, such
  as U+200B and U+202E) or lone surrogates; any other character, including
  non-ASCII letters, is allowed. The last
  segment is the type name, and the segments before it form the
  **namespace**: in `$acme.billing.money`, the namespace is `acme.billing`.
  Tags such as `$acme.`, `$.money`, `$a..b` and `$acme. money` are
  malformed.
```

```yaml rule
code: TAG_MALFORMED_READ
requirement: MUST
text: >
  When deserializing, a typed value whose tag is malformed MUST be handled
  as an unknown tag (section 7).
```

```yaml rule
code: TAG_DOLLAR_ONLY
requirement: MUST
text: >
  The tag `$`, made only of `$`, is not defined by this specification and
  MUST NOT be defined by applications (`TAG_UNNAMESPACED_RESERVED`). When
  deserializing, it MUST be handled as an unknown tag (section 7).
```

:::tip[Example: redefining a core tag]
MongoDB writes dates in its canonical format as `{ "$date": { "$numberLong": "1705276800000" } }`. If a type set redefined `$date` to emit that form, a reader with only the core type set would find a known tag with an unexpected value and would fail or misread it. Under `TAG_RESERVED`, writers always emit the core `$date` form; the BSON type set may only accept the MongoDB form when reading (`BSON_READ_CANONICAL_DATE`).
:::

:::tip[Example: application tags]
An e-commerce application defines `{ "$money": { "amount": "10.50", "currency": "BRL" } }`. If a future ECSON version defines an official `$money` with another form, the stored data becomes ambiguous; if another application also defines `$money`, data from both mixes in the same store. With `$shop.money` and `$acme.money`, neither collides with the specification nor with each other.
:::

