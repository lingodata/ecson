import { assert, harness } from '../../../test-support/harness.ts';

const { describe, test } = harness(import.meta.url);
import { EcsonError, UnknownTag, createCodec, defineType } from '@ecson/core';
import { Binary, Decimal128, MaxKey, MinKey, ObjectId, Timestamp, bson } from '../src/index.ts';
import { invalidDecimals, validDecimals } from './decimal128-corpus.ts';

const codec = createCodec({ types: [bson] });
const plainCodec = createCodec({ typeSets: { references: false, error: false } });

function throwsCode(fn: () => unknown, code: string, rule?: string): void {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof EcsonError, `expected EcsonError, got ${String(error)}`);
    assert.equal(error.code, code);
    if (rule !== undefined) assert.equal(error.rule, rule);
    return true;
  });
}

const malformed = (text: string, rule = 'BSON_FORMS'): void =>
  throwsCode(() => codec.parse(text), 'TYPEDEF_VALIDATE', rule);

const roundtrip = (text: string): void => assert.equal(codec.stringify(codec.parse(text)), text);

const bytesOf = (...values: number[]): Uint8Array => new Uint8Array(values);

describe('conformance and registration', () => {
  test('CONFORMANCE_DECLARE: Core + BSON', () => {
    assert.equal(codec.conformance.level, 'Core + BSON + References + Error');
    assert.deepEqual(codec.conformance.typeSets, ['BSON', 'References', 'Error']);
    assert.equal(createCodec({ types: [bson], typeSets: { references: false, error: false } }).conformance.level, 'Core + BSON');
    assert.equal(plainCodec.conformance.level, 'Core');
  });

  test('the set is named bson', () => {
    assert.equal(bson.name, 'bson');
    assert.deepEqual(bson.types.map((t) => t.tag).sort(), ['$binary', '$maxKey', '$minKey', '$numberDecimal', '$oid', '$timestamp']);
  });

  test('UNKNOWN_PRESERVE: without the set, $oid is an unknown tag', () => {
    const value = plainCodec.parse('{"$oid":"507f1f77bcf86cd799439011"}');
    assert.ok(value instanceof UnknownTag);
    assert.equal(value.tag, '$oid');
    assert.equal(plainCodec.stringify(value), '{"$oid":"507f1f77bcf86cd799439011"}');
    assert.ok(plainCodec.parse('{"$numberDecimal":"1"}') instanceof UnknownTag);
  });

  test('without the set, canonical $date form is not read', () => {
    throwsCode(() => plainCodec.parse('{"$date":{"$numberLong":"0"}}'), 'TYPEDEF_VALIDATE');
  });

  test('TAG_RESERVED: applications cannot define BSON tags', () => {
    const base = defineType<number>({ tag: '$x', is: () => false, serialize: () => 1, deserialize: () => 1 });
    for (const tag of ['$oid', '$binary', '$numberDecimal', '$timestamp', '$minKey', '$maxKey']) {
      throwsCode(() => createCodec({ types: [{ ...base, tag }] }), 'TAG_RESERVED');
      throwsCode(() => createCodec({ types: [bson, { ...base, tag }] }), 'TAG_RESERVED');
    }
  });

  test('the set can be loaded twice', () => {
    const twice = createCodec({ types: [bson, bson] });
    assert.equal(twice.stringify(new MinKey()), '{"$minKey":1}');
  });
});

