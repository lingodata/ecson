import { isPlainObject, type JsonValue } from './json.ts';
import { isTemporalString, type TemporalKind } from './temporal-format.ts';

/**
 * A typed value whose tag the reader does not know (spec section 7), or that
 * is outside the tag allowlist. The serialized value is kept raw and opaque:
 * nested `$$` keys are not unescaped and nested tags are not interpreted, so
 * serializing it again produces the same typed value (`UNKNOWN_PRESERVE`).
 */
export class UnknownTag {
  readonly tag: string;
  readonly value: JsonValue;

  constructor(tag: string, value: JsonValue) {
    if (typeof tag !== 'string' || !tag.startsWith('$') || tag.startsWith('$$')) {
      throw new TypeError(`Invalid tag ${JSON.stringify(tag)}: a tag starts with a single "$"`);
    }
    const problem = jsonProblem(value);
    if (problem !== undefined) throw new TypeError(`UnknownTag value must be a JSON value: ${problem}`);
    this.tag = tag;
    this.value = value;
  }
}

/** Describes why a value is not a JSON tree that JSON output carries unchanged, or undefined. */
function jsonProblem(root: unknown): string | undefined {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === null || typeof node === 'string' || typeof node === 'boolean') continue;
    if (typeof node === 'number') {
      if (!Number.isFinite(node)) return `non-finite number ${node}`;
      continue;
    }
    if (typeof node !== 'object') return `${typeof node} is not JSON`;
    if (seen.has(node)) return 'circular or shared reference';
    seen.add(node);
    if (Array.isArray(node)) stack.push(...node);
    else if (isPlainObject(node)) stack.push(...Object.values(node));
    else return `${Object.prototype.toString.call(node)} is not JSON`;
  }
  return undefined;
}

/**
 * A Temporal value kept as its string (`TYPE_TEMPORAL_OPAQUE`), used when the
 * runtime has no native `Temporal` or when the codec option `temporal` is
 * `'opaque'`. The string is validated against the format of its type.
 */
export class OpaqueTemporal {
  readonly kind: TemporalKind;
  readonly value: string;

  constructor(kind: TemporalKind, value: string) {
    if (typeof value !== 'string' || !isTemporalString(kind, value)) {
      throw new TypeError(`Invalid ${kind} string ${JSON.stringify(value)}`);
    }
    this.kind = kind;
    this.value = value;
  }

  toString(): string {
    return this.value;
  }
}
