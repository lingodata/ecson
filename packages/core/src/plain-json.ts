import type { PlainJsonValue } from './json.ts';

/**
 * Emits plain JSON text. Unlike `JSON.stringify`, a `bigint` is written as a
 * JSON number of any size (the plain JSON form of `$bigint`, spec section 5.3).
 */
export function stringifyPlainJson(value: PlainJsonValue, space?: number | string): string {
  const indent = typeof space === 'number' ? ' '.repeat(Math.min(10, Math.max(0, Math.floor(space)))) : (space ?? '').slice(0, 10);
  const emit = (node: PlainJsonValue, prefix: string): string => {
    if (node === null) return 'null';
    if (typeof node === 'bigint') return node.toString();
    if (typeof node === 'number') {
      if (!Number.isFinite(node)) throw new TypeError('Plain JSON cannot represent non-finite numbers');
      return JSON.stringify(node);
    }
    if (typeof node === 'string' || typeof node === 'boolean') return JSON.stringify(node);
    const inner = prefix + indent;
    const open = indent ? `\n${inner}` : '';
    const close = indent ? `\n${prefix}` : '';
    const sep = indent ? `,\n${inner}` : ',';
    if (Array.isArray(node)) {
      if (node.length === 0) return '[]';
      return `[${open}${node.map((item) => emit(item, inner)).join(sep)}${close}]`;
    }
    const keys = Object.keys(node);
    if (keys.length === 0) return '{}';
    const colon = indent ? ': ' : ':';
    return `{${open}${keys.map((k) => JSON.stringify(k) + colon + emit(node[k] as PlainJsonValue, inner)).join(sep)}${close}}`;
  };
  return emit(value, '');
}
