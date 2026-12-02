// Internal registry of official extension type sets (spec section 4). Only the
// official type sets (References and Error in this package, @ecson/bson through
// `@ecson/core/internal`) use it; applications cannot define tags without a namespace.
import type { JsonValue } from './json.ts';
import type { DecodeContext, TypeSet } from './typedef.ts';

/** Result of a read hook: either the decoded value or no match (fall back to the core definition). */
export type ReadHookResult = { matched: true; value: unknown } | { matched: false };

/** Extra reading form for a core tag, offered only to official type sets (e.g. `BSON_READ_CANONICAL_DATE`). */
export type ReadHook = (form: JsonValue, ctx: DecodeContext) => ReadHookResult;

export interface OfficialInfo {
  /** Conformance label of the set, such as `BSON` in "Core + BSON". */
  readonly label: string;
  readonly readHooks: Readonly<Record<string, ReadHook>>;
}

/** Tags of the core type set (section 3). */
export const CORE_TAGS: readonly string[] = [
  '$date', '$bigint', '$number', '$undefined', '$regexp', '$symbol', '$set', '$map', '$bytes',
  '$instant', '$zoneddatetime', '$plaindatetime', '$plaindate', '$plaintime', '$plainyearmonth', '$plainmonthday', '$duration',
];

/** Tags of the official extension type sets (section 4), reserved even when the set is not loaded. */
export const OFFICIAL_TAGS: Readonly<Record<string, readonly string[]>> = {
  BSON: ['$oid', '$binary', '$numberDecimal', '$timestamp', '$minKey', '$maxKey'],
  References: ['$rel'],
  Error: ['$error'],
};

/** Tag of the generic form of application classes (CLASS_FORM, section 5.4). */
export const CLASS_TAG = '$class';

/** TAG_RESERVED: every tag defined by the specification. */
export const RESERVED_TAGS: ReadonlySet<string> = new Set([...CORE_TAGS, CLASS_TAG, ...Object.values(OFFICIAL_TAGS).flat()]);

// A registry symbol (not a WeakMap), so that sets marked by one copy of
// @ecson/core are recognized by another copy in the same process.
const OFFICIAL = Symbol.for('@ecson/core/official-type-set');

/** Marks a type set as an official extension type set. Reserved for official ECSON packages. */
export function defineOfficialTypeSet(set: TypeSet, info: { label: string; readHooks?: Record<string, ReadHook> }): TypeSet {
  const expected = OFFICIAL_TAGS[info.label];
  const tags = set.types.map((t) => t.tag).sort();
  if (expected === undefined || JSON.stringify(tags) !== JSON.stringify([...expected].sort())) {
    // TYPESET_OPTIONAL: an official set is supported in whole or not at all.
    throw new Error(`Official type set ${info.label} must define exactly ${JSON.stringify(expected)}`);
  }
  for (const tag of Object.keys(info.readHooks ?? {})) {
    if (!CORE_TAGS.includes(tag)) throw new Error(`Read hooks are only for core tags, not ${tag}`);
  }
  const official: OfficialInfo = Object.freeze({ label: info.label, readHooks: Object.freeze({ ...info.readHooks }) });
  Object.defineProperty(set, OFFICIAL, { value: official, enumerable: false });
  return set;
}

export const officialInfo = (set: TypeSet): OfficialInfo | undefined =>
  (set as unknown as Record<symbol, OfficialInfo | undefined>)[OFFICIAL];
