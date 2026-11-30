const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const ENCODE: string[] = ALPHABET.split('');

// 0-63 for alphabet characters, 255 for everything else.
const DECODE = new Uint8Array(128).fill(255);
for (let i = 0; i < 64; i++) DECODE[ALPHABET.charCodeAt(i)] = i;

/** RFC 4648 section 4 Base64 with padding. */
export function encodeBase64(bytes: Uint8Array): string {
  const n = bytes.length;
  const parts: string[] = [];
  let chunk = '';
  let i = 0;
  for (; i + 2 < n; i += 3) {
    const v = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    chunk += ENCODE[v >> 18]! + ENCODE[(v >> 12) & 63]! + ENCODE[(v >> 6) & 63]! + ENCODE[v & 63]!;
    if (chunk.length >= 8192) {
      parts.push(chunk);
      chunk = '';
    }
  }
  if (n - i === 1) {
    const v = bytes[i]! << 16;
    chunk += ENCODE[v >> 18]! + ENCODE[(v >> 12) & 63]! + '==';
  } else if (n - i === 2) {
    const v = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    chunk += ENCODE[v >> 18]! + ENCODE[(v >> 12) & 63]! + ENCODE[(v >> 6) & 63]! + '=';
  }
  parts.push(chunk);
  return parts.join('');
}

function sextet(text: string, index: number): number {
  const c = text.charCodeAt(index);
  return c < 128 ? DECODE[c]! : 255;
}

/** Strict decode: alphabet A-Z a-z 0-9 + /, length multiple of 4, padding only at the end (max 2), non-zero pad bits rejected, no whitespace. Returns undefined when invalid. */
export function decodeBase64(text: string): Uint8Array | undefined {
  const len = text.length;
  if (len % 4 !== 0) return undefined;
  if (len === 0) return new Uint8Array(0);
  let pad = 0;
  if (text.charCodeAt(len - 1) === 61) pad = text.charCodeAt(len - 2) === 61 ? 2 : 1;
  const out = new Uint8Array((len / 4) * 3 - pad);
  const fullEnd = pad === 0 ? len : len - 4;
  let o = 0;
  for (let i = 0; i < fullEnd; i += 4) {
    const a = sextet(text, i);
    const b = sextet(text, i + 1);
    const c = sextet(text, i + 2);
    const d = sextet(text, i + 3);
    if ((a | b | c | d) > 63) return undefined;
    const v = (a << 18) | (b << 12) | (c << 6) | d;
    out[o++] = v >> 16;
    out[o++] = (v >> 8) & 255;
    out[o++] = v & 255;
  }
  if (pad > 0) {
    const a = sextet(text, fullEnd);
    const b = sextet(text, fullEnd + 1);
    if ((a | b) > 63) return undefined;
    if (pad === 2) {
      if ((b & 15) !== 0) return undefined;
      out[o++] = (a << 2) | (b >> 4);
    } else {
      const c = sextet(text, fullEnd + 2);
      if (c > 63 || (c & 3) !== 0) return undefined;
      const v = (a << 10) | (b << 4) | (c >> 2);
      out[o++] = v >> 8;
      out[o++] = v & 255;
    }
  }
  return out;
}
