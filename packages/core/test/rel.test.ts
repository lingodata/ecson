import { assert, harness } from '../../../test-support/harness.ts';
const { describe, test } = harness(import.meta.url);

import { EcsonError, Rel, UnknownTag, createCodec, defineType, parse, references, stringify } from '@ecson/core';

// The References type set is active by default.
const codec = createCodec();

/** ECSON text of `{ "$rel": <json> }`. */
const wrap = (json: unknown): string => JSON.stringify({ $rel: json });
const same = (text: string): string => JSON.stringify(JSON.parse(text));

function roundtrip(json: unknown): void {
  const text = wrap(json);
  const value = codec.parse(text);
  assert.ok(value instanceof Rel, text);
  assert.equal(same(codec.stringify(value)), same(text));
}

function malformed(json: unknown, rule?: string): void {
  const text = wrap(json);
  assert.throws(() => codec.parse(text), (e: unknown) => {
    assert.ok(e instanceof EcsonError, text);
    assert.equal(e.code, 'TYPEDEF_VALIDATE', text);
    assert.equal(e.category, 'malformed');
    if (rule !== undefined) assert.equal(e.rule, rule, text);
    return true;
  });
  assert.throws(() => new Rel(json), (e: unknown) => {
    assert.ok(e instanceof EcsonError, text);
    assert.equal(e.code, 'TYPEDEF_VALIDATE', text);
    if (rule !== undefined) assert.equal(e.rule, rule, text);
    return true;
  });
}

describe('specification examples (section 4.2)', () => {
  test('URI (URL and URN)', () => {
    roundtrip('urn:isbn:9780262033848');
    roundtrip('https://example.com/a/b?c=d');
  });

  test('Link header', () => {
    roundtrip('<https://api.example.com/users/42>; rel="author", <https://api.example.com/users/7>; rel="editor"');
    roundtrip('<https://example.com/u/42>; rel="author", <https://example.com/u/7>; rel="editor"');
  });

  test('link object', () => {
    roundtrip({ href: 'https://api.example.com/users/42', rel: 'author', type: 'application/vnd.ecson+json', title: 'Ana' });
  });

  test('collection object', () => {
    roundtrip({ collection: 'tags', ids: ['promo', 'delivery'] });
    roundtrip({ collection: 'products', id: 'p1' });
  });

  test('array', () => {
    roundtrip(['https://example.com/a', { href: 'https://example.com/b', rel: 'related' }, { collection: 'products', id: 'p1' }]);
    roundtrip([{ href: 'https://example.com/u/42', rel: 'author' }, { href: 'https://example.com/u/7', rel: 'editor' }]);
    roundtrip([{ collection: 'products', id: 'p1' }, { collection: 'services', id: 's9' }]);
  });

  test('empty reference', () => {
    roundtrip(null);
    assert.equal((codec.parse('{"$rel":null}') as Rel).kind, 'empty');
    assert.equal((codec.parse('{"$rel":null}') as Rel).value, null);
  });
});

