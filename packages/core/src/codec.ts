import { coreTypes, isWellKnownSymbol, type CoreDecodeContext, type CoreEncodeContext, type CoreLimits } from './core-types.ts';
import { EcsonError, type EcsonErrorCode, type EcsonPath } from './errors.ts';
import { canonicalize } from './jcs.ts';
import { isPlainObject, setOwn, type JsonObject, type JsonValue, type PlainJsonValue } from './json.ts';
import { parseJson5 } from './json5.ts';
import { stringifyPlainJson } from './plain-json.ts';
import { CLASS_TAG, OFFICIAL_TAGS, RESERVED_TAGS, officialInfo, type ReadHook } from './official.ts';
import { OMIT, type Omit as OmitMarker, type PlainContext, type TypeDefinition, type TypeSet } from './typedef.ts';
import { UnknownTag } from './values.ts';
import { conformanceOf, type Conformance } from './conformance.ts';
import { createErrorSet, error, type ErrorSetOptions } from './error/index.ts';
import { references } from './references/index.ts';

/** Options of a codec (see {@link createCodec}). */
export interface CodecOptions {
  /**
   * Type definitions and type sets added to the core type set: official
   * extension sets (such as `@ecson/bson`) and application types with
   * namespaced tags (spec section 6).
   */
  types?: readonly (TypeDefinition | TypeSet)[];
  /**
   * The References (`$rel`, spec section 4.2) and Error (`$error`, section 4.3)
   * type sets, active by default. The specification leaves them optional
   * (`TYPESET_OPTIONAL`); this implementation turns them on. `false` leaves a set
   * out, so its tag is read and written back as an unknown tag (`UNKNOWN_PRESERVE`),
   * for example in a proxy that must forward `$rel` or `$error` unchanged.
   * `error: { stack: true }` also writes `stack` (`ERROR_STACK_OPT_IN`). A set of
   * the same kind given in `types` replaces the default one.
   */
  typeSets?: TypeSetOptions;
  /**
   * `TAG_ALLOWLIST`: when set, only these tags are processed. When
   * deserializing, typed values with other tags are handled as unknown tags;
   * when serializing, host values whose tag is not allowed fail.
   */
  allowTags?: readonly string[];
  /** `UNKNOWN_ERROR_MODE`: `'preserve'` (default, spec section 7) or `'error'`. */
  unknownTags?: 'preserve' | 'error';
  /** `DEPTH_LIMIT`: maximum nesting of JSON arrays and objects in the ECSON tree. Default 1000. */
  maxDepth?: number;
  /**
   * `BIGINT_LIMIT`: maximum number of digits of a `$bigint`, without the sign, when
   * serializing and deserializing. Default 10000. `Infinity` turns the limit off.
   */
  maxBigIntDigits?: number;
  /**
   * `SYMBOL_REGISTRY_LIMIT`: maximum length, in UTF-16 code units, of the registry
   * key of a registered symbol (`{ "$symbol": { "for": key } }`) when deserializing.
   * Default 256. `Infinity` turns the limit off.
   */
  maxSymbolKeyLength?: number;
  /**
   * `SYMBOL_REGISTRY_LIMIT`: maximum number of distinct registry keys of registered
   * symbols in one deserialization (one `parse` or `decode`). Default 100. `0` refuses
   * every registered symbol, so input never adds a key to the global symbol registry,
   * which V8 (Node, Deno) never releases. `Infinity` turns the limit off.
   */
  maxRegisteredSymbols?: number;
  /**
   * Temporal values when deserializing: `'auto'` (default) uses the native
   * `Temporal` when the runtime has it and {@link OpaqueTemporal} otherwise;
   * `'opaque'` always returns {@link OpaqueTemporal} (`TYPE_TEMPORAL_OPAQUE`).
   */
  temporal?: 'auto' | 'opaque';
  /**
   * Application classes without a registered tag, by identifier (spec section
   * 5.4): `{ 'acme.Money': Money }`. Each class needs a `toJSON` method and a
   * static `fromJSON`; instances are written as `$class` (`CLASS_FORM`), and only
   * these classes are instantiated when reading (`CLASS_REGISTERED_ONLY`). The
   * identifier needs a namespace and a `.`; the runtime class name is never used
   * (`CLASS_IDENTIFIER`).
   */
  classes?: Readonly<Record<string, SerializableClass>>;
  /**
   * `OUT_OF_MODEL_REPORT`: called, without failing, for each value outside the
   * model that serialization handles like `JSON.stringify` (spec section 5.5).
   */
  onOutOfModel?: (entry: OutOfModelEntry) => void;
}

/** Default type sets of a codec (see {@link CodecOptions.typeSets}). */
export interface TypeSetOptions {
  /** The References type set (`$rel`). Default `true`. */
  references?: boolean;
  /** The Error type set (`$error`); an object configures it. Default `true`. */
  error?: boolean | ErrorSetOptions;
}

