// The `$rel` type (spec section 4.2). Validation runs on host values, so that
// deserialization (after ctx.decode) and the Rel constructor accept the same values.
import { EcsonError } from '../errors.ts';
import { isPlainObject, setOwn, type JsonValue } from '../json.ts';
import { defineOfficialTypeSet } from '../official.ts';
import { defineTypeSet, type TypeDefinition, type TypeSet } from '../typedef.ts';
import { parseLinkHeader } from './link-header.ts';
import { isUri } from './uri.ts';

export type RelKind = 'empty' | 'uri' | 'linkHeader' | 'link' | 'collection' | 'array';

type Fail = (message: string, rule: string) => never;
interface Normalized {
  value: unknown;
  kind: RelKind;
}

/** Nesting limit for values given to the Rel constructor (deserialization uses the codec limit). */
const MAX_DEPTH = 1000;
// reg-rel-type = LOALPHA *( LOALPHA / DIGIT / "." / "-" ) (RFC 8288 section 3.3)
const REGISTERED_RELATION = /^[a-z][a-z0-9.-]*$/;
const COLLECTION_MEMBERS = new Set(['collection', 'id', 'ids', 'data']);

const hasOwn = (object: object, key: string): boolean => Object.hasOwn(object, key);

/**
 * Deep frozen copy of plain objects and arrays; other values (dates, typed values, class instances) are kept as they are.
 * `ancestors` is a Set so the cycle check costs the same at any depth.
 */
function freezeCopy(value: unknown, fail: Fail, rule: string, ancestors: Set<object> = new Set()): unknown {
  const isArray = Array.isArray(value);
  if (!isArray && !isPlainObject(value)) return value;
  const object = value as object;
  if (ancestors.has(object)) return fail('circular reference', rule);
  // While deserializing, the codec already enforces its own DEPTH_LIMIT.
  if (deserializeFail === undefined && ancestors.size >= MAX_DEPTH) return fail(`nesting deeper than ${MAX_DEPTH}`, rule);
  ancestors.add(object);
  let out: unknown;
  if (isArray) {
    out = Array.from(value as unknown[], (item) => freezeCopy(item, fail, rule, ancestors));
  } else {
    const copy: Record<string, unknown> = {};
    for (const key of Object.keys(object)) setOwn(copy, key, freezeCopy((object as Record<string, unknown>)[key], fail, rule, ancestors));
    out = copy;
  }
  ancestors.delete(object);
  return Object.freeze(out);
}

/**
 * REF_COLLECTION_ID: any ECSON value other than null, `$undefined`, a boolean, an array
 * or a plain object: a string, a number, or a value that comes from a typed value (a
 * non-plain object, a bigint, a symbol). Never a function.
 */
function isId(value: unknown): boolean {
  switch (typeof value) {
    case 'string':
    case 'number':
    case 'bigint':
    case 'symbol':
      return true;
    case 'object':
      return value !== null && !Array.isArray(value) && !isPlainObject(value);
    default:
      return false;
  }
}

const describe = (value: unknown): string => {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  if (typeof value === 'object') return isPlainObject(value) ? 'an object' : 'a non-plain object';
  return typeof value === 'string' ? JSON.stringify(value) : typeof value;
};

/** REF_LINK_ATTRIBUTES: target attributes that are strings (RFC 9264 section 4.2); the others are arrays. */
const STRING_ATTRIBUTES = new Set(['title', 'type', 'media']);
const LANGUAGE_MEMBERS = new Set(['value', 'language']);

/**
 * REF_LINK_ATTRIBUTES: `title`, `type` and `media` are strings; attributes ending with
 * `*` are arrays of objects with a string `value` and an optional string `language`;
 * `hreflang` and the other (extension) attributes are arrays of strings.
 */
function normalizeAttribute(key: string, value: unknown, fail: Fail): unknown {
  const rule = 'REF_LINK_ATTRIBUTES';
  const name = JSON.stringify(key);
  if (STRING_ATTRIBUTES.has(key)) {
    return typeof value === 'string' ? value : fail(`link attribute ${name} must be a string, got ${describe(value)}`, rule);
  }
  if (!Array.isArray(value)) return fail(`link attribute ${name} must be an array, got ${describe(value)}`, rule);
  const internationalized = key.endsWith('*');
  const items = Array.from(value as unknown[], (item, i) => {
    if (!internationalized) {
      return typeof item === 'string' ? item : fail(`link attribute ${name}[${i}] must be a string, got ${describe(item)}`, rule);
    }
    if (!isPlainObject(item)) return fail(`link attribute ${name}[${i}] must be an object with value and language, got ${describe(item)}`, rule);
    for (const member of Object.keys(item)) {
      if (!LANGUAGE_MEMBERS.has(member)) return fail(`link attribute ${name}[${i}] has the unexpected member ${JSON.stringify(member)}`, rule);
    }
    if (typeof item.value !== 'string') return fail(`link attribute ${name}[${i}].value must be a string, got ${describe(item.value)}`, rule);
    if (hasOwn(item, 'language') && typeof item.language !== 'string') {
      return fail(`link attribute ${name}[${i}].language must be a string, got ${describe(item.language)}`, rule);
    }
    return freezeCopy(item, fail, rule);
  });
  return Object.freeze(items);
}

