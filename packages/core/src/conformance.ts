// CONFORMANCE_DECLARE (spec section 8.1).
import { nativeTemporal } from './core-types.ts';

/** Version of the ECSON specification this implementation follows. */
export const SPEC_VERSION = '0.3.0';

/** A conformance statement. */
export interface Conformance {
  /** `Core`, or `Core + <set>` for each official extension type set in whole (e.g. `Core + BSON`). */
  readonly level: string;
  readonly spec: string;
  /** Official extension type sets supported, besides the core type set. */
  readonly typeSets: readonly string[];
  /**
   * How Temporal values are represented: `native` (the runtime `Temporal`) or
   * `opaque` (validated strings, `TYPE_TEMPORAL_OPAQUE`).
   */
  readonly temporal: 'native' | 'opaque';
  /** Optional rules implemented. */
  readonly optional: readonly string[];
  readonly notes: readonly string[];
}

const OPTIONAL_RULES = [
  'CANONICAL_JCS',
  'TYPE_DATE_EPOCH',
  'TYPE_TEMPORAL_OPAQUE',
  'TYPE_BYTES_FALLBACK',
  'DEPTH_LIMIT',
  'BIGINT_LIMIT',
  'SYMBOL_REGISTRY_LIMIT',
  'TAG_ALLOWLIST',
  'UNKNOWN_ERROR_MODE',
  'PLAIN_FORM_CUSTOM',
  'JSON5_INPUT',
  'TAG_NAMESPACE',
  'OUT_OF_MODEL_REPORT',
];

export function conformanceOf(typeSets: readonly string[], temporal: 'auto' | 'opaque'): Conformance {
  const mode = temporal === 'auto' && nativeTemporal() !== undefined ? 'native' : 'opaque';
  return Object.freeze({
    level: ['Core', ...typeSets].join(' + '),
    spec: SPEC_VERSION,
    typeSets: Object.freeze([...typeSets]),
    temporal: mode,
    optional: Object.freeze([...OPTIONAL_RULES]),
    notes: Object.freeze([
      'Structural includes sections 1, 2, 5, 6 and 7; Core adds every type of section 3.',
      'Host language ECMAScript: sections 5.4 and 5.5 use toJSON, the static fromJSON and JSON.stringify themselves.',
      mode === 'native'
        ? 'Temporal values are native Temporal objects.'
        : 'This runtime has no native Temporal (or temporal: "opaque" was chosen): Temporal values are OpaqueTemporal strings validated against RFC 9557 (TYPE_TEMPORAL_OPAQUE).',
      'Dates are written in epoch form only for years outside 0000 to 9999 (TYPE_DATE_EPOCH_RANGE).',
    ]),
  });
}