/** A class registered for the `$class` form (spec section 5.4). */
export interface SerializableClass<T = any> {
  new (...args: any[]): T;
  /** Called with the key, as `JSON.stringify` does (`TOJSON_CALL`). */
  readonly prototype: { toJSON(key: string): unknown };
  fromJSON(value: any): T;
}

/**
 * Why a value is outside the model (spec section 5.5):
 * - `function`: omitted from an object, `null` elsewhere (`FUNCTION_NOT_SERIALIZED`);
 * - `toJSON`: written as the result of its `toJSON` method, without the class;
 * - `boxed`: a boxed primitive (`new String('x')`), written as the primitive;
 * - `object`: written as a plain object with its own enumerable string keys;
 * - `symbol-key`: a plain object whose symbol keys were left out.
 */
export type OutOfModelReason = 'function' | 'toJSON' | 'boxed' | 'object' | 'symbol-key';

/** An entry of the out-of-model report (`OUT_OF_MODEL_REPORT`). */
export interface OutOfModelEntry {
  /** Path from the root value: object keys and array indexes. */
  readonly path: EcsonPath;
  readonly reason: OutOfModelReason;
  readonly value: unknown;
}

export interface StringifyOptions {
  /** `CANONICAL_JCS`: emit the RFC 8785 canonical form of the ECSON tree. */
  canonical?: boolean;
  /** Indentation, as in `JSON.stringify`. Ignored in canonical mode. */
  space?: number | string;
}

export interface ParseOptions {
  /** `JSON5_INPUT`: read the text as JSON5 instead of JSON. Never detected automatically. */
  json5?: boolean;
}

export interface PlainStringifyOptions {
  /** Indentation, as in `JSON.stringify`. */
  space?: number | string;
}

/** Serializes and deserializes ECSON with a fixed set of type definitions and options. */
export interface Codec {
  /** Host value to ECSON text. */
  stringify(value: unknown, options?: StringifyOptions): string;
  /** ECSON text (JSON or, with `json5: true`, JSON5) to host value. */
  parse(text: string, options?: ParseOptions): unknown;
  /** Host value to ECSON tree (a JSON value, ready for `JSON.stringify` or embedding in a larger JSON). */
  encode(value: unknown): JsonValue;
  /** ECSON tree (for example a subtree of a larger parsed JSON) to host value. */
  decode(tree: JsonValue): unknown;
  /** Host value to its plain JSON form (spec section 5.3). Integers from `$bigint` stay exact as `bigint`. */
  toPlain(value: unknown): PlainJsonValue;
  /** Host value to plain JSON text; `bigint` is written as a JSON number of any size. */
  stringifyPlain(value: unknown, options?: PlainStringifyOptions): string;
  /** The conformance this codec declares (`CONFORMANCE_DECLARE`), e.g. `Core + BSON`. */
  readonly conformance: Conformance;
  /** Every tag this codec knows. */
  readonly tags: readonly string[];
}

const DEFAULT_MAX_DEPTH = 1000;
const DEFAULT_MAX_BIGINT_DIGITS = 10_000;
const DEFAULT_MAX_SYMBOL_KEY_LENGTH = 256;
const DEFAULT_MAX_REGISTERED_SYMBOLS = 100;

/** A limit option: an integer of at least `min`, or `Infinity` for no limit. */
function checkLimit(name: string, value: number, min: number): number {
  if (value !== Infinity && (!Number.isInteger(value) || value < min)) {
    throw new RangeError(`${name} must be an integer of at least ${min}, or Infinity`);
  }
  return value;
}