describe('Rel values', () => {
  test('kinds', () => {
    const kind = (json: unknown): string => (codec.parse(wrap(json)) as Rel).kind;
    assert.equal(kind(null), 'empty');
    assert.equal(kind('urn:a:b'), 'uri');
    assert.equal(kind('<a>; rel=next'), 'linkHeader');
    assert.equal(kind({ href: 'https://e.org/a' }), 'link');
    assert.equal(kind({ collection: 'c', id: 1 }), 'collection');
    assert.equal(kind([]), 'array');
    assert.equal(kind(['urn:a:b']), 'array');
  });

  test('value mirrors the serialized form', () => {
    const json = { href: 'https://e.org/a', rel: 'author', title: 'Ana', hreflang: ['en', 'pt'] };
    const rel = codec.parse(wrap(json)) as Rel;
    assert.deepEqual(rel.value, json);
    assert.deepEqual(Object.keys(rel.value as object), ['href', 'rel', 'title', 'hreflang']);
  });

  test('is immutable', () => {
    const source = { collection: 'users', id: 'u1', data: { name: 'Ana', tags: ['a'] } };
    const rel = new Rel(source);
    const value = rel.value as typeof source;
    assert.ok(Object.isFrozen(value));
    assert.ok(Object.isFrozen(value.data));
    assert.ok(Object.isFrozen(value.data.tags));
    assert.throws(() => { (value as { id: string }).id = 'x'; }, TypeError);
    // The input is copied, not frozen or aliased.
    assert.ok(!Object.isFrozen(source));
    source.data.name = 'Bia';
    assert.equal(value.data.name, 'Ana');
    const array = new Rel(['urn:a:b', source]);
    assert.ok(Object.isFrozen(array.value));
  });

  test('constructor validates like deserialization', () => {
    assert.throws(() => new Rel(42), (e: unknown) => e instanceof EcsonError && e.code === 'TYPEDEF_VALIDATE');
    assert.throws(() => new Rel(undefined), (e: unknown) => e instanceof EcsonError && e.code === 'TYPEDEF_VALIDATE');
    assert.equal(new Rel('urn:a:b').kind, 'uri');
  });

  test('serializes host-built values', () => {
    const text = codec.stringify({ author: new Rel({ href: 'https://e.org/u/1', rel: 'author' }) });
    assert.equal(text, '{"author":{"$rel":{"href":"https://e.org/u/1","rel":"author"}}}');
    assert.equal(codec.stringify(new Rel(null)), '{"$rel":null}');
  });

  test('is() recognizes only Rel instances', () => {
    // A plain object that looks like a reference is a plain object, not a typed value.
    assert.equal(codec.stringify({ href: 'https://e.org/a' }), '{"href":"https://e.org/a"}');
  });

  test('nested in a document', () => {
    const doc = codec.parse('{"a":[{"$rel":"urn:x:y"},{"$rel":null}],"b":{"$rel":{"collection":"c","id":1}}}') as {
      a: Rel[];
      b: Rel;
    };
    assert.ok(doc.a[0] instanceof Rel && doc.a[1] instanceof Rel && doc.b instanceof Rel);
    assert.equal(codec.stringify(doc), '{"a":[{"$rel":"urn:x:y"},{"$rel":null}],"b":{"$rel":{"collection":"c","id":1}}}');
  });
});

describe('REF_TAG', () => {
  test('rejects forms other than the five', () => {
    malformed(42, 'REF_TAG');
    malformed(1.5, 'REF_TAG');
    malformed(true, 'REF_TAG');
    malformed(false, 'REF_TAG');
  });

  test('rejects typed values as $rel value', () => {
    for (const form of [{ $date: '2024-01-15T00:00:00.000Z' }, { $undefined: true }, { $oid: '507f1f77bcf86cd799439011' }]) {
      assert.throws(() => codec.parse(wrap(form)), (e: unknown) => e instanceof EcsonError && e.code === 'TYPEDEF_VALIDATE');
    }
    assert.throws(() => new Rel(new Date()), (e: unknown) => e instanceof EcsonError && e.code === 'TYPEDEF_VALIDATE');
    assert.throws(() => new Rel(1n), (e: unknown) => e instanceof EcsonError && e.code === 'TYPEDEF_VALIDATE');
  });
});

describe('REF_STRING_FORMS', () => {
  test('absolute URIs', () => {
    for (const uri of ['urn:isbn:9780262033848', 'mailto:ana@example.com', 'https://u:p@example.com:8080/a?b=c', 'http://[::1]/', 'file:///x', 'a:b']) {
      roundtrip(uri);
      assert.equal((codec.parse(wrap(uri)) as Rel).kind, 'uri');
    }
  });

  test('rejects relative references and malformed URIs', () => {
    for (const text of ['', '/a/b', 'a/b', '//example.com', 'example.com', '?q', 'http://exa mple.com', 'http://example.com/%zz', 'hello world', ' https://example.com']) {
      malformed(text, 'REF_STRING_FORMS');
    }
  });

  test('accepts fragments (URI, RFC 3986 section 3)', () => {
    roundtrip('https://example.com/a#b');
    roundtrip('https://example.com/a#');
    roundtrip('urn:a:b#c');
    roundtrip('https://example.com/a?q=1#sec/1');
    malformed('https://example.com/a#b#c', 'REF_STRING_FORMS');
    malformed('https://example.com/a#b c', 'REF_STRING_FORMS');
    malformed('#only-fragment', 'REF_STRING_FORMS');
  });

  test('Link header strings', () => {
    roundtrip('<https://e.org/a>');
    roundtrip('<https://e.org/a>; rel="x"; title="a, b; c \\"d\\""; sticky');
    roundtrip('</relative/path>; rel=next, <#frag>; rel=self');
    roundtrip('<a>, , <b>');
    const rel = codec.parse(wrap('<a>; rel=next')) as Rel;
    assert.equal(rel.kind, 'linkHeader');
    assert.equal(rel.value, '<a>; rel=next');
  });

  test('rejects invalid Link header strings', () => {
    for (const text of ['<', '<a', '<a b>', '<a>; rel="x', '<a> <b>', '<a>;', '<a>; rel=', '<a>>', '<a>, x', '<>>', '<%zz>', '<a>; r="€"']) {
      malformed(text, 'REF_STRING_FORMS');
    }
  });

  test('requires at least one link', () => {
    malformed('<', 'REF_STRING_FORMS');
    // A string that starts with "<" is never read as a URI.
    malformed('<https://example.com/a', 'REF_STRING_FORMS');
  });
});

