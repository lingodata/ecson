# Problems found in the ECSON 0.2.0 spec

Ambiguities, gaps and contradictions found during the reference implementation. The spec was not changed by the implementation. Each item: file, rule, problem, interpretation followed (the most conservative, marked in the code by the rule code) and proposal. Items resolved by the author in the spec have the **Status** line.

## 1. Section 6 outside the conformance levels

- **File:** `08-conformance.md`, `06-tag-ownership.md`
- **Rules:** `CONFORMANCE_DECLARE`, `TAG_RESERVED`, `TAG_UNNAMESPACED_RESERVED`, `TAG_NAMESPACE`
- **Problem:** the Structural level cites sections 1, 2, 5 and 7; Core adds 3. Section 6 is in no level.
- **Interpretation:** section 6 is part of Core (guidance from the coordinator).
- **Proposal:** include section 6 in the Structural level ("All rules in sections 1, 2, 5, 6 and 7").
- **Status:** resolved by the spec on 2026-11-13 (`08-conformance.md`, 8.1: Structural cites sections 1, 2, 5, 6 and 7). The conformance declaration and the READMEs were adjusted.

## 2. Values outside the model

- **File:** `03-built-in-types.md`, `05-type-definitions.md`
- **Rules:** none (gap)
- **Problem:** the spec does not say what to do with values that are not JSON, not known types and not plain objects: functions, class instances, `Error`, `WeakMap`, `DataView`, objects with a `Symbol` key, wrapped primitives (`new String`). It also does not say whether `toJSON` applies.
- **Interpretation:** serialization fails (implementation code `VALUE_OUT_OF_MODEL`). A plain object is one with prototype `Object.prototype` or `null`. `toJSON` is ignored.
- **Proposal:** rule `VALUE_OUT_OF_MODEL` (MUST fail) and a host-side definition of "plain object" in section 0.3.
- **Status:** resolved by the spec on 2026-11-13, with a different decision: sections 5.4 (`CLASS_FORM`, `CLASS_IDENTIFIER`, `CLASS_REGISTERED_ONLY`) and 5.5 (`SERIALIZE_ORDER`, `OUT_OF_MODEL_JSON`, `OUT_OF_MODEL_REPORT`, `FUNCTION_NOT_SERIALIZED`) and the `$error` set (4.3). Serialization no longer fails: it follows the order and, at the end, the behavior of `JSON.stringify`. `VALUE_OUT_OF_MODEL` remained only for the `decode` of trees that are not JSON. Open points of the new wording in items 23 to 26.

## 3. Unknown tags: the inner value is raw

- **File:** `07-unknown-tags.md`, `05-type-definitions.md`
- **Rules:** `UNKNOWN_PRESERVE`, `PLAIN_FORM_CUSTOM`, `RECURSION`
- **Problem:** `RECURSION` says to apply the escape to every plain object "inside typed values"; for an unknown tag, the reader does not know what a plain object inside it is. Unescaping `$$` inside it and re-escaping afterwards would work for objects, but not for forms that use `$$` with another meaning, and it would interpret inner tags that may not be ECSON.
- **Interpretation:** the inner value is preserved raw and opaque: no unescaping of `$$`, no interpretation of inner tags. The plain JSON form of an unknown tag is that raw value.
- **Proposal:** say in `UNKNOWN_PRESERVE` that the serialized value is preserved "as is, without unescaping or interpreting nested values", and in `PLAIN_FORM_CUSTOM` that the plain JSON form of an unknown tag is the raw value.
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `07-unknown-tags.md`: `UNKNOWN_RAW`; `PLAIN_FORM_CUSTOM` already said unknown tags use the default form). The implementation already followed the rule; vectors marked with `UNKNOWN_RAW`.

## 4. `$date`: strict RFC 3339 reading

- **File:** `03-built-in-types.md`
- **Rules:** `TYPE_DATE_READ`, `TYPE_DATE_STRING`
- **Problem:** "accept the RFC 3339 string form" does not say whether offsets other than `Z`, fractions with more than 3 digits, lowercase letters (`t`, `z`) or a leap second (`:60`) are accepted.
- **Interpretation:** strict RFC 3339 section 5.6: any offset, a fraction of any length truncated (not rounded) to milliseconds, lowercase `t`/`z` accepted (RFC note), a space in place of `T` rejected, second `60` rejected (`Date` cannot represent it). The resulting instant must fit in ±8.64e15 ms.
- **Proposal:** make these choices explicit in `TYPE_DATE_READ`.
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `03-built-in-types.md`: `TYPE_DATE_READ_STRICT`), with the same choice: `date-time` from RFC 3339 section 5.6, any offset, lowercase `t`/`z`, truncated fraction, no `:60` and no space. Nothing changed in the code besides the rule code in the errors.

## 5. `$date`: epoch out of range or not an integer

- **File:** `03-built-in-types.md`
- **Rules:** `TYPE_DATE_READ`, `TYPE_DATE_EPOCH`
- **Problem:** it does not say what to do with a non-integer epoch (`1.5`) or one outside the ECMAScript time range (±8.64e15).
- **Interpretation:** fails (`TYPEDEF_VALIDATE`).
- **Proposal:** "an integer within the ECMAScript time value range".
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `TYPE_DATE_READ_STRICT`: a non-integer epoch or one outside ±8.64e15 ms fails). Nothing changed in the code besides the rule code in the errors.

## 6. Duplicate keys and `__proto__`