/** Creates a codec with the core type set plus the given type definitions and options. */
export function createCodec(options: CodecOptions = {}): Codec {
  const appTypes: TypeDefinition[] = [];
  const officialTypes: TypeDefinition[] = [];
  const officialSets: string[] = [];
  const readHooks = new Map<string, ReadHook[]>();
  const byTag = new Map<string, TypeDefinition>();

  for (const def of coreTypes) byTag.set(def.tag, def);
  // The default sets come after `types`, so that a set of the same kind given there wins.
  const defaults: TypeSet[] = [];
  if (options.typeSets?.references !== false) defaults.push(references);
  const errorOption = options.typeSets?.error ?? true;
  if (errorOption !== false) defaults.push(errorOption === true ? error : createErrorSet(errorOption));
  for (const entry of [...(options.types ?? []), ...defaults]) {
    const isSet = 'types' in entry && Array.isArray((entry as TypeSet).types);
    const official = isSet ? officialInfo(entry as TypeSet) : undefined;
    const defs = isSet ? (entry as TypeSet).types : [entry as TypeDefinition];
    if (official !== undefined) {
      if (officialSets.includes(official.label)) continue;
      officialSets.push(official.label);
      for (const [tag, hook] of Object.entries(official.readHooks)) {
        readHooks.set(tag, [...(readHooks.get(tag) ?? []), hook]);
      }
    }
    for (const def of defs) {
      checkDefinition(def);
      if (official === undefined) checkApplicationTag(def.tag);
      if (byTag.has(def.tag)) throw new EcsonError('TAG_DUPLICATE', `tag ${def.tag} is already defined`);
      byTag.set(def.tag, def);
      (official === undefined ? appTypes : officialTypes).push(def);
    }
  }

  const allow = options.allowTags === undefined ? undefined : new Set(options.allowTags);
  const allowed = (tag: string): boolean => allow === undefined || allow.has(tag);
  const unknownMode = options.unknownTags ?? 'preserve';
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
  const temporal = options.temporal ?? 'auto';
  const onOutOfModel = options.onOutOfModel;
  const { classById, classOf } = registerClasses(options.classes ?? {});
  // SERIALIZE_ORDER 3: the core and official extension type sets, after application types and registered classes.
  const typeSets: readonly TypeDefinition[] = [...officialTypes, ...coreTypes];

  // A finite limit keeps deep input from overflowing the call stack.
  if (!Number.isInteger(maxDepth) || maxDepth < 1) throw new RangeError('maxDepth must be an integer of at least 1');
  const bigIntDigits = checkLimit('maxBigIntDigits', options.maxBigIntDigits ?? DEFAULT_MAX_BIGINT_DIGITS, 1);
  const maxSymbolKeyLength = checkLimit('maxSymbolKeyLength', options.maxSymbolKeyLength ?? DEFAULT_MAX_SYMBOL_KEY_LENGTH, 0);
  const maxRegisteredSymbols = checkLimit('maxRegisteredSymbols', options.maxRegisteredSymbols ?? DEFAULT_MAX_REGISTERED_SYMBOLS, 0);
  const limits: CoreLimits = { bigIntDigits, bigIntBound: bigIntDigits === Infinity ? undefined : 10n ** BigInt(bigIntDigits) };

  // SERIALIZE_ORDER 1 to 3: registered application types; the `$class` form of a registered class, even
  // when it is also a `Map`, `Date` or `Error` (CLASS_OVER_ERROR); the type sets. The result of a toJSON
  // call skips the `$class` step (TOJSON_RESULT).
  const findType = (value: unknown, viaToJSON: boolean): TypeDefinition | ClassMatch | undefined => {
    const app = appTypes.find((def) => def.is(value));
    if (app !== undefined) return app;
    if (!viaToJSON && typeof value === 'object' && value !== null) {
      const id = classOf(value);
      if (id !== undefined) return { classId: id };
    }
    return typeSets.find((def) => def.is(value));
  };

  // --- encode ------------------------------------------------------------

  function encodeTree(root: unknown, report: ((entry: OutOfModelEntry) => void) | undefined): JsonValue {
    const path: EcsonPath = [];
    const ancestors = new Set<object>();
    const fail = (code: EcsonErrorCode, message: string): never => {
      throw new EcsonError(code, message, { path: [...path] });
    };
    const note = (reason: OutOfModelReason, value: unknown): void => report?.({ path: [...path], reason, value });

    // TOJSON_CALL: true while a `$set` or `$map` definition serializes its items, whose key is ''.
    let keyless = false;

    // `key`: the key given to toJSON (TOJSON_CALL).
    // `member`: the value is a member of an object, where functions are omitted.
    // `viaToJSON`: the value is the result of a toJSON call, whose toJSON is not called again.
    const visit = (value: unknown, key: string, member: boolean, viaToJSON = false): JsonValue | OmitMarker => {
      if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
      if (typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)) return value; // TYPE_NUMBER_PLAIN
      if (path.length > maxDepth) fail('DEPTH_LIMIT', `nesting deeper than ${maxDepth}`);
      if (value instanceof UnknownTag) {
        // A tag this codec knows must hold a valid form (TYPEDEF_VALIDATE) before it is emitted.
        if (allowed(value.tag) && (byTag.has(value.tag) || value.tag === CLASS_TAG)) validateKnown(value.tag, value.value);
        // UNKNOWN_PRESERVE: the raw serialized value, unchanged.
        return single(value.tag, value.value);
      }
      if (typeof value === 'symbol' && isWellKnownSymbol(value) && Symbol.keyFor(value) === undefined) {
        fail('TYPE_SYMBOL_WELL_KNOWN', `cannot serialize well-known ${String(value)}`);
      }
      const isObject = typeof value === 'object' && value !== null;
      if (isObject) {
        if (ancestors.has(value)) fail('CIRCULAR_FAIL', 'circular reference');
        ancestors.add(value);
      }
      try {
        const def = findType(value, viaToJSON);
        if (def !== undefined && 'classId' in def) {
          // SERIALIZE_ORDER 2: CLASS_FORM, toJSON called with the key (TOJSON_CALL).
          if (!allowed(CLASS_TAG)) fail('TAG_ALLOWLIST', `tag ${CLASS_TAG} is not in the allowlist`);
          const result = (value as { toJSON(key: string): unknown }).toJSON(key);
          // TOJSON_RESULT: a toJSON that returns the instance itself is not a cycle; the instance
          // goes on to the remaining steps. Its own members still are (CIRCULAR_FAIL).
          if (result === value) ancestors.delete(value as object);
          // Like other typed values, the path has the keys of the serialized form, not the tag.
          return single(CLASS_TAG, { ctor: def.classId, value: child(result, 'value', false, true) as JsonValue });
        }
        if (def !== undefined) {
          if (!allowed(def.tag)) fail('TAG_ALLOWLIST', `tag ${def.tag} is not in the allowlist`);
          const outer = keyless;
          keyless = KEYLESS_FORMS.has(def.tag);
          try {
            return single(def.tag, def.serialize(value, ctx));
          } finally {
            keyless = outer;
          }
        }
        // FUNCTION_NOT_SERIALIZED / OUT_OF_MODEL_JSON: omitted from objects, null elsewhere.
        if (typeof value === 'function') {
          note('function', value);
          return member ? OMIT : null;
        }
        if (Array.isArray(value)) {
          const out: JsonValue[] = new Array(value.length);
          for (let i = 0; i < value.length; i++) out[i] = child(value[i], i, false) as JsonValue;
          return out;
        }
        if (isPlainObject(value)) {
          if (enumerableSymbolKeys(value)) note('symbol-key', value);
          return encodeObject(value);
        }
        const step = outOfModel(value as object, key, viaToJSON);
        switch (step.kind) {
          case 'value': // SERIALIZE_ORDER 4 (toJSON) or an unboxed primitive
            note(step.reason, value);
            return visit(step.value, key, member, true);
          case 'object': // SERIALIZE_ORDER 5: OUT_OF_MODEL_JSON
            note(step.reason, value);
            return encodeObject(step.value);
        }
      } finally {
        if (isObject) ancestors.delete(value);
      }
    };

    const child = (value: unknown, key: string | number, member: boolean, viaToJSON = false, jsonKey = String(key)): JsonValue | OmitMarker => {
      path.push(key);
      const out = visit(value, jsonKey, member, viaToJSON);
      path.pop();
      return out;
    };

    // TYPEDEF_VALIDATE for an UnknownTag whose tag this codec knows, with the error path at its position.
    // A `$class` form is checked without calling fromJSON, and an unregistered identifier stays unknown.
    const validateKnown = (tag: string, form: JsonValue): void => {
      try {
        if (tag === CLASS_TAG) checkClassForm(form);
        else decode(single(tag, form));
      } catch (error) {
        if (!(error instanceof EcsonError)) throw error;
        throw new EcsonError(error.code, `invalid ${tag} value`, {
          path: [...path, ...error.path],
          ...(error.rule === undefined ? {} : { rule: error.rule }),
          cause: error,
        });
      }
    };

    const encodeObject = (object: Record<string, unknown>): JsonObject => {
      const out: JsonObject = {};
      // KEY_ORDER_PRESERVE: enumeration order of the host object.
      for (const key of Object.keys(object)) {
        const item = child(object[key], key, true);
        // ESCAPE_SERIALIZE: every key starting with "$" gets another "$".
        if (item !== OMIT) setOwn(out, key.startsWith('$') ? `$${key}` : key, item);
      }
      return out;
    };

    const ctx: CoreEncodeContext = {
      encode: (value, key) => (key === undefined ? visit(value, '', false) : child(value, key, false, false, keyless ? '' : String(key))) as JsonValue,
      fail,
      limits,
    };

    const tree = visit(root, '', false) as JsonValue;
    if (exceedsDepth(tree, maxDepth)) throw new EcsonError('DEPTH_LIMIT', `nesting deeper than ${maxDepth}`);
    return tree;
  }

  const encode = (root: unknown): JsonValue => encodeTree(root, onOutOfModel);

  // --- decode ------------------------------------------------------------

  function decode(root: JsonValue): unknown {
    if (exceedsDepth(root, maxDepth)) throw new EcsonError('DEPTH_LIMIT', `nesting deeper than ${maxDepth}`);
    const path: EcsonPath = [];

    const visit = (node: JsonValue): unknown => {
      if (node === null || typeof node !== 'object') {
        // TYPE_NUMBER_ZERO_READ: a JSON number zero is zero, even written `-0`; negative zero comes only from `$number`.
        if (typeof node === 'number') return node === 0 ? 0 : node;
        if (typeof node === 'string' || typeof node === 'boolean' || node === null) return node;
        throw new EcsonError('VALUE_OUT_OF_MODEL', `not a JSON value: ${describe(node)}`, { path: [...path] });
      }
      if (Array.isArray(node)) {
        const out: unknown[] = new Array(node.length);
        for (let i = 0; i < node.length; i++) out[i] = child(node[i] as JsonValue, i);
        return out;
      }
      if (!isPlainObject(node)) throw new EcsonError('VALUE_OUT_OF_MODEL', `not a JSON value: ${describe(node)}`, { path: [...path] });
      const keys = Object.keys(node);
      const first = keys[0];
      // TYPED_VALUE / TYPED_PLAIN_OTHERWISE / ESCAPE_NOT_TYPED
      if (keys.length === 1 && first !== undefined && first.startsWith('$') && !first.startsWith('$$')) {
        return decodeTyped(first, node[first] as JsonValue);
      }
      const out: Record<string, unknown> = {};
      const seen = new Set<string>();
      for (const key of keys) {
        // ESCAPE_DESERIALIZE: remove one leading "$" from keys starting with "$$".
        const name = key.startsWith('$$') ? key.slice(1) : key;
        if (seen.has(name)) {
          throw new EcsonError('ESCAPE_COLLISION', `keys ${JSON.stringify(key)} and ${JSON.stringify(name)} collide after unescaping`, { path: [...path] });
        }
        seen.add(name);
        setOwn(out, name, child(node[key] as JsonValue, name));
      }
      return out;
    };

    const unknown = (tag: string, form: JsonValue): UnknownTag => {
      // UNKNOWN_ERROR_MODE / UNKNOWN_IGNORE_DEFAULT / UNKNOWN_PRESERVE / TAG_ALLOWLIST
      if (unknownMode === 'error') throw new EcsonError('UNKNOWN_ERROR_MODE', `unknown tag ${tag}`, { path: [...path] });
      return new UnknownTag(tag, cloneRaw(form, [...path, tag]));
    };

    const decodeClass = (form: JsonValue): unknown => {
      path.push(CLASS_TAG);
      try {
        checkClassForm(form, ctx.malformed);
      } finally {
        path.pop();
      }
      if (!isPlainObject(form) || typeof form.ctor !== 'string') return undefined; // unreachable: checked above
      const cls = classById.get(form.ctor);
      // CLASS_REGISTERED_ONLY: no lookup by name anywhere else; unregistered is an unknown tag.
      if (cls === undefined) return unknown(CLASS_TAG, form);
      path.push(CLASS_TAG);
      try {
        const inner = ctx.decode(form.value as JsonValue, 'value');
        try {
          return cls.fromJSON(inner);
        } catch (error) {
          if (error instanceof EcsonError) throw error;
          throw new EcsonError('TYPEDEF_VALIDATE', `${form.ctor}.fromJSON failed: ${(error as Error)?.message ?? String(error)}`, {
            path: [...path],
            rule: 'CLASS_REGISTERED_ONLY',
            cause: error,
          });
        }
      } finally {
        path.pop();
      }
    };

    const decodeTyped = (tag: string, form: JsonValue): unknown => {
      if (tag === CLASS_TAG && allowed(tag)) return decodeClass(form);
      const def = allowed(tag) ? byTag.get(tag) : undefined;
      if (def === undefined) return unknown(tag, form);
      path.push(tag);
      try {
        for (const hook of readHooks.get(tag) ?? []) {
          const result = hook(form, ctx);
          if (result.matched) return result.value;
        }
        return def.deserialize(form, ctx); // TYPEDEF_VALIDATE inside each definition
      } finally {
        path.pop();
      }
    };

    const child = (node: JsonValue, key: string | number): unknown => {
      path.push(key);
      const out = visit(node);
      path.pop();
      return out;
    };

    // SYMBOL_REGISTRY_LIMIT: the distinct registry keys of this deserialization.
    const symbolKeys = new Set<string>();

    const ctx: CoreDecodeContext = {
      decode: (form, key) => (key === undefined ? visit(form) : child(form, key)),
      malformed: (message, rule) => {
        throw new EcsonError('TYPEDEF_VALIDATE', message, { path: [...path], ...(rule === undefined ? {} : { rule }) });
      },
      fail: (code, message) => {
        throw new EcsonError(code, message, { path: [...path] });
      },
      temporal,
      limits,
      registerSymbolKey(key) {
        if (key.length > maxSymbolKeyLength) {
          ctx.fail('SYMBOL_REGISTRY_LIMIT', `registry key of ${key.length} code units, more than ${maxSymbolKeyLength}`);
        }
        if (symbolKeys.has(key)) return;
        if (symbolKeys.size >= maxRegisteredSymbols) {
          ctx.fail('SYMBOL_REGISTRY_LIMIT', `more than ${maxRegisteredSymbols} distinct registry keys in one deserialization`);
        }
        symbolKeys.add(key);
      },
    };

    return visit(root);
  }

  // --- plain JSON form (spec section 5.3) ---------------------------------

  function toPlain(root: unknown): PlainJsonValue {
    // Validates the value as a whole first: same failures (and report) as serialization.
    encode(root);
    let keyless = false; // TOJSON_CALL, as in encodeTree
    const visit = (value: unknown, key: string | number, member: boolean, viaToJSON = false): PlainJsonValue | OmitMarker => {
      if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
      if (typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)) return value;
      // PLAIN_FORM_UNKNOWN: unknown tags use the raw value.
      if (value instanceof UnknownTag) return value.value;
      const def = findType(value, viaToJSON);
      // Section 5.3: the plain JSON form of a registered class is the plain JSON form of `value`.
      if (def !== undefined && 'classId' in def) return visit((value as { toJSON(key: string): unknown }).toJSON(String(key)), key, member, true);
      if (def !== undefined) {
        const outer = keyless;
        keyless = KEYLESS_FORMS.has(def.tag);
        let form: unknown;
        try {
          if (def.plain !== undefined) form = def.plain(value, plainCtx);
          else form = def.serialize(value, encodeCtx);
        } finally {
          keyless = outer;
        }
        const out = def.plain === undefined ? plainOfForm(form, false) : (form as PlainJsonValue | OmitMarker);
        return out === OMIT && !member ? null : out;
      }
      if (typeof value === 'function') return member ? OMIT : null;
      if (Array.isArray(value)) return Array.from(value, (item, i) => visit(item, i, false) as PlainJsonValue);
      if (isPlainObject(value)) return plainObject(value);
      const step = outOfModel(value as object, String(key), viaToJSON);
      switch (step.kind) {
        case 'value':
          return visit(step.value, key, member, true);
        case 'object':
          return plainObject(step.value);
      }
    };
    const plainObject = (object: Record<string, unknown>): Record<string, PlainJsonValue> => {
      const out: Record<string, PlainJsonValue> = {};
      for (const key of Object.keys(object)) {
        const item = visit(object[key], key, true);
        if (item !== OMIT) setOwn(out, key, item); // PLAIN_FORM_NO_ESCAPE
      }
      return out;
    };
    const plainFromEcson = (form: JsonValue): PlainJsonValue => visit(decode(form), '', false) as PlainJsonValue;
    const plainCtx: PlainContext = {
      plain: (value, key) => visit(value, key === undefined || keyless ? '' : key, false) as PlainJsonValue,
      plainFromEcson,
    };
    // PLAIN_FORM_DEFAULT without a round trip through decode: nested values given to
    // ctx.encode become slots, replaced by their plain form (same key, no fromJSON call).
    const encodeCtx: CoreEncodeContext = {
      encode: (value, key) => new Slot(value, key === undefined || keyless ? '' : key) as unknown as JsonValue,
      fail: (code, message) => {
        throw new EcsonError(code, message);
      },
      limits,
    };
    const plainOfForm = (node: unknown, member: boolean): PlainJsonValue | OmitMarker => {
      if (node instanceof Slot) return visit(node.value, node.key, member);
      if (node === null || typeof node !== 'object') return node as PlainJsonValue;
      if (Array.isArray(node)) return node.map((item) => plainOfForm(item, false) as PlainJsonValue);
      const out: Record<string, PlainJsonValue> = {};
      for (const key of Object.keys(node)) {
        const item = plainOfForm((node as Record<string, unknown>)[key], true);
        if (item !== OMIT) setOwn(out, key, item);
      }
      return out;
    };
    return visit(root, '', false) as PlainJsonValue;
  }

  const tags = [...byTag.keys(), CLASS_TAG];

  return {
    stringify(value, opts = {}) {
      const tree = encode(value);
      // OUTPUT_JSON: JSON.stringify and the JCS emitter always produce RFC 8259 text.
      return opts.canonical ? canonicalize(tree) : JSON.stringify(tree, null, opts.space);
    },
    parse(text, opts = {}) {
      return decode(parseText(text, opts.json5 === true, maxDepth));
    },
    encode,
    decode,
    toPlain,
    stringifyPlain: (value, opts = {}) => stringifyPlainJson(toPlain(value), opts.space),
    conformance: conformanceOf(Object.keys(OFFICIAL_TAGS).filter((label) => officialSets.includes(label)), temporal),
    tags,
  };
}

