import { assert, harness } from '../../../test-support/harness.ts';

const { describe, test } = harness(import.meta.url);
import { EcsonError, createCodec, defineType, encode, parse, stringify, stringifyPlain, toPlain, type OutOfModelEntry } from '@ecson/core';

function throwsCode(fn: () => unknown, code: string): void {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof EcsonError, `expected EcsonError, got ${String(error)}`);
    assert.equal(error.code, code);
    return true;
  });
}

class Point {
  x = 1;
  y = 2;
}

describe('section 5.5: values outside the model', () => {
  test('OUT_OF_MODEL_JSON: an object becomes a plain object with its own enumerable string keys', () => {
    const p = new Point();
    Object.defineProperty(p, 'hidden', { value: 3, enumerable: false });
    assert.equal(stringify(p), '{"x":1,"y":2}');
    assert.equal(stringify({ p }), '{"p":{"x":1,"y":2}}');
    // Members still go through ECSON: a Date member keeps its type.
    const q = Object.assign(new Point(), { at: new Date(0), $k: 1 });
    assert.equal(stringify(q), '{"x":1,"y":2,"at":{"$date":"1970-01-01T00:00:00.000Z"},"$$k":1}');
  });

  test('OUT_OF_MODEL_JSON: objects without own enumerable properties become {}', () => {
    for (const value of [new WeakMap(), new WeakSet(), Promise.resolve(1), new DataView(new ArrayBuffer(1))]) {
      assert.equal(stringify(value), '{}');
    }
    // An Error is a $error by default; without the Error set it is outside the model.
    assert.equal(createCodec({ typeSets: { error: false } }).stringify(new Error('x')), '{}');
  });

  test('OUT_OF_MODEL_JSON: boxed primitives are unboxed, as JSON.stringify does', () => {
    assert.equal(stringify([new String('x'), new Number(2), new Boolean(false)]), '["x",2,false]');
    // The unboxed value is serialized as ECSON.
    assert.equal(stringify(new Number(Number.NaN)), '{"$number":"NaN"}');
    assert.equal(stringify(Object(10n)), '{"$bigint":"10"}');
  });

  test('OUT_OF_MODEL_JSON: symbol keys are ignored', () => {
    assert.equal(stringify({ a: 1, [Symbol('k')]: 2 }), '{"a":1}');
  });

  test('FUNCTION_NOT_SERIALIZED: functions are omitted from objects and become null elsewhere', () => {
    const f = function secret() {
      return 'source';
    };
    assert.equal(stringify({ a: 1, f }), '{"a":1}');
    assert.equal(stringify([1, f, () => 2]), '[1,null,null]');
    assert.equal(stringify(f), 'null');
    assert.equal(stringify(new Set([f])), '{"$set":[null]}');
    assert.equal(stringify(new Map([['k', f]])), '{"$map":[["k",null]]}');
    assert.equal(stringify(class A {}), 'null');
    assert.ok(!stringify({ f }).includes('source'));
  });

  test('FUNCTION_NOT_SERIALIZED: toJSON of a function is not called', () => {
    let called = false;
    const f = Object.assign(() => 1, {
      toJSON: () => {
        called = true;
        return 'called';
      },
    });
    assert.equal(stringify({ f }), '{}');
    assert.equal(stringify([f]), '[null]');
    assert.equal(stringify(f), 'null');
    assert.equal(stringify(new Set([f])), '{"$set":[null]}');
    assert.equal(stringifyPlain({ f, g: [f] }), '{"g":[null]}');
    assert.equal(called, false);
  });

  test('SERIALIZE_ORDER: toJSON of an object outside the model, without the class', () => {
    class Money {
      readonly amount: string;
      constructor(amount: string) {
        this.amount = amount;
      }
      toJSON(key: string) {
        return { amount: this.amount, key };
      }
    }
    assert.equal(stringify({ m: new Money('9.90') }), '{"m":{"amount":"9.90","key":"m"}}');
    assert.equal(stringify([new Money('1')]), '[{"amount":"1","key":"0"}]');
    assert.equal(stringify(new Money('1')), '{"amount":"1","key":""}');
  });

  test('TOJSON_CALL: the key as JSON.stringify gives it, and an empty key inside $set and $map', () => {
    class Keyed {
      toJSON(key: string) {
        return key;
      }
    }
    const k = new Keyed();
    assert.equal(stringify({ a: k, b: [k, k] }), '{"a":"a","b":["0","1"]}');
    assert.equal(stringify(k), '""');
    assert.equal(stringify({ $x: k }), '{"$$x":"$x"}'); // the host key, before escaping
    assert.equal(stringify(new Set([k])), '{"$set":[""]}');
    assert.equal(stringify(new Map([[k, k]])), '{"$map":[["",""]]}');
    assert.equal(stringify(new Set([[k], { m: k }])), '{"$set":[["0"],{"m":"m"}]}');
    assert.equal(stringifyPlain({ a: k, s: new Set([k]), m: new Map([['x', k]]) }), '{"a":"a","s":[""],"m":[["x",""]]}');
  });

  test('TOJSON_CALL: the result of toJSON does not have its toJSON called', () => {
    let calls = 0;
    class Inner {
      toJSON() {
        calls++;
        return 'inner';
      }
    }
    class Outer {
      toJSON() {
        return new Inner();
      }
    }
    assert.equal(stringify({ o: new Outer() }), '{"o":{}}');
    assert.equal(calls, 0);
    // A member of the result is a new value: its toJSON is called.
    class Holder {
      toJSON() {
        return { inner: new Inner() };
      }
    }
    assert.equal(stringify(new Holder()), '{"inner":"inner"}');
  });

  test('SERIALIZE_ORDER: the result of toJSON is serialized as ECSON, without calling toJSON again', () => {
    class Wrapper {
      toJSON() {
        return new Map([[1n, new Date(0)]]);
      }
    }
    assert.equal(stringify(new Wrapper()), '{"$map":[[{"$bigint":"1"},{"$date":"1970-01-01T00:00:00.000Z"}]]}');
    class Self {
      a = 1;
      toJSON() {
        return this;
      }
    }
    assert.equal(stringify(new Self()), '{"a":1}');
    class Chain {
      toJSON() {
        return new Inner();
      }
    }
    class Inner {
      b = 2;
      toJSON() {
        return 'inner toJSON';
      }
    }
    assert.equal(stringify(new Chain()), '{"b":2}');
  });

  test('SERIALIZE_ORDER: known types come before toJSON', () => {
    // Date has toJSON, but it is a core type.
    assert.equal(stringify(new Date(0)), '{"$date":"1970-01-01T00:00:00.000Z"}');
    class Money {
      readonly amount: string;
      constructor(amount: string) {
        this.amount = amount;
      }
      toJSON() {
        return 'lost';
      }
    }
    const money = defineType<Money>({
      tag: '$acme.money',
      is: (v) => v instanceof Money,
      serialize: (v) => v.amount,
      deserialize: (form) => new Money(form as string),
    });
    assert.equal(createCodec({ types: [money] }).stringify(new Money('1')), '{"$acme.money":"1"}');
  });

  test('circular references through toJSON and converted objects still fail', () => {
    const p: Record<string, unknown> = new Point() as unknown as Record<string, unknown>;
    p.self = p;
    throwsCode(() => stringify(p), 'CIRCULAR_FAIL');
    class Loop {
      toJSON() {
        return { again: this };
      }
    }
    throwsCode(() => stringify(new Loop()), 'CIRCULAR_FAIL');
  });

  test('a getter that throws propagates its error', () => {
    class Bad {
      get x(): number {
        throw new Error('boom');
      }
    }
    const bad = new Bad();
    Object.defineProperty(bad, 'y', { get: () => { throw new Error('boom'); }, enumerable: true });
    assert.throws(() => stringify(bad), /boom/);
  });

  test('deserialization never evaluates code (FUNCTION_NOT_SERIALIZED)', () => {
    const value = parse('{"f":{"$function":"() => globalThis.hacked = true"}}') as Record<string, unknown>;
    assert.equal((globalThis as { hacked?: unknown }).hacked, undefined);
    assert.equal(typeof value.f, 'object');
  });

  test('plain form follows the same order', () => {
    class Money {
      toJSON() {
        return { amount: 1n };
      }
    }
    const f = () => 1;
    assert.equal(stringifyPlain({ a: f, b: [f], c: new Point(), d: new Money(), e: new String('s') }), '{"b":[null],"c":{"x":1,"y":2},"d":{"amount":1},"e":"s"}');
    assert.equal(toPlain(f), null);
  });

  test('encode works with trees too', () => {
    assert.deepEqual(encode({ p: new Point(), f: () => 1 }), { p: { x: 1, y: 2 } });
  });
});

