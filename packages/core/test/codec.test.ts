import { assert, harness } from '../../../test-support/harness.ts';

const { describe, test } = harness(import.meta.url);
import {
  CORE_TAGS,
  EcsonError,
  MEDIA_TYPE,
  OMIT,
  OpaqueTemporal,
  UnknownTag,
  conformance,
  createCodec,
  decode,
  defineType,
  defineTypeSet,
  encode,
  isTypedValue,
  parse,
  parsePlain,
  stringify,
  stringifyPlain,
  toPlain,
  type JsonValue,
} from '@ecson/core';

const hasTemporal = typeof (globalThis as { Temporal?: unknown }).Temporal !== 'undefined';

function throwsCode(fn: () => unknown, code: string, rule?: string): void {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof EcsonError, `expected EcsonError, got ${String(error)}`);
    assert.equal(error.code, code);
    if (rule !== undefined) assert.equal(error.rule, rule);
    return true;
  });
}

describe('section 1: typed values', () => {
  test('OUTPUT_JSON: output always parses with JSON.parse', () => {
    const text = stringify({ a: NaN, b: [undefined], c: '\ud800', d: 1e300 });
    assert.doesNotThrow(() => JSON.parse(text));
  });

  test('TYPED_VALUE: single key with single "$" is a typed value', () => {
    assert.deepEqual(parse('{"$date":"2024-01-15T00:00:00.000Z"}'), new Date('2024-01-15T00:00:00.000Z'));
  });

  test('TYPED_PLAIN_OTHERWISE: more keys, zero keys or no "$" make a plain object', () => {
    assert.deepEqual(parse('{"$date":"2024-01-15T00:00:00.000Z","x":1}'), { $date: '2024-01-15T00:00:00.000Z', x: 1 });
    assert.deepEqual(parse('{}'), {});
    assert.deepEqual(parse('{"date":"2024-01-15"}'), { date: '2024-01-15' });
  });

  test('RECURSION: typed values inside typed values and escaping inside typed values', () => {
    const text = '{"$map":[["createdAt",{"$date":"2024-01-15T00:00:00.000Z"}],["tags",{"$set":["a","b"]}],["meta",{"$$source":"import"}]]}';
    const value = parse(text) as Map<string, unknown>;
    assert.ok(value instanceof Map);
    assert.deepEqual(value.get('createdAt'), new Date('2024-01-15T00:00:00.000Z'));
    assert.deepEqual(value.get('tags'), new Set(['a', 'b']));
    assert.deepEqual(value.get('meta'), { $source: 'import' });
    assert.equal(stringify(value), text);
  });

  test('KEY_ORDER_PRESERVE: host enumeration order', () => {
    assert.equal(stringify({ b: 1, a: 2, 2: 'x', 1: 'y' }), '{"1":"y","2":"x","b":1,"a":2}');
  });

  test('CANONICAL_JCS: canonical mode sorts keys after serialization', () => {
    assert.equal(stringify({ b: 1, a: { $z: 1, c: 2n } }, { canonical: true }), '{"a":{"$$z":1,"c":{"$bigint":"2"}},"b":1}');
  });

  test('space option indents', () => {
    assert.equal(stringify({ a: [1] }, { space: 2 }), '{\n  "a": [\n    1\n  ]\n}');
  });
});

describe('section 2: escape', () => {
  test('ESCAPE_SERIALIZE', () => {
    assert.equal(stringify({ $price: 10 }), '{"$$price":10}');
    assert.equal(stringify({ $$price: 10 }), '{"$$$price":10}');
    assert.equal(stringify({ $price: 10, name: 'x' }), '{"$$price":10,"name":"x"}');
  });

  test('ESCAPE_DESERIALIZE', () => {
    assert.deepEqual(parse('{"$$price":10}'), { $price: 10 });
    assert.deepEqual(parse('{"$$$price":10}'), { $$price: 10 });
    assert.deepEqual(parse('{"a":{"b":{"$$c":1}}}'), { a: { b: { $c: 1 } } });
  });

  test('ESCAPE_NOT_TYPED: single "$$" key is an escaped plain object', () => {
    assert.deepEqual(parse('{"$$date":"text"}'), { $date: 'text' });
  });

  test('unescaped "$" key in a multi-key object stays as is', () => {
    assert.deepEqual(parse('{"$a":1,"b":2}'), { $a: 1, b: 2 });
  });

  test('ESCAPE_COLLISION: keys colliding after unescape fail', () => {
    throwsCode(() => parse('{"$$a":1,"$a":2}'), 'ESCAPE_COLLISION');
    throwsCode(() => parse('{"x":[{"c":0,"$b":1,"$$b":2}]}'), 'ESCAPE_COLLISION');
  });

  test('round trip of "$" keys at any depth', () => {
    const value = { $a: { $$b: [{ $c: new Set([{ $d: 1 }]) }] } };
    assert.deepEqual(parse(stringify(value)), value);
  });
});

describe('section 3.1: $date', () => {
  test('TYPE_DATE_STRING', () => {
    assert.equal(stringify(new Date(0)), '{"$date":"1970-01-01T00:00:00.000Z"}');
    assert.equal(stringify(new Date('0000-01-01T00:00:00.000Z')), '{"$date":"0000-01-01T00:00:00.000Z"}');
    assert.equal(stringify(new Date('9999-12-31T23:59:59.999Z')), '{"$date":"9999-12-31T23:59:59.999Z"}');
  });

  test('TYPE_DATE_EPOCH_RANGE: years outside 0000-9999 use epoch', () => {
    assert.equal(stringify(new Date(8.64e15)), '{"$date":8640000000000000}');
    assert.equal(stringify(new Date(-8.64e15)), '{"$date":-8640000000000000}');
    assert.equal(stringify(new Date(Date.UTC(10000, 0, 1))), `{"$date":${Date.UTC(10000, 0, 1)}}`);
    const minusOne = new Date(0);
    minusOne.setUTCFullYear(-1);
    assert.equal(stringify(minusOne), `{"$date":${minusOne.getTime()}}`);
  });

  test('TYPE_DATE_READ: RFC 3339 with offsets and long fractions, and epoch', () => {
    assert.equal((parse('{"$date":"2024-01-15T00:00:00Z"}') as Date).getTime(), Date.UTC(2024, 0, 15));
    assert.equal((parse('{"$date":"2024-01-15T00:00:00.123456789-03:00"}') as Date).toISOString(), '2024-01-15T03:00:00.123Z');
    assert.equal((parse('{"$date":1705276800000}') as Date).getTime(), 1705276800000);
    assert.equal((parse('{"$date":8640000000000000}') as Date).getTime(), 8.64e15);
  });

  test('TYPE_DATE_READ: malformed forms fail', () => {
    for (const form of ['"2024-01-15"', '"2024-01-15 00:00:00Z"', '"2024-02-30T00:00:00Z"', '"+275760-09-13T00:00:00.000Z"', '1.5', '8640000000000001', 'true', '{}', '"x"']) {
      throwsCode(() => parse(`{"$date":${form}}`), 'TYPEDEF_VALIDATE');
    }
  });

  test('TYPE_DATE_INVALID', () => {
    assert.equal(stringify(new Date(NaN)), '{"$date":null}');
    assert.ok(Number.isNaN((parse('{"$date":null}') as Date).getTime()));
  });
});