describe('ObjectId (BSON_FORMS, BSON_HEX_CASE)', () => {
  test('forms', () => {
    const oid = new ObjectId('507f1f77bcf86cd799439011');
    assert.equal(codec.stringify(oid), '{"$oid":"507f1f77bcf86cd799439011"}');
    assert.deepEqual(oid.bytes, bytesOf(0x50, 0x7f, 0x1f, 0x77, 0xbc, 0xf8, 0x6c, 0xd7, 0x99, 0x43, 0x90, 0x11));
    const back = codec.parse('{"$oid":"507f1f77bcf86cd799439011"}');
    assert.ok(back instanceof ObjectId);
    assert.ok(back.equals(oid));
  });

  test('BSON_HEX_CASE: writers emit lowercase, readers accept any case', () => {
    const upper = codec.parse('{"$oid":"507F1F77BCF86CD799439011"}') as ObjectId;
    assert.equal(codec.stringify(upper), '{"$oid":"507f1f77bcf86cd799439011"}');
    assert.equal(codec.stringify(codec.parse('{"$oid":"507f1F77bcF86cd799439011"}')), '{"$oid":"507f1f77bcf86cd799439011"}');
    assert.equal(new ObjectId('ABCDEFABCDEFABCDEFABCDEF').toHexString(), 'abcdefabcdefabcdefabcdef');
  });

  test('corpus: all zeroes, all ones, random', () => {
    roundtrip('{"a":{"$oid":"000000000000000000000000"}}');
    roundtrip('{"a":{"$oid":"ffffffffffffffffffffffff"}}');
    roundtrip('{"a":{"$oid":"56e1fc72e0c917e9c4714161"}}');
  });

  test('malformed forms', () => {
    for (const form of ['"507f1f77bcf86cd79943901"', '"507f1f77bcf86cd7994390111"', '"507f1f77bcf86cd79943901g"', '""', '1', 'null', 'true', '[]', '{}', '"507f1f77bcf86cd79943901 "']) {
      malformed(`{"$oid":${form}}`);
    }
  });

  test('constructor, equals, isValid, toString', () => {
    const fromBytes = new ObjectId(bytesOf(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12));
    assert.equal(fromBytes.toHexString(), '0102030405060708090a0b0c');
    assert.equal(String(fromBytes), '0102030405060708090a0b0c');
    assert.ok(fromBytes.equals(new ObjectId('0102030405060708090A0B0C')));
    assert.ok(!fromBytes.equals(new ObjectId('0102030405060708090a0b0d')));
    assert.ok(!fromBytes.equals('0102030405060708090a0b0c'));
    assert.ok(ObjectId.isValid('0102030405060708090a0b0c'));
    assert.ok(ObjectId.isValid(fromBytes));
    assert.ok(ObjectId.isValid(bytesOf(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12)));
    assert.ok(!ObjectId.isValid('xyz'));
    assert.ok(!ObjectId.isValid(12));
    assert.throws(() => new ObjectId('xyz'), TypeError);
    assert.throws(() => new ObjectId(bytesOf(1, 2)), TypeError);
    assert.throws(() => new ObjectId(5 as unknown as string), TypeError);
  });

  test('the constructor copies the bytes', () => {
    const source = bytesOf(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12);
    const oid = new ObjectId(source);
    source[0] = 99;
    assert.equal(oid.bytes[0], 1);
  });

  test('plain form is the hex string', () => {
    assert.equal(codec.stringifyPlain(new ObjectId('507f1f77bcf86cd799439011')), '"507f1f77bcf86cd799439011"');
  });
});