/** Parses JSON (or JSON5) text into a JSON tree. Keys `__proto__` become own properties (PROTO_OWN_PROPERTY). */
export function parseText(text: string, json5: boolean, maxDepth = Infinity): JsonValue {
  if (typeof text !== 'string') throw new TypeError('ECSON text must be a string');
  if (json5) return parseJson5(text, { maxDepth }); // JSON5_INPUT
  try {
    return JSON.parse(text) as JsonValue;
  } catch (error) {
    throw new EcsonError('JSON_SYNTAX', (error as Error).message, { cause: error });
  }
}

/** TOJSON_CALL: forms whose items get the key '' (JSON.stringify has no key for them). */
const KEYLESS_FORMS: ReadonlySet<string> = new Set(['$set', '$map']);

/** SERIALIZE_ORDER 2: the value is an instance of the class registered under `classId` (CLASS_FORM). */
interface ClassMatch {
  readonly classId: string;
}

const single = (tag: string, form: JsonValue): JsonObject => {
  const out: JsonObject = {};
  setOwn(out, tag, form);
  return out;
};

function checkDefinition(def: TypeDefinition): void {
  if (
    def === null ||
    typeof def !== 'object' ||
    typeof def.tag !== 'string' ||
    typeof def.is !== 'function' ||
    typeof def.serialize !== 'function' ||
    typeof def.deserialize !== 'function' ||
    (def.plain !== undefined && typeof def.plain !== 'function')
  ) {
    throw new TypeError('A type definition needs tag, is, serialize and deserialize (plain is optional)');
  }
  // The tag `$` alone fails later, as an application tag without a namespace (TAG_DOLLAR_ONLY).
  if (!def.tag.startsWith('$') || def.tag.startsWith('$$')) {
    throw new EcsonError('TAG_INVALID', `tag ${JSON.stringify(def.tag)} must start with a single "$"`);
  }
}

