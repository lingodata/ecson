// Host value description language (conformance/README.md, section 4): build and compare.
import { OpaqueTemporal, UnknownTag, type TemporalKind } from '@ecson/core';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Desc = Json;
type Obj = { [key: string]: Json };

/** Extension descriptions (bson.*, rel), provided by the runner when the sets are loaded. */
export interface HostExtension {
  build(desc: Obj): unknown;
  compare(actual: any, desc: Obj): string | undefined;
}

export class SkipCase extends Error {}

const TEMPORAL = (globalThis as unknown as { Temporal?: Record<string, { from(s: string): object }> }).Temporal;

const BYTE_CTORS: Record<string, number> = {
  ArrayBuffer: 1, Buffer: 1, Int8Array: 1, Uint8Array: 1, Uint8ClampedArray: 1, Int16Array: 2, Uint16Array: 2,
  Float16Array: 2, Int32Array: 4, Uint32Array: 4, Float32Array: 4, Float64Array: 8, BigInt64Array: 8, BigUint64Array: 8,
};

const isObj = (d: Desc): d is Obj => d !== null && typeof d === 'object' && !Array.isArray(d);

function defineMember(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
}

function fromBase64(text: string): Uint8Array {
  const B = (globalThis as { Buffer?: { from(s: string, e: string): Uint8Array } }).Buffer;
  if (B) return new Uint8Array(B.from(text, 'base64'));
  const bin = atob(text);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

class OutOfModelPoint {
  x = 1;
}

/** An instance of a class described by `{ "type": "class" }`: toJSON returns `value`. */
export interface FixtureInstance {
  readonly value: unknown;
  toJSON(key?: string): unknown;
}

/** Description `toJSONKey`, as the `value` of `class`, `errorClass` or `toJSON`: toJSON returns the key it gets (TOJSON_CALL). */
const TOJSON_KEY: unique symbol = Symbol('toJSON key');
/** Member `"toJSON": "this"` of `class`, `errorClass`, `mapClass`, `arrayClass` and `dateClass`: toJSON returns the instance itself (TOJSON_RESULT). */
const RETURNS_SELF = new WeakSet<object>();
const toJSONResult = (value: unknown, key: string | undefined, self: object): unknown => (RETURNS_SELF.has(self) ? self : value === TOJSON_KEY ? key : value);

export type FixtureClass = (new (value: unknown) => FixtureInstance) & { fromJSON(value: unknown): FixtureInstance };

const fixtures = new Map<string, FixtureClass>();

/**
 * The test class for an identifier (description `class`, option `classes`).
 * Its runtime name is `o`, like after minification, so that an implementation
 * that took the class identifier from the runtime name would fail (CLASS_IDENTIFIER).
 */
export function fixtureClass(ctor: string): FixtureClass {
  let cls = fixtures.get(ctor);
  if (cls === undefined) {
    const C = class {
      readonly value: unknown;
      constructor(value: unknown) {
        this.value = value;
      }
      toJSON(key?: string): unknown {
        return toJSONResult(this.value, key, this);
      }
      static fromJSON(value: unknown): FixtureInstance {
        return new C(value);
      }
    };
    Object.defineProperty(C, 'name', { value: 'o' });
    cls = C;
    fixtures.set(ctor, cls);
  }
  return cls;
}

const errorFixtures = new Map<string, FixtureClass>();

/**
 * Description `errorClass`, option `errorClasses`: the test class for an identifier
 * that extends `Error` (CLASS_OVER_ERROR). Like `fixtureClass`, toJSON returns the
 * value and the static fromJSON returns a new instance holding it.
 */
export function fixtureErrorClass(ctor: string): FixtureClass {
  let cls = errorFixtures.get(ctor);
  if (cls === undefined) {
    const C = class extends Error {
      readonly value: unknown;
      constructor(value: unknown) {
        super('x');
        this.value = value;
      }
      toJSON(key?: string): unknown {
        return toJSONResult(this.value, key, this);
      }
      static fromJSON(value: unknown): FixtureInstance {
        return new C(value);
      }
    };
    Object.defineProperty(C, 'name', { value: 'o' });
    cls = C;
    errorFixtures.set(ctor, cls);
  }
  return cls;
}

const mapFixtures = new Map<string, FixtureClass>();

/**
 * Description `mapClass`, option `mapClasses`: the test class for an identifier
 * that extends `Map` (CLASS_OVER_ERROR). An instance holds `entries` as a `Map`
 * and `value`; toJSON returns the value and the static fromJSON returns a new
 * instance holding it, without entries.
 */
export function fixtureMapClass(ctor: string): FixtureClass {
  let cls = mapFixtures.get(ctor);
  if (cls === undefined) {
    const C = class extends Map<unknown, unknown> {
      readonly value: unknown;
      constructor(value: unknown, entries: [unknown, unknown][] = []) {
        super(entries);
        this.value = value;
      }
      toJSON(key?: string): unknown {
        return toJSONResult(this.value, key, this);
      }
      static fromJSON(value: unknown): FixtureInstance {
        return new C(value);
      }
    };
    Object.defineProperty(C, 'name', { value: 'o' });
    cls = C;
    mapFixtures.set(ctor, cls);
  }
  return cls;
}

const arrayFixtures = new Map<string, FixtureClass>();

/**
 * Description `arrayClass`, option `arrayClasses`: the test class for an
 * identifier that extends `Array` (CLASS_OVER_ERROR). An instance holds the
 * `items` as its elements and `value`; toJSON returns the value and the
 * static fromJSON returns a new instance holding it, without items. Methods
 * that create arrays from an instance create plain arrays.
 */
export function fixtureArrayClass(ctor: string): FixtureClass {
  let cls = arrayFixtures.get(ctor);
  if (cls === undefined) {
    const C = class extends Array<unknown> {
      static override get [Symbol.species](): ArrayConstructor {
        return Array;
      }
      readonly value: unknown;
      constructor(value: unknown, items: unknown[] = []) {
        super();
        this.push(...items);
        this.value = value;
      }
      toJSON(key?: string): unknown {
        return toJSONResult(this.value, key, this);
      }
      static fromJSON(value: unknown): FixtureInstance {
        return new C(value);
      }
    };
    Object.defineProperty(C, 'name', { value: 'o' });
    cls = C;
    arrayFixtures.set(ctor, cls);
  }
  return cls;
}

const dateFixtures = new Map<string, FixtureClass>();

/**
 * Description `dateClass`, option `dateClasses`: the test class for an identifier
 * that extends `Date` (CLASS_OVER_ERROR). An instance holds the time `epoch` and
 * `value`; toJSON returns the value and the static fromJSON returns a new
 * instance holding it, at epoch 0.
 */
export function fixtureDateClass(ctor: string): FixtureClass {
  let cls = dateFixtures.get(ctor);
  if (cls === undefined) {
    const C = class extends Date {
      readonly value: unknown;
      constructor(value: unknown, epoch = 0) {
        super(epoch);
        this.value = value;
      }
      // Date#toJSON is typed as returning a string; the test class returns any value.
      override toJSON(key?: string): string {
        return toJSONResult(this.value, key, this) as string;
      }
      static fromJSON(value: unknown): FixtureInstance {
        return new C(value);
      }
    };
    Object.defineProperty(C, 'name', { value: 'o' });
    cls = C;
    dateFixtures.set(ctor, cls);
  }
  return cls;
}

const subclasses = new Map<string, FixtureClass>();

/** Description `subclass`: a subclass of the test class of an identifier, never registered (CLASS_EXACT). */
function fixtureSubclass(ctor: string): FixtureClass {
  let cls = subclasses.get(ctor);
  if (cls === undefined) {
    const Base = fixtureClass(ctor);
    cls = class extends Base {};
    subclasses.set(ctor, cls);
  }
  return cls;
}

/** Description `instance`: an instance of a class that is not a known type and has no toJSON. */
class PlainInstance {}

/** Description `toJSON`: an instance of an unregistered class whose toJSON returns `value`. */
class WithToJSON {
  readonly #value: unknown;
  constructor(value: unknown) {
    this.#value = value;
  }
  toJSON(key?: string): unknown {
    return toJSONResult(this.#value, key, this);
  }
}

function hostValue(name: string): unknown {
  switch (name) {
    case 'function': return () => 1;
    case 'function-with-tojson': return Object.assign(() => 1, { toJSON: () => 'called' });
    case 'class-constructor': return class Point {};
    case 'boxed-number': return new Number(2);
    case 'boxed-boolean': return new Boolean(false);
    case 'weakset': return new WeakSet();
    case 'class-instance': return new OutOfModelPoint();
    case 'error': return new Error('x');
    case 'weakmap': return new WeakMap();
    case 'dataview': return new DataView(new ArrayBuffer(2));
    case 'boxed-string': return new String('x');
    case 'symbol-key-object': return { [Symbol('k')]: 1 };
    case 'promise': return Promise.resolve(1);
    case 'array-with-tojson': return Object.assign([1], { toJSON: () => 'called' });
    default: throw new SkipCase(`host value ${name} not available`);
  }
}

/** An instance of the test class of a `class`, `errorClass`, `mapClass`, `arrayClass` or `dateClass` description. */
function buildFixture(desc: Obj, ext: Record<string, HostExtension>, ids: Map<string, unknown>, register: (value: unknown) => void): object {
  switch (desc.type) {
    case 'class':
      return new (fixtureClass(desc.ctor as string))(build(desc.value as Desc, ext, ids));
    case 'errorClass':
      return new (fixtureErrorClass(desc.ctor as string))(build(desc.value as Desc, ext, ids));
    // Registered (`id`) before the entries and items are built, so they can refer to the instance.
    case 'mapClass': {
      const instance = new (fixtureMapClass(desc.ctor as string) as unknown as new (value: unknown) => Map<unknown, unknown>)(build(desc.value as Desc, ext, ids));
      register(instance);
      for (const [k, v] of (desc.entries as [Desc, Desc][] | undefined) ?? []) instance.set(build(k, ext, ids), build(v, ext, ids));
      return instance;
    }
    case 'arrayClass': {
      const instance = new (fixtureArrayClass(desc.ctor as string) as unknown as new (value: unknown) => unknown[])(build(desc.value as Desc, ext, ids));
      register(instance);
      for (const item of (desc.items as Desc[] | undefined) ?? []) instance.push(build(item, ext, ids));
      return instance;
    }
    case 'dateClass':
      return new (fixtureDateClass(desc.ctor as string) as unknown as new (value: unknown, epoch: number) => object)(build(desc.value as Desc, ext, ids), (desc.epoch as number | undefined) ?? 0);
    default:
      throw new SkipCase(`description ${String(desc.type)} is not a test class`);
  }
}

export function build(desc: Desc, ext: Record<string, HostExtension>, ids = new Map<string, unknown>()): unknown {
  if (desc === null || typeof desc !== 'object') return desc;
  if (Array.isArray(desc)) return desc.map((d) => build(d, ext, ids));
  const register = (value: unknown): void => {
    if (typeof desc.id === 'string') ids.set(desc.id, value);
  };
  switch (desc.type) {
    case 'object': {
      const out: Record<string, unknown> = {};
      register(out);
      const entries = Array.isArray(desc.entries) ? (desc.entries as [string, Desc][]) : Object.entries(desc.value as Obj);
      for (const [k, v] of entries) defineMember(out, k, build(v, ext, ids));
      return out;
    }
    case 'array': {
      const out: unknown[] = [];
      register(out);
      for (const v of desc.values as Desc[]) out.push(build(v, ext, ids));
      return out;
    }
    case 'set': {
      const out = new Set<unknown>();
      register(out);
      for (const v of desc.values as Desc[]) out.add(build(v, ext, ids));
      return out;
    }
    case 'map': {
      const out = new Map<unknown, unknown>();
      register(out);
      for (const [k, v] of desc.entries as [Desc, Desc][]) out.set(build(k, ext, ids), build(v, ext, ids));
      return out;
    }
    case 'ref': {
      if (!ids.has(desc.ref as string)) throw new Error(`unknown ref ${String(desc.ref)}`);
      return ids.get(desc.ref as string);
    }
    case 'undefined': return undefined;
    case 'number': return Number(desc.value === '-0' ? '-0' : desc.value);
    case 'bigint': return BigInt(desc.value as string);
    case 'date': return desc.value === null ? new Date(Number.NaN) : desc.epoch !== undefined ? new Date(desc.epoch as number) : new Date(desc.value as string);
    case 'regexp': return new RegExp(desc.source as string, desc.flags as string);
    case 'symbol':
      if (typeof desc.registry === 'string') return Symbol.for(desc.registry);
      if (typeof desc.wellKnown === 'string') return (Symbol as unknown as Record<string, symbol>)[desc.wellKnown];
      return desc.description === null ? Symbol() : Symbol(desc.description as string);
    case 'bytes': {
      const kind = desc.kind as string;
      const bytes = fromBase64(desc.base64 as string);
      if (kind === 'ArrayBuffer') return bytes.buffer;
      if (kind === 'Buffer') {
        const B = (globalThis as { Buffer?: { from(b: Uint8Array): Uint8Array } }).Buffer;
        if (!B) throw new SkipCase('requires buffer');
        return B.from(bytes);
      }
      const Ctor = (globalThis as unknown as Record<string, new (b: ArrayBuffer) => unknown>)[kind];
      if (typeof Ctor !== 'function') throw new SkipCase(`requires ${kind}`);
      return new Ctor(bytes.buffer as ArrayBuffer);
    }
    case 'temporal': {
      const kind = desc.kind as TemporalKind;
      return TEMPORAL ? TEMPORAL[kind]!.from(desc.value as string) : new OpaqueTemporal(kind, desc.value as string);
    }
    case 'unknown': return new UnknownTag(desc.tag as string, desc.value as Json);
    case 'host': return hostValue(desc.name as string);
    case 'class':
    case 'errorClass':
    case 'mapClass':
    case 'arrayClass':
    case 'dateClass': {
      const instance = buildFixture(desc, ext, ids, register);
      register(instance);
      if (desc.toJSON === 'this') RETURNS_SELF.add(instance);
      return instance;
    }
    case 'toJSONKey': return TOJSON_KEY;
    case 'toJSON': return new WithToJSON(build(desc.value as Desc, ext, ids));
    case 'subclass': return new (fixtureSubclass(desc.ctor as string))(build(desc.value as Desc, ext, ids));
    case 'instance': return Object.assign(new PlainInstance(), build(desc.value as Desc, ext, ids));
    default: {
      const e = ext[String(desc.type).split('.')[0] as string];
      if (!e) throw new SkipCase(`description ${String(desc.type)} needs its type set`);
      return e.build(desc);
    }
  }
}

const tagOf = (v: unknown): string => Object.prototype.toString.call(v).slice(8, -1);

function bytesKind(v: unknown): string | undefined {
  const B = (globalThis as { Buffer?: { isBuffer(x: unknown): boolean } }).Buffer;
  if (B?.isBuffer(v)) return 'Buffer';
  const t = tagOf(v);
  return t in BYTE_CTORS && (t === 'ArrayBuffer' || ArrayBuffer.isView(v)) ? t : undefined;
}

function rawEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => rawEqual(x, (b as unknown[])[i]));
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && rawEqual((a as Obj)[k], (b as Obj)[k]));
}