describe('Binary (BSON_FORMS, BSON_HEX_CASE)', () => {
  test('forms: key order base64 then subType, two lowercase hex digits', () => {
    assert.equal(codec.stringify(new Binary(bytesOf(0xff, 0xff), 0)), '{"$binary":{"base64":"//8=","subType":"00"}}');
    assert.equal(codec.stringify(new Binary(bytesOf(0xff, 0xff), 0x80)), '{"$binary":{"base64":"//8=","subType":"80"}}');
    assert.equal(codec.stringify(new Binary(bytesOf(0xff, 0xff), 0xab)), '{"$binary":{"base64":"//8=","subType":"ab"}}');
    assert.equal(codec.stringify(new Binary(bytesOf(0xff, 0xff), 5)), '{"$binary":{"base64":"//8=","subType":"05"}}');
    assert.equal(codec.stringify(new Binary(new TextEncoder().encode('sure.'))), '{"$binary":{"base64":"c3VyZS4=","subType":"00"}}');
  });

  test('corpus: subtypes and zero length', () => {
    roundtrip('{"x":{"$binary":{"base64":"","subType":"00"}}}');
    roundtrip('{"x":{"$binary":{"base64":"//8=","subType":"00"}}}');
    roundtrip('{"x":{"$binary":{"base64":"//8=","subType":"01"}}}');
    roundtrip('{"x":{"$binary":{"base64":"//8=","subType":"02"}}}');
    for (const sub of ['03', '04', '05', '07', '08']) {
      roundtrip(`{"x":{"$binary":{"base64":"c//SZESzTGmQ6OfR38A11A==","subType":"${sub}"}}}`);
    }
    roundtrip('{"x":{"$binary":{"base64":"//8=","subType":"80"}}}');
    roundtrip('{"x":{"$binary":{"base64":"JwAAAP5CAADgQA==","subType":"09"}}}');
  });

  test('corpus: keys reversed are read and written in canonical order', () => {
    const value = codec.parse('{"x":{"$binary":{"subType":"00","base64":""}}}') as { x: Binary };
    assert.ok(value.x instanceof Binary);
    assert.equal(codec.stringify(value), '{"x":{"$binary":{"base64":"","subType":"00"}}}');
  });

  test('BSON_HEX_CASE: subType in one digit or any case', () => {
    for (const [sub, expected] of [['0', 0], ['2', 2], ['A', 10], ['aB', 0xab], ['AB', 0xab], ['ff', 255], ['F', 15]] as const) {
      const bin = codec.parse(`{"$binary":{"base64":"//8=","subType":"${sub}"}}`) as Binary;
      assert.equal(bin.subType, expected);
      assert.deepEqual(bin.bytes, bytesOf(0xff, 0xff));
    }
    assert.equal(
      codec.stringify(codec.parse('{"$binary":{"base64":"//8=","subType":"AB"}}')),
      '{"$binary":{"base64":"//8=","subType":"ab"}}',
    );
  });

  test('malformed forms', () => {
    const bad = [
      '"//8="',
      '{}',
      '{"base64":"//8="}',
      '{"subType":"00"}',
      '{"base64":"//8=","subType":"00","extra":1}',
      '{"base64":"//8","subType":"00"}', // missing padding
      '{"base64":"//8==","subType":"00"}',
      '{"base64":"_-8=","subType":"00"}', // base64url alphabet
      '{"base64":"//8= ","subType":"00"}',
      '{"base64":"//9=","subType":"00"}', // non-zero pad bits
      '{"base64":5,"subType":"00"}',
      '{"base64":"//8=","subType":0}',
      '{"base64":"//8=","subType":""}',
      '{"base64":"//8=","subType":"100"}',
      '{"base64":"//8=","subType":"0g"}',
      '{"base64":"//8=","subType":"-1"}',
      '{"base64":"//8=","subType":null}',
      '[]',
      '1',
      'null',
    ];
    for (const form of bad) malformed(`{"$binary":${form}}`);
  });

  test('constructor validation and copy', () => {
    const source = bytesOf(1, 2, 3);
    const bin = new Binary(source);
    assert.equal(bin.subType, 0);
    source[0] = 9;
    assert.equal(bin.bytes[0], 1);
    assert.equal(new Binary(source, 255).subType, 255);
    for (const sub of [-1, 256, 1.5, Number.NaN, '1' as unknown as number]) assert.throws(() => new Binary(source, sub), TypeError);
    assert.throws(() => new Binary([1, 2] as unknown as Uint8Array), TypeError);
  });

  test('PLAIN_FORM_DEFAULT table: plain form is the Base64 string', () => {
    assert.equal(codec.stringifyPlain(new Binary(bytesOf(0xff, 0xff), 4)), '"//8="');
    assert.equal(codec.stringifyPlain({ k: new Binary(new TextEncoder().encode('sure.')) }), '{"k":"c3VyZS4="}');
    assert.equal(codec.stringifyPlain(new Binary(new Uint8Array(0))), '""');
    assert.equal(codec.stringifyPlain(codec.parse('{"$binary":{"base64":"//8=","subType":"04"}}') as Binary), '"//8="');
  });
});

