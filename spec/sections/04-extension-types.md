---
spec: ecson
section: "4"
title: Extension type sets
reviewed: 2026-11-30
---

# 4. Extension type sets

A **type set** is a named group of tags with their serialized forms. The core type set (section 3) contains the native JavaScript types. **Official extension type sets**, defined in this section, cover types from other ecosystems and native types that are not in the core type set, such as errors. Implementations decide how to package each set.

```yaml rule
code: TYPESET_OPTIONAL
requirement: MAY
text: >
  An implementation MAY support any official extension type set, in
  whole. Partial support of a set is not compliant with that set.
```

## 4.1 BSON type set

Covers the BSON types used by MongoDB that are not native JavaScript types. Its forms are identical to [MongoDB Extended JSON v2](https://github.com/mongodb/specifications/blob/master/source/extended-json/extended-json.md), so that ECSON values can be exchanged with MongoDB tools.

```yaml rule
code: BSON_FORMS
requirement: MUST
text: >
  The BSON type set MUST use the tags and forms in the table below, which
  are identical to the
  [canonical format](https://github.com/mongodb/specifications/blob/master/source/extended-json/extended-json.md)
  of MongoDB Extended JSON v2.
```

| BSON type | Form |
|---|---|
| ObjectId | `{ "$oid": "507f1f77bcf86cd799439011" }`: 24 hexadecimal characters, big-endian bytes |
| Binary | `{ "$binary": { "base64": "c3VyZS4=", "subType": "00" } }`: Base64 with padding, subtype as a 1 or 2 digit hexadecimal string |
| Decimal128 | `{ "$numberDecimal": "9.99" }` |
| Timestamp | `{ "$timestamp": { "t": 1678886400, "i": 1 } }`: non-negative integers |
| MinKey | `{ "$minKey": 1 }` |
| MaxKey | `{ "$maxKey": 1 }` |

```yaml rule
code: BSON_HEX_CASE
requirement: MUST
text: >
  Writers MUST emit hexadecimal strings (`$oid`, `subType`) in lowercase,
  and readers MUST accept them in any case.
```

```yaml rule
code: BSON_DECIMAL_EXACT
requirement: MUST
text: >
  When deserializing, a `$numberDecimal` string MUST follow the string
  syntax of the
  [MongoDB Decimal128 specification](https://github.com/mongodb/specifications/blob/master/source/bson-decimal128/decimal128.md)
  (`e` or `E` for the exponent; `Inf`, `Infinity` and `NaN` in any case)
  and MUST represent a Decimal128 exactly: clamping and rounding that do
  not change the value are allowed, and a string that needs inexact
  rounding, overflows or underflows MUST fail (`TYPEDEF_VALIDATE`).
```

```yaml rule
code: BSON_DECIMAL_CANONICAL
requirement: MUST
text: >
  Writers MUST emit the canonical Decimal128 string of the MongoDB
  Decimal128 specification (for example, `1e3` is written as `1E+3`).
```

```yaml rule
code: BSON_READ_CANONICAL_DATE
requirement: MAY
text: >
  A reader that supports the BSON type set MAY also accept the MongoDB
  canonical date form `{ "$date": { "$numberLong": "<milliseconds>" } }`
  when deserializing. Writers MUST NOT emit it: dates are always written
  in the core `$date` form (section 3.1).
```

:::note
Other MongoDB Extended JSON tags, such as `$numberLong`, `$numberInt` and `$numberDouble`, are not part of the BSON type set: in ECSON they are covered by plain JSON numbers, `$bigint` and `$number`. A reader without support for them preserves them as unknown tags (section 7).
:::

## 4.2 References type set

Covers references from one value to another resource: links to anything addressable by a URI, and references to resources in the same data source.

```yaml rule
code: REF_TAG
requirement: MUST
text: >
  The References type set MUST use the tag `$rel`, whose value is one of
  the forms in the table below, or `null` for an empty reference: a single
  reference that points to nothing.
```

| Form | Value | Example |
|---|---|---|
| URI | a string with a URI ([RFC 3986, section 3](https://www.rfc-editor.org/rfc/rfc3986#section-3)), either a URL or a URN, with an optional fragment | `{ "$rel": "urn:isbn:9780262033848" }` |
| Link header | a string with the value of an HTTP `Link` header field ([RFC 8288, section 3](https://www.rfc-editor.org/rfc/rfc8288#section-3)), with one or more links | `{ "$rel": "<https://api.example.com/users/42>; rel=\"author\", <https://api.example.com/users/7>; rel=\"editor\"" }` |
| Link object | an object with an `href` URI string and, optionally, `rel` and the target attributes of [RFC 9264, section 4.2](https://www.rfc-editor.org/rfc/rfc9264#section-4.2) (`type`, `title`, `hreflang` and others) | `{ "$rel": { "href": "https://api.example.com/users/42", "rel": "author", "type": "application/vnd.ecson+json", "title": "Ana", "hreflang": ["pt-BR"] } }` |
| Collection object | an object with a `collection` name and either an `id` or an `ids` array | `{ "$rel": { "collection": "tags", "ids": ["promo", "delivery"] } }` |
| Array | an array of URI strings, link objects and collection objects, for several references | `{ "$rel": ["https://example.com/a", { "href": "https://example.com/b", "rel": "related" }, { "collection": "products", "id": "p1" }] }` |

```yaml rule
code: REF_STRING_FORMS
requirement: MUST
text: >
  A string value starting with `<` MUST be interpreted as a Link header
  value; any other string MUST be interpreted as a URI
  ([RFC 3986, section 3](https://www.rfc-editor.org/rfc/rfc3986#section-3)).
  A string that is not a URI, such as a relative reference (`/users/42`)
  or the empty string, makes the value malformed.
```

```yaml rule
code: REF_OBJECT_FORMS
requirement: MUST
text: >
  An object value with an `href` member MUST be interpreted as a link
  object, and an object value with a `collection` member as a collection
  object. An object with both, or with neither, is malformed.
```

```yaml rule
code: REF_ARRAY
requirement: MUST
text: >
  An array value MUST contain only URI strings, link objects and
  collection objects, in any combination; it MUST NOT contain Link header
  strings, which already represent several links, nor nested arrays.
```

```yaml rule
code: REF_EMPTY
requirement: MUST
text: >
  An empty array value and a collection object with an empty `ids` array
  MUST be accepted as zero references: a list that has no references,
  which is not the same as `null`, the empty reference of `REF_TAG`. With
  an empty `ids`, `data`, when present, is an empty array.
```

```yaml rule
code: REF_COLLECTION_ID
requirement: MUST
text: >
  The `id` of a collection object, and each element of `ids`, MUST be an
  ECSON value other than `null`, `$undefined`, a boolean, an array or a
  plain object, such as a string, a number, a `$bigint` or an `$oid`.
  Other values make the collection object malformed.
```

```yaml rule
code: REF_LINK_ATTRIBUTES
requirement: MUST
text: >
  The members of a link object MUST have the JSON types of RFC 9264,
  section 4.2: `href`, `rel`, `title`, `type` and `media` are strings;
  attributes whose name ends with `*` are arrays of objects with a `value`
  string, an optional `language` string and no other members; `hreflang`
  and the other attributes, including extension attributes, are arrays of
  strings. Other types make the link object malformed.
```

```yaml rule
code: REF_COLLECTION_DATA
requirement: MAY
text: >
  A collection object MAY include a `data` member with a snapshot of the
  referenced data: an object (or `null`, when not found) for `id`, or an
  array in the same order as `ids`. The `data` member is not part of the
  reference: writers that store references MUST ignore it.
```

:::tip[Example: several references]
| Case | Value |
|---|---|
| several Resources of one Collection | `{ "$rel": { "collection": "tags", "ids": ["promo", "delivery"] } }` |
| several links in one string | `{ "$rel": "<https://example.com/u/42>; rel=\"author\", <https://example.com/u/7>; rel=\"editor\"" }` |
| several links as objects | `{ "$rel": [{ "href": "https://example.com/u/42", "rel": "author" }, { "href": "https://example.com/u/7", "rel": "editor" }] }` |
| Resources of different Collections | `{ "$rel": [{ "collection": "products", "id": "p1" }, { "collection": "services", "id": "s9" }] }` |
:::

```yaml rule
code: REF_COLLECTION_SAME_SOURCE
requirement: MUST
text: >
  A collection object MUST refer to Resources stored in the same data
  source as the value that contains it. References to anything else MUST
  use a URI, Link header or link object form.
```

:::note
The link object follows the JSON link target object of RFC 9264, with one addition and two restrictions. The addition is an optional `rel` member, a registered relation type name or a URI, because a single reference has no enclosing link context object to carry the relation type. The restrictions: `href` is a URI, not a relative reference (RFC 9264 only says it SHOULD NOT be one), because a value has no base URI to resolve it against; and the objects of attributes ending with `*` have no members other than `value` and `language`.
:::

:::note[Rationale]
The URI and Link header forms reuse existing standards for links, including the IANA link relations registry, so references to external resources need no new vocabulary. The collection object covers the common case of references inside the same data source, which a Provider can resolve without network access.
:::

## 4.3 Error type set

Covers ECMAScript error objects.

```yaml rule
code: ERROR_FORM
requirement: MUST
text: >
  An error MUST be serialized under the tag `$error` as an object with a
  `name` string and a `message` string, and MAY include `cause` (any
  ECSON value), `errors` (an array of ECSON values, for `AggregateError`
  and for any other error whose own `errors` property is an array),
  `stack` (a string) and `props` (an object with the own enumerable
  properties of the error other than `name`, `message`, `cause`, `errors`
  and `stack`, such as `code`, serialized as ECSON). Other members MUST
  fail (`TYPEDEF_VALIDATE`).
```

```yaml rule
code: ERROR_NATIVE
requirement: MUST
text: >
  When deserializing, an implementation MUST create the native error type
  named by `name` when it is one of `Error`, `EvalError`, `RangeError`,
  `ReferenceError`, `SyntaxError`, `TypeError`, `URIError` or
  `AggregateError`, and MUST otherwise create an `Error` whose `name` is
  the received `name`.
```

```yaml rule
code: ERROR_ERRORS_READ
requirement: MUST
text: >
  When deserializing, an error whose `name` is `AggregateError` and that
  has no `errors` MUST fail (`TYPEDEF_VALIDATE`). An `errors` in an error
  with another `name` MUST be restored as an own property `errors` of the
  created error.
```

```yaml rule
code: ERROR_STACK_READ
requirement: MUST
text: >
  When deserializing, a received `stack` MUST replace the `stack` of the
  created error.
```

```yaml rule
code: ERROR_PROPS
requirement: MUST
text: >
  When deserializing, the members of `props` MUST be restored as own
  properties of the error.
```

```yaml rule
code: ERROR_PROPS_KEYS
requirement: MUST
text: >
  A `props` with the key `name`, `message`, `cause`, `errors` or `stack`
  MUST fail (`TYPEDEF_VALIDATE`). An empty `props` is valid.
```

:::note
Restoring one of these keys from `props` would overwrite a member of the error.
:::

```yaml rule
code: ERROR_STACK_OPT_IN
requirement: SHOULD NOT
text: >
  Implementations SHOULD NOT serialize `stack` unless the application
  asks for it.
```

:::tip[Example]
`{ "$error": { "name": "TypeError", "message": "amount must be a string", "cause": { "$error": { "name": "Error", "message": "invalid input" } } } }`

`{ "$error": { "name": "Error", "message": "file not found", "props": { "code": "ENOENT", "path": "/tmp/a.txt" } } }`

`{ "$error": { "name": "AggregateError", "message": "2 uploads failed", "errors": [{ "$error": { "name": "Error", "message": "timeout" } }, { "$error": { "name": "RangeError", "message": "file too large" } }] } }`
:::

:::note
A missing `cause` and a `cause` of `{ "$undefined": true }` are different (`TYPE_UNDEFINED`): the first is an error without a `cause` property, the second an error whose own `cause` property is `undefined`, as `new Error("x", { cause: undefined })` creates.
:::

:::caution[Security]
Stack traces expose file paths and internal structure of the sender. Sending them should be opt-in.
:::
