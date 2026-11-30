import { EcsonError } from './errors.ts';
import type { JsonValue } from './json.ts';

/** Serializes a JSON tree per RFC 8785 (JCS). Throws EcsonError('CANONICAL_JCS') for lone surrogates in strings or keys, and for non-finite numbers. */
export function canonicalize(value: JsonValue): string {
  return serialize(value);
}

function serialize(value: JsonValue): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) {
        throw new EcsonError('CANONICAL_JCS', `non-finite number ${String(value)} cannot be canonicalized`);
      }
      // String(-0) is '0', as JCS requires.
      return String(value);
    case 'string':
      return quote(value);
  }
  if (Array.isArray(value)) {
    let out = '[';
    for (let i = 0; i < value.length; i++) {
      if (i > 0) out += ',';
      out += serialize(value[i]!);
    }
    return out + ']';
  }
  // Default sort compares UTF-16 code units, as RFC 8785 section 3.2.3 requires.
  const keys = Object.keys(value).sort();
  let out = '{';
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    if (i > 0) out += ',';
    out += quote(key) + ':' + serialize(value[key]!);
  }
  return out + '}';
}

function quote(text: string): string {
  if (!isWellFormed(text)) {
    throw new EcsonError('CANONICAL_JCS', 'string contains a lone surrogate and cannot be canonicalized');
  }
  // JSON.stringify escapes exactly what RFC 8785 requires (and lone surrogates, excluded above).
  return JSON.stringify(text);
}

function isWellFormed(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0xd800 || c > 0xdfff) continue;
    if (c > 0xdbff) return false;
    const next = text.charCodeAt(i + 1);
    if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
    i++;
  }
  return true;
}