- **File:** `01-typed-values.md`, `02-escape.md`
- **Rules:** `TYPED_VALUE`, `ESCAPE_DESERIALIZE`
- **Problem:** RFC 8259 allows duplicate keys with undefined behavior. Does `{"$date":0,"$date":1}` have one or two keys? And `{"$$a":1,"$a":2}` becomes an object with two `$a` keys.
- **Interpretation:** the last duplicate key wins (like `JSON.parse`), so `{"$date":0,"$date":1}` is a typed value with `1`. Keys that collide after unescaping fail, with the code `ESCAPE_DESERIALIZE` (choice: fail rather than silently lose data). `__proto__` always becomes an own property, never the prototype.
- **Proposal:** a rule on duplicate keys (follow I-JSON, RFC 7493: MUST NOT emit; reader may fail) and on collision after unescaping.
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `02-escape.md`: `DUPLICATE_KEYS`): the last key wins, keys that collide after unescaping fail with `ESCAPE_DESERIALIZE` and `__proto__` becomes an own property, as the implementation already did.

## 7. `$set` and `$map` with duplicates

- **File:** `03-built-in-types.md`
- **Rules:** `TYPE_SET`, `TYPE_MAP`
- **Problem:** `{"$set":[1,1]}` and `{"$map":[["a",1],["a",2]]}` are not forms a writer produces; the spec does not say whether they are malformed.
- **Interpretation:** malformed (`TYPEDEF_VALIDATE`), because accepting would lose data. Equality follows the host's (SameValueZero): distinct objects are never duplicates.
- **Proposal:** "values MUST be distinct (SameValueZero after deserialization), otherwise the form is malformed".
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `TYPE_SET_MAP_DUPLICATES`, equality by `SameValueZero`). Nothing changed in the code besides the rule code in the errors.

## 8. Allowed tag list on write

- **File:** `05-type-definitions.md`
- **Rule:** `TAG_ALLOWLIST`
- **Problem:** the rule speaks only of reading ("handled as unknown tags").
- **Interpretation:** on write, a value whose type is outside the list fails with `TAG_ALLOWLIST`.
- **Proposal:** state the behavior on write.
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `05-type-definitions.md`: `TAG_ALLOWLIST` says that write fails). The implementation already failed with `TAG_ALLOWLIST`.

## 9. `$regexp`: repeated flags and invalid combinations

- **File:** `03-built-in-types.md`
- **Rule:** `TYPE_REGEXP`
- **Problem:** "flags containing only the characters d, g, i, m, s, u, v and y" accepts `gg` and `uv`, which ECMAScript rejects.
- **Interpretation:** malformed if a flag repeats or if ECMAScript rejects the combination or the `source` (`TYPEDEF_VALIDATE`).
- **Proposal:** "each at most once, forming valid ECMAScript flags".
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `TYPE_REGEXP_VALID`). Nothing changed in the code besides the rule code in the errors.

## 10. `$bytes`: size incompatible with the type

- **File:** `03-built-in-types.md`
- **Rules:** `TYPE_BYTES`, `TYPE_BYTES_TYPES`
- **Problem:** `{"type":"Uint16Array","data":"AQID"}` has 3 bytes, which do not form 2-byte elements.
- **Interpretation:** malformed (`TYPEDEF_VALIDATE`). Base64 with spaces, without padding or with non-zero padding bits is also malformed.
- **Proposal:** "the number of bytes MUST be a multiple of the element size".
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `TYPE_BYTES_VALID`: Base64 with padding, without spaces and with zeroed padding bits; size a multiple of the element). Nothing changed in the code besides the rule code in the errors.

## 11. Registered well-known `$symbol`

- **File:** `03-built-in-types.md`
- **Rules:** `TYPE_SYMBOL_REGISTERED`, `TYPE_SYMBOL_WELL_KNOWN`
- **Problem:** none; a record for confirmation: well-known symbols are never in the global registry, so the rules do not collide.
- **Status:** open: the spec did not change. The item only records that the rules do not collide; there is nothing to decide.

## 12. Temporal: what counts as a valid form

- **File:** `03-built-in-types.md`
- **Rules:** `TYPE_TEMPORAL`, `TYPE_TEMPORAL_OPAQUE`, `TYPEDEF_VALIDATE`
- **Problem:** the form is "what `toString()` produces with default options", but validation on read is not defined. `Temporal.PlainDate.from` accepts much more (for example `20240115`, dates with time, critical annotations `!`).
- **Interpretation:** only strings with the syntax that the default `toString()` produces are valid, in both modes (native and opaque), so that readers with and without Temporal agree. In native mode, after the syntax check, `from()` must also accept.
- **Proposal:** one ABNF grammar per type, a subset of RFC 9557.
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `TYPE_TEMPORAL_SYNTAX`: exactly the syntax of the default `toString()`, with and without native Temporal), without an ABNF grammar. The implementation already did this; vectors marked with `TYPE_TEMPORAL_SYNTAX`.

## 13. Depth: what counts as a level

- **File:** `05-type-definitions.md`
- **Rule:** `DEPTH_LIMIT`
- **Problem:** "nesting depth" does not say whether it counts levels of the host value or of the JSON tree (a `Set` inside a `Set` has 2 levels in the host and 4 in the tree).
- **Interpretation:** counts in the ECSON tree (JSON arrays and objects), the same on read and on write.
- **Proposal:** define the unit.
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `DEPTH_LIMIT`: counts arrays and objects of the JSON tree), as the implementation already counted.

## 14. Plain JSON form of `undefined` at the root and in `$set`/`$map`

