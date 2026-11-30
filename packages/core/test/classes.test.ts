import { assert, harness } from '../../../test-support/harness.ts';

const { describe, test } = harness(import.meta.url);
import { EcsonError, UnknownTag, createCodec, defineType, parse, type OutOfModelEntry } from '@ecson/core';

function throwsCode(fn: () => unknown, code: string, rule?: string): void {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof EcsonError, `expected EcsonError, got ${String(error)}`);
    assert.equal(error.code, code);
    if (rule !== undefined) assert.equal(error.rule, rule);
    return true;
  });
}

class Money {
  readonly amount: string;
  readonly currency: string;
  constructor(amount: string, currency: string) {
    this.amount = amount;
    this.currency = currency;
  }
  toJSON() {
    return { amount: this.amount, currency: this.currency };
  }
  static fromJSON(value: { amount: string; currency: string }): Money {
    return new Money(value.amount, value.currency);
  }
}

const MONEY_TEXT = '{"$class":{"ctor":"acme.Money","value":{"amount":"9.90","currency":"BRL"}}}';

describe('section 5.4: application classes', () => {
  const codec = createCodec({ classes: { 'acme.Money': Money } });

  test('CLASS_FORM: a registered class is written under $class with ctor and value', () => {
    assert.equal(codec.stringify(new Money('9.90', 'BRL')), MONEY_TEXT);
  });

  test('CLASS_FORM: value is the result of toJSON() serialized as ECSON', () => {
    class Event {
      readonly at: Date;
      readonly tags: Set<string>;
      constructor(at: Date, tags: Set<string>) {
        this.at = at;
        this.tags = tags;
      }
      toJSON() {
        return { at: this.at, tags: this.tags, $meta: 1 };
      }
      static fromJSON(v: { at: Date; tags: Set<string> }) {
        return new Event(v.at, v.tags);
      }
    }
    const c = createCodec({ classes: { 'acme.Event': Event } });
    const text = c.stringify(new Event(new Date(0), new Set(['a'])));
    assert.equal(text, '{"$class":{"ctor":"acme.Event","value":{"at":{"$date":"1970-01-01T00:00:00.000Z"},"tags":{"$set":["a"]},"$$meta":1}}}');
    const back = c.parse(text) as Event;
    assert.ok(back instanceof Event);
    assert.ok(back.at instanceof Date);
    assert.ok(back.tags instanceof Set);
  });

  test('CLASS_REGISTERED_ONLY: fromJSON of the registered class, with the deserialized value', () => {
    const value = codec.parse(MONEY_TEXT) as Money;
    assert.ok(value instanceof Money);
    assert.equal(value.amount, '9.90');
    assert.equal(value.currency, 'BRL');
  });

  test('CLASS_REGISTERED_ONLY: an unregistered identifier is an unknown tag', () => {
    const value = parse(MONEY_TEXT);
    assert.ok(value instanceof UnknownTag);
    assert.equal(value.tag, '$class');
    assert.deepEqual(value.value, { ctor: 'acme.Money', value: { amount: '9.90', currency: 'BRL' } });
    // Preserved on reserialization (UNKNOWN_PRESERVE).
    assert.equal(createCodec().stringify(value), MONEY_TEXT);
    throwsCode(() => createCodec({ unknownTags: 'error' }).parse(MONEY_TEXT), 'UNKNOWN_ERROR_MODE');
  });

  test('CLASS_REGISTERED_ONLY: the class name in the data never reaches globalThis', () => {
    const value = codec.parse('{"$class":{"ctor":"acme.Date","value":0}}');
    assert.ok(value instanceof UnknownTag);
    // An identifier without a namespace can never be registered: the form is malformed.
    throwsCode(() => createCodec().parse('{"$class":{"ctor":"Date","value":0}}'), 'TYPEDEF_VALIDATE', 'CLASS_READ_FORM');
  });

  test('CLASS_IDENTIFIER: the identifier is the declared one, not the runtime name', () => {
    class Minified {
      toJSON() { return 1; }
      static fromJSON() { return new Minified(); }
    }
    // What a minifier does to the runtime name.
    Object.defineProperty(Minified, 'name', { value: 'o' });
    const c = createCodec({ classes: { 'acme.Money': Minified } });
    assert.equal(c.stringify(new Minified()), '{"$class":{"ctor":"acme.Money","value":1}}');
  });

  test('CLASS_IDENTIFIER: registration needs a namespace and a "."', () => {
    for (const id of ['Money', '', '.Money', 'acme.', '$acme.Money', 'acme Money']) {
      throwsCode(() => createCodec({ classes: { [id]: Money } }), 'CLASS_IDENTIFIER');
    }
    // TAG_GRAMMAR: no white space (White_Space), control or format characters (Cc, Cf) nor lone surrogates in a segment.
    for (const id of ['acme. Money', 'acme.Mo\tney', 'acme\u00a0corp.Money', 'acme.Money\u3000', 'acme.Mo\u0085ney', 'acme.Mo\u0007ney', 'acme.Mo\u2028ney', 'acme.Mo\u200bney', 'acme.Mo\u202eney', 'acme.Mo\ufeffney', 'acme.Mo\ud800ney', 'acme\udfff.Money']) {
      throwsCode(() => createCodec({ classes: { [id]: Money } }), 'CLASS_IDENTIFIER');
    }
    // Any other character is allowed, including non-ASCII letters and characters outside the BMP.
    for (const id of ['ação.Dinheiro', 'acme.Café', 'acme-corp.Money_2', 'acme.\u{1f4b0}']) {
      assert.equal(createCodec({ classes: { [id]: Money } }).stringify(new Money('1', 'BRL')), `{"$class":{"ctor":${JSON.stringify(id)},"value":{"amount":"1","currency":"BRL"}}}`);
    }
    throwsCode(() => createCodec({ classes: { 'acme.Money': Money, 'acme.Cash': Money } }), 'CLASS_IDENTIFIER');
  });

  test('CLASS_FORM: a registered class needs toJSON and a static fromJSON', () => {
    class NoFrom {
      toJSON() { return 1; }
    }
    class NoTo {
      static fromJSON() { return new NoTo(); }
    }
    throwsCode(() => createCodec({ classes: { 'acme.NoFrom': NoFrom as never } }), 'CLASS_FORM');
    throwsCode(() => createCodec({ classes: { 'acme.NoTo': NoTo as never } }), 'CLASS_FORM');
    throwsCode(() => createCodec({ classes: { 'acme.Fn': (() => 1) as never } }), 'CLASS_FORM');
  });

  test('registered tags come first: an application type wins over $class', () => {
    const money = defineType<Money>({
      tag: '$acme.money',
      is: (v) => v instanceof Money,
      serialize: (v) => v.amount,
      deserialize: (form) => new Money(form as string, 'BRL'),
    });
    const c = createCodec({ types: [money], classes: { 'acme.Money': Money } });
    assert.equal(c.stringify(new Money('1', 'BRL')), '{"$acme.money":"1"}');
  });

  test('TOJSON_CALL: toJSON in the $class form gets the key', () => {
    class Keyed {
      toJSON(key: string) {
        return key;
      }
      static fromJSON(value: string): Keyed {
        return Object.assign(new Keyed(), { key: value });
      }
    }
    const keyed = createCodec({ classes: { 'acme.Keyed': Keyed } });
    const k = new Keyed();
    const form = (key: string) => `{"$class":{"ctor":"acme.Keyed","value":"${key}"}}`;
    assert.equal(keyed.stringify({ a: k }), `{"a":${form('a')}}`);
    assert.equal(keyed.stringify([k]), `[${form('0')}]`);
    assert.equal(keyed.stringify(k), form(''));
    assert.equal(keyed.stringify(new Set([k])), `{"$set":[${form('')}]}`);
    assert.equal(keyed.stringify(new Map([[k, k]])), `{"$map":[[${form('')},${form('')}]]}`);
    assert.equal(keyed.stringifyPlain({ a: k, s: new Set([k]) }), '{"a":"a","s":[""]}');
  });

  test('CLASS_OVER_ERROR: a registered Error subclass is written as $class', () => {
    class Problem extends Error {
      toJSON() {
        return { message: this.message };
      }
      static fromJSON(value: { message: string }): Problem {
        return new Problem(value.message);
      }
    }
    const withClass = createCodec({ classes: { 'acme.Problem': Problem } });
    const text = withClass.stringify(new Problem('bad'));
    assert.equal(text, '{"$class":{"ctor":"acme.Problem","value":{"message":"bad"}}}');
    const back = withClass.parse(text);
    assert.ok(back instanceof Problem);
    assert.equal((back as Problem).message, 'bad');
  });

  test('subclasses of a registered class are not written as the registered class', () => {
    class Cash extends Money {}
    assert.equal(codec.stringify(new Cash('1', 'BRL')), '{"amount":"1","currency":"BRL"}');
  });

  test('CLASS_OVER_ERROR: a registered subclass of Map or Date is written as $class', () => {
    class Registry extends Map<string, number> {
      toJSON() { return Object.fromEntries(this); }
      static fromJSON(value: Record<string, number>): Registry { return new Registry(Object.entries(value)); }
    }
    class Day extends Date {
      toJSON() { return this.toISOString().slice(0, 10); }
      static fromJSON(value: string): Day { return new Day(`${value}T00:00:00.000Z`); }
    }
    const c = createCodec({ classes: { 'acme.Registry': Registry, 'acme.Day': Day } });
    const text = c.stringify([new Registry([['a', 1]]), new Day('2024-01-15T00:00:00.000Z')]);
    assert.equal(text, '[{"$class":{"ctor":"acme.Registry","value":{"a":1}}},{"$class":{"ctor":"acme.Day","value":"2024-01-15"}}]');
    const [registry, day] = c.parse(text) as [unknown, unknown];
    assert.ok(registry instanceof Registry);
    assert.equal(registry.get('a'), 1);
    assert.ok(day instanceof Day);
    assert.equal(c.stringifyPlain(new Registry([['a', 1]])), '{"a":1}');
    // Not registered: the form of the type set.
    assert.equal(createCodec().stringify(new Registry([['a', 1]])), '{"$map":[["a",1]]}');
    assert.equal(createCodec().stringify(new Day('2024-01-15T00:00:00.000Z')), '{"$date":"2024-01-15T00:00:00.000Z"}');
  });

  test('CLASS_EXACT: an unregistered subclass of a registered Map subclass keeps $map', () => {
    class Registry extends Map<string, number> {
      toJSON() { return 'registry'; }
      static fromJSON(): Registry { return new Registry(); }
    }
    class SubRegistry extends Registry {}
    const c = createCodec({ classes: { 'acme.Registry': Registry } });
    assert.equal(c.stringify(new SubRegistry([['a', 1]])), '{"$map":[["a",1]]}');
  });

  test('SERIALIZE_ORDER: an application type that claims a registered class comes first', () => {
    class Registry extends Map<string, number> {
      toJSON() { return 'registry'; }
      static fromJSON(): Registry { return new Registry(); }
    }
    const registryType = defineType<Registry>({
      tag: '$acme.registry',
      is: (v) => v instanceof Registry,
      serialize: (v) => v.size,
      deserialize: () => new Registry(),
    });
    const c = createCodec({ types: [registryType], classes: { 'acme.Registry': Registry } });
    assert.equal(c.stringify(new Registry([['a', 1]])), '{"$acme.registry":1}');
  });

  test('TOJSON_RESULT: the result of toJSON never takes the $class form', () => {
    class Point {
      x = 1;
      toJSON() { return 'POINT'; }
      static fromJSON(): Point { return new Point(); }
    }
    class Registry extends Map<string, number> {
      toJSON() { return 'REGISTRY'; }
      static fromJSON(): Registry { return new Registry(); }
    }
    class Holder {
      toJSON() { return new Point(); }
    }
    class MapHolder {
      toJSON() { return new Registry([['a', 1]]); }
    }
    class Line {
      toJSON() { return [new Point()]; }
      static fromJSON(): Line { return new Line(); }
    }
    const c = createCodec({ classes: { 'acme.Point': Point, 'acme.Registry': Registry, 'acme.Line': Line } });
    // The result skips the $class and toJSON steps: own enumerable properties (OUT_OF_MODEL_JSON).
    assert.equal(c.stringify(new Holder()), '{"x":1}');
    assert.equal(c.stringifyPlain(new Holder()), '{"x":1}');
    // It still goes through the type sets.
    assert.equal(c.stringify(new MapHolder()), '{"$map":[["a",1]]}');
    // `value` of the $class form is a result of toJSON too, but its members go through the whole order.
    class Wrap {
      toJSON() { return new Point(); }
      static fromJSON(): Wrap { return new Wrap(); }
    }
    const w = createCodec({ classes: { 'acme.Point': Point, 'acme.Wrap': Wrap, 'acme.Line': Line } });
    assert.equal(w.stringify(new Wrap()), '{"$class":{"ctor":"acme.Wrap","value":{"x":1}}}');
    assert.equal(w.stringify(new Line()), '{"$class":{"ctor":"acme.Line","value":[{"$class":{"ctor":"acme.Point","value":"POINT"}}]}}');
    assert.equal(c.stringify({ h: new Holder(), p: new Point() }), '{"h":{"x":1},"p":{"$class":{"ctor":"acme.Point","value":"POINT"}}}');
  });

  test('an instance with toJSON and fromJSON but not registered is written by toJSON, without the class', () => {
    const entries: OutOfModelEntry[] = [];
    const c = createCodec({ onOutOfModel: (e) => entries.push(e) });
    assert.equal(c.stringify(new Money('1', 'BRL')), '{"amount":"1","currency":"BRL"}');
    assert.deepEqual(entries.map((e) => e.reason), ['toJSON']);
  });

  test('malformed $class forms', () => {
    for (const form of ['1', '[]', 'null', '"acme.Money"']) {
      throwsCode(() => codec.parse(`{"$class":${form}}`), 'TYPEDEF_VALIDATE', 'CLASS_FORM');
    }
  });

  test('CLASS_READ_FORM: no value, members other than ctor and value, or a ctor outside the grammar, fail', () => {
    const forms = [
      '{"ctor":"acme.Money"}',
      '{}',
      '{"value":1}',
      '{"ctor":1,"value":1}',
      '{"ctor":"acme.Money","value":1,"x":2}',
      '{"ctor":"acme.Money","value":1,"$$x":2}',
      '{"ctor":"Money","value":1}',
      '{"ctor":"acme.","value":1}',
      '{"ctor":"$acme.Money","value":1}',
      '{"ctor":"acme. Money","value":1}',
      '{"ctor":"acme.Mo\\u0000ney","value":1}',
      '{"ctor":"acme.Mo\\u200bney","value":1}',
      '{"ctor":"acme.Mo\\ud800ney","value":1}',
    ];
    for (const form of forms) {
      throwsCode(() => codec.parse(`{"$class":${form}}`), 'TYPEDEF_VALIDATE', 'CLASS_READ_FORM');
      throwsCode(() => createCodec().parse(`{"$class":${form}}`), 'TYPEDEF_VALIDATE', 'CLASS_READ_FORM');
    }
    // A ctor that follows the grammar but is not registered is an unknown tag (CLASS_REGISTERED_ONLY).
    assert.ok(codec.parse('{"$class":{"ctor":"ação.Dinheiro","value":1}}') instanceof UnknownTag);
  });

  test('errors thrown by fromJSON become TYPEDEF_VALIDATE', () => {
    class Strict {
      toJSON() { return 1; }
      static fromJSON(v: unknown) {
        if (v !== 1) throw new Error('bad');
        return new Strict();
      }
    }
    const c = createCodec({ classes: { 'acme.Strict': Strict } });
    throwsCode(() => c.parse('{"$class":{"ctor":"acme.Strict","value":2}}'), 'TYPEDEF_VALIDATE', 'CLASS_REGISTERED_ONLY');
  });

  test('plain form is the plain form of value (section 5.3)', () => {
    assert.equal(codec.stringifyPlain(new Money('9.90', 'BRL')), '{"amount":"9.90","currency":"BRL"}');
  });

  test('TAG_ALLOWLIST: $class outside the allowlist', () => {
    const c = createCodec({ classes: { 'acme.Money': Money }, allowTags: ['$date'] });
    assert.ok(c.parse(MONEY_TEXT) instanceof UnknownTag);
    throwsCode(() => c.stringify(new Money('1', 'BRL')), 'TAG_ALLOWLIST');
  });

  test('$class is reserved and listed in the codec tags', () => {
    assert.ok(codec.tags.includes('$class'));
    throwsCode(() => createCodec({ types: [defineType({ tag: '$class', is: () => false, serialize: () => null, deserialize: () => null })] }), 'TAG_RESERVED');
  });
});

