/**
 * @ecson/bson: ECSON BSON type set (spec section 4.1). Forms identical to the
 * canonical MongoDB Extended JSON v2 forms of ObjectId, Binary, Decimal128,
 * Timestamp, MinKey and MaxKey. Standard ECMAScript only; no `bson` or
 * `mongodb` dependency.
 *
 * @packageDocumentation
 */
import { defineTypeSet, type DecodeContext, type JsonValue, type TypeDefinition, type TypeSet } from '@ecson/core';
import { decodeBase64, defineOfficialTypeSet, encodeBase64, isPlainObject, type ReadHook } from '@ecson/core/internal';

const HEX24 = /^[0-9a-fA-F]{24}$/;

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

// ObjectId -------------------------------------------------------------------

/** BSON ObjectId: 12 bytes, big-endian. */
export class ObjectId {
  readonly bytes: Uint8Array;

  /** @param input 24 hexadecimal characters in any case, or 12 bytes. */
  constructor(input: string | Uint8Array) {
    if (typeof input === 'string') {
      if (!HEX24.test(input)) throw new TypeError('ObjectId: expected 24 hexadecimal characters');
      const bytes = new Uint8Array(12);
      for (let i = 0; i < 12; i++) bytes[i] = parseInt(input.slice(i * 2, i * 2 + 2), 16);
      this.bytes = bytes;
    } else if (input instanceof Uint8Array && input.length === 12) {
      this.bytes = new Uint8Array(input);
    } else {
      throw new TypeError('ObjectId: expected a string of 24 hexadecimal characters or 12 bytes');
    }
  }

  /** BSON_HEX_CASE: always 24 lowercase hexadecimal characters. */
  toHexString(): string {
    return toHex(this.bytes);
  }

  toString(): string {
    return this.toHexString();
  }

  equals(other: unknown): boolean {
    return other instanceof ObjectId && this.toHexString() === other.toHexString();
  }

  static isValid(input: unknown): boolean {
    if (typeof input === 'string') return HEX24.test(input);
    if (input instanceof ObjectId) return true;
    return input instanceof Uint8Array && input.length === 12;
  }
}

// Binary ---------------------------------------------------------------------

/** BSON Binary: bytes and a subtype (integer 0 to 255). */
export class Binary {
  readonly bytes: Uint8Array;
  readonly subType: number;

  constructor(bytes: Uint8Array, subType: number = 0) {
    if (!(bytes instanceof Uint8Array)) throw new TypeError('Binary: bytes must be a Uint8Array');
    if (!Number.isInteger(subType) || subType < 0 || subType > 255) {
      throw new TypeError('Binary: subType must be an integer from 0 to 255');
    }
    this.bytes = new Uint8Array(bytes);
    this.subType = subType;
  }
}

// Decimal128 -----------------------------------------------------------------

const MAX_DIGITS = 34;
const EXP_MIN = -6176;
const EXP_MAX = 6111;
const SPECIAL = /^([+-]?)(nan|inf|infinity)$/i;
const NUMBER = /^([+-]?)(?:([0-9]+)(?:\.([0-9]*))?|\.([0-9]+))(?:[eE]([+-]?)([0-9]+))?$/;

/** To String algorithm of the decimal128 spec, for a finite value. */
function formatDecimal(negative: boolean, digits: string, exp: number): string {
  const sign = negative ? '-' : '';
  const adjusted = exp + digits.length - 1;
  if (exp <= 0 && adjusted >= -6) {
    if (exp === 0) return sign + digits;
    const point = digits.length + exp;
    if (point > 0) return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
    return `${sign}0.${'0'.repeat(-point)}${digits}`;
  }
  const rest = digits.length > 1 ? `.${digits.slice(1)}` : '';
  return `${sign}${digits[0]}${rest}E${adjusted < 0 ? '-' : '+'}${Math.abs(adjusted)}`;
}

/**
 * From String algorithm of the decimal128 spec, without rounding: returns the
 * canonical string, or undefined when the text is not a Decimal128 string or
 * is not exactly representable.
 */
