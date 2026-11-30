// Token-level comparison of JSON texts (conformance/README.md, section 3).

type Token = { kind: 'punct' | 'literal'; text: string } | { kind: 'string'; value: string } | { kind: 'number'; text: string };

const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const STRING = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
const LITERAL = /true|false|null/y;
const WS = /[ \t\n\r]*/y;

/** Tokenizes RFC 8259 JSON text; throws on characters outside the JSON grammar tokens. */
export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const at = (re: RegExp): string | undefined => {
    re.lastIndex = i;
    const m = re.exec(text);
    return m && m.index === i ? m[0] : undefined;
  };
  while (true) {
    i += at(WS)?.length ?? 0;
    if (i >= text.length) return out;
    const c = text[i] as string;
    if ('{}[]:,'.includes(c)) {
      out.push({ kind: 'punct', text: c });
      i++;
      continue;
    }
    const s = at(STRING);
    if (s !== undefined) {
      out.push({ kind: 'string', value: JSON.parse(s) as string });
      i += s.length;
      continue;
    }
    const n = at(NUMBER);
    if (n !== undefined) {
      out.push({ kind: 'number', text: n });
      i += n.length;
      continue;
    }
    const l = at(LITERAL);
    if (l !== undefined) {
      out.push({ kind: 'literal', text: l });
      i += l.length;
      continue;
    }
    throw new SyntaxError(`unexpected character at ${i}: ${JSON.stringify(text.slice(i, i + 10))}`);
  }
}

const INTEGER = /^-?\d+$/;

function numbersEqual(a: string, b: string): boolean {
  // The sign of zero is significant: ECSON never writes -0 as a plain number (TYPE_NUMBER_PLAIN).
  if (Number(a) === 0 && Number(b) === 0) return Object.is(Number(a), Number(b));
  if (INTEGER.test(a) && INTEGER.test(b)) return BigInt(a) === BigInt(b);
  return Number(a) === Number(b);
}

/** Returns undefined when both JSON texts have the same token sequence, else a description. */
export function compareJsonText(actual: string, expected: string): string | undefined {
  let a: Token[];
  try {
    a = tokenize(actual);
  } catch (error) {
    return `output is not JSON: ${(error as Error).message}`;
  }
  const e = tokenize(expected);
  const n = Math.max(a.length, e.length);
  for (let i = 0; i < n; i++) {
    const x = a[i];
    const y = e[i];
    if (x === undefined || y === undefined) return `token ${i}: length differs`;
    const same =
      x.kind === y.kind &&
      (x.kind === 'string' ? x.value === (y as { value: string }).value : x.kind === 'number' ? numbersEqual(x.text, (y as { text: string }).text) : x.text === (y as { text: string }).text);
    if (!same) return `token ${i}: expected ${show(y)}, got ${show(x)}`;
  }
  return undefined;
}

const show = (t: Token): string => (t.kind === 'string' ? JSON.stringify(t.value) : t.text);

/** OUTPUT_JSON: true when the text is valid RFC 8259 JSON. */
export function isJsonText(text: string): boolean {
  try {
    JSON.parse(text);
    tokenize(text);
    return true;
  } catch {
    return false;
  }
}