function checkApplicationTag(tag: string): void {
  // TAG_RESERVED: core and official tags cannot be redefined.
  if (RESERVED_TAGS.has(tag)) throw new EcsonError('TAG_RESERVED', `tag ${tag} is reserved by the ECSON specification`);
  // TAG_UNNAMESPACED_RESERVED: application tags need a "." (TAG_NAMESPACE: "$namespace.type").
  if (!tag.includes('.')) {
    throw new EcsonError('TAG_UNNAMESPACED_RESERVED', `application tag ${tag} needs a namespace, such as $acme.${tag.slice(1)}`);
  }
  if (!NAMESPACED_TAG.test(tag)) {
    throw new EcsonError('TAG_GRAMMAR', `tag ${JSON.stringify(tag)} needs non-empty segments separated by ".", such as $acme.money`);
  }
}

/**
 * TAG_GRAMMAR: `$`, then two or more non-empty segments separated by `.`; the first does not start with `$`,
 * and no segment has white space (Unicode `White_Space`), control or format characters
 * (`Cc`, `Cf`) or lone surrogates (`Cs`; with the `u` flag, a surrogate pair is one code point).
 */
const NAMESPACED_TAG = /^\$[^.$\p{White_Space}\p{Cc}\p{Cf}\p{Cs}][^.\p{White_Space}\p{Cc}\p{Cf}\p{Cs}]*(?:\.[^.\p{White_Space}\p{Cc}\p{Cf}\p{Cs}]+)+$/u;