function canonicalDecimal(text: string): string | undefined {
  const special = SPECIAL.exec(text);
  if (special !== null) {
    const word = (special[2] as string).toLowerCase();
    if (word === 'nan') return 'NaN'; // the sign of NaN is dropped
    return special[1] === '-' ? '-Infinity' : 'Infinity';
  }
  const m = NUMBER.exec(text);
  if (m === null) return undefined;
  const negative = m[1] === '-';
  const fraction = m[3] ?? m[4] ?? '';
  // Exponent digits beyond 9 are clamped: any such exponent is out of range anyway.
  const expDigits = (m[6] ?? '0').replace(/^0+(?=.)/, '');
  const written = expDigits.length > 9 ? 1e9 : Number(expDigits);
  let exp = (m[5] === '-' ? -written : written) - fraction.length;
  let digits = ((m[2] ?? '') + fraction).replace(/^0+/, '');
  if (digits === '') {
    // Zero: the exponent is clamped, which is exact.
    return formatDecimal(negative, '0', Math.min(EXP_MAX, Math.max(EXP_MIN, exp)));
  }
  // Too many digits: only trailing zeros may be dropped, anything else would round.
  while (digits.length > MAX_DIGITS && digits.endsWith('0')) {
    digits = digits.slice(0, -1);
    exp++;
  }
  if (digits.length > MAX_DIGITS) return undefined;
  if (exp > EXP_MAX) {
    // Clamping: pad the coefficient with zeros while it still fits.
    const pad = exp - EXP_MAX;
    if (digits.length + pad > MAX_DIGITS) return undefined;
    digits += '0'.repeat(pad);
    exp = EXP_MAX;
  } else if (exp < EXP_MIN) {
    // Subnormal: only trailing zeros may be dropped.
    const drop = EXP_MIN - exp;
    if (drop >= digits.length || !/^0*$/.test(digits.slice(digits.length - drop))) return undefined;
    digits = digits.slice(0, digits.length - drop);
    exp = EXP_MIN;
  }
  return formatDecimal(negative, digits, exp);
}

/** BSON Decimal128, kept as its canonical string. Exact values only: rounding is never applied. */
export class Decimal128 {
  /** The canonical Decimal128 string, for example `1E+3`, `-0`, `0.001`, `NaN`, `-Infinity`. */
  readonly value: string;

  constructor(value: string) {
    if (typeof value !== 'string') throw new TypeError('Decimal128: expected a string');
    const canonical = canonicalDecimal(value);
    if (canonical === undefined) throw new TypeError(`Decimal128: invalid or inexact value ${JSON.stringify(value)}`);
    this.value = canonical;
  }

  toString(): string {
    return this.value;
  }
}

// Timestamp ------------------------------------------------------------------

const UINT32_MAX = 4294967295;
const isUint32 = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= UINT32_MAX;

/** BSON Timestamp: seconds `t` and increment `i`, both unsigned 32-bit integers. */
export class Timestamp {
  readonly t: number;
  readonly i: number;

  constructor(value: { t: number; i: number }) {
    if (value === null || typeof value !== 'object' || !isUint32(value.t) || !isUint32(value.i)) {
      throw new TypeError('Timestamp: t and i must be integers from 0 to 4294967295');
    }
    this.t = value.t;
    this.i = value.i;
  }
}

// MinKey / MaxKey ------------------------------------------------------------

/** BSON MinKey: any instance is the MinKey value. */
export class MinKey {}

/** BSON MaxKey: any instance is the MaxKey value. */
export class MaxKey {}

// Type definitions -----------------------------------------------------------

/** True when `form` is a JSON object with exactly the given keys. */
function hasExactKeys(form: JsonValue, keys: readonly string[]): form is Record<string, JsonValue> {
  if (!isPlainObject(form)) return false;
  const own = Object.keys(form);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(form, k));
}

const oidType: TypeDefinition<ObjectId> = {
  tag: '$oid',
  is: (value) => value instanceof ObjectId,
  serialize: (value) => value.toHexString(), // BSON_HEX_CASE: lowercase
  deserialize(form, ctx) {
    // BSON_FORMS, BSON_HEX_CASE: 24 hexadecimal characters in any case.
    if (typeof form !== 'string' || !HEX24.test(form)) {
      return ctx.malformed('$oid must be a string of 24 hexadecimal characters', 'BSON_FORMS');
    }
    return new ObjectId(form);
  },
};

const binaryType: TypeDefinition<Binary> = {
  tag: '$binary',
  is: (value) => value instanceof Binary,
  serialize: (value) => ({
    base64: encodeBase64(value.bytes),
    subType: value.subType.toString(16).padStart(2, '0'), // BSON_HEX_CASE: lowercase
  }),
  deserialize(form, ctx) {
    if (!hasExactKeys(form, ['base64', 'subType']) || typeof form.base64 !== 'string' || typeof form.subType !== 'string') {
      return ctx.malformed('$binary must be { base64: string, subType: string }', 'BSON_FORMS');
    }
    const bytes = decodeBase64(form.base64);
    if (bytes === undefined) return ctx.malformed('$binary base64 must be padded RFC 4648 Base64', 'BSON_FORMS');
    // BSON_HEX_CASE: one or two hexadecimal digits, any case.
    if (!/^[0-9a-fA-F]{1,2}$/.test(form.subType)) {
      return ctx.malformed('$binary subType must be 1 or 2 hexadecimal digits', 'BSON_FORMS');
    }
    return new Binary(bytes, parseInt(form.subType, 16));
  },
  plain: (value) => encodeBase64(value.bytes), // PLAIN_FORM_DEFAULT table: Base64 string
};

