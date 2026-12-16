// Core type set (spec section 3). Each type is a TypeDefinition; comments cite rule codes.
import { decodeBase64, encodeBase64 } from './base64.ts';
import { isPlainObject, type JsonObject, type JsonValue } from './json.ts';
import { MAX_EPOCH_MS, parseRfc3339 } from './rfc3339.ts';
import { isTemporalString, type TemporalKind } from './temporal-format.ts';
import type { EcsonErrorCode } from './errors.ts';
import { OMIT, type DecodeContext, type EncodeContext, type TypeDefinition } from './typedef.ts';
import { OpaqueTemporal } from './values.ts';

const toStringTag = (value: unknown): string => Object.prototype.toString.call(value);

/** Checks that `form` is a JSON object with exactly the given keys. */
function hasExactKeys(form: JsonValue, keys: readonly string[]): form is JsonObject {
  if (!isPlainObject(form)) return false;
  const own = Object.keys(form);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(form, k));
}

// 3.1 $date ---------------------------------------------------------------

const { getTime, getUTCFullYear, toISOString } = Date.prototype;

export const dateType: TypeDefinition<Date> = {
  tag: '$date',
  is: (value) => toStringTag(value) === '[object Date]',
  serialize(date) {
    // Date.prototype methods, so that subclasses cannot change the form.
    const time = getTime.call(date);
    if (Number.isNaN(time)) return null; // TYPE_DATE_INVALID
    const year = getUTCFullYear.call(date);
    if (year < 0 || year > 9999) return time; // TYPE_DATE_EPOCH_RANGE
    return toISOString.call(date); // TYPE_DATE_STRING
  },
  deserialize(form, ctx) {
    if (form === null) return new Date(Number.NaN); // TYPE_DATE_INVALID
    if (typeof form === 'string') {
      // TYPE_DATE_READ_STRICT: RFC 3339 date-time, any offset, fraction truncated to milliseconds.
      const time = parseRfc3339(form);
      if (time === undefined) return ctx.malformed(`invalid RFC 3339 date ${JSON.stringify(form)}`, 'TYPE_DATE_READ_STRICT');
      return new Date(time);
    }
    if (typeof form === 'number') {
      // TYPE_DATE_READ_STRICT / TYPE_DATE_EPOCH: integer milliseconds within the ECMAScript time range.
      if (!Number.isInteger(form) || Math.abs(form) > MAX_EPOCH_MS) {
        ctx.malformed(`invalid epoch milliseconds ${form}`, 'TYPE_DATE_READ_STRICT');
      }
      return new Date(form === 0 ? 0 : form);
    }
    return ctx.malformed('$date must be a string, an integer or null', 'TYPE_DATE_READ');
  },
  plain(date) {
    // PLAIN_FORM_DEFAULT table: RFC 3339 string, expanded year outside 0000-9999, null when invalid.
    return Number.isNaN(getTime.call(date)) ? null : toISOString.call(date);
  },
};

// Processing limits (spec section 5.2) ----------------------------------

/** Limits of a codec that the core types apply; `Infinity` is no limit. */
export interface CoreLimits {
  /** `BIGINT_LIMIT`: digits of a `$bigint`, without the sign. */
  readonly bigIntDigits: number;
  /** 10^bigIntDigits, the smallest integer with more digits; `undefined` without a limit. */
  readonly bigIntBound: bigint | undefined;
}

/** What the codec gives the core types when serializing, besides {@link EncodeContext}. */
export interface CoreEncodeContext extends EncodeContext {
  readonly limits: CoreLimits;
}

/** What the codec gives the core types when deserializing, besides {@link DecodeContext}. */
export interface CoreDecodeContext extends TemporalDecodeContext {
  readonly limits: CoreLimits;
  /** Fails with a limit code at the current path. */
  fail(code: EcsonErrorCode, message: string): never;
  /** `SYMBOL_REGISTRY_LIMIT`: counts a registry key of this deserialization, failing past a limit. */
  registerSymbolKey(key: string): void;
}

// 3.2 $bigint -------------------------------------------------------------

const BIGINT_FORM = /^(?:0|-?[1-9][0-9]*)$/;

