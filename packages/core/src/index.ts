/**
 * @ecson/core: reference implementation of ECSON (ECMAScript Object Notation)
 * 0.2.0: the core type set, plus the References (`$rel`) and Error (`$error`)
 * type sets, active by default. See the package README for the API guide.
 *
 * @packageDocumentation
 */
import { createCodec, parseText, type Codec, type ParseOptions, type PlainStringifyOptions, type StringifyOptions } from './codec.ts';
import type { Conformance } from './conformance.ts';
import type { JsonValue, PlainJsonValue } from './json.ts';

export { createCodec } from './codec.ts';
export type {
  Codec,
  CodecOptions,
  OutOfModelEntry,
  OutOfModelReason,
  ParseOptions,
  PlainStringifyOptions,
  SerializableClass,
  StringifyOptions,
  TypeSetOptions,
} from './codec.ts';
export { SPEC_VERSION } from './conformance.ts';
export type { Conformance } from './conformance.ts';
export { EcsonError } from './errors.ts';
export type { EcsonErrorCategory, EcsonErrorCode, EcsonPath } from './errors.ts';
export type { JsonObject, JsonValue, PlainJsonObject, PlainJsonValue } from './json.ts';
export type { TemporalKind } from './temporal-format.ts';
export { OMIT, defineType, defineTypeSet } from './typedef.ts';
export type { DecodeContext, EncodeContext, PlainContext, TypeDefinition, TypeSet } from './typedef.ts';
export { OpaqueTemporal, UnknownTag } from './values.ts';
export { CORE_TAGS } from './official.ts';
export { createErrorSet, error } from './error/index.ts';
export type { ErrorSetOptions } from './error/index.ts';
export { Rel, isAbsoluteUri, isUri, isUriReference, parseLinkHeader, references } from './references/index.ts';
export type { Link, RelKind } from './references/index.ts';

/** `MEDIA_TYPE`: media type for ECSON content (spec section 8.3). */
export const MEDIA_TYPE = 'application/vnd.ecson+json';

const defaultCodec: Codec = createCodec();

/** Host value to ECSON text, with the default codec (core, References and Error type sets). */
export const stringify = (value: unknown, options?: StringifyOptions): string => defaultCodec.stringify(value, options);
/** ECSON text (JSON, or JSON5 with `{ json5: true }`) to host value, with the default codec (core, References and Error type sets). */
export const parse = (text: string, options?: ParseOptions): unknown => defaultCodec.parse(text, options);
/** Host value to ECSON tree (JSON value), with the default codec (core, References and Error type sets). */
export const encode = (value: unknown): JsonValue => defaultCodec.encode(value);
/** ECSON tree (JSON value, e.g. a subtree of a larger parsed JSON) to host value, with the default codec (core, References and Error type sets). */
export const decode = (tree: JsonValue): unknown => defaultCodec.decode(tree);
/** Host value to plain JSON form (spec section 5.3), with the default codec (core, References and Error type sets). */
export const toPlain = (value: unknown): PlainJsonValue => defaultCodec.toPlain(value);
/** Host value to plain JSON text (spec section 5.3); `bigint` becomes a JSON number of any size. */
export const stringifyPlain = (value: unknown, options?: PlainStringifyOptions): string =>
  defaultCodec.stringifyPlain(value, options);

/**
 * `PLAIN_FORM_READ`: reads plain JSON text as plain JSON. Keys starting with
 * `$` are plain keys and no object is a typed value. `__proto__` keys become
 * own properties. A number zero written `-0` is zero (`TYPE_NUMBER_ZERO_READ`).
 */
export const parsePlain = (text: string, options?: ParseOptions): JsonValue => positiveZeros(parseText(text, options?.json5 === true));

/** TYPE_NUMBER_ZERO_READ: replaces negative zeros of a parsed tree with zero (iterative, any depth). */
function positiveZeros(tree: JsonValue): JsonValue {
  if (Object.is(tree, -0)) return 0;
  const stack: (JsonValue[] | Record<string, JsonValue>)[] = [];
  if (tree !== null && typeof tree === 'object') stack.push(tree);
  while (stack.length > 0) {
    const node = stack.pop() as Record<string, JsonValue>;
    for (const key of Object.keys(node)) {
      const item = node[key] as JsonValue;
      if (Object.is(item, -0)) node[key] = 0;
      else if (item !== null && typeof item === 'object') stack.push(item);
    }
  }
  return tree;
}

/**
 * True when a JSON tree node is a typed value (`TYPED_VALUE`): an object with
 * exactly one key that starts with a single `$`. Useful to find ECSON values
 * inside a larger JSON document.
 */
export function isTypedValue(node: unknown): node is Record<string, JsonValue> {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return false;
  const keys = Object.keys(node);
  return keys.length === 1 && (keys[0] as string).startsWith('$') && !(keys[0] as string).startsWith('$$');
}

/** Conformance of the default codec (`CONFORMANCE_DECLARE`): `Core + References + Error`. */
export const conformance: Conformance = defaultCodec.conformance;
