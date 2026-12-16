/**
 * Error codes: rule codes from the ECSON specification, or implementation
 * codes (`JSON_SYNTAX`, `VALUE_OUT_OF_MODEL`, `TAG_INVALID`, `TAG_DUPLICATE`,
 * `CANONICAL_JCS`) for failures the specification does not name.
 * `VALUE_OUT_OF_MODEL` is raised only by `decode` for trees that are not JSON:
 * serialization handles values outside the model like `JSON.stringify`
 * (`OUT_OF_MODEL_JSON`).
 */
export type EcsonErrorCode =
  | 'TYPEDEF_VALIDATE'
  | 'CIRCULAR_FAIL'
  | 'DEPTH_LIMIT'
  | 'BIGINT_LIMIT'
  | 'SYMBOL_REGISTRY_LIMIT'
  | 'UNKNOWN_ERROR_MODE'
  | 'UNKNOWN_PRESERVE'
  | 'TYPE_SYMBOL_WELL_KNOWN'
  | 'TYPE_REGEXP'
  | 'TYPE_BYTES'
  | 'TAG_ALLOWLIST'
  | 'TAG_RESERVED'
  | 'ESCAPE_COLLISION'
  | 'TAG_UNNAMESPACED_RESERVED'
  | 'TAG_GRAMMAR'
  | 'TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY'
  | 'CLASS_FORM'
  | 'CLASS_IDENTIFIER'
  | 'CANONICAL_JCS'
  | 'JSON_SYNTAX'
  | 'VALUE_OUT_OF_MODEL'
  | 'TAG_INVALID'
  | 'TAG_DUPLICATE'
  | (string & {});

/** Short error category, stable across implementations (see conformance/README.md). */
export type EcsonErrorCategory =
  | 'syntax'
  | 'malformed'
  | 'unsupported'
  | 'circular'
  | 'limit'
  | 'unknown-tag'
  | 'registry';

const CATEGORY: Record<string, EcsonErrorCategory> = {
  TYPEDEF_VALIDATE: 'malformed',
  CIRCULAR_FAIL: 'circular',
  DEPTH_LIMIT: 'limit',
  BIGINT_LIMIT: 'limit',
  SYMBOL_REGISTRY_LIMIT: 'limit',
  UNKNOWN_ERROR_MODE: 'unknown-tag',
  UNKNOWN_PRESERVE: 'unknown-tag',
  TYPE_SYMBOL_WELL_KNOWN: 'unsupported',
  TYPE_REGEXP: 'unsupported',
  TYPE_BYTES: 'unsupported',
  TAG_ALLOWLIST: 'unsupported',
  TAG_RESERVED: 'registry',
  TAG_UNNAMESPACED_RESERVED: 'registry',
  TAG_GRAMMAR: 'registry',
  TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY: 'unsupported',
  CLASS_FORM: 'registry',
  CLASS_IDENTIFIER: 'registry',
  CANONICAL_JCS: 'unsupported',
  JSON_SYNTAX: 'syntax',
  VALUE_OUT_OF_MODEL: 'unsupported',
  ESCAPE_COLLISION: 'malformed',
  TAG_INVALID: 'registry',
  TAG_DUPLICATE: 'registry',
};

/** Path from the root value to the failing value: object keys and array indexes. */
export type EcsonPath = (string | number)[];

export interface EcsonErrorOptions {
  /** Rule that defines the expected form, when different from `code` (e.g. `TYPE_BIGINT`). */
  rule?: string;
  path?: EcsonPath;
  cause?: unknown;
}

/** Every failure raised by ECSON carries a rule code (`code`) and a category. */
export class EcsonError extends Error {
  readonly code: EcsonErrorCode;
  readonly category: EcsonErrorCategory;
  readonly rule: string | undefined;
  readonly path: EcsonPath;
  /** `path` as a JSON Pointer (RFC 6901), such as `/orders/1/at`; `''` at the root. */
  readonly pointer: string;

  constructor(code: EcsonErrorCode, message: string, options: EcsonErrorOptions = {}) {
    const where = options.path && options.path.length > 0 ? ` at ${formatPath(options.path)}` : '';
    super(`${code}: ${message}${where}`, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'EcsonError';
    this.code = code;
    this.category = CATEGORY[code] ?? (code.startsWith('TAG_') ? 'registry' : 'malformed');
    this.rule = options.rule;
    this.path = options.path ?? [];
    this.pointer = toPointer(this.path);
  }
}

/** RFC 6901: `~` is written `~0` and `/` is written `~1` in each reference token. */
function toPointer(path: EcsonPath): string {
  return path.map((p) => `/${String(p).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('');
}

function formatPath(path: EcsonPath): string {
  return '$' + path.map((p) => (typeof p === 'number' ? `[${p}]` : `.${p}`)).join('');
}