describe('REF_OBJECT_FORMS: link objects', () => {
  test('href only, and with fragments', () => {
    roundtrip({ href: 'https://example.com/a' });
    roundtrip({ href: 'https://example.com/a#section' });
    roundtrip({ href: 'urn:isbn:9780262033848' });
  });

  test('rel: registered name or URI', () => {
    roundtrip({ href: 'https://e.org/a', rel: 'author' });
    roundtrip({ href: 'https://e.org/a', rel: 'next-archive.v2' });
    roundtrip({ href: 'https://e.org/a', rel: 'https://example.com/rels/custom' });
    roundtrip({ href: 'https://e.org/a', rel: 'urn:rel:x' });
    for (const rel of ['Author', '1abc', '', 'a b', 'a_b', '-a', 'rel/x']) {
      malformed({ href: 'https://e.org/a', rel }, 'REF_OBJECT_FORMS');
    }
    // REF_LINK_ATTRIBUTES: rel is a string.
    for (const rel of [5, null, ['author'], { a: 1 }]) malformed({ href: 'https://e.org/a', rel }, 'REF_LINK_ATTRIBUTES');
  });

  test('REF_LINK_ATTRIBUTES: the types of RFC 9264 section 4.2', () => {
    roundtrip({
      href: 'https://e.org/a',
      rel: 'alternate',
      type: 'text/html',
      title: 'Ana',
      hreflang: ['en', 'pt-BR'],
      media: 'screen',
      'title*': [{ value: 'Ana', language: 'pt' }, { value: 'Ana' }],
      'x-ext': ['a', 'b'],
      'x-ext*': [{ language: 'en', value: 'b' }],
      'x-empty': [],
      'hreflang*': [],
    });
  });

  test('keeps member order', () => {
    const text = '{"$rel":{"title":"t","rel":"author","href":"https://e.org/a","type":"x"}}';
    assert.equal(codec.stringify(codec.parse(text)), text);
  });

  test('rejects invalid href', () => {
    for (const href of ['/a/b', 'a/b', '', 'http://exa mple.com', 'https://e.org/%zz']) {
      malformed({ href }, 'REF_OBJECT_FORMS');
    }
    // REF_LINK_ATTRIBUTES: href is a string.
    for (const href of [42, null, true, ['https://e.org/a'], { a: 1 }]) malformed({ href }, 'REF_LINK_ATTRIBUTES');
    malformed({ rel: 'author' }, 'REF_OBJECT_FORMS');
  });

  test('REF_LINK_ATTRIBUTES: other types are malformed', () => {
    const link = (key: string, value: unknown) => ({ href: 'https://e.org/a', [key]: value });
    for (const value of [1, true, null, ['Ana'], [], { value: 'x' }]) {
      for (const key of ['title', 'type', 'media']) malformed(link(key, value), 'REF_LINK_ATTRIBUTES');
    }
    for (const value of ['en', 1, true, null, { a: 1 }, [1], [null], [true], [['a']], ['a', 2], [{ value: 'b' }]]) {
      for (const key of ['hreflang', 'attr', 'anchor']) malformed(link(key, value), 'REF_LINK_ATTRIBUTES');
    }
    const bad = ['Ana', [{ language: 'pt' }], [{ value: 1 }], [{ value: 'a', language: 1 }], [{ value: 'a', language: null }], [{ value: 'a', x: 'y' }], ['a'], [null], [[]]];
    for (const value of bad) {
      for (const key of ['title*', 'x*']) malformed(link(key, value), 'REF_LINK_ATTRIBUTES');
    }
  });

  test('both or neither of href and collection', () => {
    malformed({ href: 'https://e.org/a', collection: 'c', id: 1 }, 'REF_OBJECT_FORMS');
    malformed({}, 'REF_OBJECT_FORMS');
    malformed({ rel: 'author', title: 'x' }, 'REF_OBJECT_FORMS');
    malformed({ id: 1 }, 'REF_OBJECT_FORMS');
  });
});