describe('Decimal128 (BSON_FORMS)', () => {
  test('forms', () => {
    assert.equal(codec.stringify(new Decimal128('9.99')), '{"$numberDecimal":"9.99"}');
    const back = codec.parse('{"$numberDecimal":"9.99"}');
    assert.ok(back instanceof Decimal128);
    assert.equal(back.value, '9.99');
  });

  test('canonical string on re-serialization', () => {
    const cases: Array<[string, string]> = [
      ['1000', '1000'],
      ['1e3', '1E+3'],
      ['1E3', '1E+3'],
      ['1E+3', '1E+3'],
      ['-0', '-0'],
      ['+0', '0'],
      ['0.001', '0.001'],
      ['1.23E-7', '1.23E-7'],
      ['0.000000123', '1.23E-7'],
      ['0.0000001', '1E-7'],
      ['0.000001', '0.000001'],
      ['NaN', 'NaN'],
      ['-NaN', 'NaN'],
      ['nan', 'NaN'],
      ['Infinity', 'Infinity'],
      ['infinity', 'Infinity'],
      ['INF', 'Infinity'],
      ['inf', 'Infinity'],
      ['+Inf', 'Infinity'],
      ['-inf', '-Infinity'],
      ['-Infinity', '-Infinity'],
      ['00012.50', '12.50'],
      ['1.', '1'],
      ['.5', '0.5'],
      ['0E3', '0E+3'],
      ['0.0', '0.0'],
    ];
    for (const [input, canonical] of cases) {
      const out = codec.stringify(codec.parse(JSON.stringify({ $numberDecimal: input })));
      assert.equal(out, JSON.stringify({ $numberDecimal: canonical }), input);
    }
  });

  test('exactness: more than 34 significant digits is rejected, trailing zeros are exact', () => {
    assert.equal(new Decimal128('1234567890123456789012345678901234').value, '1234567890123456789012345678901234');
    assert.throws(() => new Decimal128('12345678901234567890123456789012345'), TypeError);
    assert.throws(() => new Decimal128('1.1111111111111111111111111111123456'), TypeError);
    assert.equal(new Decimal128('12345678901234567890123456789012340').value, '1.234567890123456789012345678901234E+34');
    assert.equal(new Decimal128('0.00000000000000000000000000000000000001').value, '1E-38');
  });

  test('exponent range and clamping', () => {
    assert.equal(new Decimal128('9.999999999999999999999999999999999E+6144').value, '9.999999999999999999999999999999999E+6144');
    assert.equal(new Decimal128('1E-6176').value, '1E-6176');
    assert.equal(new Decimal128('1E6111').value, '1E+6111');
    assert.equal(new Decimal128('1E6112').value, '1.0E+6112');
    assert.throws(() => new Decimal128('1E6145'), TypeError); // needs 35 digits
    assert.throws(() => new Decimal128('1E-6177'), TypeError); // would round to zero
    assert.throws(() => new Decimal128('12E-6177'), TypeError);
    assert.equal(new Decimal128('10E-6177').value, '1E-6176'); // exact: only a trailing zero is dropped
    assert.equal(new Decimal128('0E+2147483647').value, '0E+6111');
    assert.equal(new Decimal128('0E-2147483647').value, '0E-6176');
    assert.equal(new Decimal128('-0E-99999999999999999999').value, '-0E-6176');
    assert.throws(() => new Decimal128('1E99999999999999999999'), TypeError);
    assert.throws(() => new Decimal128('1E-99999999999999999999'), TypeError);
    assert.throws(() => new Decimal128('7e10000'), TypeError);
  });

  test('syntax errors', () => {
    for (const text of ['', ' 1', '1 ', '+', '-', '.', '1e', '1e+', 'e5', '1e1.5', '1_000', '0x10', 'sNaN', 'NaN1', 'Infinit', '--1', '1,5', '１']) {
      assert.throws(() => new Decimal128(text), TypeError, JSON.stringify(text));
    }
    assert.throws(() => new Decimal128(5 as unknown as string), TypeError);
  });

  test('read validation', () => {
    for (const form of ['1', 'null', 'true', '[]', '{}']) malformed(`{"$numberDecimal":${form}}`);
    // BSON_DECIMAL_EXACT: strings that are not a Decimal128, or only after rounding.
    for (const form of ['"abc"', '"1e"', '""', '"12345678901234567890123456789012345"']) {
      malformed(`{"$numberDecimal":${form}}`, 'BSON_DECIMAL_EXACT');
    }
  });

  test('toString and PLAIN_FORM_DEFAULT', () => {
    assert.equal(String(new Decimal128('1e3')), '1E+3');
    assert.equal(codec.stringifyPlain(new Decimal128('9.99')), '"9.99"');
  });

  test('BSON corpus: valid canonical and degenerate forms', () => {
    assert.ok(validDecimals.length > 500);
    for (const [input, canonical] of validDecimals) {
      assert.equal(new Decimal128(input).value, canonical, input.slice(0, 60));
      assert.equal(new Decimal128(canonical).value, canonical); // canonical strings are stable
      const text = JSON.stringify({ d: { $numberDecimal: input } });
      assert.equal(codec.stringify(codec.parse(text)), JSON.stringify({ d: { $numberDecimal: canonical } }));
    }
  });

  test('BSON corpus: parse errors', () => {
    assert.ok(invalidDecimals.length > 100);
    for (const text of invalidDecimals) assert.throws(() => new Decimal128(text), TypeError, JSON.stringify(text));
  });
});

