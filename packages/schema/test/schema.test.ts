import { assert, harness } from '../../../test-support/harness.ts';
const { describe, test } = harness(import.meta.url);
import { EcsonError, UnknownTag, createCodec, defineType, type JsonValue } from '@ecson/core';
import { bson, ObjectId } from '@ecson/bson';
import { error as errorSet } from '@ecson/error';
import { EstypeError, createReader, decode, parse } from '../src/index.ts';

function throws<E extends Error>(fn: () => unknown, ctor: new (...args: any[]) => E): E {
  try {
    fn();
  } catch (e) {
    if (e instanceof ctor) return e;
    throw e;
  }
  throw new Error(`expected ${ctor.name}`);
}

const total = { properties: { total: { estype: 'bigint' } } };

describe('parse and decode with a schema', () => {
  test('ESType section 4 example: ECSON and plain forms give the same native value', () => {
    assert.deepEqual(parse('{ "total": 42 }', { schema: total }), { total: 42n });
    assert.deepEqual(parse('{ "total": { "$bigint": "42" } }', { schema: total }), { total: 42n });
    assert.deepEqual(decode({ total: 42 }, { schema: total }), { total: 42n });
    assert.deepEqual(decode({ total: { $bigint: '42' } }, { schema: total }), { total: 42n });
  });

  test('ECSON input: typed values outside estype fields are decoded, keys unescaped', () => {
    const out = parse('{ "at": "2024-01-15T00:00:00.000Z", "seen": { "$date": "2024-01-16T00:00:00.000Z" }, "$$price": 1, "raw": "2024-01-17T00:00:00.000Z" }', {
      schema: { properties: { at: { estype: 'date' }, $price: { estype: 'bigint' } } },
    }) as Record<string, unknown>;
    assert.ok(out.at instanceof Date && out.at.toISOString() === '2024-01-15T00:00:00.000Z');
    assert.ok(out.seen instanceof Date);
    assert.equal(out.$price, 1n);
    assert.equal(out.raw, '2024-01-17T00:00:00.000Z');
  });

  test('JSON input: only estype fields convert; $ keys and tags elsewhere stay JSON', () => {
    const schema = { properties: { at: { estype: 'date' }, total: { estype: 'bigint' } } };
    const out = parse('{ "at": "2024-01-15T00:00:00.000Z", "total": { "$bigint": "7" }, "$meta": { "$date": "x" } }', { schema, input: 'json' }) as Record<string, unknown>;
    assert.ok(out.at instanceof Date);
    assert.equal(out.total, 7n);
    assert.deepEqual(out.$meta, { $date: 'x' });
  });

  test('nested schemas (CONVERT_NESTED): set of dates in the plain form mixing forms and in the ECSON form', () => {
    const schema = { properties: { tags: { estype: 'set', items: { estype: 'date' } } } };
    const plain = decode({ tags: ['2024-01-15T00:00:00.000Z', { $date: '2024-01-16T00:00:00.000Z' }] }, { schema }) as { tags: Set<unknown> };
    assert.ok(plain.tags instanceof Set);
    assert.ok([...plain.tags].every((d) => d instanceof Date));
    // The members of the ECSON form are converted too.
    for (const input of ['ecson', 'json'] as const) {
      const ecson = decode({ tags: { $set: ['2024-01-15T00:00:00.000Z'] } }, { schema, input }) as { tags: Set<unknown> };
      assert.ok(ecson.tags instanceof Set);
      assert.deepEqual([...ecson.tags].map((d) => (d as Date).toISOString()), ['2024-01-15T00:00:00.000Z']);
    }
  });

  test('CONVERT_NESTED: path of a member that cannot be converted', () => {
    const schema = { properties: { tags: { estype: 'set', items: { estype: 'date' } } } };
    const path = (tree: JsonValue, input: 'ecson' | 'json'): unknown[] => [...throws(() => decode(tree, { schema, input }), EstypeError).path];
    // Plain form: the index in the array, in both inputs.
    assert.deepEqual(path({ tags: ['x'] }, 'ecson'), ['tags', 0]);
    assert.deepEqual(path({ tags: ['x'] }, 'json'), ['tags', 0]);
    // ECSON form: the ECSON input decodes the document first, so the path is the index in the Set;
    // the JSON input converts the raw form, so the path goes through the tag.
    assert.deepEqual(path({ tags: { $set: ['x'] } }, 'ecson'), ['tags', 0]);
    assert.deepEqual(path({ tags: { $set: ['x'] } }, 'json'), ['tags', '$set', 0]);
  });

  test('CONVERT_FAIL: plain form that cannot be converted, with the path', () => {
    const e = throws(() => decode({ items: [{ at: 'x' }] }, { schema: { properties: { items: { items: { properties: { at: { estype: 'date' } } } } } } }), EstypeError);
    assert.equal(e.code, 'CONVERT_FAIL');
    assert.deepEqual([...e.path], ['items', 0, 'at']);
  });

  test('CONVERT_FAIL: ECSON form of another type in an estype field', () => {
    const e = throws(() => parse('{ "total": { "$date": "2024-01-15T00:00:00.000Z" } }', { schema: total }), EstypeError);
    assert.equal(e.code, 'CONVERT_FAIL');
    assert.deepEqual([...e.path], ['total']);
  });

  test('CONVERT_MALFORMED_ECSON: malformed ECSON form in an estype field is TYPEDEF_VALIDATE at the field, in both inputs', () => {
    const text = '{ "total": { "$bigint": "x" } }';
    for (const input of ['ecson', 'json'] as const) {
      const e = throws(() => parse(text, { schema: total, input }), EcsonError);
      assert.equal(e.code, 'TYPEDEF_VALIDATE');
      assert.equal(e.rule, 'TYPE_BIGINT');
      assert.deepEqual([...e.path], ['total']);
    }
    const list = { properties: { list: { items: { estype: 'date' } } } };
    const tree = { list: ['2024-01-15T00:00:00.000Z', { $date: 'bad' }] };
    assert.deepEqual([...throws(() => decode(tree, { schema: list }), EcsonError).path], ['list', 1]);
    assert.deepEqual([...throws(() => createReader({ schema: list, input: 'json' }).decode(tree), EcsonError).path], ['list', 1]);
    // Inside the ECSON form of the field: still the path of the field.
    const set = { properties: { s: { estype: 'set' } } };
    assert.deepEqual([...throws(() => parse('{ "s": { "$set": [{ "$date": "bad" }] } }', { schema: set }), EcsonError).path], ['s']);
  });

  test('malformed typed value outside estype fields: the ECSON error and path stand', () => {
    const e = throws(() => parse('{ "meta": { "x": { "$date": "bad" } } }', { schema: total }), EcsonError);
    assert.equal(e.code, 'TYPEDEF_VALIDATE');
    assert.deepEqual([...e.path], ['meta', 'x', '$date']);
    // JSON input: not a field with estype, so it stays JSON.
    assert.deepEqual(parse('{ "meta": { "$date": "bad" } }', { schema: total, input: 'json' }), { meta: { $date: 'bad' } });
  });

  test('CONVERT_FORM_PER_FIELD: ECSON form and plain form in one document, in both inputs', () => {
    const schema = { properties: { createdAt: { estype: 'date' }, paidAt: { estype: 'date' } } };
    const text = '{ "createdAt": { "$date": "2026-11-27T10:00:00.000Z" }, "paidAt": "2026-11-27T11:00:00.000Z" }';
    const expected = { createdAt: new Date('2026-11-27T10:00:00.000Z'), paidAt: new Date('2026-11-27T11:00:00.000Z') };
    assert.deepEqual(parse(text, { schema }), expected);
    assert.deepEqual(parse(text, { schema, input: 'json' }), expected);
  });

  test('type sets through the codec; without them CONVERT_UNSUPPORTED', () => {
    const schema = { properties: { id: { estype: 'oid' }, err: { estype: 'error' } } };
    const codec = createCodec({ types: [bson, errorSet] });
    const out = parse('{ "id": "507f1f77bcf86cd799439011", "err": { "name": "TypeError", "message": "bad" } }', { schema, codec }) as Record<string, unknown>;
    assert.ok(out.id instanceof ObjectId);
    assert.ok(out.err instanceof TypeError && out.err.message === 'bad');
    const ecson = parse('{ "id": { "$oid": "507f1f77bcf86cd799439011" } }', { schema, codec }) as Record<string, unknown>;
    assert.ok(ecson.id instanceof ObjectId);
    assert.equal(throws(() => parse('{ "id": "507f1f77bcf86cd799439011" }', { schema }), EstypeError).code, 'CONVERT_UNSUPPORTED');
    assert.equal(throws(() => parse('{ "id": { "$oid": "507f1f77bcf86cd799439011" } }', { schema }), EstypeError).code, 'CONVERT_UNSUPPORTED');
  });

  test('application types: codec with the type definition', () => {
    class Money {
      readonly amount: string;
      readonly currency: string;
      constructor(amount: string, currency: string) {
        this.amount = amount;
        this.currency = currency;
      }
    }
    const money = defineType<Money>({
      tag: '$acme.money',
      is: (v) => v instanceof Money,
      serialize: (m) => ({ amount: m.amount, currency: m.currency }),
      deserialize(form, ctx) {
        if (typeof form !== 'object' || form === null || Array.isArray(form) || typeof form.amount !== 'string' || typeof form.currency !== 'string') {
          return ctx.malformed('$acme.money needs amount and currency strings');
        }
        return new Money(form.amount, form.currency);
      },
    });
    const schema = { properties: { price: { estype: 'acme.money', type: 'object' } } };
    const codec = createCodec({ types: [money] });
    const plain = parse('{ "price": { "amount": "9.90", "currency": "BRL" } }', { schema, codec }) as { price: Money };
    assert.ok(plain.price instanceof Money && plain.price.amount === '9.90');
    const ecson = parse('{ "price": { "$acme.money": { "amount": "1", "currency": "USD" } } }', { schema, codec }) as { price: Money };
    assert.ok(ecson.price instanceof Money);
    assert.equal(throws(() => parse('{ "price": { "$acme.money": { "amount": "1" } } }', { schema }), EstypeError).code, 'CONVERT_UNSUPPORTED');
  });

  test('unknown tags outside estype fields are preserved', () => {
    const out = parse('{ "x": { "$acme.other": [1] } }', { schema: total }) as { x: unknown };
    assert.ok(out.x instanceof UnknownTag);
  });

  test('null in an estype field is kept (nullable fields)', () => {
    assert.deepEqual(decode({ total: null }, { schema: total }), { total: null });
  });

  test('invalid schemas fail when the reader is created, before any document', () => {
    const conflict = { properties: { a: { allOf: [{ estype: 'bigint' }, { estype: 'date' }] } } };
    const e = throws(() => createReader({ schema: conflict }), EstypeError);
    assert.equal(e.code, 'ESTYPE_CONFLICT');
    assert.deepEqual([...e.path], ['properties', 'a']);
    assert.equal(throws(() => createReader({ schema: { properties: { a: { estype: 'nope' } } } }), EstypeError).code, 'ESTYPE_KEYWORD');
    assert.equal(throws(() => createReader({ schema: { properties: { a: { estype: 'class' } } } }), EstypeError).code, 'ESTYPE_EXCLUDED');
    assert.equal(throws(() => parse('{}', { schema: { properties: { a: 5 } } as never }), EstypeError).code, 'SCHEMA_INVALID');
  });

  test('a codec in UNKNOWN_ERROR_MODE without the type: CONVERT_UNSUPPORTED', () => {
    const schema = { properties: { id: { estype: 'oid' } } };
    const codec = createCodec({ unknownTags: 'error' });
    for (const input of ['ecson', 'json'] as const) {
      const e = throws(() => parse('{ "id": "507f1f77bcf86cd799439011" }', { schema, codec, input }), EstypeError);
      assert.equal(e.code, 'CONVERT_UNSUPPORTED');
      assert.deepEqual([...e.path], ['id']);
    }
    assert.deepEqual(parse('{ "n": "1" }', { schema: { properties: { n: { estype: 'bigint' } } }, codec }), { n: 1n });
  });

  test('CONVERT_MALFORMED_ECSON: the EcsonError at the field has a JSON Pointer too (ESType CONVERT_PATH_POINTER)', () => {
    const e = throws(() => parse('{ "orders": [{ "total": { "$bigint": "x" } }] }', { schema: { properties: { orders: { items: { properties: { total: { estype: 'bigint' } } } } } } }), EcsonError);
    assert.deepEqual(e.path, ['orders', 0, 'total']);
    assert.equal(e.pointer, '/orders/0/total');
  });

  test('$ref to the definitions document', () => {
    const schema = { properties: { at: { $ref: 'https://lingodata.dev/estype/defs/0.1#/$defs/date' } } };
    const out = parse('{ "at": "2024-01-15T00:00:00.000Z" }', { schema }) as { at: unknown };
    assert.ok(out.at instanceof Date);
  });

  test('createReader: one schema, many documents; JSON5 input', () => {
    const reader = createReader({ schema: total });
    assert.deepEqual(reader.parse('{ total: 1, }', { json5: true }), { total: 1n });
    assert.deepEqual(reader.decode({ total: '2' }), { total: 2n });
    assert.deepEqual(parse("{ total: '3' }", { schema: total, json5: true }), { total: 3n });
  });

  test('a compiled schema reads like the original', () => {
    // compile({ properties: { total: { estype: 'bigint', type: 'integer', minimum: 0 } } }) of @estype/core
    const branch = { type: 'object', required: ['$bigint'], properties: { $bigint: true }, additionalProperties: false };
    const schema = { properties: { total: { estype: 'bigint', oneOf: [branch, { allOf: [{ type: 'integer', minimum: 0 }, { not: branch }] }] } } };
    assert.deepEqual(parse('{ "total": 5 }', { schema }), { total: 5n });
    assert.deepEqual(parse('{ "total": { "$bigint": "5" } }', { schema }), { total: 5n });
  });

  test('the input tree is not changed', () => {
    const tree = { total: 42, nested: { a: [1] } };
    const copy = structuredClone(tree);
    decode(tree, { schema: total });
    decode(tree, { schema: total, input: 'json' });
    assert.deepEqual(tree, copy);
  });
});