- **File:** `05-type-definitions.md`
- **Rule:** `PLAIN_FORM_DEFAULT`
- **Problem:** "omitted as a member of an object; null elsewhere": inside a `$set` or a `$map` pair (which become arrays) `null` applies; this is only implicit.
- **Interpretation:** `null` in any position that is not a member of a plain object, including the root.
- **Proposal:** no change needed; perhaps an example.
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, section 5.3 table: `null` outside an object member, including the root and in `$set` and `$map`).

## 15. Canonical mode and strings with no JCS representation

- **File:** `01-typed-values.md`
- **Rule:** `CANONICAL_JCS`
- **Problem:** RFC 8785 requires I-JSON (no lone surrogates); ECSON accepts any host string.
- **Interpretation:** canonical mode fails with lone surrogates (implementation code `CANONICAL_JCS`); normal mode escapes like `JSON.stringify` (`\udXXX`), which is valid JSON.
- **Proposal:** mention that canonical mode may fail for strings outside I-JSON.
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `01-typed-values.md`: `CANONICAL_JCS` fails with lone surrogates). The error, which was an implementation code, is now the rule code.

## 16. Temporal with a non-ISO calendar: opaque and native modes diverge

- **File:** `03-built-in-types.md`
- **Rules:** `TYPE_TEMPORAL`, `TYPE_TEMPORAL_OPAQUE`
- **Problem:** for `PlainYearMonth` and `PlainMonthDay` with a non-ISO calendar, `toString()` writes a reference ISO day computed by the calendar (`Temporal.PlainYearMonth.from("2024-01-15[u-ca=hebrew]").toString()` is `2024-01-11[u-ca=hebrew]`). An opaque reader has no way to compute that day: it accepts `2024-01-15[u-ca=hebrew]` and rewrites it unchanged, while a native reader rewrites it as `2024-01-11[u-ca=hebrew]`. The round trip depends on the runtime.
- **Interpretation:** both modes accept the syntax; native mode normalizes through `Temporal`. The vectors use only strings that `toString()` actually produces (checked on Deno, which has native `Temporal`).
- **Proposal:** say that, for these types with a non-ISO calendar, the serialized form is that of `toString()` and that opaque readers preserve the received string; or restrict these two types to the ISO calendar.
- **Status:** resolved by the spec on 2026-11-13 (`TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY`: ISO calendar only). Reading refuses any calendar annotation on these two types; `[u-ca=iso8601]` too, because the default `toString()` never writes it (item 12). Writing a native value in another calendar fails.

## 17. `$rel`: absolute URI without fragment, but `href` and Link header with fragment

- **File:** `04-extension-types.md`
- **Rules:** `REF_STRING_FORMS`, `REF_OBJECT_FORMS`, `REF_ARRAY`
- **Problem:** the URI form cites "absolute URI (RFC 3986, section 4.3)", the `absolute-URI` production, which forbids a fragment (`https://x/doc#sec` is invalid). The link object says only "an `href` URI" and the Link header uses `URI-Reference` (RFC 8288), which accepts fragments and relative references. Links to fragments are common.
- **Interpretation:** literal and strict reading: string form and array URIs without fragment; `href` by the `URI` production (absolute, fragment allowed); Link header by the RFC 8288 grammar (`URI-Reference`).
- **Proposal:** decide whether fragments are allowed in the string form; if so, cite the `URI` production (RFC 3986 section 3) instead of 4.3.
- **Status:** resolved by the spec on 2026-11-13 (URI form by the `URI` production of RFC 3986 section 3, fragment allowed). String form and array URIs accept a fragment.

## 18. `$rel`: types of `id`, empty array and link object attributes

- **File:** `04-extension-types.md`
- **Rules:** `REF_OBJECT_FORMS`, `REF_ARRAY`, `REF_COLLECTION_DATA`
- **Problem:** the spec does not say the type of `id`/`ids` (string? number? `ObjectId`?), whether `[]` and `ids: []` are valid, nor the type of the link object attributes (RFC 9264 uses arrays; the spec example uses strings).
- **Interpretation:** see `decisions.md` (`@ecson/references`).
- **Proposal:** define `id` as "any ECSON value other than null, boolean, array or plain object"; say whether empty arrays are valid; accept attributes as a string or in the RFC 9264 form.
- **Status:** resolved by the spec on 2026-11-27 (main `cfa6508`, `04-extension-types.md`): `REF_COLLECTION_ID` (`id` and `ids`: any ECSON value except `null`, boolean, array and plain object), `REF_EMPTY` (`[]` and `ids: []` are zero references, different from `null`; with empty `ids`, `data` is `[]`) and `REF_LINK_ATTRIBUTES` (types from RFC 9264 section 4.2). **Behavior change** in the attributes: before, any attribute accepted a string or an array of strings and objects; now `title`, `type` and `media` are strings, those ending in `*` are arrays of `value`/`language` objects and `hreflang` and the extension ones are arrays of strings (`{"x-ext":"a"}` became malformed). The errors cite the new codes. Gaps in the new wording in item 31.

## 19. Decimal128: rounding and normalization

- **File:** `04-extension-types.md`
- **Rule:** `BSON_FORMS`
- **Problem:** MongoDB Extended JSON accepts Decimal128 strings that require rounding or exponent adjustment, and the driver normalizes them on rewrite (`1e3` becomes `1E+3`). The spec says "identical to the canonical format", but does not say whether the reader normalizes or whether it accepts rounding.
- **Interpretation:** no rounding (fails); exact adjustments allowed; rewrite to the canonical string of the "To String" algorithm (so `{"$numberDecimal":"1e3"}` comes back as `"1E+3"`).
- **Proposal:** cite the MongoDB decimal128 spec for validation and say that the rewrite is canonical.
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `04-extension-types.md`: `BSON_DECIMAL_CANONICAL`): no rounding, rewrite to the canonical string (`1e3` becomes `1E+3`). The implementation already did this; errors for invalid or inexact Decimal128 now carry the rule `BSON_DECIMAL_CANONICAL`.

