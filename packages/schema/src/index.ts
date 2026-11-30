/**
 * @ecson/schema: reading ECSON (or plain JSON) with a JSON Schema that uses
 * the ESType vocabulary (`estype`). Every field whose subschema has `estype`
 * becomes the native value of its ES type, whether it arrives in the ECSON
 * form (`{ "$bigint": "42" }`) or in the plain JSON form (`42`): ESType 0.1.0,
 * `CONVERT_ECSON_WITH_SCHEMA`. The conversion is the one of
 * `@estype/convert`. See the package README for the API guide.
 *
 * @packageDocumentation
 */
import { EcsonError, createCodec, parsePlain, type Codec, type JsonValue } from '@ecson/core';
import { createConverter, type Schema, type ValidateHook } from '@estype/convert';

export { EstypeError } from '@estype/convert';
export type { EstypeErrorCode, Path, Schema, ValidateHook } from '@estype/convert';

/** How the input is read outside the fields with `estype`. */
export type SchemaInput = 'ecson' | 'json';

export interface SchemaReadOptions {
  /** JSON Schema 2020-12 with `estype` (compiled or not; `compile` of `@estype/core` is not needed). */
  schema: Schema;
  /**
   * ECSON codec: type sets (`@ecson/bson`, `@ecson/references`, `@ecson/error`),
   * application types, classes and options. The same codec decodes the
   * document and converts the fields. Default: `createCodec()`, core type set.
   */
  codec?: Codec;
  /**
   * `ecson` (default): the input is ECSON; typed values are decoded and keys
   * unescaped everywhere, and fields with `estype` also accept their plain
   * JSON form. `json`: the input is plain JSON (ECSON section 5.3,
   * `PLAIN_FORM_READ`); only fields with `estype` are converted, from either
   * form, and everything else stays JSON, `$` keys included.
   */
  input?: SchemaInput;
  /** Other schema documents that `$ref` may point to, identified by their `$id`. */
  schemas?: readonly Schema[];
  /** Validator for conditional applicators (`anyOf`, `oneOf`, `if`, `contains`); see `@estype/convert`. */
  validate?: ValidateHook;
  /** Loader for documents that `$ref` points to and that are not in `schemas`. */
  load?: (uri: string) => Schema | undefined;
}

export interface SchemaParseOptions extends SchemaReadOptions {
  /** `JSON5_INPUT`: read the text as JSON5. Never detected automatically. */
  json5?: boolean;
}

/** A schema and its options prepared once, for many documents. */
export interface SchemaReader {
  /** ECSON (or plain JSON) text to host value. */
  parse(text: string, options?: { json5?: boolean }): unknown;
  /** JSON tree already read (for example a member of a larger JSON document) to host value. */
  decode(tree: JsonValue): unknown;
}

/**
 * Prepares a reader for one schema (`$ref` targets are indexed once).
 *
 * In ECSON input, the document is decoded by the codec first, so typed values
 * in any position become native and keys are unescaped; then the conversion of
 * `@estype/convert` walks the host value with the schema: a field with
 * `estype` T keeps a native of T (it came in the ECSON form), converts a plain
 * JSON form to a native of T, and fails with `CONVERT_FAIL` for anything else,
 * a native of another type included. Inside a typed value the schema does not
 * apply (ESType `docs/spec-issues.md`, item 6).
 *
 * The form of each field with `estype` is decided on its own, so a document
 * may mix both (ESType `CONVERT_FORM_PER_FIELD`).
 *
 * Errors: `EcsonError` when the text or tree is not valid ECSON. A malformed
 * typed value in a field with `estype` is `TYPEDEF_VALIDATE` with the path of
 * the field, in both inputs (ESType `CONVERT_MALFORMED_ECSON`); elsewhere the
 * ECSON path is kept (it points inside the typed value). `EstypeError` with
 * the path of the value for `CONVERT_FAIL`, and `CONVERT_UNSUPPORTED` /
 * `REF_UNRESOLVED` for configuration errors. A schema that ESType rejects
 * (`ESTYPE_KEYWORD`, `ESTYPE_CONFLICT`, `ESTYPE_EXCLUDED`, `SCHEMA_INVALID`)
 * fails here, before any document.
 */
export function createReader(options: SchemaReadOptions): SchemaReader {
  const codec = options.codec ?? createCodec();
  const json = options.input === 'json';
  const convert = createConverter(options.schema, {
    codec,
    ...(options.schemas !== undefined && { schemas: options.schemas }),
    ...(options.validate !== undefined && { validate: options.validate }),
    ...(options.load !== undefined && { load: options.load }),
  });
  // ECSON input: the document is decoded first, so a malformed typed value
  // fails in the codec, at its path inside the typed value.
  const parseEcson = (text: string, parseOptions?: { json5?: boolean }): unknown => {
    try {
      return codec.parse(text, parseOptions);
    } catch (error) {
      throw atField(convert, () => parsePlain(text, parseOptions), error);
    }
  };
  const decodeEcson = (tree: JsonValue): unknown => {
    try {
      return codec.decode(tree);
    } catch (error) {
      throw atField(convert, () => tree, error);
    }
  };
  return {
    parse: (text, parseOptions) => convert(json ? parsePlain(text, parseOptions) : parseEcson(text, parseOptions)),
    decode: (tree) => convert(json ? tree : decodeEcson(tree)),
  };
}

/**
 * ESType `CONVERT_MALFORMED_ECSON` for ECSON input: when the codec rejects a
 * typed value, the converter runs on the raw tree, where the forms of the
 * fields with `estype` are decoded on their own and a malformed one fails with
 * the path of the field. That error replaces the codec's when it is the same
 * failure (same code, its path a prefix of the codec's). Otherwise (the value
 * is not in a field with `estype`, or the raw walk stops earlier) the codec's
 * error stands. Only runs when decoding failed.
 */
function atField(convert: (value: unknown) => unknown, tree: () => JsonValue, error: unknown): unknown {
  if (!(error instanceof EcsonError) || error.code !== 'TYPEDEF_VALIDATE') return error;
  try {
    convert(tree());
  } catch (field) {
    if (field instanceof EcsonError && field.code === error.code && isPrefix(field.path, error.path)) return field;
  }
  return error;
}

const isPrefix = (prefix: readonly (string | number)[], path: readonly (string | number)[]): boolean =>
  prefix.length <= path.length && prefix.every((key, i) => key === path[i]);

/** ECSON (or, with `input: 'json'`, plain JSON) text to host value, with native values in the fields with `estype`. */
export const parse = (text: string, options: SchemaParseOptions): unknown =>
  createReader(options).parse(text, options.json5 === undefined ? undefined : { json5: options.json5 });

/** JSON tree to host value, with native values in the fields with `estype`; see `createReader`. */
export const decode = (tree: JsonValue, options: SchemaReadOptions): unknown => createReader(options).decode(tree);