export const bigintType: TypeDefinition<bigint> = {
  tag: '$bigint',
  is: (value) => typeof value === 'bigint',
  serialize(value, ctx) {
    // BIGINT_LIMIT, checked without toString (quadratic in some runtimes): more than n digits is |value| >= 10^n.
    const { bigIntDigits, bigIntBound } = (ctx as CoreEncodeContext).limits;
    if (bigIntBound !== undefined && (value < 0n ? -value : value) >= bigIntBound) {
      ctx.fail('BIGINT_LIMIT', `$bigint has more than ${bigIntDigits} digits`);
    }
    return value.toString(); // TYPE_BIGINT
  },
  deserialize(form, ctx) {
    // TYPE_BIGINT: decimal digits, optional "-", no "+", no leading zeros; "-0" is not the form of zero.
    if (typeof form !== 'string' || !BIGINT_FORM.test(form)) {
      return ctx.malformed(`invalid $bigint ${JSON.stringify(form)}`, 'TYPE_BIGINT');
    }
    const core = ctx as CoreDecodeContext;
    const { bigIntDigits } = core.limits;
    // BIGINT_LIMIT before the conversion: without leading zeros, the length of the form is the size of the integer.
    const digits = form.startsWith('-') ? form.length - 1 : form.length;
    if (digits > bigIntDigits) return core.fail('BIGINT_LIMIT', `$bigint has ${digits} digits, more than ${bigIntDigits}`);
    try {
      return BigInt(form);
    } catch (error) {
      // A runtime may refuse a valid but very long integer (Bun: RangeError "Out of memory" above about 315 thousand
      // digits, reached only with a larger limit): a limit of the runtime, and parse only throws EcsonError.
      if (error instanceof RangeError) return core.fail('BIGINT_LIMIT', `$bigint is too large for this runtime: ${error.message}`);
      throw error;
    }
  },
  plain: (value) => value,
};

// 3.3 $number -------------------------------------------------------------

export const numberType: TypeDefinition<number> = {
  tag: '$number',
  is: (value) => typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0)),
  serialize(value) {
    // TYPE_NUMBER_SPECIAL
    if (Number.isNaN(value)) return 'NaN';
    if (value === Infinity) return 'Infinity';
    if (value === -Infinity) return '-Infinity';
    return '-0';
  },
  deserialize(form, ctx) {
    switch (form) {
      case 'NaN':
        return Number.NaN;
      case 'Infinity':
        return Infinity;
      case '-Infinity':
        return -Infinity;
      case '-0':
        return -0;
      default:
        // TYPE_NUMBER_PLAIN: other numbers are never $number.
        return ctx.malformed(`invalid $number ${JSON.stringify(form)}`, 'TYPE_NUMBER_SPECIAL');
    }
  },
  plain: (value) => (Object.is(value, -0) ? 0 : null),
};

// 3.4 $undefined ----------------------------------------------------------

export const undefinedType: TypeDefinition<undefined> = {
  tag: '$undefined',
  is: (value) => value === undefined,
  serialize: () => true, // TYPE_UNDEFINED
  deserialize(form, ctx) {
    if (form !== true) ctx.malformed('$undefined must be true', 'TYPE_UNDEFINED');
    return undefined;
  },
  plain: () => OMIT, // omitted as an object member, null elsewhere (the codec decides)
};

// 3.5 $regexp -------------------------------------------------------------

const REGEXP_FLAGS = /^[dgimsuvy]*$/;

function validFlags(flags: string): boolean {
  return REGEXP_FLAGS.test(flags) && new Set(flags).size === flags.length;
}

export const regexpType: TypeDefinition<RegExp> = {
  tag: '$regexp',
  is: (value) => toStringTag(value) === '[object RegExp]',
  serialize(value, ctx) {
    // TYPE_REGEXP: flags limited to d, g, i, m, s, u, v, y.
    if (!validFlags(value.flags)) ctx.fail('TYPE_REGEXP', `unsupported RegExp flags ${JSON.stringify(value.flags)}`);
    return { source: value.source, flags: value.flags };
  },
  deserialize(form, ctx) {
    if (!hasExactKeys(form, ['source', 'flags']) || typeof form.source !== 'string' || typeof form.flags !== 'string') {
      return ctx.malformed('$regexp must be { source: string, flags: string }', 'TYPE_REGEXP');
    }
    if (!validFlags(form.flags)) ctx.malformed(`invalid RegExp flags ${JSON.stringify(form.flags)}`, 'TYPE_REGEXP_VALID');
    try {
      return new RegExp(form.source, form.flags);
    } catch (error) {
      return ctx.malformed(`invalid RegExp source: ${(error as Error).message}`, 'TYPE_REGEXP_VALID');
    }
  },
  plain: (value) => `/${value.source}/${value.flags}`,
};