/** Returns a description of the first difference, or undefined when equal. */
export function compare(actual: unknown, desc: Desc, ext: Record<string, HostExtension>, path = '$'): string | undefined {
  const fail = (what: string): string => `${path}: ${what}`;
  if (desc === null || typeof desc !== 'object') {
    if (typeof desc === 'number' && typeof actual === 'number') return Object.is(actual, desc) ? undefined : fail(`expected ${desc}, got ${String(actual)}`);
    return actual === desc ? undefined : fail(`expected ${JSON.stringify(desc)}, got ${show(actual)}`);
  }
  if (Array.isArray(desc)) {
    if (!Array.isArray(actual)) return fail(`expected array, got ${show(actual)}`);
    if (actual.length !== desc.length) return fail(`expected ${desc.length} elements, got ${actual.length}`);
    for (let i = 0; i < desc.length; i++) {
      const d = compare(actual[i], desc[i] as Desc, ext, `${path}[${i}]`);
      if (d) return d;
    }
    return undefined;
  }
  switch (desc.type) {
    case 'object': {
      if (typeof actual !== 'object' || actual === null || ![Object.prototype, null].includes(Object.getPrototypeOf(actual))) return fail(`expected plain object, got ${show(actual)}`);
      const entries = Array.isArray(desc.entries) ? (desc.entries as [string, Desc][]) : Object.entries(desc.value as Obj);
      const keys = Object.keys(actual);
      if (keys.length !== entries.length) return fail(`expected keys ${JSON.stringify(entries.map((e) => e[0]))}, got ${JSON.stringify(keys)}`);
      for (const [k, v] of entries) {
        if (!Object.hasOwn(actual, k)) return fail(`missing key ${JSON.stringify(k)}`);
        const d = compare((actual as Record<string, unknown>)[k], v, ext, `${path}.${k}`);
        if (d) return d;
      }
      return undefined;
    }
    case 'array': return compare(actual, desc.values as Desc, ext, path);
    case 'set': {
      if (tagOf(actual) !== 'Set') return fail(`expected Set, got ${show(actual)}`);
      return compare([...(actual as Set<unknown>)], desc.values as Desc, ext, `${path}<set>`);
    }
    case 'map': {
      if (tagOf(actual) !== 'Map') return fail(`expected Map, got ${show(actual)}`);
      const pairs = [...(actual as Map<unknown, unknown>)];
      const exp = desc.entries as [Desc, Desc][];
      if (pairs.length !== exp.length) return fail(`expected ${exp.length} entries, got ${pairs.length}`);
      for (let i = 0; i < exp.length; i++) {
        const d = compare(pairs[i]![0], exp[i]![0], ext, `${path}<key ${i}>`) ?? compare(pairs[i]![1], exp[i]![1], ext, `${path}<value ${i}>`);
        if (d) return d;
      }
      return undefined;
    }
    case 'undefined': return actual === undefined ? undefined : fail(`expected undefined, got ${show(actual)}`);
    case 'number': {
      const n = Number(desc.value);
      return typeof actual === 'number' && Object.is(actual, desc.value === '-0' ? -0 : n) ? undefined : fail(`expected ${String(desc.value)}, got ${show(actual)}`);
    }
    case 'bigint': return typeof actual === 'bigint' && actual === BigInt(desc.value as string) ? undefined : fail(`expected ${String(desc.value)}n, got ${show(actual)}`);
    case 'date': {
      if (tagOf(actual) !== 'Date') return fail(`expected Date, got ${show(actual)}`);
      const t = (actual as Date).getTime();
      const e = desc.value === null ? Number.NaN : desc.epoch !== undefined ? (desc.epoch as number) : new Date(desc.value as string).getTime();
      return Object.is(t, e) ? undefined : fail(`expected date ${String(desc.value ?? desc.epoch)}, got ${Number.isNaN(t) ? 'Invalid Date' : (actual as Date).toISOString()}`);
    }
    case 'regexp': {
      if (tagOf(actual) !== 'RegExp') return fail(`expected RegExp, got ${show(actual)}`);
      const r = actual as RegExp;
      return r.source === desc.source && r.flags === desc.flags ? undefined : fail(`expected /${String(desc.source)}/${String(desc.flags)}, got ${String(r)}`);
    }
    case 'symbol': {
      if (typeof actual !== 'symbol') return fail(`expected symbol, got ${show(actual)}`);
      if (typeof desc.registry === 'string') return actual === Symbol.for(desc.registry) ? undefined : fail(`expected Symbol.for(${desc.registry})`);
      if (Symbol.keyFor(actual) !== undefined) return fail('expected a unique symbol, got a registered one');
      return actual.description === (desc.description ?? undefined) || (desc.description === null && actual.description === '') ? undefined : fail(`expected description ${JSON.stringify(desc.description)}, got ${JSON.stringify(actual.description)}`);
    }
    case 'bytes': {
      const kind = bytesKind(actual);
      if (kind !== desc.kind) return fail(`expected ${String(desc.kind)}, got ${kind ?? show(actual)}`);
      const bytes = kind === 'ArrayBuffer' ? new Uint8Array(actual as ArrayBuffer) : new Uint8Array((actual as ArrayBufferView).buffer, (actual as ArrayBufferView).byteOffset, (actual as ArrayBufferView).byteLength);
      return toBase64(bytes) === desc.base64 ? undefined : fail(`expected bytes ${String(desc.base64)}, got ${toBase64(bytes)}`);
    }
    case 'temporal': {
      const kind = desc.kind as string;
      if (actual instanceof OpaqueTemporal) return actual.kind === kind && actual.value === desc.value ? undefined : fail(`expected ${kind} ${String(desc.value)}, got ${actual.kind} ${actual.value}`);
      const Ctor = TEMPORAL?.[kind] as unknown as (abstract new () => object) | undefined;
      if (!Ctor || !(actual instanceof Ctor)) return fail(`expected Temporal.${kind}, got ${show(actual)}`);
      return String(actual) === desc.value ? undefined : fail(`expected ${String(desc.value)}, got ${String(actual)}`);
    }
    case 'class':
    case 'errorClass':
    case 'mapClass':
    case 'arrayClass':
    case 'dateClass': {
      const fixture = { class: fixtureClass, errorClass: fixtureErrorClass, mapClass: fixtureMapClass, arrayClass: fixtureArrayClass, dateClass: fixtureDateClass }[desc.type];
      const cls = fixture(desc.ctor as string);
      if (!(actual instanceof cls)) return fail(`expected an instance of the class registered as ${String(desc.ctor)}, got ${show(actual)}`);
      return compare((actual as FixtureInstance).value, desc.value as Desc, ext, `${path}<value>`);
    }
    case 'unknown': {
      if (!(actual instanceof UnknownTag)) return fail(`expected UnknownTag, got ${show(actual)}`);
      if (actual.tag !== desc.tag) return fail(`expected tag ${String(desc.tag)}, got ${actual.tag}`);
      return rawEqual(actual.value, desc.value) ? undefined : fail(`expected raw ${JSON.stringify(desc.value)}, got ${JSON.stringify(actual.value)}`);
    }
    default: {
      const e = ext[String(desc.type).split('.')[0] as string];
      if (!e) throw new SkipCase(`description ${String(desc.type)} needs its type set`);
      const d = e.compare(actual, desc);
      return d === undefined ? undefined : fail(d);
    }
  }
}

function show(v: unknown): string {
  if (typeof v === 'bigint') return `${v}n`;
  if (typeof v === 'symbol') return String(v);
  if (v === undefined) return 'undefined';
  if (typeof v === 'object' && v !== null) {
    const ctor = (Object.getPrototypeOf(v) as { constructor?: { name?: string } } | null)?.constructor?.name ?? 'Object';
    try {
      return `${ctor} ${JSON.stringify(v)}`;
    } catch {
      return ctor;
    }
  }
  return JSON.stringify(v) ?? String(v);
}