describe('REF_OBJECT_FORMS: collection objects', () => {
  test('id types', () => {
    roundtrip({ collection: 'users', id: 'u1' });
    roundtrip({ collection: 'users', id: 42 });
    roundtrip({ collection: 'users', id: 1.5 });
    roundtrip({ collection: 'users', id: 0 });
    roundtrip({ collection: 'users', id: '' });
    roundtrip({ collection: 'users', ids: ['a', 1, 'b'] });
  });

  test('REF_EMPTY: an empty array and an empty ids are zero references, not null', () => {
    const empty = codec.parse(wrap([])) as Rel;
    assert.equal(empty.kind, 'array');
    assert.deepEqual(empty.value, []);
    roundtrip([]);
    const ids = codec.parse(wrap({ collection: 'users', ids: [] })) as Rel;
    assert.equal(ids.kind, 'collection');
    assert.deepEqual((ids.value as { ids: unknown[] }).ids, []);
    roundtrip({ collection: 'users', ids: [], data: [] });
    malformed({ collection: 'users', ids: [], data: [null] }, 'REF_COLLECTION_DATA');
    malformed({ collection: 'users', ids: [], data: null }, 'REF_COLLECTION_DATA');
    assert.equal(new Rel(null).kind, 'empty');
  });

  test('REF_COLLECTION_ID: any ECSON value other than null, $undefined, a boolean, an array or a plain object', () => {
    malformed({ collection: 'users', id: { $undefined: true } }, 'REF_COLLECTION_ID');
    malformed({ collection: 'users', ids: ['a', { $undefined: true }] }, 'REF_COLLECTION_ID');
    roundtrip({ collection: 'users', ids: [{ $number: 'NaN' }, { $symbol: 's' }, { $regexp: { source: 'a', flags: '' } }] });
    roundtrip({ collection: 'users', id: { $acme: 'unknown tag' } });
    assert.throws(() => new Rel({ collection: 'users', id: () => 1 }), (e: unknown) => e instanceof EcsonError && e.rule === 'REF_COLLECTION_ID');
  });

  test('typed ids', () => {
    // Without BSON, $oid is an unknown tag preserved as the id.
    const text = wrap({ collection: 'users', id: { $oid: '507f1f77bcf86cd799439011' } });
    const rel = codec.parse(text) as Rel;
    const value = rel.value as { id: UnknownTag };
    assert.ok(value.id instanceof UnknownTag);
    assert.equal(value.id.tag, '$oid');
    assert.equal(codec.stringify(rel), text);
    roundtrip({ collection: 'users', ids: [{ $oid: '507f1f77bcf86cd799439011' }, 'x', { $bigint: '12345678901234567890' }] });
    roundtrip({ collection: 'logs', id: { $date: '2024-01-15T00:00:00.000Z' } });
    roundtrip({ collection: 'logs', id: { $bigint: '12345678901234567890' } });
  });

  test('rejects invalid collection names', () => {
    for (const collection of ['', 1, null, true, ['a'], { a: 1 }]) {
      malformed({ collection, id: 'x' }, 'REF_OBJECT_FORMS');
    }
  });

  test('exactly one of id and ids', () => {
    malformed({ collection: 'c' }, 'REF_OBJECT_FORMS');
    malformed({ collection: 'c', id: 'a', ids: ['a'] }, 'REF_OBJECT_FORMS');
  });

  test('rejects invalid ids', () => {
    for (const id of [null, true, false, [], ['a'], { a: 1 }, { $$a: 1 }, {}]) {
      malformed({ collection: 'c', id }, 'REF_COLLECTION_ID');
    }
    malformed({ collection: 'c', ids: 'a' }, 'REF_COLLECTION_ID');
    malformed({ collection: 'c', ids: { a: 1 } }, 'REF_COLLECTION_ID');
    malformed({ collection: 'c', ids: null }, 'REF_COLLECTION_ID');
    malformed({ collection: 'c', ids: ['a', null] }, 'REF_COLLECTION_ID');
    malformed({ collection: 'c', ids: ['a', ['b']] }, 'REF_COLLECTION_ID');
    malformed({ collection: 'c', ids: [{ a: 1 }] }, 'REF_COLLECTION_ID');
    malformed({ collection: 'c', ids: [true] }, 'REF_COLLECTION_ID');
  });

  test('rejects other members', () => {
    malformed({ collection: 'c', id: 'a', title: 'x' }, 'REF_OBJECT_FORMS');
    malformed({ collection: 'c', id: 'a', rel: 'author' }, 'REF_OBJECT_FORMS');
  });
});