// 3.6 $symbol -------------------------------------------------------------

const WELL_KNOWN_SYMBOLS: ReadonlySet<symbol> = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((name) => (Symbol as unknown as Record<string, unknown>)[name])
    .filter((value): value is symbol => typeof value === 'symbol'),
);

export const symbolType: TypeDefinition<symbol> = {
  tag: '$symbol',
  is: (value) => typeof value === 'symbol',
  serialize(value, ctx) {
    const key = Symbol.keyFor(value);
    if (key !== undefined) return { for: key }; // TYPE_SYMBOL_REGISTERED
    if (WELL_KNOWN_SYMBOLS.has(value)) {
      ctx.fail('TYPE_SYMBOL_WELL_KNOWN', `cannot serialize well-known ${String(value)}`);
    }
    return value.description ?? ''; // TYPE_SYMBOL_UNIQUE
  },
  deserialize(form, ctx) {
    if (typeof form === 'string') return Symbol(form);
    if (hasExactKeys(form, ['for']) && typeof form.for === 'string') {
      // SYMBOL_REGISTRY_LIMIT: checked before Symbol.for, which V8 never releases.
      (ctx as CoreDecodeContext).registerSymbolKey(form.for);
      return Symbol.for(form.for); // TYPE_SYMBOL_REGISTERED
    }
    return ctx.malformed('$symbol must be a string or { for: string }', 'TYPE_SYMBOL_UNIQUE');
  },
  plain(value) {
    const key = Symbol.keyFor(value);
    if (key !== undefined) return key;
    if (WELL_KNOWN_SYMBOLS.has(value)) {
      throw new TypeError('unreachable: well-known symbols are rejected by the codec');
    }
    return value.description ?? '';
  },
};

export const isWellKnownSymbol = (value: symbol): boolean => WELL_KNOWN_SYMBOLS.has(value);

// 3.7 $set / 3.8 $map -------------------------------------------------------

export const setType: TypeDefinition<Set<unknown>> = {
  tag: '$set',
  is: (value) => toStringTag(value) === '[object Set]',
  serialize: (value, ctx) => Array.from(value, (item, i) => ctx.encode(item, i)), // TYPE_SET
  deserialize(form, ctx) {
    if (!Array.isArray(form)) return ctx.malformed('$set must be an array', 'TYPE_SET');
    const set = new Set(form.map((item, i) => ctx.decode(item, i)));
    // A Set never serializes duplicates; duplicates would lose data on the way back.
    if (set.size !== form.length) ctx.malformed('$set contains duplicate values', 'TYPE_SET_MAP_DUPLICATES');
    return set;
  },
  plain: (value, ctx) => Array.from(value, (item, i) => ctx.plain(item, i)),
};

export const mapType: TypeDefinition<Map<unknown, unknown>> = {
  tag: '$map',
  is: (value) => toStringTag(value) === '[object Map]',
  serialize: (value, ctx) => Array.from(value, ([k, v], i) => [ctx.encode(k, i), ctx.encode(v, i)]), // TYPE_MAP
  deserialize(form, ctx) {
    if (!Array.isArray(form)) return ctx.malformed('$map must be an array of [key, value] pairs', 'TYPE_MAP');
    const map = new Map<unknown, unknown>();
    form.forEach((pair, i) => {
      if (!Array.isArray(pair) || pair.length !== 2) return ctx.malformed('$map entries must be [key, value] pairs', 'TYPE_MAP');
      const key = ctx.decode(pair[0] as JsonValue, i);
      if (map.has(key)) ctx.malformed('$map contains duplicate keys', 'TYPE_SET_MAP_DUPLICATES');
      map.set(key, ctx.decode(pair[1] as JsonValue, i));
    });
    return map;
  },
  plain: (value, ctx) => Array.from(value, ([k, v], i) => [ctx.plain(k, i), ctx.plain(v, i)]),
};