describe('Timestamp (BSON_FORMS)', () => {
  test('forms', () => {
    assert.equal(codec.stringify(new Timestamp({ t: 1678886400, i: 1 })), '{"$timestamp":{"t":1678886400,"i":1}}');
    const back = codec.parse('{"$timestamp":{"t":1678886400,"i":1}}');
    assert.ok(back instanceof Timestamp);
    assert.equal(back.t, 1678886400);
    assert.equal(back.i, 1);
  });

  test('corpus', () => {
    roundtrip('{"a":{"$timestamp":{"t":123456789,"i":42}}}');
    roundtrip('{"a":{"$timestamp":{"t":4294967295,"i":4294967295}}}');
    roundtrip('{"a":{"$timestamp":{"t":4000000000,"i":4000000000}}}');
    roundtrip('{"a":{"$timestamp":{"t":0,"i":0}}}');
    assert.equal(codec.stringify(codec.parse('{"a":{"$timestamp":{"i":42,"t":123456789}}}')), '{"a":{"$timestamp":{"t":123456789,"i":42}}}');
  });

  test('malformed forms', () => {
    const bad = [
      '{"t":-1,"i":1}',
      '{"t":1,"i":-1}',
      '{"t":4294967296,"i":1}',
      '{"t":1,"i":4294967296}',
      '{"t":1.5,"i":1}',
      '{"t":"1","i":1}',
      '{"t":1}',
      '{"i":1}',
      '{"t":1,"i":1,"x":1}',
      '{}',
      '[1,1]',
      '1',
      'null',
      '"1"',
      '{"t":1e400,"i":1}',
    ];
    for (const form of bad) malformed(`{"$timestamp":${form}}`);
  });

  test('constructor validation', () => {
    assert.throws(() => new Timestamp({ t: -1, i: 0 }), TypeError);
    assert.throws(() => new Timestamp({ t: 0, i: 4294967296 }), TypeError);
    assert.throws(() => new Timestamp({ t: 0.5, i: 0 }), TypeError);
    assert.throws(() => new Timestamp({ t: Number.NaN, i: 0 }), TypeError);
    assert.throws(() => new Timestamp({ t: 0 } as { t: number; i: number }), TypeError);
    assert.throws(() => new Timestamp(null as unknown as { t: number; i: number }), TypeError);
    assert.equal(new Timestamp({ t: 4294967295, i: 0 }).t, 4294967295);
  });

  test('PLAIN_FORM_DEFAULT: plain form is { t, i }', () => {
    assert.equal(codec.stringifyPlain(new Timestamp({ t: 5, i: 6 })), '{"t":5,"i":6}');
  });
});

