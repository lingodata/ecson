/** A JSON value as produced by `JSON.parse` (RFC 8259 data model). */
export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;
export interface JsonObject {
  [key: string]: JsonValue;
}

/**
 * A value in the plain JSON form (spec section 5.3). Same as {@link JsonValue},
 * except that integers of any size are kept exact as `bigint` (the plain form of
 * `$bigint` is a JSON number of any size).
 */
export type PlainJsonValue = null | boolean | number | bigint | string | PlainJsonValue[] | PlainJsonObject;
export interface PlainJsonObject {
  [key: string]: PlainJsonValue;
}

/** Defines an own enumerable data property, also for the key `__proto__` (PROTO_OWN_PROPERTY: no prototype pollution). */
export function setOwn(target: object, key: string, value: unknown): void {
  if (key === '__proto__') {
    Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
  } else {
    (target as Record<string, unknown>)[key] = value;
  }
}

/** True for objects whose prototype is `Object.prototype` or `null`. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
