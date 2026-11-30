import { assert, harness } from '../../../test-support/harness.ts';
const { describe, test } = harness(import.meta.url);

import { isAbsoluteUri, isUri, isUriReference } from '../src/index.ts';

// Valid URIs (RFC 3986 section 3), also valid as URI references.
const validUris = [
  'http://example.com',
  'https://example.com/',
  'https://user:pass@example.com:8080/a/b?x=1&y=2#frag',
  'https://example.com:/empty-port',
  'ftp://ftp.is.co.za/rfc/rfc1808.txt',
  'http://www.ietf.org/rfc/rfc2396.txt',
  'ldap://[2001:db8::7]/c=GB?objectClass?one',
  'mailto:John.Doe@example.com',
  'news:comp.infosystems.www.servers.unix',
  'tel:+1-816-555-1212',
  'telnet://192.0.2.16:80/',
  'urn:oasis:names:specification:docbook:dtd:xml:4.1.2',
  'urn:isbn:9780262033848',
  'urn:uuid:6e8bc430-9c3a-11d9-9669-0800200c9a66',
  'file:///etc/hosts',
  'file:/etc/hosts',
  'a:',
  'a:b',
  'x+y-z.1:opaque',
  'HTTP://EXAMPLE.COM/%7Euser',
  'http://example.com/a%20b',
  'http://example.com/%41%4a%4A',
  'http://[::1]/',
  'http://[::]/',
  'http://[1::]/',
  'http://[2001:db8:85a3:0:0:8a2e:370:7334]/',
  'http://[2001:db8:85a3::8a2e:370:7334]:8080/',
  'http://[::ffff:192.0.2.128]/',
  'http://[64:ff9b::192.0.2.33]/',
  'http://[1:2:3:4:5:6:7::]/',
  'http://[1:2:3:4:5:6:192.168.0.1]/',
  'http://[v1.fe80::a+en1]/',
  'http://[V9F.a:b]/',
  'http://192.168.0.1/',
  'http://999.1.1.1/',
  'http://a_b~c.d-e!$&\'()*+,;=/',
  'http://user%40name@example.com/',
  'http://@example.com/',
  'http://:@example.com/',
  'http://example.com?query',
  'http://example.com#frag',
  'http://example.com/?',
  'http://example.com/#',
  'http://example.com/a?b/c?d#e/f?g',
  'http://example.com/a:b@c',
  'http:',
  'http://',
  'http:///path',
  'scheme://host/p;a=b,c',
];

// Valid relative references only (not URIs).
const validRelativeRefs = [
  '',
  '/',
  '//example.com',
  '//example.com/a',
  '/a/b',
  'a/b',
  'a/b:c',
  './a:b',
  '../x',
  '?q',
  '#f',
  '?q#f',
  'a?b#c',
  'g;x=1/../y',
  '%7E',
  'a@b',
  '/a:b',
];

// Invalid even as URI references.
const invalidReferences = [
  ' ',
  'http://exa mple.com',
  'http://example.com/a b',
  'http://example.com/\t',
  'http://example.com/\n',
  'http://example.com/<a>',
  'http://example.com/"a"',
  'http://example.com/{a}',
  'http://example.com/a|b',
  'http://example.com/a\\b',
  'http://example.com/a^b',
  'http://example.com/a`b',
  'http://example.com/%',
  'http://example.com/%4',
  'http://example.com/%GG',
  'http://example.com/%4g',
  'http://example.com/?a%',
  'http://example.com/#a%zz',
  'http://example.com/a#b#c',
  'http://example.com/é',
  'http://exämple.com/',
  'http://example.com:80a/',
  'http://example.com:-1/',
  'http://a@b@c/',
  'http://[::1/',
  'http://::1]/',
  'http://[::1]x/',
  'http://[::1]:8080x/',
  'http://[:::1]/',
  'http://[1::2::3]/',
  'http://[1:2:3:4:5:6:7:8:9]/',
  'http://[1:2:3:4:5:6:7]/',
  'http://[1:2:3:4:5:6:7:8::]/',
  'http://[12345::]/',
  'http://[g::1]/',
  'http://[:1::2]/',
  'http://[1::2:]/',
  'http://[1.2.3.4::]/',
  'http://[::1.2.3]/',
  'http://[::1.2.3.256]/',
  'http://[::1.2.3.04]/',
  'http://[::ffff:1.2.3.4:5]/',
  'http://[]/',
  'http://[v.a]/',
  'http://[v1.]/',
  'http://[v1]/',
  'http://[vg.a]/',
  'http://[v1.a b]/',
  '1http://example.com',
  '+a:b',
  '-a:b',
  'a_b:c',
  'a b:c',
  ':foo',
  '://example.com',
  ':',
  '://',
  '<http://example.com>',
  'http://example.com>',
  '[::1]',
  'http://[::1]\u0000',
  'http://example.com/é',
  'a/b c',
];

describe('isUri (RFC 3986 section 3)', () => {
  test('accepts valid URIs', () => {
    for (const text of validUris) assert.equal(isUri(text), true, text);
  });

  test('rejects relative references', () => {
    for (const text of validRelativeRefs) assert.equal(isUri(text), false, JSON.stringify(text));
  });

  test('rejects malformed text', () => {
    for (const text of invalidReferences) assert.equal(isUri(text), false, JSON.stringify(text));
  });

  test('rejects non-strings', () => {
    for (const value of [null, undefined, 1, {}, []]) assert.equal(isUri(value as never), false);
  });
});

describe('isAbsoluteUri (RFC 3986 section 4.3)', () => {
  test('accepts URIs without fragment', () => {
    for (const text of validUris.filter((u) => !u.includes('#'))) assert.equal(isAbsoluteUri(text), true, text);
  });

  test('rejects URIs with a fragment', () => {
    for (const text of validUris.filter((u) => u.includes('#'))) assert.equal(isAbsoluteUri(text), false, text);
    assert.equal(isAbsoluteUri('http://example.com#'), false);
  });

  test('rejects relative references and malformed text', () => {
    for (const text of [...validRelativeRefs, ...invalidReferences]) assert.equal(isAbsoluteUri(text), false, JSON.stringify(text));
  });

  test('accepts the URL and URN examples of the specification', () => {
    assert.equal(isAbsoluteUri('urn:isbn:9780262033848'), true);
    assert.equal(isAbsoluteUri('https://example.com/a'), true);
  });
});

describe('isUriReference (RFC 3986 section 4.1)', () => {
  test('accepts URIs and relative references', () => {
    for (const text of [...validUris, ...validRelativeRefs]) assert.equal(isUriReference(text), true, JSON.stringify(text));
  });

  test('rejects malformed text', () => {
    for (const text of invalidReferences) assert.equal(isUriReference(text), false, JSON.stringify(text));
  });

  test('a colon in the first segment of a relative path needs a scheme', () => {
    assert.equal(isUriReference('a:b'), true); // scheme "a"
    assert.equal(isUriReference(':b'), false);
    assert.equal(isUriReference('./a:b'), true);
    assert.equal(isUriReference('1a:b'), false);
  });
});

describe('performance', () => {
  test('long inputs are linear', () => {
    const long = 'http://example.com/' + 'a%20'.repeat(50000) + '?' + 'q/'.repeat(50000);
    const started = Date.now();
    assert.equal(isUri(long), true);
    assert.equal(isUri(long + ' '), false);
    assert.equal(isUri('http://[' + '1:'.repeat(50000) + ']/'), false);
    assert.ok(Date.now() - started < 1000);
  });
});