describe('MinKey and MaxKey (BSON_FORMS)', () => {
  test('forms', () => {
    assert.equal(codec.stringify(new MinKey()), '{"$minKey":1}');
    assert.equal(codec.stringify(new MaxKey()), '{"$maxKey":1}');
    assert.ok(codec.parse('{"$minKey":1}') instanceof MinKey);
    assert.ok(codec.parse('{"$maxKey":1}') instanceof MaxKey);
    assert.ok(!(codec.parse('{"$maxKey":1}') instanceof MinKey));
    roundtrip('{"a":{"$minKey":1}}');
    roundtrip('{"a":{"$maxKey":1}}');
  });

  test('malformed forms: only the number 1', () => {
    for (const form of ['0', '2', '-1', '1.5', 'true', '"1"', 'null', '[]', '{}', '[1]', '{"a":1}']) {
      malformed(`{"$minKey":${form}}`);
      malformed(`{"$maxKey":${form}}`);
    }
  });

  test('a MinKey is not detected as a MaxKey', () => {
    assert.equal(codec.stringify([new MinKey(), new MaxKey()]), '[{"$minKey":1},{"$maxKey":1}]');
  });

  test('PLAIN_FORM_DEFAULT table: plain form is null', () => {
    assert.equal(codec.stringifyPlain(new MinKey()), 'null');
    assert.equal(codec.stringifyPlain([new MaxKey()]), '[null]');
    assert.equal(codec.stringifyPlain({ a: new MinKey(), b: 1 }), '{"a":null,"b":1}');
  });
});

describe('BSON_READ_CANONICAL_DATE', () => {
  const read = (ms: string): Date => codec.parse(`{"$date":{"$numberLong":"${ms}"}}`) as Date;

  test('corpus: canonical dates are read', () => {
    assert.equal(read('0').getTime(), 0);
    assert.equal(read('1356351330501').toISOString(), '2012-12-24T12:15:30.501Z');
    assert.equal(read('-284643869501').getTime(), -284643869501);
    assert.equal(read('253402300800000').toISOString(), '+010000-01-01T00:00:00.000Z');
    assert.equal(read('1356351330001').toISOString(), '2012-12-24T12:15:30.001Z');
  });

  test('range limits are inclusive', () => {
    assert.equal(read('8640000000000000').getTime(), 8.64e15);
    assert.equal(read('-8640000000000000').getTime(), -8.64e15);
    assert.equal(read('-0').getTime(), 0);
    assert.equal(read('007').getTime(), 7);
  });

  test('out of the Date range and invalid int64 are malformed', () => {
    for (const ms of ['8640000000000001', '-8640000000000001', '9223372036854775807', '-9223372036854775808', '9223372036854775808', '-9223372036854775809', '99999999999999999999999999']) {
      malformed(`{"$date":{"$numberLong":"${ms}"}}`, 'BSON_READ_CANONICAL_DATE');
    }
  });

  test('more than 19 significant digits fails before the integer conversion', () => {
    for (const ms of ['10000000000000000000', '-10000000000000000000', '9'.repeat(1_000_000), `-${'9'.repeat(1_000_000)}`]) {
      malformed(`{"$date":{"$numberLong":"${ms}"}}`, 'BSON_READ_CANONICAL_DATE');
    }
    // A million digits would take seconds on Bun (or throw RangeError) if it reached BigInt.
    const start = performance.now();
    malformed(`{"$date":{"$numberLong":"${'9'.repeat(1_000_000)}"}}`, 'BSON_READ_CANONICAL_DATE');
    assert.ok(performance.now() - start < 1000, 'a long $numberLong is rejected without converting it');
  });

  test('leading zeros do not count as digits', () => {
    assert.equal(read(`${'0'.repeat(100_000)}7`).getTime(), 7);
    assert.equal(read(`-${'0'.repeat(100_000)}1`).getTime(), -1);
    assert.equal(read('0'.repeat(100_000)).getTime(), 0);
    assert.equal(read(`-${'0'.repeat(100_000)}`).getTime(), 0);
    assert.equal(read(`${'0'.repeat(30)}8640000000000000`).getTime(), 8.64e15);
    malformed(`{"$date":{"$numberLong":"${'0'.repeat(30)}9223372036854775808"}}`, 'BSON_READ_CANONICAL_DATE');
  });

  test('other forms fall back to the core $date', () => {
    assert.equal((codec.parse('{"$date":"2024-01-15T00:00:00.000Z"}') as Date).toISOString(), '2024-01-15T00:00:00.000Z');
    assert.equal((codec.parse('{"$date":0}') as Date).getTime(), 0);
    assert.ok(Number.isNaN((codec.parse('{"$date":null}') as Date).getTime()));
    for (const form of ['{"$numberLong":5}', '{"$numberLong":"1.5"}', '{"$numberLong":"abc"}', '{"$numberLong":""}', '{"$numberLong":"+1"}', '{"$numberLong":"1","x":1}', '{}', '{"$numberInt":"1"}', '[]']) {
      malformed(`{"$date":${form}}`, 'TYPE_DATE_READ');
    }
  });

  test('writers never emit the canonical form', () => {
    assert.equal(codec.stringify(read('0')), '{"$date":"1970-01-01T00:00:00.000Z"}');
    assert.equal(codec.stringify(read('253402300800000')), '{"$date":253402300800000}');
    assert.equal(codec.stringify(new Date(1356351330501)), '{"$date":"2012-12-24T12:15:30.501Z"}');
  });

  test('works inside nested values', () => {
    const value = codec.parse('{"a":[{"$date":{"$numberLong":"1"}}]}') as { a: Date[] };
    assert.equal(value.a[0]?.getTime(), 1);
  });
});