## 20. Numbers beyond double precision in unknown tags

- **File:** `07-unknown-tags.md`, `01-typed-values.md`
- **Rules:** `UNKNOWN_PRESERVE`
- **Problem:** `UNKNOWN_PRESERVE` requires rewriting the same typed value, but hosts whose JSON parser converts numbers to IEEE 754 double (JavaScript's `JSON.parse`) change `{"$acme.big":12345678901234567890}` to `...567000`. The same holds for any number outside the interoperable range of RFC 8259 section 6, anywhere in the document.
- **Interpretation:** a limitation of the host, not of the implementation; the corresponding vector requires the capability `exact-json-numbers` and is skipped in JavaScript.
- **Proposal:** a note in `UNKNOWN_PRESERVE` saying that preservation holds within the host's numeric model and that numbers outside the interoperable range should use `$bigint`.
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, note at the end of `07-unknown-tags.md`: host limit). The vector still requires `exact-json-numbers`.

## 21. Lone `$` tag and `-0` as a JSON number

- **File:** `01-typed-values.md`, `03-built-in-types.md`
- **Rules:** `TYPED_VALUE`, `TYPE_NUMBER_PLAIN`
- **Problem:** `{"$":1}` has a key that starts with a single `$`, so it is a typed value with tag `$`, which no rule forbids or defines. And a JSON number `-0` on input is not addressed: does it become negative zero (and get rewritten as `{"$number":"-0"}`) or zero?
- **Interpretation:** `$` is an unknown tag, preserved; `-0` read as a JSON number follows the host parser (in JavaScript, negative zero, rewritten as `$number`).
- **Proposal:** require at least one character after the `$` in the tag; say that the JSON number `-0` is read as zero.
- **Status:** resolved by the spec on 2026-11-27: the lone `$` tag is an unknown tag (main `656e5d5`, `UNKNOWN_RAW`), as the implementation already did; the JSON number `-0` is read as zero (main `cfa6508`, `03-built-in-types.md`: `TYPE_NUMBER_ZERO_READ`; negative zero only from `{"$number":"-0"}`). **Behavior change**: before, `-0` became negative zero and was rewritten as `$number`; now `[-0]` comes back as `[0]`. JSON5 and reading in plain JSON are in item 31.

## 22. Unknown tags with values that the output JSON does not carry

- **File:** `07-unknown-tags.md`, `08-conformance.md`
- **Rules:** `UNKNOWN_PRESERVE`, `JSON5_INPUT`, `OUTPUT_JSON`
- **Problem:** with JSON5 input, an unknown tag may contain `NaN`, `Infinity` or `-0` (`{x:{"$acme.x":[Infinity]}}`). Outside unknown tags these numbers become `$number`; inside, the value is raw and the output must be JSON (`OUTPUT_JSON`), so there is no way to rewrite the same typed value.
- **Interpretation:** `NaN` and `Infinity` inside an unknown tag make the read fail with the code `UNKNOWN_PRESERVE` (failing is better than silently altering); `-0` becomes `0`, the only JSON spelling of that value. A hand-built `UnknownTag` with a tag the codec knows is validated by the definition before being written (`TYPEDEF_VALIDATE`).
- **Proposal:** say that, with JSON5 input, values with no JSON representation inside unknown tags make the document non-preservable.
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `UNKNOWN_NOT_JSON`: fails with `UNKNOWN_PRESERVE`), as the implementation already did. The hand-built `UnknownTag` with a known tag remains validated (`TYPEDEF_VALIDATE`), an implementation choice.

## 23. Functions outside object members: root and `$set` and `$map` forms

- **File:** `05-type-definitions.md`
- **Rules:** `OUT_OF_MODEL_JSON`, `FUNCTION_NOT_SERIALIZED`, `TYPE_SET`, `TYPE_MAP`
- **Problem:** "functions ... are omitted from objects and become `null` in arrays". At the root, `JSON.stringify` produces no text (returns `undefined`), and the ECSON output must be JSON (`OUTPUT_JSON`). Inside `$set` and `$map`, the serialized form is an array, so a function becomes `null`; a `Set` with two functions becomes `{"$set":[null,null]}`, which reading refuses as a duplicate (item 7), and a `Map` with two functions as keys, likewise.
- **Interpretation:** `null` in any position that is not an object member, including the root and the arrays of `$set` and `$map` (same choice as item 14 for `$undefined`). Write does not check for duplicates created by this substitution; reading still fails.
- **Proposal:** say what happens at the root (`null`) and whether functions in `Set`/`Map` are omitted (which would avoid malformed forms) or become `null`.
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `OUT_OF_MODEL_JSON`: `null` outside an object member, including the root and in `$set` and `$map`). Write still does not check for duplicates created by the substitution (`{"$set":[null,null]}`), which reading refuses (`TYPE_SET_MAP_DUPLICATES`); the spec does not address this.

## 24. Steps 3 and 4 of `SERIALIZE_ORDER`: scope