describe('REF_COLLECTION_DATA', () => {
  test('data with id: object or null', () => {
    roundtrip({ collection: 'users', id: 'u1', data: { name: 'Ana', age: 30, tags: ['a', 'b'], nested: { x: null } } });
    roundtrip({ collection: 'users', id: 'u1', data: null });
    roundtrip({ collection: 'users', id: 'u1', data: {} });
  });

  test('data with ids: array of objects or null, same length', () => {
    roundtrip({ collection: 'users', ids: ['u1', 'u2', 'u3'], data: [{ name: 'Ana' }, null, {}] });
    roundtrip({ collection: 'users', ids: [], data: [] });
  });

  test('rejects data of the wrong shape', () => {
    for (const data of [1, 'x', true, [], [{}], [null]]) {
      malformed({ collection: 'c', id: 'a', data }, 'REF_COLLECTION_DATA');
    }
    for (const data of [null, {}, { a: 1 }, 'x', 1, [], [{}], [{}, {}, {}], [1, {}], ['x', null], [[{}], null], [true, null]]) {
      malformed({ collection: 'c', ids: ['a', 'b'], data }, 'REF_COLLECTION_DATA');
    }
  });

  test('data is not a typed value', () => {
    // Only deserialization sees typed values; a host-built `{ $date }` object is a plain object.
    for (const data of [{ $date: '2024-01-15T00:00:00.000Z' }, { $undefined: true }, { $set: [] }]) {
      for (const form of [{ collection: 'c', id: 'a', data }, { collection: 'c', ids: ['a'], data: [data] }]) {
        assert.throws(() => codec.parse(wrap(form)), (e: unknown) => e instanceof EcsonError && e.code === 'TYPEDEF_VALIDATE' && e.rule === 'REF_COLLECTION_DATA');
      }
    }
  });

  test('withoutData removes snapshots', () => {
    const rel = new Rel({ collection: 'users', id: 'u1', data: { name: 'Ana' } });
    const stripped = rel.withoutData();
    assert.ok(stripped instanceof Rel);
    assert.deepEqual(stripped.value, { collection: 'users', id: 'u1' });
    assert.deepEqual((rel.value as { data: unknown }).data, { name: 'Ana' });
    assert.equal(stripped.kind, 'collection');

    const many = new Rel({ collection: 'users', ids: ['a', 'b'], data: [{ n: 1 }, null] });
    assert.deepEqual(many.withoutData().value, { collection: 'users', ids: ['a', 'b'] });

    const array = new Rel(['urn:a:b', { href: 'https://e.org/a' }, { collection: 'c', id: 1, data: null }, { collection: 'd', id: 2 }]);
    assert.deepEqual(array.withoutData().value, ['urn:a:b', { href: 'https://e.org/a' }, { collection: 'c', id: 1 }, { collection: 'd', id: 2 }]);
    assert.equal(array.withoutData().kind, 'array');
  });

  test('withoutData leaves other kinds unchanged', () => {
    for (const value of [null, 'urn:a:b', '<a>; rel=x', { href: 'https://e.org/a', title: 't' }]) {
      const rel = new Rel(value);
      assert.deepEqual(rel.withoutData().value, value);
      assert.equal(rel.withoutData().kind, rel.kind);
    }
  });

  test('withoutData output serializes without data', () => {
    const rel = codec.parse(wrap({ collection: 'users', id: 'u1', data: { name: 'Ana' } })) as Rel;
    assert.equal(codec.stringify(rel.withoutData()), '{"$rel":{"collection":"users","id":"u1"}}');
  });
});

