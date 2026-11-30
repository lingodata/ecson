import { assert, harness } from '../../../test-support/harness.ts';

const { describe, test } = harness(import.meta.url);
import { EcsonError } from '../src/errors.ts';
import type { JsonValue } from '../src/json.ts';
import { canonicalize } from '../src/jcs.ts';

describe('canonicalize', () => {
  test('primitives', () => {
    assert.equal(canonicalize(null), 'null');
    assert.equal(canonicalize(true), 'true');
    assert.equal(canonicalize(false), 'false');
    assert.equal(canonicalize('x'), '"x"');
    assert.equal(canonicalize(1), '1');
    assert.equal(canonicalize([]), '[]');
    assert.equal(canonicalize({}), '{}');
  });

  test('no whitespace, arrays keep order', () => {
    assert.equal(canonicalize({ b: [3, 2, 1], a: { d: null, c: true } }), '{"a":{"c":true,"d":null},"b":[3,2,1]}');
  });

  test('RFC 8785 section 3.2.2 example', () => {
    const input = JSON.parse(
      '{"numbers":[333333333.33333329,1E30,4.50,2e-3,0.000000000000000000000000001],"string":"\\u20ac$\\u000F\\u000aA\'\\u0042\\u0022\\u005c\\\\\\"\\/","literals":[null,true,false]}',
    );
    assert.equal(
      canonicalize(input),
      '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}',
    );
  });

  test('RFC 8785 section 3.2.3 sorting example', () => {
    const input = JSON.parse(
      '{"\\u20ac":"Euro Sign","\\r":"Carriage Return","\\ufb33":"Hebrew Letter Dalet With Dagesh","1":"One","\\ud83d\\ude00":"Emoji: Grinning Face","\\u0080":"Control","\\u00f6":"Latin Small Letter O With Diaeresis"}',
    );
    const out = canonicalize(input);
    assert.equal(
      out,
      '{"\\r":"Carriage Return","1":"One","\u0080":"Control","ö":"Latin Small Letter O With Diaeresis","€":"Euro Sign","😀":"Emoji: Grinning Face","\ufb33":"Hebrew Letter Dalet With Dagesh"}',
    );
  });

  test('keys sorted by UTF-16 code units, not code points', () => {
    // U+FF5E (BMP, 0xFF5E) sorts after U+1F600 (surrogates 0xD83D) in UTF-16 order.
    assert.equal(canonicalize({ '～': 1, '\u{1f600}': 2 }), '{"\u{1f600}":2,"～":1}');
  });

  test('nested objects in arrays are sorted', () => {
    assert.equal(canonicalize([{ b: 1, a: 2 }, [{ z: 0, y: 1 }]]), '[{"a":2,"b":1},[{"y":1,"z":0}]]');
  });

  test('RFC 8785 appendix B number serialization', () => {
    const fromBits = (hex: string): number => {
      const view = new DataView(new ArrayBuffer(8));
      view.setBigUint64(0, BigInt('0x' + hex));
      return view.getFloat64(0);
    };
    const table: [string, string][] = [
      ['0000000000000000', '0'],
      ['8000000000000000', '0'],
      ['0000000000000001', '5e-324'],
      ['8000000000000001', '-5e-324'],
      ['7fefffffffffffff', '1.7976931348623157e+308'],
      ['ffefffffffffffff', '-1.7976931348623157e+308'],
      ['4340000000000000', '9007199254740992'],
      ['c340000000000000', '-9007199254740992'],
      ['4430000000000000', '295147905179352830000'],
      ['44b52d02c7e14af5', '9.999999999999997e+22'],
      ['44b52d02c7e14af6', '1e+23'],
      ['44b52d02c7e14af7', '1.0000000000000001e+23'],
      ['444b1ae4d6e2ef4e', '999999999999999700000'],
      ['444b1ae4d6e2ef4f', '999999999999999900000'],
      ['444b1ae4d6e2ef50', '1e+21'],
      ['3eb0c6f7a0b5ed8c', '9.999999999999997e-7'],
      ['3eb0c6f7a0b5ed8d', '0.000001'],
      ['41b3de4355555553', '333333333.3333332'],
      ['41b3de4355555554', '333333333.33333325'],
      ['41b3de4355555555', '333333333.3333333'],
      ['41b3de4355555556', '333333333.3333334'],
      ['41b3de4355555557', '333333333.33333343'],
      ['becbf647612f3696', '-0.0000033333333333333333'],
      ['43143ff3c1cb0959', '1424953923781206.2'],
    ];
    for (const [bits, text] of table) assert.equal(canonicalize(fromBits(bits)), text, bits);
  });

  test('string escapes', () => {
    assert.equal(canonicalize('\b\f\n\r\t'), '"\\b\\f\\n\\r\\t"');
    assert.equal(canonicalize('\u0000\u0001\u001f\u000b'), '"\\u0000\\u0001\\u001f\\u000b"');
    assert.equal(canonicalize('"\\'), '"\\"\\\\"');
    assert.equal(canonicalize('/\u007f  '), '"/\u007f  "');
    assert.equal(canonicalize('é€😀'), '"é€😀"');
    assert.equal(canonicalize({ 'a"b\n': 1 }), '{"a\\"b\\n":1}');
  });

  test('well-formed surrogate pairs are accepted', () => {
    assert.equal(canonicalize('😀'), '"😀"');
    assert.equal(canonicalize({ '😀': 1 }), '{"😀":1}');
  });

  test('lone surrogates throw CANONICAL_JCS', () => {
    const bad: JsonValue[] = ['\ud800', '\udc00', 'a\ud800b', '\ude00\ud83d', '\ud83d', { '\ud800': 1 }, ['x', '\udfff'], { a: { b: '\ud800' } }];
    for (const v of bad) {
      assert.throws(
        () => canonicalize(v),
        (e: unknown) => e instanceof EcsonError && e.code === 'CANONICAL_JCS',
      );
    }
  });

  test('non-finite numbers throw CANONICAL_JCS', () => {
    for (const n of [NaN, Infinity, -Infinity]) {
      assert.throws(
        () => canonicalize(n),
        (e: unknown) => e instanceof EcsonError && e.code === 'CANONICAL_JCS',
      );
      assert.throws(() => canonicalize({ a: [n] }), EcsonError);
    }
  });

  test('own __proto__ key is kept and sorted', () => {
    const o = JSON.parse('{"b":1,"__proto__":{"x":1},"a":2}') as JsonValue;
    assert.equal(canonicalize(o), '{"__proto__":{"x":1},"a":2,"b":1}');
    const p = Object.create(null) as Record<string, JsonValue>;
    Object.defineProperty(p, '__proto__', { value: 5, enumerable: true, writable: true, configurable: true });
    assert.equal(canonicalize(p), '{"__proto__":5}');
  });

  test('deep nesting', () => {
    let v: JsonValue = 1;
    for (let i = 0; i < 500; i++) v = [v];
    assert.equal(canonicalize(v), '['.repeat(500) + '1' + ']'.repeat(500));
  });
});