// 3.9 $bytes --------------------------------------------------------------

/** Byte kinds of TYPE_BYTES_TYPES with their element size. */
export const BYTES_KINDS = {
  ArrayBuffer: 1,
  Buffer: 1,
  Int8Array: 1,
  Uint8Array: 1,
  Uint8ClampedArray: 1,
  Int16Array: 2,
  Uint16Array: 2,
  Float16Array: 2,
  Int32Array: 4,
  Uint32Array: 4,
  Float32Array: 4,
  Float64Array: 8,
  BigInt64Array: 8,
  BigUint64Array: 8,
} as const;
export type BytesKind = keyof typeof BYTES_KINDS;
export type BytesValue = ArrayBuffer | ArrayBufferView;

const LITTLE_ENDIAN_HOST = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

interface BufferLike {
  isBuffer(value: unknown): boolean;
  from(bytes: Uint8Array): Uint8Array;
}
const hostBuffer = (): BufferLike | undefined => {
  const candidate = (globalThis as { Buffer?: BufferLike }).Buffer;
  return typeof candidate?.isBuffer === 'function' ? candidate : undefined;
};

/** Returns the TYPE_BYTES_TYPES kind of a host value, or undefined. */
export function bytesKind(value: unknown): BytesKind | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  if (hostBuffer()?.isBuffer(value)) return 'Buffer';
  const tag = toStringTag(value).slice(8, -1);
  if (tag === 'ArrayBuffer') return 'ArrayBuffer';
  if (tag !== 'ArrayBuffer' && tag in BYTES_KINDS && ArrayBuffer.isView(value)) return tag as BytesKind;
  return undefined;
}

/** Copies the bytes of a value, swapping element bytes to little-endian on big-endian hosts. */
export function littleEndianBytes(value: BytesValue, kind: BytesKind): Uint8Array {
  const bytes =
    kind === 'ArrayBuffer'
      ? new Uint8Array((value as ArrayBuffer).slice(0))
      : new Uint8Array((value as ArrayBufferView).buffer, (value as ArrayBufferView).byteOffset, (value as ArrayBufferView).byteLength).slice();
  return LITTLE_ENDIAN_HOST ? bytes : swapBytes(bytes, BYTES_KINDS[kind]);
}

function swapBytes(bytes: Uint8Array, size: number): Uint8Array {
  if (size > 1) {
    for (let i = 0; i < bytes.length; i += size) bytes.subarray(i, i + size).reverse();
  }
  return bytes;
}

/** Builds the host value for a kind from little-endian bytes (TYPE_BYTES_FALLBACK when unavailable). */
export function bytesFromLittleEndian(kind: BytesKind, bytes: Uint8Array): BytesValue {
  if (kind === 'ArrayBuffer') return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  if (kind === 'Buffer') return hostBuffer()?.from(bytes) ?? bytes;
  if (kind === 'Uint8Array') return bytes;
  const Ctor = (globalThis as unknown as Record<string, new (buffer: ArrayBuffer) => ArrayBufferView>)[kind];
  if (typeof Ctor !== 'function') return bytes; // TYPE_BYTES_FALLBACK: plain byte sequence
  const own = LITTLE_ENDIAN_HOST ? bytes.slice() : swapBytes(bytes.slice(), BYTES_KINDS[kind]);
  return new Ctor(own.buffer as ArrayBuffer);
}

export const bytesType: TypeDefinition<BytesValue> = {
  tag: '$bytes',
  is: (value) => bytesKind(value) !== undefined,
  serialize(value) {
    const kind = bytesKind(value) as BytesKind;
    // TYPE_BYTES, TYPE_BYTES_LITTLE_ENDIAN
    return { type: kind, data: encodeBase64(littleEndianBytes(value, kind)) };
  },
  deserialize(form, ctx) {
    if (!hasExactKeys(form, ['type', 'data']) || typeof form.type !== 'string' || typeof form.data !== 'string') {
      return ctx.malformed('$bytes must be { type: string, data: string }', 'TYPE_BYTES');
    }
    if (!Object.hasOwn(BYTES_KINDS, form.type)) {
      ctx.malformed(`unknown $bytes type ${JSON.stringify(form.type)}`, 'TYPE_BYTES_TYPES');
    }
    const kind = form.type as BytesKind;
    const bytes = decodeBase64(form.data);
    if (bytes === undefined) return ctx.malformed('$bytes data is not padded RFC 4648 Base64', 'TYPE_BYTES_VALID');
    if (bytes.length % BYTES_KINDS[kind] !== 0) {
      ctx.malformed(`${kind} data length ${bytes.length} is not a multiple of ${BYTES_KINDS[kind]}`, 'TYPE_BYTES_VALID');
    }
    return bytesFromLittleEndian(kind, bytes);
  },
  plain(value) {
    return encodeBase64(littleEndianBytes(value, bytesKind(value) as BytesKind));
  },
};