describe('REF_ARRAY', () => {
  test('elements of the three forms in any combination', () => {
    roundtrip([]);
    roundtrip(['urn:a:b']);
    roundtrip(['urn:a:b', 'https://e.org/a']);
    roundtrip(['urn:a:b#c', 'https://e.org/a#f']);
    roundtrip([{ href: 'https://e.org/a' }, { collection: 'c', ids: ['a', 'b'], data: [null, { x: 1 }] }, 'urn:a:b']);
  });

  test('empty array is valid', () => {
    assert.equal((codec.parse(wrap([])) as Rel).kind, 'array');
    assert.deepEqual((codec.parse(wrap([])) as Rel).value, []);
  });

  test('rejects Link header strings and nested arrays', () => {
    malformed(['<https://e.org/a>; rel="x"'], 'REF_ARRAY');
    malformed(['urn:a:b', '<a>'], 'REF_ARRAY');
    malformed([['urn:a:b']], 'REF_ARRAY');
    malformed([[]], 'REF_ARRAY');
  });

  test('rejects other element values', () => {
    malformed([null], 'REF_ARRAY');
    malformed([1], 'REF_ARRAY');
    malformed([true], 'REF_ARRAY');
  });

  test('rejects invalid elements', () => {
    malformed(['/relative'], 'REF_STRING_FORMS');
    malformed(['https://e.org/a#f#g'], 'REF_STRING_FORMS');
    malformed([{ href: 'x' }], 'REF_OBJECT_FORMS');
    malformed([{ collection: 'c' }], 'REF_OBJECT_FORMS');
    malformed([{}], 'REF_OBJECT_FORMS');
    malformed(['urn:a:b', { collection: 'c', id: 1, data: 5 }], 'REF_COLLECTION_DATA');
  });
});