describe('integration', () => {
  test('a document with every type round trips', () => {
    const text =
      '{"id":{"$oid":"507f1f77bcf86cd799439011"},"bin":{"$binary":{"base64":"c3VyZS4=","subType":"00"}},' +
      '"price":{"$numberDecimal":"9.99"},"ts":{"$timestamp":{"t":1678886400,"i":1}},"lo":{"$minKey":1},"hi":{"$maxKey":1},' +
      '"at":{"$date":"2024-01-15T00:00:00.000Z"},"n":[1,{"$bigint":"2"}]}';
    roundtrip(text);
  });

  test('BSON values inside core containers', () => {
    const oid = new ObjectId('507f1f77bcf86cd799439011');
    const text = codec.stringify(new Map([[oid, new Set([new Decimal128('1')])]]));
    assert.equal(text, '{"$map":[[{"$oid":"507f1f77bcf86cd799439011"},{"$set":[{"$numberDecimal":"1"}]}]]}');
    const back = codec.parse(text) as Map<ObjectId, Set<Decimal128>>;
    const [key, set] = [...back][0] ?? [];
    assert.ok(key?.equals(oid));
    assert.equal([...(set ?? [])][0]?.value, '1');
  });

  test('plain form of a document with every type', () => {
    const value = {
      id: new ObjectId('507f1f77bcf86cd799439011'),
      bin: new Binary(new TextEncoder().encode('sure.')),
      price: new Decimal128('9.99'),
      ts: new Timestamp({ t: 1, i: 2 }),
      lo: new MinKey(),
      hi: new MaxKey(),
    };
    assert.equal(
      codec.stringifyPlain(value),
      '{"id":"507f1f77bcf86cd799439011","bin":"c3VyZS4=","price":"9.99","ts":{"t":1,"i":2},"lo":null,"hi":null}',
    );
  });

  test('TAG_ALLOWLIST: BSON tags outside the list are unknown tags', () => {
    const restricted = createCodec({ types: [bson], allowTags: ['$oid'] });
    assert.ok(restricted.parse('{"$oid":"507f1f77bcf86cd799439011"}') instanceof ObjectId);
    assert.ok(restricted.parse('{"$minKey":1}') instanceof UnknownTag);
  });

  test('error path points at the BSON value', () => {
    assert.throws(
      () => codec.parse('{"a":[{"$oid":"zz"}]}'),
      (error: unknown) => error instanceof EcsonError && error.code === 'TYPEDEF_VALIDATE' && error.rule === 'BSON_FORMS' && error.path.join('.') === 'a.0.$oid',
    );
  });
});
