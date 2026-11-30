import { EcsonError } from './errors.ts';
import { setOwn } from './json.ts';
import type { JsonObject, JsonValue } from './json.ts';

export interface Json5Options {
  /** Maximum nesting of arrays and objects (`[]` is depth 1, scalars are depth 0). Default: Infinity. */
  maxDepth?: number;
}

type Frame = { arr: JsonValue[] } | { obj: JsonObject; key: string };

const ID_START = /^[\p{ID_Start}$_]$/u;
const ID_CONTINUE = /^[\p{ID_Continue}$_‌‍]$/u;
const ZS = /^\p{Zs}$/u;
const HEX2 = /^[0-9a-fA-F]{2}$/;
const HEX4 = /^[0-9a-fA-F]{4}$/;
const DECIMAL = /(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][+-]?[0-9]+)?|\.[0-9]+(?:[eE][+-]?[0-9]+)?/y;
const HEX = /0[xX][0-9a-fA-F]+/y;

const SIMPLE_ESCAPES: Record<string, string> = {
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
  v: '\v',
};

function isLineTerminator(c: number): boolean {
  return c === 0x0a || c === 0x0d || c === 0x2028 || c === 0x2029;
}

function isDigit(c: number): boolean {
  return c >= 0x30 && c <= 0x39;
}

/**
 * Strict JSON5 1.0.0 parser (https://spec.json5.org/). Iterative: nesting depth is
 * bounded only by `maxDepth` and memory, never by the JS call stack.
 */