/** True when the tree nests arrays and objects deeper than `max` (iterative, no recursion). */
function exceedsDepth(tree: JsonValue, max: number): boolean {
  if (max === Infinity) return false;
  const stack: [JsonValue, number][] = [[tree, 0]];
  while (stack.length > 0) {
    const [node, depth] = stack.pop() as [JsonValue, number];
    if (node === null || typeof node !== 'object') continue;
    if (depth + 1 > max) return true;
    for (const item of Array.isArray(node) ? node : Object.values(node)) {
      if (item !== null && typeof item === 'object') stack.push([item, depth + 1]);
    }
  }
  return false;
}

/**
 * Deep copy of the raw value of an unknown tag, keeping `__proto__` keys as own
 * properties. UNKNOWN_PRESERVE: values that JSON output cannot carry unchanged
 * (non-finite numbers from JSON5) fail instead of being altered silently.
 * Negative zero becomes zero, its only JSON spelling.
 */
function cloneRaw(node: JsonValue, path: EcsonPath): JsonValue {
  if (typeof node === 'number') {
    if (!Number.isFinite(node)) throw new EcsonError('UNKNOWN_PRESERVE', `cannot preserve ${node} inside an unknown tag in JSON output`, { path: [...path] });
    return node === 0 ? 0 : node;
  }
  if (node === null || typeof node === 'string' || typeof node === 'boolean') return node;
  // One path array for the whole walk (push/pop), copied only when an error is thrown.
  const child = (item: JsonValue, key: string | number): JsonValue => {
    path.push(key);
    const out = cloneRaw(item, path);
    path.pop();
    return out;
  };
  if (Array.isArray(node)) return node.map((item, i) => child(item, i));
  if (!isPlainObject(node)) throw new EcsonError('VALUE_OUT_OF_MODEL', `not a JSON value: ${describe(node)}`, { path: [...path] });
  const out: JsonObject = {};
  for (const key of Object.keys(node)) setOwn(out, key, child(node[key] as JsonValue, key));
  return out;
}