- **File:** `05-type-definitions.md`
- **Rules:** `SERIALIZE_ORDER`, `OUT_OF_MODEL_JSON`
- **Problem:** the rule does not say (a) whether `toJSON` applies to plain objects and arrays, which are in the model; (b) whether the result of `toJSON` and the members of a converted object go through ECSON (a `Date` becomes `$date`) or through `JSON.stringify` (becomes a string); (c) whether wrapped primitives are unwrapped, as `JSON.stringify` does, and whether the primitive then goes on to ECSON (`new Number(NaN)` becomes `$number` or `null`); (d) whether `toJSON` receives the key; (e) whether the `toJSON` of a function counts.
- **Interpretation:** (a) no: plain objects and arrays are in the model, and a `toJSON` member that is a function is just an omitted function; (b) they go through ECSON, because the rule speaks of serializing "as ECSON" and losing types unnecessarily goes against section 5; (c) yes, it unwraps and serializes the primitive as ECSON; (d) yes, as `JSON.stringify` does (`''` at the root); (e) no, by `FUNCTION_NOT_SERIALIZED`. The result of a `toJSON` does not have its own `toJSON` called again, as in `JSON.stringify`.
- **Proposal:** say that steps 2 to 4 apply only to values outside the model and that the nested values and the result of `toJSON` go back to step 1.
- **Status:** partially resolved by the spec on 2026-11-27 (main `656e5d5`, `SERIALIZE_ORDER_SCOPE` and `OUT_OF_MODEL_JSON`): (a) `toJSON` does not apply to plain objects and arrays; (b) the result of `toJSON` and the members of converted objects go through ECSON; (c) wrapped primitives are unwrapped. (d) and (e) resolved by the spec on 2026-11-27 (main `cfa6508`, `05-type-definitions.md`): `TOJSON_CALL` (the key as in `JSON.stringify`, `''` at the root and inside `$set` and `$map`; the result of `toJSON` does not have its own `toJSON` called) and `FUNCTION_NOT_SERIALIZED` (functions are not serialized even with `toJSON`). **Behavior change** only in the items of `$set` and `$map`, which received the index (`"0"`, `"1"`) and now receive `''`; the `toJSON` of `$class` now receives the key (before, none). Vectors with the descriptions `instance`, `toJSONKey` and the value `array-with-tojson`.

## 25. `$class`: plain JSON form, priority over sets and invalid identifiers

- **File:** `05-type-definitions.md`
- **Rules:** `CLASS_FORM`, `CLASS_IDENTIFIER`, `CLASS_REGISTERED_ONLY`, `PLAIN_FORM_DEFAULT`, `SERIALIZE_ORDER`
- **Problem:** (a) `$class` is not in the section 5.3 table, so the plain JSON form is `{ "ctor": ..., "value": ... }`, when a plain JSON receiver would expect the result of `toJSON` (what `JSON.stringify` would write); (b) a subclass of `Error` registered as a class becomes `$error` with the Error set loaded, because sets come before `$class`; (c) the rule does not say whether a `ctor` without namespace on read is malformed or an unknown tag, nor whether extra members are allowed; (d) it does not say whether subclasses of a registered class use its identifier; (e) it does not say whether the result of `toJSON` in `$class` has its own `toJSON` called.
- **Interpretation:** (a) literal reading: `{ ctor, value }`; (b) literal: `$error` wins; (c) a `ctor` without namespace and extra members are malformed (`TYPEDEF_VALIDATE`); a valid and unregistered `ctor` is an unknown tag; (d) no: only the exact class, because the `fromJSON` of the registered class would lose the subclass; (e) no, as in step 3 (item 24).
- **Proposal:** add `$class` to the section 5.3 table with "the plain JSON form of `value`"; say that `ctor` follows the `CLASS_IDENTIFIER` grammar and that other members make the form malformed.
- **Status:** partially resolved by the spec on 2026-11-27 (main `656e5d5`): (a) the plain JSON form of `$class` is that of `value` (section 5.3 table), **behavior change** (before `{ ctor, value }`); (c) and (d) `CLASS_EXACT`: only the exact class, and a `ctor` without namespace or extra members fail, as the implementation already did. (b) and (e) resolved by the spec on 2026-11-27 (main `cfa6508`): `CLASS_OVER_ERROR` (a registered subclass of `Error` is written as `$class`, not `$error`; **behavior change**) and `TOJSON_CALL` (the result of `toJSON` does not have its own `toJSON` called, as the implementation already did). An application type that recognizes the class still comes before `$class` (the rule only removes `$error` from the front; see `decisions.md`). The plain JSON form of an unregistered `$class` is in item 29 (resolved). Revised by spec `27bf066` (2026-11-30): `CLASS_OVER_ERROR` generalized (every registered class wins over the type sets, not only `Error`), `CLASS_READ_FORM` for reading and `TOJSON_RESULT`; see item 32.

## 26. `$error`: members and properties outside the form

- **File:** `04-extension-types.md`
- **Rules:** `ERROR_FORM`, `ERROR_NATIVE`
- **Problem:** the rule does not say what to do with extra members on read, with `errors` on an error that is not an `AggregateError`, nor with own properties of the error outside the form (`code`, `status`).
- **Interpretation:** extra members are malformed; `errors` is written only for `AggregateError` and, when read with another `name`, becomes a non-enumerable own property; other properties are lost (whoever needs them defines an application type); a `cause` that is a function is omitted, because `cause` is an object member of the form (`OUT_OF_MODEL_JSON`). See `decisions.md`, `@ecson/error`.
- **Proposal:** say whether the form is closed, whether `errors` applies to any error and what happens with a `cause` that has no ECSON form (function).
- **Status:** resolved by the spec on 2026-11-27 (main `656e5d5`, `ERROR_FORM` and `ERROR_PROPS`): the form is closed (other members fail) and gained `props`, with the other own enumerable properties, restored on read; **behavior change** (before they were lost). Still without spec text, with the choices above: `errors` read with another `name` and a `cause` that is a function. Details of `props` in item 30 (resolved, `ERROR_PROPS_KEYS`). `errors` read with another `name` resolved by spec `27bf066` (2026-11-30, `ERROR_ERRORS_READ`: restored as an own property, as the implementation did); the write of that `errors` was left without text, see item 33. A `cause` that is a function is still without text.