export function parseJson5(text: string, options: Json5Options = {}): JsonValue {
  const maxDepth = options.maxDepth ?? Infinity;
  const len = text.length;
  let pos = 0;

  function fail(at: number, message: string): never {
    let line = 1;
    let lineStart = 0;
    for (let i = 0; i < at && i < len; i++) {
      const c = text.charCodeAt(i);
      if (c === 0x0d && text.charCodeAt(i + 1) === 0x0a) {
        i++;
        line++;
        lineStart = i + 1;
      } else if (isLineTerminator(c)) {
        line++;
        lineStart = i + 1;
      }
    }
    throw new EcsonError('JSON_SYNTAX', `${message} at line ${line}, column ${at - lineStart + 1}`);
  }

  function describeAt(at: number): string {
    if (at >= len) return 'unexpected end of input';
    const cp = text.codePointAt(at) as number;
    return `unexpected character ${JSON.stringify(String.fromCodePoint(cp))}`;
  }

  function skipWs(): void {
    while (pos < len) {
      const c = text.charCodeAt(pos);
      if (c === 0x20 || (c >= 0x09 && c <= 0x0d)) {
        pos++;
      } else if (c === 0x2f) {
        const n = text.charCodeAt(pos + 1);
        if (n === 0x2f) {
          pos += 2;
          while (pos < len && !isLineTerminator(text.charCodeAt(pos))) pos++;
        } else if (n === 0x2a) {
          const end = text.indexOf('*/', pos + 2);
          if (end < 0) fail(pos, 'unterminated block comment');
          pos = end + 2;
        } else {
          fail(pos, describeAt(pos));
        }
      } else if (c === 0xa0 || c === 0xfeff || c === 0x2028 || c === 0x2029) {
        pos++;
      } else if (c > 0x7f && ZS.test(text[pos] as string)) {
        pos++;
      } else {
        return;
      }
    }
  }

  function readHex(count: 2 | 4, at: number): number {
    const digits = text.slice(at, at + count);
    if (!(count === 2 ? HEX2 : HEX4).test(digits)) {
      fail(at, `invalid ${count === 2 ? '\\x' : '\\u'} escape`);
    }
    return parseInt(digits, 16);
  }

  function readString(): string {
    const quote = text.charCodeAt(pos);
    const start = pos;
    pos++;
    let out = '';
    let run = pos;
    for (;;) {
      if (pos >= len) fail(start, 'unterminated string');
      const c = text.charCodeAt(pos);
      if (c === quote) {
        out += text.slice(run, pos);
        pos++;
        return out;
      }
      if (c === 0x0a || c === 0x0d) fail(pos, 'unescaped line terminator in string');
      if (c !== 0x5c) {
        pos++;
        continue;
      }
      out += text.slice(run, pos);
      const escAt = pos;
      pos++;
      if (pos >= len) fail(start, 'unterminated string');
      const e = text[pos] as string;
      const ec = text.charCodeAt(pos);
      pos++;
      if (e in SIMPLE_ESCAPES) {
        out += SIMPLE_ESCAPES[e];
      } else if (e === '0') {
        if (isDigit(text.charCodeAt(pos))) fail(escAt, 'invalid escape: \\0 followed by a digit');
        out += '\0';
      } else if (ec >= 0x31 && ec <= 0x39) {
        fail(escAt, `invalid escape \\${e}`);
      } else if (e === 'x') {
        out += String.fromCharCode(readHex(2, pos));
        pos += 2;
      } else if (e === 'u') {
        out += String.fromCharCode(readHex(4, pos));
        pos += 4;
      } else if (ec === 0x0d) {
        if (text.charCodeAt(pos) === 0x0a) pos++; // CRLF line continuation
      } else if (ec === 0x0a || ec === 0x2028 || ec === 0x2029) {
        // line continuation: contributes nothing
      } else {
        out += e; // any other escaped character stands for itself
      }
      run = pos;
    }
  }

  function readIdentifier(): string {
    const start = pos;
    let out = '';
    let first = true;
    for (;;) {
      let ch: string;
      let width: number;
      let escaped = false;
      if (pos >= len) break;
      if (text.charCodeAt(pos) === 0x5c) {
        if (text.charCodeAt(pos + 1) !== 0x75) fail(pos, 'invalid escape in identifier');
        ch = String.fromCharCode(readHex(4, pos + 2));
        width = 6;
        escaped = true;
      } else {
        ch = String.fromCodePoint(text.codePointAt(pos) as number);
        width = ch.length;
      }
      if (!(first ? ID_START : ID_CONTINUE).test(ch)) {
        if (escaped) fail(pos, 'escaped character is not valid in an identifier');
        break;
      }
      out += ch;
      pos += width;
      first = false;
    }
    if (first) fail(start, describeAt(start));
    return out;
  }

  function readKey(): string {
    if (pos >= len) fail(pos, 'unexpected end of input, expected property name');
    const c = text.charCodeAt(pos);
    if (c === 0x22 || c === 0x27) return readString();
    const before = pos;
    const cp = text.codePointAt(pos) as number;
    if (c === 0x5c || ID_START.test(String.fromCodePoint(cp))) return readIdentifier();
    return fail(before, `${describeAt(before)}, expected property name`);
  }

  function expectColon(): void {
    skipWs();
    if (text.charCodeAt(pos) !== 0x3a) fail(pos, `${describeAt(pos)}, expected ':'`);
    pos++;
    skipWs();
  }

  function readNumber(): number {
    const start = pos;
    let negative = false;
    const sign = text.charCodeAt(pos);
    if (sign === 0x2b || sign === 0x2d) {
      negative = sign === 0x2d;
      pos++;
    }
    let value: number;
    if (text.startsWith('Infinity', pos)) {
      pos += 8;
      value = Infinity;
    } else if (text.startsWith('NaN', pos)) {
      pos += 3;
      value = NaN;
    } else if (text.charCodeAt(pos) === 0x30 && (text.charCodeAt(pos + 1) | 0x20) === 0x78) {
      HEX.lastIndex = pos;
      const m = HEX.exec(text);
      if (!m) fail(pos, 'hexadecimal number without digits');
      pos += m[0].length;
      value = Number(m[0]);
    } else {
      DECIMAL.lastIndex = pos;
      const m = DECIMAL.exec(text);
      if (!m) fail(start, `${describeAt(pos)}, expected a value`);
      pos += m[0].length;
      if (m[0] === '0' || /^0[.eE]/.test(m[0])) {
        // ok: a single leading zero
      } else if (m[0].charCodeAt(0) === 0x30) {
        fail(pos, 'leading zeros are not allowed');
      }
      value = Number(m[0]);
    }
    if (isDigit(text.charCodeAt(pos))) fail(pos, 'leading zeros are not allowed');
    return negative ? -value : value;
  }

  // Explicit stack of open containers; the main loop alternates between reading the
  // start of a value (scalar, or opening a container) and attaching finished values.
  const stack: Frame[] = [];
  let value: JsonValue;

  skipWs();
  outer: for (;;) {
    // 1. Read the start of a value.
    if (pos >= len) fail(pos, 'unexpected end of input, expected a value');
    const c = text.charCodeAt(pos);
    let ready = true;
    if (c === 0x5b || c === 0x7b) {
      if (stack.length + 1 > maxDepth) {
        throw new EcsonError('DEPTH_LIMIT', `nesting depth exceeds ${maxDepth}`);
      }
      pos++;
      skipWs();
      if (c === 0x5b) {
        if (text.charCodeAt(pos) === 0x5d) {
          pos++;
          value = [];
        } else {
          stack.push({ arr: [] });
          ready = false;
        }
      } else if (text.charCodeAt(pos) === 0x7d) {
        pos++;
        value = {};
      } else {
        const key = readKey();
        expectColon();
        stack.push({ obj: {}, key });
        ready = false;
      }
    } else if (c === 0x22 || c === 0x27) {
      value = readString();
    } else if (c === 0x2b || c === 0x2d || c === 0x2e || isDigit(c) || c === 0x49 || c === 0x4e) {
      value = readNumber();
    } else if (text.startsWith('null', pos)) {
      pos += 4;
      value = null;
    } else if (text.startsWith('true', pos)) {
      pos += 4;
      value = true;
    } else if (text.startsWith('false', pos)) {
      pos += 5;
      value = false;
    } else {
      fail(pos, `${describeAt(pos)}, expected a value`);
    }
    if (!ready) continue;

    // 2. Attach the finished value to its parent; close containers as far as possible.
    for (;;) {
      const top = stack[stack.length - 1];
      if (top === undefined) break outer;
      if ('arr' in top) {
        top.arr.push(value!);
        skipWs();
        const d = text.charCodeAt(pos);
        if (d === 0x2c) {
          pos++;
          skipWs();
          if (text.charCodeAt(pos) !== 0x5d) continue outer;
          pos++;
        } else if (d === 0x5d) {
          pos++;
        } else {
          fail(pos, `${describeAt(pos)}, expected ',' or ']'`);
        }
        stack.pop();
        value = top.arr;
      } else {
        setOwn(top.obj, top.key, value!);
        skipWs();
        const d = text.charCodeAt(pos);
        if (d === 0x2c) {
          pos++;
          skipWs();
          if (text.charCodeAt(pos) !== 0x7d) {
            top.key = readKey();
            expectColon();
            continue outer;
          }
          pos++;
        } else if (d === 0x7d) {
          pos++;
        } else {
          fail(pos, `${describeAt(pos)}, expected ',' or '}'`);
        }
        stack.pop();
        value = top.obj;
      }
    }
  }

  skipWs();
  if (pos < len) fail(pos, `${describeAt(pos)} after the end of the value`);
  return value!;
}
