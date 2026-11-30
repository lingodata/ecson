# ESType vectors for `@ecson/schema`

Vectors of the ESType specification (spec id `estype`, specVersion `0.1.0`), section 4 (conversion to native values), for an ECSON implementation that reads with a schema (`CONVERT_ECSON_WITH_SCHEMA`). They use the common format of [`../README.md`](../README.md); the rules are those of ESType section 4 (`CONVERT_PLAIN_SHOULD`, `CONVERT_ACCEPTED_FORMS`, `CONVERT_NULL`, `CONVERT_NESTED`, `CONVERT_ECSON_WITH_SCHEMA`, `CONVERT_FAIL`, `CONVERT_FORM_PER_FIELD`, `CONVERT_MALFORMED_ECSON`), not ECSON rules, so they live outside `conformance/vectors/` and have their own runner and coverage report (`coverage.md`).

## Files

- `core.json`: core types, ECSON input and plain JSON input, nested schemas, `$ref`, errors.
- `extension-bson.json`, `extension-references.json`, `extension-error.json`: types of the ECSON extension sets (`typeSets`); the codec of each file has the declared sets.

## Operations

| `op` | `input` | `expect` |
|---|---|---|
| `parse` | `{ "schema": <schema>, "text": <ECSON or JSON text> }` | a host value description (`../README.md`, section 4), or `error` |
| `decode` | `{ "schema": <schema>, "tree": <JSON value> }` | a host value description, or `error`; the tree must not be changed |

Options (`options`):

- `input`: `"ecson"` (default) or `"json"`. With `"ecson"`, the input is ECSON: typed values and escaped keys are read everywhere, and fields with `estype` also accept their plain JSON form. With `"json"`, the input is plain JSON (ECSON section 5.3): only fields with `estype` are converted, from either form.
- `json5` (boolean, `parse` only): read the text as JSON5.
- `unknownTags` (`"error"`): read with a codec in `UNKNOWN_ERROR_MODE` (ECSON section 7), with the sets of the file.

## Errors

`error.rule` is the code of the failure: `CONVERT_FAIL` (category `malformed`), `CONVERT_UNSUPPORTED` (category `unsupported`, the codec does not know the type), an ECSON code when the input is not valid ECSON (`TYPEDEF_VALIDATE`, `JSON_SYNTAX`), or an ESType code when the schema is rejected as the reader is created, before any document (`ESTYPE_KEYWORD`, `ESTYPE_CONFLICT`, `ESTYPE_EXCLUDED`, `SCHEMA_INVALID`, category `malformed`). A codec in `UNKNOWN_ERROR_MODE` that does not know the type of a field is `CONVERT_UNSUPPORTED`, like a codec without the type. `error.path` (optional, as in the ESType vectors) is the path of the value, an array of keys and indexes, compared exactly, for ESType and ECSON errors. A malformed ECSON form in a field with `estype` is `TYPEDEF_VALIDATE` at the path of the field, in both inputs (`CONVERT_MALFORMED_ECSON`); a malformed typed value elsewhere keeps the path of the ECSON reader, which points inside the typed value.

## Running

```sh
bun run conformance:schema            # Bun
npm run conformance:schema:node       # Node 24
bun run conformance:schema --write    # also writes coverage.md
```