/** Link object (RFC 9264 section 4.2 target object, plus `rel`). */
function normalizeLink(object: Record<string, unknown>, fail: Fail): unknown {
  const rule = 'REF_OBJECT_FORMS';
  const href = object.href;
  // REF_LINK_ATTRIBUTES: `href` and `rel` are strings; their values follow the table of section 4.2.
  if (typeof href !== 'string') return fail(`link object href must be a string, got ${describe(href)}`, 'REF_LINK_ATTRIBUTES');
  if (!isUri(href)) return fail(`link object href must be an absolute URI, got ${describe(href)}`, rule);
  if (hasOwn(object, 'rel')) {
    const rel = object.rel;
    if (typeof rel !== 'string') return fail(`link object rel must be a string, got ${describe(rel)}`, 'REF_LINK_ATTRIBUTES');
    if (!(REGISTERED_RELATION.test(rel) || isUri(rel))) {
      return fail(`link object rel must be a registered relation type name or a URI, got ${describe(rel)}`, rule);
    }
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(object)) {
    const value = object[key];
    setOwn(out, key, key === 'href' || key === 'rel' ? value : normalizeAttribute(key, value, fail));
  }
  return Object.freeze(out);
}

/** Collection object: `collection`, exactly one of `id` and `ids`, optional `data` (REF_COLLECTION_DATA). */
function normalizeCollection(object: Record<string, unknown>, fail: Fail): unknown {
  const rule = 'REF_OBJECT_FORMS';
  for (const key of Object.keys(object)) {
    if (!COLLECTION_MEMBERS.has(key)) return fail(`collection object has the unexpected member ${JSON.stringify(key)}`, rule);
  }
  const name = object.collection;
  if (typeof name !== 'string' || name === '') return fail(`collection must be a non-empty string, got ${describe(name)}`, rule);
  const single = hasOwn(object, 'id');
  const many = hasOwn(object, 'ids');
  if (single === many) return fail('collection object needs exactly one of id and ids', rule);

  const out: Record<string, unknown> = {};
  for (const key of Object.keys(object)) {
    const value = object[key];
    if (key === 'collection') {
      setOwn(out, key, value);
    } else if (key === 'id') {
      if (!isId(value)) return fail(`id must be a string, a number or a typed value, got ${describe(value)}`, 'REF_COLLECTION_ID');
      setOwn(out, key, value);
    } else if (key === 'ids') {
      // REF_EMPTY: an empty ids is zero references (and its data, when present, is []).
      if (!Array.isArray(value)) return fail(`ids must be an array, got ${describe(value)}`, 'REF_COLLECTION_ID');
      value.forEach((id, i) => {
        if (!isId(id)) fail(`ids[${i}] must be a string, a number or a typed value, got ${describe(id)}`, 'REF_COLLECTION_ID');
      });
      setOwn(out, key, Object.freeze([...value]));
    } else {
      setOwn(out, key, normalizeData(value, many ? (object.ids as unknown[]).length : undefined, fail));
    }
  }
  return Object.freeze(out);
}

/** REF_COLLECTION_DATA: `data` is an object or null (with `id`), or an array of them as long as `ids`. */
function normalizeData(data: unknown, count: number | undefined, fail: Fail): unknown {
  const rule = 'REF_COLLECTION_DATA';
  const isSnapshot = (v: unknown): boolean => v === null || isPlainObject(v);
  if (count === undefined) {
    if (!isSnapshot(data)) return fail(`data of an id must be an object or null, got ${describe(data)}`, rule);
    return freezeCopy(data, fail, rule);
  }
  if (!Array.isArray(data)) return fail(`data of ids must be an array, got ${describe(data)}`, rule);
  if (data.length !== count) return fail(`data has ${data.length} items for ${count} ids`, rule);
  data.forEach((item, i) => {
    if (!isSnapshot(item)) fail(`data[${i}] must be an object or null, got ${describe(item)}`, rule);
  });
  return freezeCopy(data, fail, rule);
}