describe('recursion and escaping (RECURSION)', () => {
  test('keys starting with $ in data are escaped', () => {
    const text = wrap({ collection: 'users', id: { $oid: '507f1f77bcf86cd799439011' }, data: { $$k: 1 } });
    const rel = codec.parse(text) as Rel;
    const value = rel.value as { data: { $k: number } };
    assert.deepEqual(Object.keys(value.data), ['$k']);
    assert.equal(value.data.$k, 1);
    assert.equal(same(codec.stringify(rel)), same(text));
  });

  test('host-built data with $ keys is escaped on serialization', () => {
    const rel = new Rel({ collection: 'c', id: 'a', data: { $k: 1, $$j: 2, ok: 3 } });
    assert.equal(codec.stringify(rel), '{"$rel":{"collection":"c","id":"a","data":{"$$k":1,"$$$j":2,"ok":3}}}');
    assert.deepEqual((codec.parse(codec.stringify(rel)) as Rel).value, { collection: 'c', id: 'a', data: { $k: 1, $$j: 2, ok: 3 } });
  });

  test('a single-key data object with $ key', () => {
    const text = wrap({ collection: 'c', id: 'a', data: { $$only: 1 } });
    const rel = codec.parse(text) as Rel;
    assert.deepEqual((rel.value as { data: object }).data, { $only: 1 });
    assert.equal(same(codec.stringify(rel)), same(text));
  });

  test('typed values inside data', () => {
    const text = wrap({
      collection: 'events',
      id: 'e1',
      data: { at: { $date: '2024-01-15T00:00:00.000Z' }, big: { $bigint: '12345678901234567890' }, tags: { $set: ['a', 'b'] } },
    });
    const rel = codec.parse(text) as Rel;
    const data = (rel.value as { data: { at: Date; big: bigint; tags: Set<string> } }).data;
    assert.ok(data.at instanceof Date);
    assert.equal(data.big, 12345678901234567890n);
    assert.ok(data.tags instanceof Set);
    assert.equal(same(codec.stringify(rel)), same(text));
  });

  test('escaping of link attribute names; typed values in attributes are malformed (REF_LINK_ATTRIBUTES)', () => {
    const text = wrap({ href: 'https://e.org/a', 'title*': [{ value: 'Ana', language: 'pt' }], $$meta: ['m'] });
    const rel = codec.parse(text) as Rel;
    const value = rel.value as Record<string, unknown>;
    assert.deepEqual(value.$meta, ['m']);
    assert.deepEqual((value['title*'] as object[])[0], { value: 'Ana', language: 'pt' });
    assert.equal(same(codec.stringify(rel)), same(text));
    malformed({ href: 'https://e.org/a', title: { $bigint: '1' } }, 'REF_LINK_ATTRIBUTES');
    malformed({ href: 'https://e.org/a', hreflang: [{ $acme: 'x' }] }, 'REF_LINK_ATTRIBUTES');
    malformed({ href: 'https://e.org/a', 'title*': [{ value: 'Ana', $$x: { $bigint: '1' } }] }, 'REF_LINK_ATTRIBUTES');
  });

  test('custom application types as ids and in data', () => {
    class Key {
      readonly raw: string;
      constructor(raw: string) {
        this.raw = raw;
      }
    }
    const keyType = defineType<Key>({
      tag: '$acme.key',
      is: (v) => v instanceof Key,
      serialize: (v) => v.raw,
      deserialize: (form) => new Key(String(form)),
    });
    const custom = createCodec({ types: [references, keyType] });
    const text = wrap({ collection: 'c', ids: [{ '$acme.key': 'k1' }], data: [{ owner: { '$acme.key': 'k2' } }] });
    const rel = custom.parse(text) as Rel;
    const value = rel.value as { ids: Key[]; data: { owner: Key }[] };
    assert.ok(value.ids[0] instanceof Key);
    assert.ok(value.data[0]!.owner instanceof Key);
    assert.equal(same(custom.stringify(rel)), same(text));
    // The same input is kept as unknown tags by a codec without the application type.
    const plainCodec = createCodec({ types: [references] });
    assert.equal(same(plainCodec.stringify(plainCodec.parse(text))), same(text));
  });

  test('host-built ids may be typed values', () => {
    const date = new Date('2024-01-15T00:00:00.000Z');
    const rel = new Rel({ collection: 'c', id: date });
    assert.equal(codec.stringify(rel), '{"$rel":{"collection":"c","id":{"$date":"2024-01-15T00:00:00.000Z"}}}');
    assert.throws(() => new Rel({ collection: 'c', id: null }), (e: unknown) => e instanceof EcsonError && e.code === 'TYPEDEF_VALIDATE');
    assert.throws(() => new Rel({ collection: 'c', id: { a: 1 } }), (e: unknown) => e instanceof EcsonError && e.code === 'TYPEDEF_VALIDATE');
    assert.throws(() => new Rel({ collection: 'c', id: [1] }), (e: unknown) => e instanceof EcsonError && e.code === 'TYPEDEF_VALIDATE');
    assert.throws(() => new Rel({ collection: 'c', id: true }), (e: unknown) => e instanceof EcsonError && e.code === 'TYPEDEF_VALIDATE');
    // REF_COLLECTION_ID: undefined is the host value of $undefined, which the rule excludes.
    assert.throws(() => new Rel({ collection: 'c', id: undefined }), (e: unknown) => e instanceof EcsonError && e.rule === 'REF_COLLECTION_ID');
    assert.throws(() => new Rel({ collection: 'c', ids: [undefined] }), (e: unknown) => e instanceof EcsonError && e.rule === 'REF_COLLECTION_ID');
  });

  test('__proto__ members stay own data properties', () => {
    const text = '{"$rel":{"collection":"c","id":"a","data":{"__proto__":{"x":1}}}}';
    const rel = codec.parse(text) as Rel;
    const data = (rel.value as { data: object }).data;
    assert.ok(Object.hasOwn(data, '__proto__'));
    assert.equal(Object.getPrototypeOf(data), Object.prototype);
    assert.equal(codec.stringify(rel), text);
    const link = codec.parse('{"$rel":{"href":"https://e.org/a","__proto__":["x"]}}') as Rel;
    assert.ok(Object.hasOwn(link.value as object, '__proto__'));
  });

  test('circular data is rejected by the constructor', () => {
    const data: Record<string, unknown> = {};
    data.self = data;
    assert.throws(() => new Rel({ collection: 'c', id: 'a', data }), (e: unknown) => e instanceof EcsonError && e.code === 'TYPEDEF_VALIDATE');
    const list: unknown[] = [];
    list.push({ list });
    assert.throws(() => new Rel({ collection: 'c', ids: ['a'], data: [{ list }] }), (e: unknown) => e instanceof EcsonError && e.rule === 'REF_COLLECTION_DATA');
  });

  test('a shared object that is not a cycle is accepted', () => {
    const shared = { x: 1 };
    const rel = new Rel({ collection: 'c', id: 'a', data: { a: shared, b: [shared, shared] } });
    assert.deepEqual((rel.value as { data: unknown }).data, { a: { x: 1 }, b: [{ x: 1 }, { x: 1 }] });
  });

  test('the constructor keeps its nesting limit of 1000 levels', () => {
    const nest = (levels: number): unknown => {
      let value: unknown = {};
      for (let i = 0; i < levels; i++) value = { v: value };
      return value;
    };
    // data is level 1; the innermost {} sits 999 levels below it.
    assert.doesNotThrow(() => new Rel({ collection: 'c', id: 'a', data: nest(999) }));
    assert.throws(() => new Rel({ collection: 'c', id: 'a', data: nest(1000) }), (e: unknown) => e instanceof EcsonError && e.rule === 'REF_COLLECTION_DATA');
  });

  test('a circular value built by fromJSON inside data fails instead of overflowing the stack', () => {
    class Loop {
      toJSON(): null {
        return null;
      }
      static fromJSON(): unknown {
        const value: Record<string, unknown> = {};
        value.self = value;
        return value;
      }
    }
    const classes = createCodec({ classes: { 'acme.Loop': Loop } });
    const text = wrap({ collection: 'c', id: 'a', data: { x: { $class: { ctor: 'acme.Loop', value: null } } } });
    assert.throws(() => classes.parse(text), (e: unknown) => {
      assert.ok(e instanceof EcsonError, String(e));
      assert.equal(e.code, 'TYPEDEF_VALIDATE');
      assert.equal(e.rule, 'REF_COLLECTION_DATA');
      return true;
    });
  });
});