## 27. Reading with a schema (ESType `CONVERT_ECSON_WITH_SCHEMA`): input form and errors

- **File:** ESType spec, `spec/sections/04-conversion.md` (the ECSON spec does not mention schemas)
- **Rules:** `CONVERT_ECSON_WITH_SCHEMA`, `CONVERT_FAIL` (ESType); `PLAIN_FORM_READ`, `TYPEDEF_VALIDATE` (ECSON)
- **Problem:** (a) "whether the input is in the ECSON form or in the plain JSON form" can be read per field (each field with `estype` accepts both forms) or per document (ECSON text or plain JSON text). In a plain JSON document, a key with `$` outside the fields with `estype` is an ordinary key; in an ECSON document, it is a typed value or an escaped key. The same text can be read both ways. (b) It does not say whether a malformed typed value inside a field with `estype` (`{ "total": { "$bigint": "x" } }`) is `CONVERT_FAIL` (with a path) or an ECSON read error.
- **Interpretation:** (a) both readings: each field with `estype` accepts both forms, and the document is ECSON by default, with the option `input: 'json'` for plain JSON documents (`@ecson/schema`); no automatic detection. (b) On ECSON input, the document is decoded before the schema is applied, so the error is from ECSON (`TYPEDEF_VALIDATE`, without the path in the ESType format); on JSON input, it is `CONVERT_FAIL` with a path.
- **Proposal:** ESType should say that the form is per field and that the document is read by the rules of the input format; and that a malformed value in the ECSON form can be reported by the ECSON reader.
- **Status:** resolved by the ESType spec on 2026-11-27 (main `24d08e5`, section 4): `CONVERT_FORM_PER_FIELD` (the form is decided per field; a document can mix both) and `CONVERT_MALFORMED_ECSON` (a malformed value in the ECSON form is the ECSON `TYPEDEF_VALIDATE` error, with the path of the value). (a) The two input modes remain (`input: 'ecson'` and `'json'`); in both the form is per field. (b) A malformed typed value in a field with `estype` is an `EcsonError` `TYPEDEF_VALIDATE` with the path of the field in both modes (before: ECSON path on ECSON input and `CONVERT_FAIL` on JSON input), with the `@estype/convert` of the frozen copy `a89cb93` and a second pass on ECSON input (`docs/decisions.md`). Outside fields with `estype`, the error of the ECSON reader remains, with its path. Vectors in `conformance/estype/core.json`. What the spec does not say (path from inside the form; other ECSON failures) is in item 15 of ESType's `docs/spec-issues.md`.

## 28. `TAG_GRAMMAR`: malformed tag on read

- **File:** `06-tag-ownership.md`
- **Rules:** `TAG_GRAMMAR`, `UNKNOWN_IGNORE_DEFAULT`, `UNKNOWN_PRESERVE`
- **Problem:** the rule says that `$acme.`, `$.money` and `$a..b` are malformed, but does not say what a reader does with `{"$acme.": 1}`: fail (`TYPEDEF_VALIDATE`) or treat as an unknown tag.
- **Interpretation:** the rule applies to defining tags: defining a namespaced tag outside the grammar fails with the code `TAG_GRAMMAR` (category `registry`). On read, no reader knows a malformed tag, so it is an unknown tag and is preserved (`UNKNOWN_IGNORE_DEFAULT` forbids failing). Vectors in `conformance/vectors/core/tags.json`.
- **Proposal:** say whether reading a typed value with a malformed tag fails or follows section 7.
- **Status:** resolved by the spec on 2026-11-27 (main `dd98a99`, `06-tag-ownership.md`: `TAG_MALFORMED_READ`, a malformed tag read is an unknown tag), equal to the interpretation above. Vectors marked with `TAG_MALFORMED_READ`.

## 29. Plain JSON form of an unregistered `$class`

- **File:** `05-type-definitions.md`, `07-unknown-tags.md`
- **Rules:** `PLAIN_FORM_DEFAULT` (section 5.3 table), `CLASS_REGISTERED_ONLY`, `UNKNOWN_RAW`
- **Problem:** the table says the plain JSON form of `$class` is that of `value`; `CLASS_REGISTERED_ONLY` says to treat an unregistered identifier as an unknown tag, whose plain JSON form is the raw value (`UNKNOWN_RAW`), that is, `{ "ctor": ..., "value": ... }`. The two readings give different results.
- **Interpretation:** the registered class uses the table (plain JSON form of `value`); the unregistered one is an unknown tag and uses the raw value, with `ctor` (literal reading of section 7). Vector `unregistered identifier in the plain form uses the raw value` in `classes.json`.
- **Proposal:** say which rule applies to an unregistered `$class`.
- **Status:** resolved by the spec on 2026-11-27 (main `dd98a99`, section 5.3 table: an unregistered identifier comes out raw, with `ctor` and `value`), equal to the interpretation above. Code unchanged.

## 30. `props` of `$error`: keys that are members of the form