// 3.10 Temporal -------------------------------------------------------------

/** Tags of the Temporal types (TYPE_TEMPORAL table). */
export const TEMPORAL_TAGS: Readonly<Record<TemporalKind, string>> = {
  Instant: '$instant',
  ZonedDateTime: '$zoneddatetime',
  PlainDateTime: '$plaindatetime',
  PlainDate: '$plaindate',
  PlainTime: '$plaintime',
  PlainYearMonth: '$plainyearmonth',
  PlainMonthDay: '$plainmonthday',
  Duration: '$duration',
};

type TemporalNamespace = Record<TemporalKind, { from(text: string): { toString(): string }; prototype: object }>;

/** The native Temporal namespace, when the runtime has it. */
export const nativeTemporal = (): TemporalNamespace | undefined =>
  (globalThis as { Temporal?: TemporalNamespace }).Temporal;

/** Temporal decoding mode, read by the codec from its options. */
export interface TemporalDecodeContext extends DecodeContext {
  readonly temporal: 'auto' | 'opaque';
}

/** TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY: these kinds only in the ISO 8601 calendar. */
const ISO_ONLY: ReadonlySet<TemporalKind> = new Set(['PlainYearMonth', 'PlainMonthDay']);

function temporalType(kind: TemporalKind): TypeDefinition<{ toString(): string; calendarId?: string }> {
  const isoOnly = ISO_ONLY.has(kind);
  return {
    tag: TEMPORAL_TAGS[kind],
    is(value) {
      if (value instanceof OpaqueTemporal) return value.kind === kind;
      const ctor = nativeTemporal()?.[kind];
      return ctor !== undefined && typeof value === 'object' && value !== null && value instanceof (ctor as unknown as abstract new () => object);
    },
    serialize(value, ctx) {
      if (isoOnly && !(value instanceof OpaqueTemporal) && value.calendarId !== 'iso8601') {
        ctx.fail('TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY', `${kind} in the ${String(value.calendarId)} calendar cannot be serialized: only ISO 8601`);
      }
      return value.toString(); // TYPE_TEMPORAL: toString() with default options
    },
    deserialize(form, ctx) {
      if (isoOnly && typeof form === 'string' && /\[!?u-ca=/.test(form)) {
        return ctx.malformed(`${kind} only in the ISO 8601 calendar: ${JSON.stringify(form)}`, 'TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY');
      }
      // TYPE_TEMPORAL_SYNTAX: the syntax of the default toString(), in native and opaque modes.
      if (typeof form !== 'string' || !isTemporalString(kind, form)) {
        return ctx.malformed(`invalid ${kind} string ${JSON.stringify(form)}`, 'TYPE_TEMPORAL_SYNTAX');
      }
      const native = nativeTemporal();
      if (native === undefined || (ctx as TemporalDecodeContext).temporal === 'opaque') {
        return new OpaqueTemporal(kind, form); // TYPE_TEMPORAL_OPAQUE
      }
      try {
        return native[kind].from(form);
      } catch (error) {
        return ctx.malformed(`invalid ${kind}: ${(error as Error).message}`, 'TYPE_TEMPORAL');
      }
    },
    plain: (value) => value.toString(),
  };
}

export const temporalTypes: readonly TypeDefinition[] = (Object.keys(TEMPORAL_TAGS) as TemporalKind[]).map(temporalType);

/** The core type set, in serialization detection order. */
export const coreTypes: readonly TypeDefinition[] = [
  numberType,
  bigintType,
  undefinedType,
  symbolType,
  dateType,
  regexpType,
  setType,
  mapType,
  bytesType,
  ...temporalTypes,
];