describe('section 3.2: $bigint', () => {
  test('TYPE_BIGINT serialize and read', () => {
    assert.equal(stringify(9007199254740993n), '{"$bigint":"9007199254740993"}');
    assert.equal(stringify(-42n), '{"$bigint":"-42"}');
    assert.equal(stringify(0n), '{"$bigint":"0"}');
    assert.equal(parse('{"$bigint":"-42"}'), -42n);
  });

  test('TYPE_BIGINT malformed', () => {
    for (const form of ['"12.5"', '"+1"', '"01"', '"-0"', '""', '"1e3"', '42', '" 1"']) {
      throwsCode(() => parse(`{"$bigint":${form}}`), 'TYPEDEF_VALIDATE', 'TYPE_BIGINT');
    }
  });

  test('an integer the runtime cannot hold fails with EcsonError, not RangeError', () => {
    // Bun throws RangeError above about 315 thousand digits; Node and Deno read it. Only without the default limit.
    const digits = '9'.repeat(400_000);
    let host: bigint | undefined;
    try {
      host = BigInt(digits);
    } catch (error) {
      assert.ok(error instanceof RangeError);
    }
    const text = `{"$bigint":"${digits}"}`;
    const unlimited = createCodec({ maxBigIntDigits: Infinity });
    if (host === undefined) throwsCode(() => unlimited.parse(text), 'BIGINT_LIMIT');
    else assert.equal(unlimited.parse(text), host);
    // The default limit fails before the conversion, on every runtime.
    throwsCode(() => parse(text), 'BIGINT_LIMIT');
  });
});

describe('section 3.3: $number', () => {
  test('TYPE_NUMBER_SPECIAL', () => {
    assert.equal(stringify([NaN, Infinity, -Infinity, -0]), '[{"$number":"NaN"},{"$number":"Infinity"},{"$number":"-Infinity"},{"$number":"-0"}]');
    const [nan, inf, ninf, nzero] = parse(stringify([NaN, Infinity, -Infinity, -0])) as number[];
    assert.ok(Number.isNaN(nan));
    assert.equal(inf, Infinity);
    assert.equal(ninf, -Infinity);
    assert.ok(Object.is(nzero, -0));
  });

  test('TYPE_NUMBER_ZERO_READ: a JSON number zero is zero, even with a minus sign', () => {
    for (const text of ['-0', '-0.0', '-0e5', '-0E-3']) assert.ok(Object.is(parse(text), 0), text);
    const value = parse('{"a":-0,"b":[-0.0,{"$number":"-0"}]}') as { a: number; b: number[] };
    assert.ok(Object.is(value.a, 0));
    assert.ok(Object.is(value.b[0], 0));
    assert.ok(Object.is(value.b[1], -0)); // only $number gives negative zero
    assert.equal(stringify(parse('[-0,{"$number":"-0"}]')), '[0,{"$number":"-0"}]');
    assert.ok(Object.is(decode(-0), 0)); // trees too
    // Plain JSON form too, JSON5 included (spec 1836479).
    const plain = parsePlain('[-0,{"a":-0.0,"$number":"-0"}]') as [number, { a: number; $number: string }];
    assert.ok(Object.is(plain[0], 0));
    assert.ok(Object.is(plain[1].a, 0));
    assert.equal(plain[1].$number, '-0');
    assert.ok(Object.is(parsePlain('-0'), 0));
    assert.ok(Object.is((parsePlain('[-0, NaN]', { json5: true }) as number[])[0], 0));
    throwsCode(() => parse('{"$set":[0,-0]}'), 'TYPEDEF_VALIDATE');
  });

  test('TYPE_NUMBER_PLAIN: other numbers are plain', () => {
    assert.equal(stringify([0, 1.5, 1e300, -1e-7]), '[0,1.5,1e+300,-1e-7]');
    for (const form of ['"0"', '"1"', '0', '"nan"', 'null']) throwsCode(() => parse(`{"$number":${form}}`), 'TYPEDEF_VALIDATE');
  });
});

describe('section 3.4: $undefined', () => {
  test('TYPE_UNDEFINED in objects, arrays and holes', () => {
    // eslint-disable-next-line no-sparse-arrays
    assert.equal(stringify({ a: undefined, list: [1, undefined, ,] }), '{"a":{"$undefined":true},"list":[1,{"$undefined":true},{"$undefined":true}]}');
    const value = parse('{"a":{"$undefined":true}}') as Record<string, unknown>;
    assert.ok(Object.hasOwn(value, 'a'));
    assert.equal(value.a, undefined);
    assert.equal(stringify(undefined), '{"$undefined":true}');
    throwsCode(() => parse('{"$undefined":false}'), 'TYPEDEF_VALIDATE');
  });
});

describe('section 3.5: $regexp', () => {
  test('TYPE_REGEXP', () => {
    assert.equal(stringify(/^foo/i), '{"$regexp":{"source":"^foo","flags":"i"}}');
    const re = parse('{"$regexp":{"source":"^foo","flags":"dgimsy"}}') as RegExp;
    assert.equal(re.source, '^foo');
    assert.equal(re.flags, 'dgimsy');
    assert.equal((parse('{"$regexp":{"source":"\\\\p{L}","flags":"v"}}') as RegExp).flags, 'v');
  });

  test('TYPE_REGEXP malformed', () => {
    for (const form of ['"^foo"', '{"source":"a"}', '{"source":"a","flags":"","x":1}']) {
      throwsCode(() => parse(`{"$regexp":${form}}`), 'TYPEDEF_VALIDATE', 'TYPE_REGEXP');
    }
    // TYPE_REGEXP_VALID: flags and source that ECMAScript rejects.
    for (const form of ['{"source":"a","flags":"x"}', '{"source":"a","flags":"gg"}', '{"source":"(","flags":""}', '{"source":"a","flags":"uv"}']) {
      throwsCode(() => parse(`{"$regexp":${form}}`), 'TYPEDEF_VALIDATE', 'TYPE_REGEXP_VALID');
    }
  });
});

