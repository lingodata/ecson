import { assert, harness } from '../../../test-support/harness.ts';
const { describe, test } = harness(import.meta.url);

import { parseLinkHeader } from '../src/index.ts';

const hrefs = (text: string): string[] | undefined => parseLinkHeader(text)?.map((l) => l.href);

describe('parseLinkHeader (RFC 8288 section 3)', () => {
  test('parses a single link without parameters', () => {
    assert.deepEqual(parseLinkHeader('<https://example.com/a>'), [{ href: 'https://example.com/a', params: [] }]);
  });

  test('parses a link with a quoted parameter', () => {
    assert.deepEqual(parseLinkHeader('<https://api.example.com/users/42>; rel="author"'), [
      { href: 'https://api.example.com/users/42', params: [{ name: 'rel', value: 'author' }] },
    ]);
  });

  test('parses the specification example with two links', () => {
    const text = '<https://api.example.com/users/42>; rel="author", <https://api.example.com/users/7>; rel="editor"';
    assert.deepEqual(parseLinkHeader(text), [
      { href: 'https://api.example.com/users/42', params: [{ name: 'rel', value: 'author' }] },
      { href: 'https://api.example.com/users/7', params: [{ name: 'rel', value: 'editor' }] },
    ]);
  });

  test('accepts token values and lowercases parameter names', () => {
    assert.deepEqual(parseLinkHeader('<a>; REL=next; Type=text/html'), undefined); // "/" is not a tchar
    assert.deepEqual(parseLinkHeader('<a>; REL=next; Type="text/html"'), [
      { href: 'a', params: [{ name: 'rel', value: 'next' }, { name: 'type', value: 'text/html' }] },
    ]);
  });

  test('accepts parameters without value', () => {
    assert.deepEqual(parseLinkHeader('<a>; sticky; rel=next'), [
      { href: 'a', params: [{ name: 'sticky', value: undefined }, { name: 'rel', value: 'next' }] },
    ]);
    assert.deepEqual(parseLinkHeader('<a>; sticky ; x'), [
      { href: 'a', params: [{ name: 'sticky', value: undefined }, { name: 'x', value: undefined }] },
    ]);
  });

  test('keeps repeated parameters in order', () => {
    const [link] = parseLinkHeader('<a>; hreflang=en; hreflang=pt')!;
    assert.deepEqual(link!.params, [{ name: 'hreflang', value: 'en' }, { name: 'hreflang', value: 'pt' }]);
  });

  test('allows OWS and BWS around separators and equals', () => {
    assert.deepEqual(parseLinkHeader('<a> ;\trel = "x" ;  title="y"\t,\t<b>'), [
      { href: 'a', params: [{ name: 'rel', value: 'x' }, { name: 'title', value: 'y' }] },
      { href: 'b', params: [] },
    ]);
    assert.deepEqual(hrefs('  <a>,<b>  '), ['a', 'b']);
  });

  test('quoted strings may contain commas, semicolons, angle brackets and escapes', () => {
    const text = '<a>; title="one, two; <three>", <b>; title="say \\"hi\\" \\\\ ok"';
    assert.deepEqual(parseLinkHeader(text), [
      { href: 'a', params: [{ name: 'title', value: 'one, two; <three>' }] },
      { href: 'b', params: [{ name: 'title', value: 'say "hi" \\ ok' }] },
    ]);
  });

  test('quoted-pair may escape any character, and the string may be empty', () => {
    assert.deepEqual(parseLinkHeader('<a>; t="\\a\\ \\\t"; e=""'), [
      { href: 'a', params: [{ name: 't', value: 'a \t' }, { name: 'e', value: '' }] },
    ]);
  });

  test('accepts obs-text up to U+00FF in quoted strings', () => {
    assert.deepEqual(parseLinkHeader('<a>; title="café"'), [{ href: 'a', params: [{ name: 'title', value: 'café' }] }]);
    assert.equal(parseLinkHeader('<a>; title="€"'), undefined);
  });

  test('the URI reference may be relative or empty', () => {
    assert.deepEqual(hrefs('</a/b>; rel=next, <c>, <?q=1>, <#f>, <>'), ['/a/b', 'c', '?q=1', '#f', '']);
    assert.deepEqual(hrefs('<https://x.org/a#b>'), ['https://x.org/a#b']);
  });

  test('empty list elements are allowed (RFC 9110 section 5.6.1)', () => {
    assert.deepEqual(hrefs('<a>,,<b>'), ['a', 'b']);
    assert.deepEqual(hrefs(', ,<a>, ,'), ['a']);
    assert.deepEqual(hrefs(''), []);
    assert.deepEqual(hrefs(' , '), []);
  });

  test('rejects text that is not a link list', () => {
    for (const text of [
      'a',
      'https://example.com/a',
      '<a',
      '<a b>',
      '<a>>',
      'a>',
      '<a> <b>',
      '<a>;',
      '<a>; ',
      '<a>; rel=',
      '<a>; rel= ',
      '<a>; =x',
      '<a>; rel="x',
      '<a>; rel="x\\',
      '<a>; rel="x"y',
      '<a>; rel=x y',
      '<a>; rel=x,y z',
      '<a>; re l=x',
      '<a>; rel=x;;',
      '<a>;; rel=x',
      '<a>, rel=x',
      '<a> rel=x',
      '<a>; rel=x <b>',
      '<a>; rel="x\u0001"',
      '<a>; rel="\n"',
      '<a>; rel=(x)',
      '<a>; rel="x" "y"',
      '<http://[::1>',
      '<%zz>',
      '<a|b>',
      '<a<b>',
    ]) {
      assert.equal(parseLinkHeader(text), undefined, JSON.stringify(text));
    }
  });

  test('rejects non-strings', () => {
    assert.equal(parseLinkHeader(undefined as never), undefined);
    assert.equal(parseLinkHeader(null as never), undefined);
  });

  test('token characters', () => {
    assert.deepEqual(parseLinkHeader("<a>; x!#$%&'*+-.^_`|~09az=t!#$%&'*+-.^_`|~09az"), [
      { href: 'a', params: [{ name: "x!#$%&'*+-.^_`|~09az", value: "t!#$%&'*+-.^_`|~09az" }] },
    ]);
  });

  test('long input is linear', () => {
    const text = '<a>; t="' + 'x\\"'.repeat(30000) + '"';
    const started = Date.now();
    assert.equal(parseLinkHeader(text)?.[0]?.params[0]?.value?.length, 60000);
    assert.equal(parseLinkHeader('<a>,'.repeat(30000))?.length, 30000);
    assert.ok(Date.now() - started < 1000);
  });
});
