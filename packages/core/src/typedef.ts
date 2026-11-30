import type { EcsonErrorCode } from './errors.ts';
import type { JsonValue, PlainJsonValue } from './json.ts';

/** Returned by {@link TypeDefinition.plain} to omit an object member (plain form of `$undefined`). */
export const OMIT: unique symbol = Symbol('ecson.omit');
export type Omit = typeof OMIT;

/** Context given to {@link TypeDefinition.serialize}. */
export interface EncodeContext {
  /** Serializes a nested host value to its ECSON tree (escape and typed values applied). */
  encode(value: unknown, key?: string | number): JsonValue;
  /** Fails the serialization with a rule code. */
  fail(code: EcsonErrorCode, message: string): never;
}

/** Context given to {@link TypeDefinition.deserialize}. */
export interface DecodeContext {
  /** Deserializes a nested ECSON tree to a host value. */
  decode(form: JsonValue, key?: string | number): unknown;
  /** Fails with `TYPEDEF_VALIDATE`: the serialized form does not match the type definition. */
  malformed(message: string, rule?: string): never;
}

/** Context given to {@link TypeDefinition.plain}. */
export interface PlainContext {
  /** Converts a nested host value to its plain JSON form. */
  plain(value: unknown, key?: string | number): PlainJsonValue;
  /** Converts an ECSON tree to its plain JSON form (decode, then plain). */
  plainFromEcson(form: JsonValue): PlainJsonValue;
}

/**
 * A type definition (spec section 5.1): a tag, its serialized form, the
 * validation of that form and, optionally, a custom plain JSON form.
 *
 * - `is` recognizes host values of this type when serializing.
 * - `serialize` returns the serialized form (a JSON tree, without the tag).
 *   Use `ctx.encode` for nested values so that escaping and typed values apply.
 * - `deserialize` validates the serialized form and returns the host value;
 *   call `ctx.malformed` when the form is invalid (`TYPEDEF_VALIDATE`).
 *   Use `ctx.decode` for nested ECSON values.
 * - `plain` (optional, `PLAIN_FORM_CUSTOM`) returns the plain JSON form. When
 *   absent, the plain form is the serialized form itself in plain JSON form
 *   (`PLAIN_FORM_DEFAULT`).
 */
export interface TypeDefinition<T = any> {
  readonly tag: string;
  is(value: unknown): boolean;
  serialize(value: T, ctx: EncodeContext): JsonValue;
  deserialize(form: JsonValue, ctx: DecodeContext): T;
  plain?(value: T, ctx: PlainContext): PlainJsonValue | Omit;
}

/** A named group of type definitions (spec section 4). */
export interface TypeSet {
  readonly name: string;
  readonly types: readonly TypeDefinition[];
}

/** Defines an application type. Its tag must have a namespace, such as `$acme.money` (spec section 6). */
export function defineType<T>(definition: TypeDefinition<T>): TypeDefinition<T> {
  return definition;
}

/** Groups application types in a named type set. */
export function defineTypeSet(name: string, types: readonly TypeDefinition[]): TypeSet {
  return { name, types };
}