describe('section 3.6: $symbol', () => {
  test('TYPE_SYMBOL_UNIQUE', () => {
    assert.equal(stringify(Symbol('id')), '{"$symbol":"id"}');
    assert.equal(stringify(Symbol()), '{"$symbol":""}');
    const sym = parse('{"$symbol":"id"}') as symbol;
    assert.equal(typeof sym, 'symbol');
    assert.equal(sym.description, 'id');
    assert.equal(Symbol.keyFor(sym), undefined);
    assert.notEqual(parse('{"$symbol":"id"}'), sym);
  });

  test('TYPE_SYMBOL_REGISTERED', () => {
    assert.equal(stringify(Symbol.for('app.key')), '{"$symbol":{"for":"app.key"}}');
    assert.equal(parse('{"$symbol":{"for":"app.key"}}'), Symbol.for('app.key'));
  });

  test('TYPE_SYMBOL_WELL_KNOWN', () => {
    throwsCode(() => stringify(Symbol.iterator), 'TYPE_SYMBOL_WELL_KNOWN');
    throwsCode(() => stringify({ a: [Symbol.asyncIterator] }), 'TYPE_SYMBOL_WELL_KNOWN');
  });

  test('malformed', () => {
    for (const form of ['1', '{"for":1}', '{"key":"a"}', 'null']) throwsCode(() => parse(`{"$symbol":${form}}`), 'TYPEDEF_VALIDATE');
  });
});

describe('section 3.7 and 3.8: $set and $map', () => {
  test('TYPE_SET keeps order', () => {
    assert.equal(stringify(new Set(['b', 'a', new Date(0)])), '{"$set":["b","a",{"$date":"1970-01-01T00:00:00.000Z"}]}');
    assert.deepEqual([...(parse('{"$set":["b","a"]}') as Set<string>)], ['b', 'a']);
    throwsCode(() => parse('{"$set":{}}'), 'TYPEDEF_VALIDATE');
    throwsCode(() => parse('{"$set":[1,1]}'), 'TYPEDEF_VALIDATE');
  });

  test('TYPE_MAP keeps order and accepts any key', () => {
    const map = new Map<unknown, unknown>([['key', 42], [new Date(0), 'a date key'], [{ id: 1 }, 'an object key']]);
    const text = '{"$map":[["key",42],[{"$date":"1970-01-01T00:00:00.000Z"},"a date key"],[{"id":1},"an object key"]]}';
    assert.equal(stringify(map), text);
    const back = parse(text) as Map<unknown, unknown>;
    assert.deepEqual([...back.values()], ['42', 'a date key', 'an object key'].map((v, i) => (i === 0 ? 42 : v)));
    for (const form of ['{}', '[["a"]]', '[["a",1,2]]', '[1]', '[["a",1],["a",2]]']) throwsCode(() => parse(`{"$map":${form}}`), 'TYPEDEF_VALIDATE');
  });
});

describe('section 3.9: $bytes', () => {
  test('TYPE_BYTES and TYPE_BYTES_LITTLE_ENDIAN', () => {
    assert.equal(stringify(new Uint8Array([115, 117, 114, 101, 46])), '{"$bytes":{"type":"Uint8Array","data":"c3VyZS4="}}');
    assert.equal(stringify(new Float32Array([1])), '{"$bytes":{"type":"Float32Array","data":"AACAPw=="}}');
    assert.equal(stringify(new Uint16Array([1])), '{"$bytes":{"type":"Uint16Array","data":"AQA="}}');
    assert.equal(stringify(new Uint8Array([1, 2, 3]).buffer), '{"$bytes":{"type":"ArrayBuffer","data":"AQID"}}');
  });

  test('TYPE_BYTES_TYPES: every kind round trips', () => {
    const values: ArrayBufferView[] = [
      new Int8Array([-1, 2]),
      new Uint8Array([1, 2]),
      new Uint8ClampedArray([1, 255]),
      new Int16Array([-2, 300]),
      new Uint16Array([65535]),
      new Int32Array([-5]),
      new Uint32Array([4294967295]),
      new Float32Array([1.5]),
      new Float64Array([Math.PI]),
      new BigInt64Array([-1n]),
      new BigUint64Array([2n ** 64n - 1n]),
    ];
    if (typeof (globalThis as { Float16Array?: unknown }).Float16Array === 'function') {
      values.push(new (globalThis as unknown as { Float16Array: new (v: number[]) => ArrayBufferView }).Float16Array([0.5]));
    }
    for (const value of values) {
      const back = parse(stringify(value)) as ArrayBufferView;
      assert.equal(Object.prototype.toString.call(back), Object.prototype.toString.call(value));
      assert.deepEqual(back, value);
    }
  });

  test('views keep only their own bytes', () => {
    const view = new Uint8Array([9, 1, 2, 9]).subarray(1, 3);
    assert.equal(stringify(view), '{"$bytes":{"type":"Uint8Array","data":"AQI="}}');
  });

  test('Buffer when the runtime has it', () => {
    const B = (globalThis as { Buffer?: { from(v: number[]): Uint8Array } }).Buffer;
    if (B === undefined) return;
    const text = stringify(B.from([1, 2]));
    assert.equal(text, '{"$bytes":{"type":"Buffer","data":"AQI="}}');
    assert.equal(Object.getPrototypeOf(parse(text)), Object.getPrototypeOf(B.from([])));
  });

  test('malformed', () => {
    for (const form of ['"AQI="', '{"type":"Uint8Array"}', '{"type":"DataView","data":""}', '{"type":"Uint8Array","data":"AQI"}', '{"type":"Uint16Array","data":"AQID"}', '{"type":"Uint8Array","data":"A Q=="}']) {
      throwsCode(() => parse(`{"$bytes":${form}}`), 'TYPEDEF_VALIDATE');
    }
  });

  test('DataView is out of the model: an empty object, as JSON.stringify writes it', () => {
    assert.equal(stringify(new DataView(new ArrayBuffer(1))), '{}');
  });
});