- **File:** `04-extension-types.md`
- **Rules:** `ERROR_FORM`, `ERROR_PROPS`
- **Problem:** `props` has "the other own enumerable properties", but the rule does not say what to do with an own enumerable property named `name`, `message`, `cause`, `errors` or `stack` (assignments like `error.cause = x` create enumerable properties), nor with a received `props` that has these keys, which would overwrite the members.
- **Interpretation:** on write, these five keys never go into `props` (each has its member; `errors` remains only for `AggregateError`); on read, a `props` with one of them is malformed (`TYPEDEF_VALIDATE`, rule `ERROR_PROPS`). `props` must be a JSON object that is not a typed value; functions are omitted and an empty `props` is not written; a received `props: {}` is accepted. The restored members are own enumerable properties (including `__proto__`, never the prototype).
- **Proposal:** say that `props` does not contain the keys of the other members and whether an empty `props` is allowed.
- **Status:** resolved by the spec on 2026-11-27 (main `dd98a99`, `04-extension-types.md`: `ERROR_PROPS_KEYS`; an empty `props` is valid), equal to the interpretation above. The failure now cites the rule `ERROR_PROPS_KEYS` instead of `ERROR_PROPS`.

## 31. Rules of spec `cfa6508`: `-0` in JSON5 and in plain JSON, `$undefined` as `id`, objects of the `*` attributes

- **File:** `03-built-in-types.md`, `04-extension-types.md`, `05-type-definitions.md`
- **Rules:** `TYPE_NUMBER_ZERO_READ`, `JSON5_INPUT`, `PLAIN_FORM_READ`, `REF_COLLECTION_ID`, `REF_LINK_ATTRIBUTES`
- **Problem:** (a) `TYPE_NUMBER_ZERO_READ` speaks of "a JSON number"; it does not say whether it applies to the number `-0` in a JSON5 input (`JSON5_INPUT`), which is also a literal number. (b) The rule applies "when deserializing"; reading in plain JSON (`PLAIN_FORM_READ`) is not ECSON deserialization, and it is not said whether `-0` becomes zero there. (c) `REF_COLLECTION_ID` excludes `null`, boolean, array and plain object; `$undefined` is an ECSON value and is not in the list, so `{"collection":"c","id":{"$undefined":true}}` is valid by the literal reading, although `undefined` is the absence of a value. (d) `REF_LINK_ATTRIBUTES` says "arrays of objects with `value` and an optional `language`", without saying the type of `value` and `language` nor whether other members are allowed; RFC 9264 (section 4.2.4.2) describes both as strings.
- **Interpretation:** (a) applies to JSON5: `-0` read as zero, including in `[NaN, -0]`; negative zero only from `$number`. (b) Reading in plain JSON (`parsePlain`) returns the host parser's tree unchanged (in JavaScript, `-0` stays negative zero), because the rule cites deserialization. (c) Literal reading: `$undefined` is accepted as `id` and in `ids` (and `new Rel({ collection, id: undefined })` too). (d) `value` a required string, `language` an optional string and no other member; `language` is not checked against RFC 5646.
- **Proposal:** (a) say "a JSON or JSON5 number"; (b) say whether reading in plain JSON also reads `-0` as zero; (c) include `$undefined` in the exclusion list of `REF_COLLECTION_ID` or confirm that it applies; (d) say "objects with a string `value` and an optional string `language`, and no other members".
- **Status:** resolved by the spec on 2026-11-27 (main `1836479`), with the proposals above: `TYPE_NUMBER_ZERO_READ` applies to a JSON or JSON5 number and also on reading the plain JSON form; `REF_COLLECTION_ID` excludes `$undefined`; `REF_LINK_ATTRIBUTES` requires a string `value`, an optional string `language` and no other member. (a) and (d) were already like this. **Behavior changes**: (b) `parsePlain` now reads `-0` as zero (before negative zero); (c) `$undefined` as `id` or in `ids` is now malformed (`REF_COLLECTION_ID`), as is `undefined` given to `new Rel`. Vectors: `core/json5.json` (`negative zero as a number is read as zero`), `core/plain-form.json` (`plain form read: -0 is zero` and three others), `references.json` (`collection id $undefined is malformed`, `collection ids with $undefined is malformed`, `title* item with another member is malformed`).

## 32. Spec `27bf066`: `$class` before the sets, result of `toJSON` and reading of `$class`

- **File:** `05-type-definitions.md`
- **Rules:** `SERIALIZE_ORDER`, `CLASS_OVER_ERROR`, `CLASS_EXACT`, `CLASS_FORM`, `CLASS_READ_FORM`, `TOJSON_RESULT`
- **Problem:** (a) `CLASS_OVER_ERROR` now applies to "a type of the core type set or of an extension type set"; arrays are JSON (they are in the model, `SERIALIZE_ORDER_SCOPE`), not a set type, and the rule does not say whether a registered subclass of `Array` comes out as `$class` or as an array. (b) `TOJSON_RESULT` removes the result of `toJSON` from the `$class` and `toJSON` steps; it does not say that the result still goes through the sets, although it follows from `SERIALIZE_ORDER` (step 3). (c) `CLASS_READ_FORM` covers a `ctor` outside the grammar and extra members; it does not say which rule applies to a `$class` that is not an object or has no `value`.
- **Interpretation:** (a) registering a subclass of `Array` keeps failing with `CLASS_FORM`, as before: the array stays in array form and the failure appears at registration, not silently. (b) Yes: a registered subclass of `Map` returned by `toJSON` comes out as `$map`, and a registered `Error` returned by `toJSON` comes out as `$error`; the `value` of `$class` is also a result of `toJSON`, so an instance of a registered class directly in `value` comes out through its own properties, while its members go through the whole order. (c) `TYPEDEF_VALIDATE` with rule `CLASS_FORM`, which defines the form (object with `ctor` and `value`).
- **Proposal:** (a) say in `CLASS_FORM` whether classes whose instances are arrays can be registered; (b) add to `TOJSON_RESULT` "it still goes through the type sets"; (c) also cite in `CLASS_READ_FORM` the case without `value`.
- **Status:** resolved by the spec on 2026-11-30 (main `bc5feea`): (a) `CLASS_OVER_ERROR` covers arrays and subclasses of `Array`, contrary to the interpretation: a registered subclass of `Array` comes out as `$class` (**behavior change**: registration no longer fails with `CLASS_FORM`); (c) `CLASS_READ_FORM` covers a `$class` without `value` (the failure cites `CLASS_READ_FORM` instead of `CLASS_FORM`; a `$class` that is not an object still gets `CLASS_FORM`, which defines the form). (b) the text of `TOJSON_RESULT` did not change; the behavior follows from `SERIALIZE_ORDER` (step 3), as in the interpretation. New vectors: `core/classes.json` (`registered Array subclass is written as $class` and 7 more with the description `arrayClass`, `$class without value is malformed even when the class is not registered`, `$class with an empty object is malformed`, `$class with a null value is not missing its value`). Previous vectors: Vectors: `core/classes.json` (`result of toJSON that is a registered Map subclass goes through the type sets`, `value of $class that is a registered class is not written as $class`), `error.json` (`result of toJSON that is a registered Error subclass is written as $error`).