describe('section 5.5: OUT_OF_MODEL_REPORT', () => {
  test('reports path and reason without failing', () => {
    const entries: OutOfModelEntry[] = [];
    const codec = createCodec({ onOutOfModel: (entry) => entries.push(entry) });
    class Money {
      toJSON() {
        return 1;
      }
    }
    const f = () => 1;
    const text = codec.stringify({ a: f, b: [f], c: new Point(), d: new Money(), e: new String('s'), g: { [Symbol('k')]: 1 } });
    assert.equal(text, '{"b":[null],"c":{"x":1,"y":2},"d":1,"e":"s","g":{}}');
    assert.deepEqual(
      entries.map((e) => [e.path, e.reason]),
      [
        [['a'], 'function'],
        [['b', 0], 'function'],
        [['c'], 'object'],
        [['d'], 'toJSON'],
        [['e'], 'boxed'],
        [['g'], 'symbol-key'],
      ],
    );
    assert.equal(entries[0]!.value, f);
  });

  test('reports once per value in the plain form too', () => {
    const entries: OutOfModelEntry[] = [];
    const codec = createCodec({ onOutOfModel: (entry) => entries.push(entry) });
    codec.stringifyPlain({ a: () => 1, p: new Point() });
    assert.deepEqual(entries.map((e) => e.reason), ['function', 'object']);
  });

  test('nothing is reported for values in the model', () => {
    const entries: OutOfModelEntry[] = [];
    createCodec({ onOutOfModel: (entry) => entries.push(entry) }).stringify({ a: [1, new Date(0), new Map(), undefined] });
    assert.equal(entries.length, 0);
  });
});