describe('section 3.10: Temporal', () => {
  const samples: [string, string][] = [
    ['$instant', '2024-01-15T00:00:00Z'],
    ['$zoneddatetime', '2024-01-15T12:30:00-03:00[America/Sao_Paulo]'],
    ['$plaindatetime', '2024-01-15T12:30:00'],
    ['$plaindate', '2024-01-15'],
    ['$plaintime', '12:30:00'],
    ['$plainyearmonth', '2024-01'],
    ['$plainmonthday', '01-15'],
    ['$duration', 'P1Y2M3DT4H5M6S'],
  ];

  test('TYPE_TEMPORAL_OPAQUE: opaque mode keeps validated strings', () => {
    const codec = createCodec({ temporal: 'opaque' });
    for (const [tag, text] of samples) {
      const ecson = JSON.stringify({ [tag]: text });
      const value = codec.parse(ecson);
      assert.ok(value instanceof OpaqueTemporal);
      assert.equal(value.value, text);
      assert.equal(codec.stringify(value), ecson);
      assert.equal(codec.stringifyPlain(value), JSON.stringify(text));
    }
  });

  test('TYPE_TEMPORAL: native values when available', () => {
    for (const [tag, text] of samples) {
      const ecson = JSON.stringify({ [tag]: text });
      const value = parse(ecson);
      if (hasTemporal) assert.ok(!(value instanceof OpaqueTemporal));
      assert.equal(stringify(value), ecson);
    }
  });

  test('malformed Temporal strings fail in every mode', () => {
    for (const codec of [createCodec(), createCodec({ temporal: 'opaque' })]) {
      throwsCode(() => codec.parse('{"$plaindate":"2024-13-01"}'), 'TYPEDEF_VALIDATE');
      throwsCode(() => codec.parse('{"$instant":"2024-01-15T00:00:00"}'), 'TYPEDEF_VALIDATE');
      throwsCode(() => codec.parse('{"$duration":"P"}'), 'TYPEDEF_VALIDATE');
      throwsCode(() => codec.parse('{"$plaintime":1}'), 'TYPEDEF_VALIDATE');
    }
  });

  test('OpaqueTemporal validates its string', () => {
    assert.throws(() => new OpaqueTemporal('PlainDate', 'x'), TypeError);
    assert.throws(() => new OpaqueTemporal('PlainYearMonth', '2024-01-11[u-ca=hebrew]'), TypeError);
  });

  test('TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY: reading a calendar annotation fails', () => {
    for (const codec of [createCodec(), createCodec({ temporal: 'opaque' })]) {
      for (const text of ['{"$plainyearmonth":"2024-01-11[u-ca=hebrew]"}', '{"$plainmonthday":"1972-01-21[u-ca=hebrew]"}', '{"$plainmonthday":"1972-01-21[u-ca=iso8601]"}', '{"$plainyearmonth":"2026-11-01[!u-ca=hebrew]"}']) {
        throwsCode(() => codec.parse(text), 'TYPEDEF_VALIDATE', 'TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY');
      }
      // Other Temporal types keep any calendar.
      assert.equal(codec.stringify(codec.parse('{"$plaindate":"2024-01-15[u-ca=hebrew]"}')), '{"$plaindate":"2024-01-15[u-ca=hebrew]"}');
    }
  });

  test('TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY: serializing another calendar fails (native Temporal)', () => {
    const T = (globalThis as unknown as { Temporal?: Record<string, { from(s: string): unknown }> }).Temporal;
    if (T === undefined) return;
    throwsCode(() => stringify(T.PlainYearMonth!.from('2024-01-15[u-ca=hebrew]')), 'TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY');
    throwsCode(() => stringify({ d: T.PlainMonthDay!.from('2024-01-15[u-ca=hebrew]') }), 'TYPE_TEMPORAL_ISO_YEAR_MONTH_DAY');
    assert.equal(stringify(T.PlainYearMonth!.from('2024-01')), '{"$plainyearmonth":"2024-01"}');
  });
});