/** A nested value given to ctx.encode while computing a plain JSON form. */
class Slot {
  readonly value: unknown;
  readonly key: string | number;
  constructor(value: unknown, key: string | number) {
    this.value = value;
    this.key = key;
  }
}

/** CLASS_FORM / CLASS_READ_FORM: the shape of a `$class` form, without looking up the class. */
function checkClassForm(
  form: JsonValue,
  malformed: (message: string, rule: string) => never = (message, rule) => {
    throw new EcsonError('TYPEDEF_VALIDATE', message, { path: [CLASS_TAG], rule });
  },
): void {
  if (!isPlainObject(form)) malformed('$class must be an object with a ctor and a value', 'CLASS_FORM');
  const object = form as JsonObject;
  // CLASS_READ_FORM: a `value`, only `ctor` and `value`, and a `ctor` that follows the grammar of CLASS_IDENTIFIER.
  if (!Object.hasOwn(object, 'value')) malformed('$class must have a value', 'CLASS_READ_FORM');
  const extra = Object.keys(object).find((key) => key !== 'ctor' && key !== 'value');
  if (extra !== undefined) malformed(`$class must not have the member ${JSON.stringify(extra)}`, 'CLASS_READ_FORM');
  if (typeof object.ctor !== 'string' || !isClassIdentifier(object.ctor)) {
    malformed(`class identifier ${JSON.stringify(object.ctor ?? null)} needs a namespace and a "."`, 'CLASS_READ_FORM');
  }
}