describe('review findings: $class', () => {
  test('the toJSON of the result of toJSON is not called again in the $class step', () => {
    class Inner {
      b = 2;
      toJSON() { return 'INNER'; }
    }
    class Outer {
      toJSON() { return new Inner(); }
      static fromJSON() { return new Outer(); }
    }
    const c = createCodec({ classes: { 'acme.Outer': Outer } });
    assert.equal(c.stringify(new Outer()), '{"$class":{"ctor":"acme.Outer","value":{"b":2}}}');
    assert.equal(c.stringifyPlain(new Outer()), '{"b":2}');
  });

  test('report and error paths do not include the $class tag', () => {
    class Box {
      toJSON() { return { f: () => 1 }; }
      static fromJSON() { return new Box(); }
    }
    const entries: OutOfModelEntry[] = [];
    createCodec({ classes: { 'acme.Box': Box }, onOutOfModel: (e) => entries.push(e) }).stringify({ m: new Box() });
    assert.deepEqual(entries.map((e) => e.path), [['m', 'value', 'f']]);
  });

  test('writing an UnknownTag $class checks the shape only', () => {
    const errorMode = createCodec({ unknownTags: 'error' });
    assert.equal(errorMode.stringify(new UnknownTag('$class', { ctor: 'acme.X', value: 1 })), '{"$class":{"ctor":"acme.X","value":1}}');
    let calls = 0;
    class Counted {
      toJSON() { return 1; }
      static fromJSON() { calls++; return new Counted(); }
    }
    createCodec({ classes: { 'acme.Counted': Counted } }).stringify(new UnknownTag('$class', { ctor: 'acme.Counted', value: 1 }));
    assert.equal(calls, 0);
    assert.throws(
      () => createCodec().stringify({ a: [new UnknownTag('$class', { ctor: 'acme.X' })] }),
      (e: unknown) => e instanceof EcsonError && e.code === 'TYPEDEF_VALIDATE' && JSON.stringify(e.path) === '["a",0,"$class"]',
    );
  });

  test('CLASS_OVER_ERROR: a registered Array subclass is written as $class, an unregistered one as an array', () => {
    class Vec extends Array<number> {
      static override get [Symbol.species](): ArrayConstructor { return Array; }
      toJSON() { return { items: [...this] }; }
      static fromJSON(v: { items: number[] }) { return Vec.from(v.items); }
    }
    const vec = Vec.from([1, 2]);
    const c = createCodec({ classes: { 'acme.Vec': Vec } });
    const text = '{"$class":{"ctor":"acme.Vec","value":{"items":[1,2]}}}';
    assert.equal(c.stringify(vec), text);
    assert.equal(c.stringify({ a: [vec] }), `{"a":[${text}]}`);
    const back = c.parse(text);
    assert.ok(back instanceof Vec);
    assert.deepEqual([...back], [1, 2]);
    // Section 5.3: the plain JSON form is the plain JSON form of `value`.
    assert.equal(JSON.stringify(c.toPlain(vec)), '{"items":[1,2]}');
    // Not registered: the array form, without calling toJSON.
    assert.equal(createCodec().stringify(vec), '[1,2]');
    // TOJSON_RESULT: a registered Array subclass returned by toJSON is written as an array.
    class Wrapper { toJSON() { return vec; } }
    assert.equal(c.stringify(new Wrapper()), '[1,2]');
  });

  test('TOJSON_RESULT: a toJSON that returns the instance itself goes on to the remaining steps, without CIRCULAR_FAIL', () => {
    class Vec extends Array<number> {
      static override get [Symbol.species](): ArrayConstructor { return Array; }
      toJSON() { return this; }
      static fromJSON(v: number[]) { return Vec.from(v); }
    }
    class Registry extends Map<string, number> {
      toJSON() { return this; }
      static fromJSON(v: Map<string, number>) { return new Registry(v); }
    }
    class Day extends Date {
      override toJSON() { return this as unknown as string; }
      static fromJSON(v: Date) { return new Day(v.getTime()); }
    }
    class Point {
      x = 1;
      y = 2n;
      toJSON() { return this; }
      static fromJSON(v: { x: number; y: bigint }) { return Object.assign(new Point(), v); }
    }
    const c = createCodec({ classes: { 'acme.Vec': Vec, 'acme.Registry': Registry, 'acme.Day': Day, 'acme.Point': Point } });
    const text = c.stringify({ v: Vec.from([1, 2]), r: new Registry([['a', 1]]), d: new Day(0), p: new Point() });
    assert.equal(
      text,
      '{"v":{"$class":{"ctor":"acme.Vec","value":[1,2]}},' +
        '"r":{"$class":{"ctor":"acme.Registry","value":{"$map":[["a",1]]}}},' +
        '"d":{"$class":{"ctor":"acme.Day","value":{"$date":"1970-01-01T00:00:00.000Z"}}},' +
        '"p":{"$class":{"ctor":"acme.Point","value":{"x":1,"y":{"$bigint":"2"}}}}}',
    );
    const back = c.parse(text) as { v: Vec; r: Registry; d: Day; p: Point };
    assert.ok(back.v instanceof Vec && back.r instanceof Registry && back.d instanceof Day && back.p instanceof Point);
    assert.deepEqual([...back.v], [1, 2]);
    assert.equal(back.r.get('a'), 1);
    assert.equal(back.p.y, 2n);
    // Section 5.3: the plain JSON form is the plain JSON form of the instance.
    assert.equal(JSON.stringify(c.toPlain(Vec.from([1]))), '[1]');
    // CIRCULAR_FAIL: the instance inside its own members is a cycle.
    const cyclic = Vec.from([1]);
    cyclic.push(cyclic as unknown as number);
    throwsCode(() => c.stringify(cyclic), 'CIRCULAR_FAIL');
    const point = new Point() as Point & { self?: unknown };
    point.self = { point };
    throwsCode(() => c.stringify(point), 'CIRCULAR_FAIL');
    const registry = new Registry();
    (registry as unknown as Map<string, unknown>).set('me', registry);
    throwsCode(() => c.stringify(registry), 'CIRCULAR_FAIL');
  });

  test('plain form of a type without plain does not call fromJSON nor read unknown tags', () => {
    class Money {
      amount: number;
      constructor(amount: number) { this.amount = amount; }
      toJSON() { return this.amount; }
      static fromJSON(v: unknown) {
        if (typeof v !== 'string') throw new Error('expects a string');
        return new Money(Number(v));
      }
    }
    const wrapper = defineType<{ inner: unknown }>({
      tag: '$acme.wrap',
      is: (v) => typeof v === 'object' && v !== null && 'inner' in v && Object.keys(v).length === 1 && Object.getPrototypeOf(v) === null,
      serialize: (v, ctx) => ({ inner: ctx.encode(v.inner, 'inner') }),
      deserialize: (form, ctx) => ({ inner: ctx.decode((form as { inner: never }).inner) }),
    });
    const c = createCodec({ types: [wrapper], classes: { 'acme.Money': Money }, unknownTags: 'error' });
    const w = (inner: unknown) => Object.assign(Object.create(null), { inner });
    assert.equal(c.stringifyPlain(w(new Money(5))), '{"inner":5}');
    assert.equal(c.stringifyPlain(w(new UnknownTag('$acme.x', 1))), '{"inner":1}');
    class Keyed {
      toJSON(key: string) { return `key=${key}`; }
    }
    assert.equal(c.stringify(w(new Keyed())), '{"$acme.wrap":{"inner":"key=inner"}}');
    assert.equal(c.stringifyPlain(w(new Keyed())), '{"inner":"key=inner"}');
    assert.equal(c.stringifyPlain(w(() => 1)), '{}');
  });
});