describe('section 5: processing', () => {
  test('TYPEDEF_VALIDATE errors carry path and rule', () => {
    try {
      parse('{"a":[1,{"$bigint":"x"}]}');
      assert.fail('should throw');
    } catch (error) {
      assert.ok(error instanceof EcsonError);
      assert.equal(error.code, 'TYPEDEF_VALIDATE');
      assert.equal(error.category, 'malformed');
      assert.equal(error.rule, 'TYPE_BIGINT');
      assert.deepEqual(error.path, ['a', 1, '$bigint']);
    }
  });

  test('errors carry the path as a JSON Pointer (RFC 6901)', () => {
    try {
      parse('{"a/b":{"c~d":[{"$bigint":"x"}]}}');
      assert.fail('should throw');
    } catch (error) {
      assert.ok(error instanceof EcsonError);
      assert.deepEqual(error.path, ['a/b', 'c~d', 0, '$bigint']);
      assert.equal(error.pointer, '/a~1b/c~0d/0/$bigint');
    }
    assert.equal(new EcsonError('JSON_SYNTAX', 'x').pointer, '');
    assert.equal(new EcsonError('TYPEDEF_VALIDATE', 'x', { path: [''] }).pointer, '/');
    assert.equal(new EcsonError('TYPEDEF_VALIDATE', 'x', { path: ['~1'] }).pointer, '/~01');
  });

  test('CIRCULAR_FAIL', () => {
    const a: Record<string, unknown> = {};
    a.self = a;
    throwsCode(() => stringify(a), 'CIRCULAR_FAIL');
    const list: unknown[] = [];
    list.push(new Set([list]));
    throwsCode(() => stringify(list), 'CIRCULAR_FAIL');
    const map = new Map();
    map.set(map, 1);
    throwsCode(() => stringify(map), 'CIRCULAR_FAIL');
  });

  test('shared references are not circular', () => {
    const shared = { x: 1 };
    assert.equal(stringify([shared, shared]), '[{"x":1},{"x":1}]');
  });

  test('DEPTH_LIMIT: fails instead of truncating, both ways', () => {
    const codec = createCodec({ maxDepth: 3 });
    assert.equal(codec.stringify([[[1]]]), '[[[1]]]');
    throwsCode(() => codec.stringify([[[[1]]]]), 'DEPTH_LIMIT');
    throwsCode(() => codec.stringify(new Set([new Set([1])])), 'DEPTH_LIMIT'); // {$set:[{$set:[1]}]} has depth 4
    assert.deepEqual(codec.parse('[[[1]]]'), [[[1]]]);
    throwsCode(() => codec.parse('[[[[1]]]]'), 'DEPTH_LIMIT');
    throwsCode(() => codec.parse('[[[[1]]]]', { json5: true }), 'DEPTH_LIMIT');
    throwsCode(() => codec.decode([[[[1]]]]), 'DEPTH_LIMIT');
  });

  test('default depth limit is 1000', () => {
    let deep: unknown = 1;
    for (let i = 0; i < 1000; i++) deep = [deep];
    assert.doesNotThrow(() => stringify(deep));
    throwsCode(() => stringify([deep]), 'DEPTH_LIMIT');
    throwsCode(() => parse('['.repeat(100000) + ']'.repeat(100000)), 'DEPTH_LIMIT');
  });

  test('BIGINT_LIMIT: digits without the sign, both ways, fails instead of truncating', () => {
    const codec = createCodec({ maxBigIntDigits: 3 });
    assert.equal(codec.parse('{"$bigint":"999"}'), 999n);
    assert.equal(codec.parse('{"$bigint":"-999"}'), -999n);
    throwsCode(() => codec.parse('{"$bigint":"1000"}'), 'BIGINT_LIMIT');
    throwsCode(() => codec.parse('{"$bigint":"-1000"}'), 'BIGINT_LIMIT');
    throwsCode(() => codec.decode({ a: [{ $bigint: '1000' }] }), 'BIGINT_LIMIT');
    assert.equal(codec.stringify(-999n), '{"$bigint":"-999"}');
    throwsCode(() => codec.stringify(1000n), 'BIGINT_LIMIT');
    throwsCode(() => codec.stringify(-1000n), 'BIGINT_LIMIT');
    throwsCode(() => codec.toPlain({ n: 1000n }), 'BIGINT_LIMIT');
    throwsCode(() => codec.stringify(new UnknownTag('$bigint', '1000')), 'BIGINT_LIMIT');
    // A malformed form is malformed before it is long.
    throwsCode(() => codec.parse('{"$bigint":"01000"}'), 'TYPEDEF_VALIDATE', 'TYPE_BIGINT');
    try {
      codec.parse('{"a":[{"$bigint":"1000"}]}');
      assert.fail('expected BIGINT_LIMIT');
    } catch (error) {
      assert.ok(error instanceof EcsonError);
      assert.equal(error.category, 'limit');
      assert.deepEqual(error.path, ['a', 0, '$bigint']);
    }
  });

  test('default BIGINT_LIMIT is 10000 digits; Infinity turns it off', () => {
    const at = 10n ** 10_000n - 1n; // 10000 nines
    assert.equal(parse(stringify(at)), at);
    assert.equal(parse(stringify(-at)), -at);
    throwsCode(() => stringify(at + 1n), 'BIGINT_LIMIT');
    throwsCode(() => parse(`{"$bigint":"1${'0'.repeat(10_000)}"}`), 'BIGINT_LIMIT');
    const unlimited = createCodec({ maxBigIntDigits: Infinity });
    assert.equal(unlimited.parse(unlimited.stringify(at + 1n)), at + 1n);
    for (const value of [0, -1, 1.5, NaN]) assert.throws(() => createCodec({ maxBigIntDigits: value }), RangeError);
  });

  test('BIGINT_LIMIT: a million digits fails before the conversion', () => {
    const started = performance.now();
    throwsCode(() => parse(`{"$bigint":"${'9'.repeat(1_000_000)}"}`), 'BIGINT_LIMIT');
    // BigInt of a million digits takes seconds on Bun; the check is linear in the text.
    assert.ok(performance.now() - started < 1000);
  });

  test('SYMBOL_REGISTRY_LIMIT: length of each registry key, when deserializing', () => {
    const codec = createCodec({ maxSymbolKeyLength: 3 });
    assert.equal(codec.parse('{"$symbol":{"for":"abc"}}'), Symbol.for('abc'));
    throwsCode(() => codec.parse('{"$symbol":{"for":"abcd"}}'), 'SYMBOL_REGISTRY_LIMIT');
    // UTF-16 code units: one astral character is two.
    assert.equal(codec.parse('{"$symbol":{"for":"a\ud83d\ude00"}}'), Symbol.for('a\u{1F600}'));
    throwsCode(() => codec.parse('{"$symbol":{"for":"ab\ud83d\ude00"}}'), 'SYMBOL_REGISTRY_LIMIT');
    // Unique symbols are not registered and never count.
    assert.equal(typeof codec.parse('{"$symbol":"a long description"}'), 'symbol');
    // Serializing never adds a key: no limit.
    assert.equal(codec.stringify(Symbol.for('abcd')), '{"$symbol":{"for":"abcd"}}');
    try {
      codec.parse('{"k":{"$set":[{"$symbol":{"for":"abcd"}}]}}');
      assert.fail('expected SYMBOL_REGISTRY_LIMIT');
    } catch (error) {
      assert.ok(error instanceof EcsonError);
      assert.equal(error.category, 'limit');
      assert.deepEqual(error.path, ['k', '$set', 0, '$symbol']);
    }
  });

  test('SYMBOL_REGISTRY_LIMIT: distinct registry keys in one deserialization', () => {
    const codec = createCodec({ maxRegisteredSymbols: 1 });
    const same = codec.parse('[{"$symbol":{"for":"a"}},{"$symbol":{"for":"a"}}]') as symbol[];
    assert.deepEqual(same, [Symbol.for('a'), Symbol.for('a')]);
    throwsCode(() => codec.parse('[{"$symbol":{"for":"a"}},{"$symbol":{"for":"b"}}]'), 'SYMBOL_REGISTRY_LIMIT');
    throwsCode(() => codec.decode({ $map: [[{ $symbol: { for: 'a' } }, { $symbol: { for: 'b' } }]] }), 'SYMBOL_REGISTRY_LIMIT');
    // The count is per deserialization.
    assert.equal(codec.parse('{"$symbol":{"for":"a"}}'), Symbol.for('a'));
    assert.equal(codec.parse('{"$symbol":{"for":"b"}}'), Symbol.for('b'));
    assert.equal((codec.parse('[{"$symbol":"x"},{"$symbol":"y"},{"$symbol":{"for":"b"}}]') as symbol[]).length, 3);
  });

  test('SYMBOL_REGISTRY_LIMIT: zero refuses every registered symbol', () => {
    const codec = createCodec({ maxRegisteredSymbols: 0 });
    throwsCode(() => codec.parse('{"$symbol":{"for":"app.key"}}'), 'SYMBOL_REGISTRY_LIMIT');
    const unique = codec.parse('{"$symbol":"app.key"}') as symbol;
    assert.equal(Symbol.keyFor(unique), undefined);
    assert.equal(codec.stringify(Symbol.for('app.key')), '{"$symbol":{"for":"app.key"}}');
  });

  test('default SYMBOL_REGISTRY_LIMIT: keys of 256 code units, 100 distinct keys; Infinity turns it off', () => {
    assert.equal(parse(`{"$symbol":{"for":"${'k'.repeat(256)}"}}`), Symbol.for('k'.repeat(256)));
    throwsCode(() => parse(`{"$symbol":{"for":"${'k'.repeat(257)}"}}`), 'SYMBOL_REGISTRY_LIMIT');
    const keys = (n: number) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ $symbol: { for: `ecson.test.${i}` } })));
    assert.equal((parse(keys(100)) as symbol[]).length, 100);
    throwsCode(() => parse(keys(101)), 'SYMBOL_REGISTRY_LIMIT');
    const unlimited = createCodec({ maxSymbolKeyLength: Infinity, maxRegisteredSymbols: Infinity });
    assert.equal((unlimited.parse(keys(101)) as symbol[]).length, 101);
    assert.equal(unlimited.parse(`{"$symbol":{"for":"${'k'.repeat(257)}"}}`), Symbol.for('k'.repeat(257)));
    for (const value of [-1, 1.5, NaN]) {
      assert.throws(() => createCodec({ maxSymbolKeyLength: value }), RangeError);
      assert.throws(() => createCodec({ maxRegisteredSymbols: value }), RangeError);
    }
    assert.doesNotThrow(() => createCodec({ maxSymbolKeyLength: 0, maxRegisteredSymbols: 0 }));
  });

  test('TAG_ALLOWLIST: other tags are unknown when reading, fail when writing', () => {
    const codec = createCodec({ allowTags: ['$date'] });
    assert.ok(codec.parse('{"$date":0}') instanceof Date);
    const unknown = codec.parse('{"$bigint":"x"}');
    assert.ok(unknown instanceof UnknownTag);
    assert.equal(codec.stringify(unknown), '{"$bigint":"x"}');
    throwsCode(() => codec.stringify(1n), 'TAG_ALLOWLIST');
  });
});