## 33. Spec `27bf066`: writing `errors` on an error that is not an `AggregateError`

- **File:** `04-extension-types.md`
- **Rules:** `ERROR_FORM`, `ERROR_ERRORS_READ`
- **Problem:** `ERROR_ERRORS_READ` says to restore `errors` read with another `name` as an own property, but `ERROR_FORM` describes `errors` as "an array of ECSON values, for `AggregateError`" and removes `errors` from `props` on any error. With no text for writing, an error read with `errors` and sent again would lose `errors` on the second pass, against the principle of serializing the model without loss.
- **Interpretation:** the writer writes `errors` for `AggregateError` and for any other error with an own `errors` that is an array (enumerable or not, like the one reading creates); an own `errors` that is not an array stays outside the form. **Behavior change** (before only `AggregateError`). Vectors: `error.json` (`roundtrip keeps errors on a name other than AggregateError`, `serialize an own errors array on another error`).
- **Proposal:** say in `ERROR_FORM` that `errors` is written for every error with an own `errors` that is an array, or, conversely, that only `AggregateError` writes it (and then `ERROR_ERRORS_READ` accepts losing the member on resend).
- **Status:** resolved by the spec on 2026-11-30 (main `bc5feea`, `04-extension-types.md`: `ERROR_FORM` writes `errors` for `AggregateError` and for any other error whose own `errors` is an array), equal to the interpretation above; the lib already wrote it. New vectors in `error.json` cite `ERROR_FORM` (`serialize an own enumerable errors array on another error, not in props`, `serialize an own errors array on a custom name`, `an own errors that is not an array is not written`, `roundtrip keeps errors on a custom name`).

## 34. Spec `27bf066`: invisible characters in tags and class identifiers

- **File:** `06-tag-ownership.md`, `05-type-definitions.md`
- **Rules:** `TAG_GRAMMAR`, `CLASS_IDENTIFIER`, `CLASS_READ_FORM`
- **Problem:** `TAG_GRAMMAR` forbids characters with the `White_Space` property and of category `Cc` (in the review of 2026-11-30, the option chosen had as its reason avoiding tags with invisible differences), but formatting characters (category `Cf`), such as U+200B (zero width space), U+200D, U+FEFF and U+202E (bidirectional control), are neither `White_Space` nor `Cc` and remain allowed; the same holds for lone surrogates (`Cs`), which JSON text accepts in escapes. `$acme.money` and `$acme.mo\u200bney` are different tags that look the same.
- **Interpretation:** literal reading: `Cf` and `Cs` are allowed (`\p{White_Space}` and `\p{Cc}` of the host's regular expressions, with the `u` flag). Vectors: `core/tags.json` (`tag with a zero width space (U+200B, not White_Space) is allowed`, `tag with a byte order mark (U+FEFF, not White_Space) is allowed`), `core/classes.json` (`class identifier with a zero width space (U+200B, not White_Space) is allowed`).
- **Proposal:** if the goal is to avoid invisible differences, also forbid `Default_Ignorable_Code_Point` (which includes the `Cf` above) and lone surrogates; otherwise, say in the note that only space and control are forbidden.
- **Status:** resolved by the spec on 2026-11-30 (main `bc5feea`, `06-tag-ownership.md`: segments without `White_Space`, without characters of categories `Cc` and `Cf` and without lone surrogates; applies to tags and, by the grammar, to class identifiers), contrary to the literal reading above: **behavior change**, defining a type or registering a class with U+200B, U+FEFF, U+202E, U+00AD or a lone surrogate fails (`TAG_GRAMMAR`, `CLASS_IDENTIFIER`), and on read such a tag is an unknown tag (`TAG_MALFORMED_READ`) and such a `ctor` is malformed (`CLASS_READ_FORM`). The spec did not adopt the whole of `Default_Ignorable_Code_Point`; characters that are not `Cf` (such as U+115F, `Lo`) remain allowed. The three vectors above were changed to failure; new vectors in `core/tags.json` (U+202E, U+200D, U+00AD, lone surrogates, surrogate pair and combining mark allowed, reading as an unknown tag) and `core/classes.json` (U+202E, lone surrogate, surrogate pair, `ctor` with U+200B or a lone surrogate).