const decimalType: TypeDefinition<Decimal128> = {
  tag: '$numberDecimal',
  is: (value) => value instanceof Decimal128,
  serialize: (value) => value.value,
  deserialize(form, ctx) {
    if (typeof form !== 'string') return ctx.malformed('$numberDecimal must be a string', 'BSON_FORMS');
    try {
      return new Decimal128(form);
    } catch {
      return ctx.malformed(`invalid or inexact Decimal128 ${JSON.stringify(form)}`, 'BSON_DECIMAL_EXACT');
    }
  },
};

const timestampType: TypeDefinition<Timestamp> = {
  tag: '$timestamp',
  is: (value) => value instanceof Timestamp,
  serialize: (value) => ({ t: value.t, i: value.i }),
  deserialize(form, ctx) {
    if (!hasExactKeys(form, ['t', 'i']) || !isUint32(form.t) || !isUint32(form.i)) {
      return ctx.malformed('$timestamp must be { t, i } with integers from 0 to 4294967295', 'BSON_FORMS');
    }
    return new Timestamp({ t: form.t, i: form.i });
  },
};

const minKeyType: TypeDefinition<MinKey> = {
  tag: '$minKey',
  is: (value) => value instanceof MinKey,
  serialize: () => 1,
  deserialize(form, ctx) {
    if (form !== 1) return ctx.malformed('$minKey must be 1', 'BSON_FORMS');
    return new MinKey();
  },
  plain: () => null, // PLAIN_FORM_DEFAULT table
};

const maxKeyType: TypeDefinition<MaxKey> = {
  tag: '$maxKey',
  is: (value) => value instanceof MaxKey,
  serialize: () => 1,
  deserialize(form, ctx) {
    if (form !== 1) return ctx.malformed('$maxKey must be 1', 'BSON_FORMS');
    return new MaxKey();
  },
  plain: () => null, // PLAIN_FORM_DEFAULT table
};

const INT64_MIN = -(2n ** 63n);
const INT64_MAX = 2n ** 63n - 1n;
const MAX_TIME = 8_640_000_000_000_000n;
/** Digits of the largest int64 magnitude (2^63 = 9223372036854775808). */
const MAX_INT64_DIGITS = 19;

const notInt64 = (ctx: DecodeContext): never =>
  ctx.malformed('$date $numberLong is not a valid int64 integer', 'BSON_READ_CANONICAL_DATE');

/** BSON_READ_CANONICAL_DATE: `{ "$date": { "$numberLong": "<ms>" } }` is read; the core `$date` handles every other form. */
const readCanonicalDate: ReadHook = (form: JsonValue, ctx: DecodeContext) => {
  if (!hasExactKeys(form, ['$numberLong'])) return { matched: false };
  const text = form.$numberLong;
  if (typeof text !== 'string' || !/^-?[0-9]+$/.test(text)) return { matched: false };
  // An integer with more than 19 significant digits is outside int64: fail before BigInt, whose
  // conversion of a long text is slow on some runtimes (quadratic on Bun). Leading zeros stay valid.
  const negative = text.startsWith('-');
  const digits = text.slice(negative ? 1 : 0).replace(/^0+(?=.)/, '');
  if (digits.length > MAX_INT64_DIGITS) return notInt64(ctx);
  const ms = BigInt(negative ? `-${digits}` : digits);
  if (ms < INT64_MIN || ms > INT64_MAX) return notInt64(ctx);
  if (ms < -MAX_TIME || ms > MAX_TIME) {
    return ctx.malformed('$date $numberLong is outside the range of a Date', 'BSON_READ_CANONICAL_DATE');
  }
  return { matched: true, value: new Date(Number(ms)) };
};

/** The official BSON type set (spec section 4.1): `Core + BSON` when used with `@ecson/core`. */
export const bson: TypeSet = defineOfficialTypeSet(
  defineTypeSet('bson', [oidType, binaryType, decimalType, timestampType, minKeyType, maxKeyType]),
  { label: 'BSON', readHooks: { $date: readCanonicalDate } },
);