describe('section 5.3: plain JSON form', () => {
  test('PLAIN_FORM_DEFAULT table', () => {
    const d = new Date('2026-11-06T12:00:00.000Z');
    assert.equal(stringifyPlain(d), '"2026-11-06T12:00:00.000Z"');
    assert.equal(stringifyPlain(new Date(8.64e15)), '"+275760-09-13T00:00:00.000Z"');
    assert.equal(stringifyPlain(new Date(NaN)), 'null');
    assert.equal(stringifyPlain(new Set([1, 2])), '[1,2]');
    assert.equal(stringifyPlain(new Map([[d, 'a']])), '[["2026-11-06T12:00:00.000Z","a"]]');
    assert.equal(stringifyPlain(42n), '42');
    assert.equal(stringifyPlain(123456789012345678901234567890n), '123456789012345678901234567890');
    assert.equal(stringifyPlain([NaN, Infinity, -Infinity, -0]), '[null,null,null,0]');
    assert.equal(stringifyPlain({ a: undefined, b: [undefined], c: new Set([undefined]) }), '{"b":[null],"c":[null]}');
    assert.equal(stringifyPlain(undefined), 'null');
    assert.equal(stringifyPlain(/a\/b/g), '"/a\\\\/b/g"');
    assert.equal(stringifyPlain([Symbol('d'), Symbol.for('k'), Symbol()]), '["d","k",""]');
    assert.equal(stringifyPlain(new Uint8Array([115, 117, 114, 101, 46])), '"c3VyZS4="');
    assert.deepEqual(toPlain({ n: 2n }), { n: 2n });
  });

  test('PLAIN_FORM_CUSTOM: unknown tags use the raw value', () => {
    const value = parse('{"$acme.money":{"amount":"9.90","currency":"BRL","$$x":{"$date":0}}}');
    assert.equal(stringifyPlain(value), '{"amount":"9.90","currency":"BRL","$$x":{"$date":0}}');
  });

  test('PLAIN_FORM_NO_ESCAPE', () => {
    assert.equal(stringifyPlain({ $ref: 1, a: { $$b: 2 } }), '{"$ref":1,"a":{"$$b":2}}');
  });

  test('PLAIN_FORM_READ: no typed values, "$" keys are plain', () => {
    assert.deepEqual(parsePlain('{"$date":"2024-01-15T00:00:00.000Z","b":{"$$c":1}}'), { $date: '2024-01-15T00:00:00.000Z', b: { $$c: 1 } });
    assert.deepEqual(parsePlain('{$a: 1,}', { json5: true }), { $a: 1 });
  });

  test('plain form fails like serialization', () => {
    const a: unknown[] = [];
    a.push(a);
    throwsCode(() => toPlain(a), 'CIRCULAR_FAIL');
  });

  test('space option', () => {
    assert.equal(stringifyPlain({ a: [1n] }, { space: 2 }), '{\n  "a": [\n    1\n  ]\n}');
    assert.equal(stringifyPlain({ a: [1n] }, { space: 2 }), JSON.stringify({ a: [1] }, null, 2));
  });
});