function normalizeObject(object: Record<string, unknown>, fail: Fail): { value: unknown; kind: 'link' | 'collection' } {
  const link = hasOwn(object, 'href');
  const collection = hasOwn(object, 'collection');
  if (link === collection) {
    return fail(link ? 'object has both href and collection' : 'object has neither href nor collection', 'REF_OBJECT_FORMS');
  }
  return link ? { value: normalizeLink(object, fail), kind: 'link' } : { value: normalizeCollection(object, fail), kind: 'collection' };
}

function normalize(input: unknown, fail: Fail): Normalized {
  if (input === null) return { value: null, kind: 'empty' };
  if (typeof input === 'string') {
    if (input.startsWith('<')) {
      // REF_STRING_FORMS: a string that starts with "<" is a Link header value.
      const links = parseLinkHeader(input);
      if (links === undefined || links.length === 0) return fail('not a valid Link header value with at least one link', 'REF_STRING_FORMS');
      return { value: input, kind: 'linkHeader' };
    }
    // REF_STRING_FORMS: a URI (RFC 3986 section 3), which may include a fragment.
    if (!isUri(input)) return fail(`not a URI: ${JSON.stringify(input)}`, 'REF_STRING_FORMS');
    return { value: input, kind: 'uri' };
  }
  if (Array.isArray(input)) {
    // REF_EMPTY: an empty array is zero references, not the same as null.
    const items = Array.from(input as unknown[], (item, i) => {
      const at: Fail = (message, rule) => fail(`item ${i}: ${message}`, rule);
      if (typeof item === 'string') {
        if (item.startsWith('<')) return at('a Link header string is not allowed in an array', 'REF_ARRAY');
        if (!isUri(item)) return at(`not a URI: ${JSON.stringify(item)}`, 'REF_STRING_FORMS');
        return item;
      }
      if (isPlainObject(item)) return normalizeObject(item, at).value;
      return at(`must be a URI string, a link object or a collection object, got ${describe(item)}`, 'REF_ARRAY');
    });
    return { value: Object.freeze(items), kind: 'array' };
  }
  if (isPlainObject(input)) return normalizeObject(input, fail);
  return fail(`$rel must be null, a string, an object or an array, got ${describe(input)}`, 'REF_TAG');
}

const throwMalformed: Fail = (message, rule) => {
  throw new EcsonError('TYPEDEF_VALIDATE', message, { rule });
};

// While deserializing, failures go through ctx.malformed (it adds the path of the value).
let deserializeFail: Fail | undefined;

/**
 * Host value of `$rel` (spec section 4.2). `value` mirrors the serialized form, with
 * nested values (ids, data and link attribute values) as host values. Immutable:
 * plain objects and arrays are deep frozen copies of the input.
 */
export class Rel {
  readonly value: unknown;
  readonly kind: RelKind;

  /** Validates like deserialization; throws `EcsonError('TYPEDEF_VALIDATE')` when malformed. */
  constructor(value: unknown) {
    const normalized = normalize(value, deserializeFail ?? throwMalformed);
    this.value = normalized.value;
    this.kind = normalized.kind;
    Object.freeze(this);
  }

  /** REF_COLLECTION_DATA: a copy without `data` snapshots, for writers that store references. */
  withoutData(): Rel {
    const strip = (item: unknown): unknown => {
      if (!isPlainObject(item) || !hasOwn(item, 'collection') || !hasOwn(item, 'data')) return item;
      const copy: Record<string, unknown> = {};
      for (const key of Object.keys(item)) if (key !== 'data') setOwn(copy, key, item[key]);
      return copy;
    };
    return new Rel(Array.isArray(this.value) ? this.value.map(strip) : strip(this.value));
  }
}

/** `$rel`: validation failures of the Rel constructor are TYPEDEF_VALIDATE errors, as ctx.malformed raises. */
const rel$: TypeDefinition<Rel> = {
  tag: '$rel',
  is: (value) => value instanceof Rel,
  serialize: (rel, ctx) => ctx.encode(rel.value),
  deserialize(form: JsonValue, ctx) {
    const host = ctx.decode(form); // RECURSION: ids, data and attribute values may hold typed values and escaped keys
    const outer = deserializeFail;
    deserializeFail = (message, rule) => ctx.malformed(message, rule);
    try {
      return new Rel(host);
    } finally {
      deserializeFail = outer;
    }
  },
};

/** The official References type set (spec section 4.2): `$rel`. Conformance level "Core + References". */
export const references: TypeSet = defineOfficialTypeSet(defineTypeSet('references', [rel$]), { label: 'References' });