describe('plain JSON form', () => {
  test('is the serialized form in plain JSON form', () => {
    assert.equal(codec.stringifyPlain(codec.parse(wrap('urn:isbn:9780262033848'))), '"urn:isbn:9780262033848"');
    assert.equal(codec.stringifyPlain(codec.parse(wrap(null))), 'null');
    assert.equal(
      codec.stringifyPlain(codec.parse(wrap({ href: 'https://e.org/a', rel: 'author', title: 'Ana' }))),
      '{"href":"https://e.org/a","rel":"author","title":"Ana"}',
    );
    assert.equal(
      codec.stringifyPlain(codec.parse(wrap(['urn:a:b', { collection: 'c', ids: ['a', 'b'] }]))),
      '["urn:a:b",{"collection":"c","ids":["a","b"]}]',
    );
  });

  test('data keys are not escaped and nested typed values take their plain form', () => {
    const rel = codec.parse(wrap({ collection: 'c', id: 'a', data: { $$k: 1, at: { $date: '2024-01-15T00:00:00.000Z' } } }));
    assert.equal(codec.stringifyPlain(rel), '{"collection":"c","id":"a","data":{"$k":1,"at":"2024-01-15T00:00:00.000Z"}}');
  });

  test('a nested undefined stays omitted', () => {
    const rel = new Rel({ collection: 'c', id: 'a', data: { a: 1, b: undefined } });
    assert.equal(codec.stringifyPlain(rel), '{"collection":"c","id":"a","data":{"a":1}}');
  });

  test('toPlain', () => {
    assert.deepEqual(codec.toPlain({ r: new Rel('urn:a:b') }), { r: 'urn:a:b' });
  });
});

describe('conformance', () => {
  test('active by default: Core + References + Error', () => {
    assert.equal(codec.conformance.level, 'Core + References + Error');
    assert.deepEqual(codec.conformance.typeSets, ['References', 'Error']);
    assert.ok(codec.tags.includes('$rel'));
    assert.equal(createCodec({ typeSets: { references: false } }).conformance.level, 'Core + Error');
    assert.equal(createCodec({ typeSets: { references: false, error: false } }).conformance.level, 'Core');
  });

  test('the top-level functions know $rel', () => {
    assert.equal(stringify({ r: new Rel('urn:a:b') }), '{"r":{"$rel":"urn:a:b"}}');
    assert.ok(parse('{"$rel":"urn:a:b"}') instanceof Rel);
  });

  test('the type set', () => {
    assert.equal(references.name, 'references');
    assert.deepEqual(references.types.map((t) => t.tag), ['$rel']);
  });

  test('typeSets.references false: $rel is an unknown tag preserved', () => {
    const core = createCodec({ typeSets: { references: false } });
    const value = core.parse('{"$rel":"urn:a:b"}');
    assert.ok(value instanceof UnknownTag);
    assert.equal(core.stringify(value), '{"$rel":"urn:a:b"}');
  });

  test('the set given in types as well is registered once', () => {
    const both = createCodec({ types: [references, references] });
    assert.equal(both.conformance.level, 'Core + References + Error');
    assert.equal(createCodec({ typeSets: { references: false }, types: [references] }).conformance.level, 'Core + References + Error');
  });
});