describe('section 5.1 and 6: application types and tag ownership', () => {
  class Money {
    readonly amount: string;
    readonly currency: string;
    constructor(amount: string, currency: string) {
      this.amount = amount;
      this.currency = currency;
    }
  }
  const moneyType = defineType<Money>({
    tag: '$acme.money',
    is: (value) => value instanceof Money,
    serialize: (value) => ({ amount: value.amount, currency: value.currency }),
    deserialize(form, ctx) {
      if (form === null || typeof form !== 'object' || Array.isArray(form) || typeof form.amount !== 'string' || typeof form.currency !== 'string') {
        return ctx.malformed('$acme.money needs amount and currency strings');
      }
      return new Money(form.amount, form.currency);
    },
  });

  test('round trip, validation and default plain form', () => {
    const codec = createCodec({ types: [moneyType] });
    const text = codec.stringify({ price: new Money('9.90', 'BRL') });
    assert.equal(text, '{"price":{"$acme.money":{"amount":"9.90","currency":"BRL"}}}');
    assert.deepEqual(codec.parse(text), { price: new Money('9.90', 'BRL') });
    throwsCode(() => codec.parse('{"$acme.money":1}'), 'TYPEDEF_VALIDATE');
    assert.equal(codec.stringifyPlain(new Money('1', 'USD')), '{"amount":"1","currency":"USD"}');
    // Application types do not change the declared level.
    assert.equal(codec.conformance.level, 'Core + References + Error');
  });

  test('nested values inside application types use ctx.encode/decode', () => {
    class Event {
      readonly at: Date;
      readonly meta: Record<string, unknown>;
      constructor(at: Date, meta: Record<string, unknown>) {
        this.at = at;
        this.meta = meta;
      }
    }
    const eventType = defineType<Event>({
      tag: '$acme.event',
      is: (value) => value instanceof Event,
      serialize: (value, ctx) => [ctx.encode(value.at), ctx.encode(value.meta)],
      deserialize: (form, ctx) => {
        if (!Array.isArray(form) || form.length !== 2) return ctx.malformed('bad event');
        return new Event(ctx.decode(form[0] as JsonValue) as Date, ctx.decode(form[1] as JsonValue) as Record<string, unknown>);
      },
      plain: (value, ctx) => ({ at: ctx.plain(value.at), meta: ctx.plain(value.meta) }),
    });
    const codec = createCodec({ types: [defineTypeSet('acme', [eventType])] });
    const text = codec.stringify(new Event(new Date(0), { $k: 1n }));
    assert.equal(text, '{"$acme.event":[{"$date":"1970-01-01T00:00:00.000Z"},{"$$k":{"$bigint":"1"}}]}');
    assert.deepEqual(codec.parse(text), new Event(new Date(0), { $k: 1n }));
    assert.equal(codec.stringifyPlain(new Event(new Date(0), { $k: 1n })), '{"at":"1970-01-01T00:00:00.000Z","meta":{"$k":1}}');
  });

  test('custom plain form may omit members', () => {
    const secret = defineType<{ hidden: true }>({
      tag: '$acme.secret',
      is: (v) => typeof v === 'object' && v !== null && (v as { hidden?: unknown }).hidden === true && Object.keys(v).length === 1,
      serialize: () => 1,
      deserialize: () => ({ hidden: true }),
      plain: () => OMIT,
    });
    const codec = createCodec({ types: [secret] });
    assert.equal(codec.stringifyPlain({ a: { hidden: true }, b: [{ hidden: true }] }), '{"b":[null]}');
  });

  test('TAG_RESERVED: core and official tags cannot be redefined', () => {
    for (const tag of [...CORE_TAGS, '$oid', '$rel', '$numberDecimal']) {
      throwsCode(() => createCodec({ types: [{ ...moneyType, tag }] }), 'TAG_RESERVED');
    }
  });

  test('TAG_UNNAMESPACED_RESERVED', () => {
    throwsCode(() => createCodec({ types: [{ ...moneyType, tag: '$money' }] }), 'TAG_UNNAMESPACED_RESERVED');
  });

  test('TAG_DOLLAR_ONLY: the tag $ cannot be defined and is read as an unknown tag', () => {
    throwsCode(() => createCodec({ types: [{ ...moneyType, tag: '$' }] }), 'TAG_UNNAMESPACED_RESERVED');
    const value = parse('{"$":{"$$a":1}}');
    assert.ok(value instanceof UnknownTag);
    assert.equal(value.tag, '$');
    assert.equal(stringify(value), '{"$":{"$$a":1}}');
  });

  test('TAG_GRAMMAR: non-empty segments separated by "."', () => {
    for (const tag of ['$acme.', '$.money', '$a..b', '$.', '$acme.sub.']) {
      throwsCode(() => createCodec({ types: [{ ...moneyType, tag }] }), 'TAG_GRAMMAR');
    }
    for (const tag of ['$a.b', '$com.acme.money', '$acme.$money']) createCodec({ types: [{ ...moneyType, tag }] });
    // TAG_MALFORMED_READ: a malformed tag is read as an unknown tag.
    assert.ok(parse('{"$acme.":1}') instanceof UnknownTag);
  });

  test('TAG_GRAMMAR: no white space (White_Space), control or format characters (Cc, Cf) nor lone surrogates in a segment', () => {
    const malformed = ['$acme. money', '$acme .money', '$ acme.money', '$acme.mo\tney', '$acme.mo\nney', '$acme\u00a0corp.money', '$acme.money\u2003', '$acme.mo\u0085ney', '$acme.mo\u2029ney', '$acme.mo\u3000ney', '$acme.mo\u0000ney', '$acme.mo\u007fney', '$acme.mo\u009fney',
      '$acme.mo\u200bney', '$acme.mo\ufeffney', '$acme.mo\u202eney', '$acme\u200d.money', '$acme.mo\u00adney', '$acme.mo\ud800ney', '$acme.money\udc00', '$\udbff\udc00acme\ud83d.money'];
    for (const tag of malformed) throwsCode(() => createCodec({ types: [{ ...moneyType, tag }] }), 'TAG_GRAMMAR');
    // Any other character, including non-ASCII letters, symbols and characters outside the BMP (surrogate pairs).
    for (const tag of ['$ação.dinheiro', '$acme.Money_2', '$acme-corp.€', '$日本.円', '$acme.\u{1f4b0}', '$acme.mo\u0301ney']) {
      createCodec({ types: [{ ...moneyType, tag }] });
    }
    // TAG_MALFORMED_READ: read as an unknown tag, kept unchanged.
    const value = createCodec({ types: [moneyType] }).parse('{"$acme. money":{"$$a":1}}');
    assert.ok(value instanceof UnknownTag);
    assert.equal(value.tag, '$acme. money');
    assert.equal(stringify(value), '{"$acme. money":{"$$a":1}}');
    for (const tag of ['$acme.mo\u200bney', '$acme.mo\ud800ney']) {
      const read = createCodec({ types: [moneyType] }).parse(JSON.stringify({ [tag]: 1 }));
      assert.ok(read instanceof UnknownTag);
      assert.equal(read.tag, tag);
      assert.equal(stringify(read), JSON.stringify({ [tag]: 1 }));
    }
  });

  test('invalid and duplicate tags', () => {
    throwsCode(() => createCodec({ types: [{ ...moneyType, tag: '$$acme.x' }] }), 'TAG_INVALID');
    throwsCode(() => createCodec({ types: [{ ...moneyType, tag: 'acme.x' }] }), 'TAG_INVALID');
    throwsCode(() => createCodec({ types: [moneyType, { ...moneyType }] }), 'TAG_DUPLICATE');
  });
});

describe('section 7: unknown tags', () => {
  test('UNKNOWN_IGNORE_DEFAULT and UNKNOWN_PRESERVE: raw and opaque', () => {
    const text = '{"id":{"$oid":"507f1f77bcf86cd799439011"},"x":{"$acme.t":{"$$a":{"$date":"bad"},"b":[1]}}}';
    const value = parse(text) as Record<string, UnknownTag>;
    assert.ok(value.id instanceof UnknownTag);
    assert.equal(value.id.tag, '$oid');
    assert.deepEqual(value.x?.value, { $$a: { $date: 'bad' }, b: [1] });
    assert.equal(stringify(value), text);
  });

  test('MongoDB numeric wrappers are unknown', () => {
    assert.ok(parse('{"$numberLong":"1"}') instanceof UnknownTag);
  });

  test('UNKNOWN_ERROR_MODE', () => {
    throwsCode(() => createCodec({ unknownTags: 'error' }).parse('{"a":{"$oid":"1"}}'), 'UNKNOWN_ERROR_MODE');
  });

  test('UnknownTag is a copy of the input tree', () => {
    const tree = { $x: { a: 1 } } as unknown as JsonValue;
    const value = decode(tree) as UnknownTag;
    (tree as { $x: { a: number } }).$x.a = 2;
    assert.deepEqual(value.value, { a: 1 });
  });

  test('UnknownTag rejects invalid tags', () => {
    assert.throws(() => new UnknownTag('$$x', 1), TypeError);
    assert.throws(() => new UnknownTag('x', 1), TypeError);
  });
});