/** TAG_GRAMMAR without the leading `$`: no segment has white space (`White_Space`), `Cc`, `Cf` or lone surrogates. */
const CLASS_IDENTIFIER = /^[^.$\p{White_Space}\p{Cc}\p{Cf}\p{Cs}][^.\p{White_Space}\p{Cc}\p{Cf}\p{Cs}]*(?:\.[^.\p{White_Space}\p{Cc}\p{Cf}\p{Cs}]+)+$/u;

/** CLASS_IDENTIFIER: a namespace and a "." (for example `acme.Money`). */
const isClassIdentifier = (id: string): boolean => CLASS_IDENTIFIER.test(id);

function registerClasses(classes: Readonly<Record<string, SerializableClass>>): {
  classById: ReadonlyMap<string, SerializableClass>;
  classOf: (value: object) => string | undefined;
} {
  const classById = new Map<string, SerializableClass>();
  const idByPrototype = new Map<object, string>();
  for (const [id, cls] of Object.entries(classes)) {
    if (!isClassIdentifier(id)) {
      throw new EcsonError('CLASS_IDENTIFIER', `class identifier ${JSON.stringify(id)} needs a namespace and a ".", such as acme.Money`);
    }
    if (typeof cls !== 'function' || typeof cls.fromJSON !== 'function' || typeof cls.prototype?.toJSON !== 'function') {
      throw new EcsonError('CLASS_FORM', `class ${id} needs a toJSON method and a static fromJSON method`);
    }
    if (idByPrototype.has(cls.prototype)) {
      throw new EcsonError('CLASS_IDENTIFIER', `class ${id} is already registered as ${idByPrototype.get(cls.prototype)}`);
    }
    classById.set(id, cls);
    idByPrototype.set(cls.prototype, id);
  }
  // Exact class only: a subclass read back through the registered fromJSON would lose its class.
  return { classById, classOf: (value) => idByPrototype.get(Object.getPrototypeOf(value) as object) };
}

type OutOfModelStep =
  | { kind: 'value'; reason: 'toJSON' | 'boxed'; value: unknown }
  | { kind: 'object'; reason: 'toJSON' | 'object'; value: Record<string, unknown> };

/**
 * SERIALIZE_ORDER, steps 4 and 5, for an object that is not a known type, a
 * registered class, an array or a plain object: the result of `toJSON` (not
 * called again on its result, TOJSON_RESULT), and the behavior of
 * `JSON.stringify`, which unboxes primitives and keeps own enumerable
 * string-keyed properties.
 */
function outOfModel(value: object, key: string, viaToJSON: boolean): OutOfModelStep {
  let reason: 'toJSON' | 'object' = 'object';
  const toJSON = (value as { toJSON?: unknown }).toJSON;
  // TOJSON_CALL: the key as JSON.stringify gives it.
  if (!viaToJSON && typeof toJSON === 'function') {
    const result: unknown = toJSON.call(value, key);
    if (result !== value) return { kind: 'value', reason: 'toJSON', value: result };
    reason = 'toJSON';
  }
  const primitive = unbox(value);
  if (primitive !== NOT_BOXED) return { kind: 'value', reason: 'boxed', value: primitive };
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(value)) setOwn(out, k, (value as Record<string, unknown>)[k]);
  return { kind: 'object', reason, value: out };
}

const NOT_BOXED: unique symbol = Symbol('not boxed');

/** The primitive inside a String, Number, Boolean or BigInt object (as JSON.stringify unboxes), checked by brand. */
function unbox(value: object): unknown {
  for (const valueOf of [String.prototype.valueOf, Number.prototype.valueOf, Boolean.prototype.valueOf, BigInt.prototype.valueOf]) {
    try {
      return (valueOf as (this: object) => unknown).call(value);
    } catch {
      // not this kind of box
    }
  }
  return NOT_BOXED;
}

const enumerableSymbolKeys = (object: object): boolean =>
  Object.getOwnPropertySymbols(object).some((s) => Object.prototype.propertyIsEnumerable.call(object, s));

function describe(value: unknown): string {
  if (typeof value === 'function') return 'a function';
  if (typeof value === 'symbol') return String(value);
  if (typeof value !== 'object' || value === null) return typeof value;
  const ctor = (Object.getPrototypeOf(value) as { constructor?: { name?: string } } | null)?.constructor?.name;
  return ctor ? `an instance of ${ctor}` : Object.prototype.toString.call(value);
}