describe('section 8: conformance, JSON5, media type', () => {
  test('CONFORMANCE_DECLARE', () => {
    // The default codec has the References and Error type sets.
    assert.equal(conformance.level, 'Core + References + Error');
    assert.deepEqual(conformance.typeSets, ['References', 'Error']);
    assert.equal(createCodec({ typeSets: { references: false, error: false } }).conformance.level, 'Core');
    assert.equal(conformance.spec, '0.3.0');
    assert.equal(conformance.temporal, hasTemporal ? 'native' : 'opaque');
    // Section 5: the mechanisms that stand for toJSON, fromJSON and JSON.stringify.
    assert.ok(conformance.notes.some((note) => note.includes('toJSON, the static fromJSON and JSON.stringify')));
  });

  test('JSON5_INPUT: same detection and escaping', () => {
    const value = parse(`{
      createdAt: { $date: "2024-01-15T00:00:00.000Z" }, // comment
      tags: { $set: ["a", "b",] },
      $$k: 1, n: NaN, h: 0x10, neg: -0,
    }`, { json5: true }) as Record<string, unknown>;
    assert.deepEqual(value.createdAt, new Date('2024-01-15T00:00:00.000Z'));
    assert.deepEqual(value.tags, new Set(['a', 'b']));
    assert.equal(value.$k, 1);
    assert.ok(Number.isNaN(value.n));
    assert.equal(value.h, 16);
    assert.ok(Object.is(value.neg, 0)); // TYPE_NUMBER_ZERO_READ
    throwsCode(() => parse('{a:1}'), 'JSON_SYNTAX');
    throwsCode(() => parse('{a:', { json5: true }), 'JSON_SYNTAX');
  });

  test('MEDIA_TYPE', () => {
    assert.equal(MEDIA_TYPE, 'application/vnd.ecson+json');
  });
});

describe('values out of the model and safety', () => {
  test('toJSON of a plain object is not called: plain objects are in the model', () => {
    assert.equal(stringify({ a: 1, toJSON: undefined }), '{"a":1,"toJSON":{"$undefined":true}}');
    assert.equal(stringify({ a: 1, toJSON: () => 2 }), '{"a":1}');
    assert.equal(stringify(Object.assign(Object.create(null), { a: 1 })), '{"a":1}');
  });

  test('__proto__ keys never pollute prototypes', () => {
    const value = parse('{"__proto__":{"polluted":true},"a":{"$map":[["__proto__",1]]}}') as Record<string, unknown>;
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
    assert.equal(Object.getPrototypeOf(value), Object.prototype);
    assert.ok(Object.hasOwn(value, '__proto__'));
    assert.equal(stringify(value), '{"__proto__":{"polluted":true},"a":{"$map":[["__proto__",1]]}}');
    const json5 = parse('{__proto__: {polluted: true}}', { json5: true }) as Record<string, unknown>;
    assert.ok(Object.hasOwn(json5, '__proto__'));
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
  });

  test('duplicate keys: the last one wins', () => {
    assert.deepEqual(parse('{"a":1,"a":2}'), { a: 2 });
    assert.deepEqual(parse('{a:1,a:2}', { json5: true }), { a: 2 });
  });

  test('isTypedValue', () => {
    assert.equal(isTypedValue({ $date: 0 }), true);
    assert.equal(isTypedValue({ $$date: 0 }), false);
    assert.equal(isTypedValue({ $date: 0, a: 1 }), false);
    assert.equal(isTypedValue([]), false);
    assert.equal(isTypedValue(null), false);
  });

  test('encode/decode trees for embedding in larger JSON', () => {
    const tree = encode({ when: new Date(0) });
    assert.deepEqual(tree, { when: { $date: '1970-01-01T00:00:00.000Z' } });
    const doc = JSON.parse('{"filter":{"@gt":{"$date":"1970-01-01T00:00:00.000Z"}}}');
    assert.deepEqual(decode(doc.filter['@gt']), new Date(0));
  });
});

describe('review fixes', () => {
  test('UNKNOWN_PRESERVE: non-finite numbers inside unknown tags fail instead of changing', () => {
    throwsCode(() => parse('{x:{"$acme.x":[Infinity,NaN]}}', { json5: true }), 'UNKNOWN_PRESERVE');
    assert.equal(stringify(parse('{"$acme.x":[-0,1]}')), '{"$acme.x":[0,1]}');
  });

  test('UnknownTag only holds JSON values', () => {
    assert.throws(() => new UnknownTag('$acme.x', { d: new Date(0) } as unknown as JsonValue), TypeError);
    assert.throws(() => new UnknownTag('$acme.x', [undefined] as unknown as JsonValue), TypeError);
    assert.throws(() => new UnknownTag('$acme.x', Infinity), TypeError);
  });

  test('a hand-built UnknownTag with a known tag is validated before emitting', () => {
    throwsCode(() => stringify(new UnknownTag('$bigint', 'x')), 'TYPEDEF_VALIDATE');
    assert.equal(stringify(new UnknownTag('$bigint', '12')), '{"$bigint":"12"}');
    assert.equal(createCodec({ allowTags: [] }).stringify(new UnknownTag('$bigint', 'x')), '{"$bigint":"x"}');
  });

  test('decode rejects trees that are not JSON', () => {
    throwsCode(() => decode({ a: new Date(0) } as unknown as JsonValue), 'VALUE_OUT_OF_MODEL');
    throwsCode(() => decode([new Map()] as unknown as JsonValue), 'VALUE_OUT_OF_MODEL');
    throwsCode(() => decode({ $acme: { d: new Date(0) } } as unknown as JsonValue), 'VALUE_OUT_OF_MODEL');
  });

  test('errors inside an unknown tag carry the full path of the value', () => {
    const pathOf = (fn: () => unknown): unknown => {
      try {
        fn();
      } catch (error) {
        assert.ok(error instanceof EcsonError);
        return error.path;
      }
      assert.fail('expected an EcsonError');
    };
    assert.deepEqual(pathOf(() => parse('{x:[1,{"$acme.x":{a:[0,{b:Infinity}]}}]}', { json5: true })), ['x', 1, '$acme.x', 'a', 1, 'b']);
    assert.deepEqual(pathOf(() => decode({ k: { $acme: [{}, { d: new Date(0) }] } } as unknown as JsonValue)), ['k', '$acme', 1, 'd']);
    // Siblings after a nested member keep their own path.
    const tag = parse('{"$acme.x":{"a":{"b":[1,2]},"c":[3]}}') as UnknownTag;
    assert.deepEqual(tag.value, { a: { b: [1, 2] }, c: [3] });
  });

  test('maxDepth must be a finite integer', () => {
    assert.throws(() => createCodec({ maxDepth: Infinity }), RangeError);
    assert.throws(() => createCodec({ maxDepth: 0 }), RangeError);
    assert.throws(() => createCodec({ maxDepth: 1.5 }), RangeError);
  });

  test('Date subclasses cannot change the serialized form', () => {
    class OddDate extends Date {
      override toISOString(): string {
        return 'nope';
      }
    }
    assert.equal(stringify(new OddDate(0)), '{"$date":"1970-01-01T00:00:00.000Z"}');
    assert.equal(stringifyPlain(new OddDate(0)), '"1970-01-01T00:00:00.000Z"');
  });
});
