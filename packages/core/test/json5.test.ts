import { assert, harness } from '../../../test-support/harness.ts';

const { describe, test } = harness(import.meta.url);
import { EcsonError } from '../src/errors.ts';
import { parseJson5 } from '../src/json5.ts';

function syntaxError(text: string): EcsonError {
  try {
    parseJson5(text);
  } catch (e) {
    assert.ok(e instanceof EcsonError, `expected EcsonError, got ${String(e)}`);
    assert.equal(e.code, 'JSON_SYNTAX');
    assert.match(e.message, /line \d+, column \d+/);
    return e;
  }
  throw new assert.AssertionError({ message: `expected a syntax error for ${JSON.stringify(text)}` });
}

function rejects(text: string): void {
  syntaxError(text);
}

function depthLimit(text: string, maxDepth: number): void {
  assert.throws(
    () => parseJson5(text, { maxDepth }),
    (e: unknown) => e instanceof EcsonError && e.code === 'DEPTH_LIMIT',
  );
}

const j = parseJson5;

describe('json5: literals and whitespace', () => {
  test('null, true, false', () => {
    assert.equal(j('null'), null);
    assert.equal(j('true'), true);
    assert.equal(j('false'), false);
  });

  test('JSON5 whitespace set', () => {
    const ws = '\t\n\v\f\r    ﻿      　';
    assert.deepEqual(j(`${ws}[${ws}1${ws},${ws}2${ws}]${ws}`), [1, 2]);
  });

  test('leading BOM is whitespace', () => {
    assert.equal(j('﻿1'), 1);
  });

  test('line and block comments', () => {
    assert.deepEqual(j('// a\n[1, // b\n2 /* c */, /* d\n e */ 3]// end'), [1, 2, 3]);
    assert.equal(j('/* a */ /** b **/ 1 /**/'), 1);
    assert.equal(j('// ends with CR\r1'), 1);
    assert.equal(j('// ends with LS 1'), 1);
  });

  test('comment markers inside strings are not comments', () => {
    assert.equal(j('"// no"'), '// no');
    assert.equal(j("'/* no */'"), '/* no */');
  });

  test('empty input and only whitespace or comments are errors', () => {
    rejects('');
    rejects('   \n ');
    rejects('// nothing');
    rejects('/* nothing */');
  });

  test('unterminated block comment and stray slash', () => {
    rejects('1 /* oops');
    rejects('/');
    rejects('[1 / 2]');
  });

  test('non-whitespace look-alikes are rejected', () => {
    rejects('​1'); // zero width space is Cf, not Zs
    rejects('\u00851'); // NEL is not JSON5 whitespace
    rejects('᠎1'); // Mongolian vowel separator is Cf in current Unicode
  });
});

describe('json5: numbers', () => {
  const ok: [string, number][] = [
    ['0', 0], ['7', 7], ['-7', -7], ['+7', 7], ['123456789', 123456789],
    ['1.5', 1.5], ['-1.5', -1.5], ['+1.5', 1.5], ['0.5', 0.5],
    ['.5', 0.5], ['-.5', -0.5], ['+.5', 0.5], ['5.', 5], ['-5.', -5], ['+5.', 5], ['0.', 0], ['.0', 0],
    ['1e3', 1000], ['1E3', 1000], ['1e+3', 1000], ['1e-3', 0.001], ['1.5e2', 150], ['5.e2', 500], ['.5e1', 5],
    ['0e0', 0], ['0.0e+0', 0],
    ['0x10', 16], ['0X10', 16], ['-0x10', -16], ['+0x10', 16], ['0xdeadBEEF', 0xdeadbeef], ['0x0', 0],
    ['Infinity', Infinity], ['+Infinity', Infinity], ['-Infinity', -Infinity],
    ['1e400', Infinity], ['-1e400', -Infinity], ['1e-400', 0],
    ['9007199254740993', 9007199254740992],
  ];
  for (const [text, expected] of ok) {
    test(`parses ${text}`, () => {
      const actual = j(text);
      assert.ok(Object.is(actual, expected), `${text} -> ${String(actual)}`);
    });
  }

  test('negative zero', () => {
    assert.ok(Object.is(j('-0'), -0));
    assert.ok(Object.is(j('-0.0'), -0));
    assert.ok(Object.is(j('-.0'), -0));
    assert.ok(Object.is(j('-0x0'), -0));
    assert.ok(Object.is(j('-0e5'), -0));
    assert.ok(Object.is(j('+0'), 0));
    assert.ok(Object.is(j('0'), 0));
  });

  test('NaN in all sign forms', () => {
    assert.ok(Number.isNaN(j('NaN')));
    assert.ok(Number.isNaN(j('+NaN')));
    assert.ok(Number.isNaN(j('-NaN')));
  });

  test('numbers inside containers and followed by commas', () => {
    assert.deepEqual(j('[1,.5,0x1F,-Infinity,]'), [1, 0.5, 31, -Infinity]);
  });

  const bad = [
    '01', '00', '-01', '+01', '0123', '09', '00.5', '0x', '0x_', '0xg', '-0x', '.', '-', '+', '+.', '.e1', '1e', '1e+', '1e-',
    '1ee3', '0b11', '0o17', 'Infinit', 'infinity', 'nan', '- 1', '1_000', '0x1.8', '1.5.2', '--1', '+-1', '1 2', '1a', '0x1g',
    '+Infinity5', 'NaN1', '0xe+1', '[0x1p3]',
  ];
  for (const text of bad) {
    test(`rejects ${JSON.stringify(text)}`, () => rejects(text));
  }
});

describe('json5: strings', () => {
  test('double and single quoted', () => {
    assert.equal(j('"abc"'), 'abc');
    assert.equal(j("'abc'"), 'abc');
    assert.equal(j('""'), '');
    assert.equal(j("''"), '');
    assert.equal(j(`'say "hi"'`), 'say "hi"');
    assert.equal(j(`"it's"`), "it's");
  });

  test('simple escapes', () => {
    assert.equal(j("\"\\' \\\" \\\\ \\b \\f \\n \\r \\t \\v \\0\""), '\' " \\ \b \f \n \r \t \v \0');
    assert.equal(j("'\\' \\\" \\\\'"), '\' " \\');
  });

  test('\\0 not followed by a digit', () => {
    assert.equal(j('"\\0a"'), '\0a');
    rejects('"\\00"');
    rejects('"\\01"');
    rejects('"\\09"');
  });

  test('hex and unicode escapes', () => {
    assert.equal(j('"\\x41\\x7a\\xFF"'), 'Azÿ');
    assert.equal(j('"Aé€"'), 'Aé€');
    assert.equal(j('"😀"'), '\u{1F600}');
    assert.equal(j('"\\ud800"'), '\ud800');
  });

  test('invalid hex and unicode escapes', () => {
    rejects('"\\x"');
    rejects('"\\x4"');
    rejects('"\\x4g"');
    rejects('"\\u"');
    rejects('"\\u123"');
    rejects('"\\u12G4"');
    rejects('"\\u{41}"');
  });

  test('line continuations: LF, CR, CRLF, LS, PS', () => {
    assert.equal(j('"a\\\nb"'), 'ab');
    assert.equal(j('"a\\\rb"'), 'ab');
    assert.equal(j('"a\\\r\nb"'), 'ab');
    assert.equal(j('"a\\ b"'), 'ab');
    assert.equal(j('"a\\ b"'), 'ab');
    assert.equal(j("'a\\\n'"), 'a');
  });

  test('other escaped characters stand for themselves', () => {
    assert.equal(j('"\\a\\c\\d\\e\\/\\q\\z\\é"'), 'acde/qzé');
  });

  test('escaped digits 1 to 9 are errors', () => {
    for (let d = 1; d <= 9; d++) rejects(`"\\${d}"`);
  });

  test('U+2028 and U+2029 allowed unescaped', () => {
    assert.equal(j('"a b c"'), 'a b c');
  });

  test('other control characters allowed unescaped', () => {
    assert.equal(j('"a\tb\u0001c"'), 'a\tb\u0001c');
  });

  test('unescaped LF or CR is an error', () => {
    rejects('"a\nb"');
    rejects('"a\rb"');
    rejects("'a\r\nb'");
  });

  test('unterminated strings and mismatched quotes', () => {
    rejects('"abc');
    rejects("'abc");
    rejects(`"abc'`);
    rejects('"abc\\');
    rejects('"');
  });

  test('non-BMP characters are kept intact', () => {
    assert.equal(j('"\u{1F600}x"'), '\u{1F600}x');
  });
});

describe('json5: arrays', () => {
  test('empty, simple, nested', () => {
    assert.deepEqual(j('[]'), []);
    assert.deepEqual(j('[ ]'), []);
    assert.deepEqual(j('[1,2,3]'), [1, 2, 3]);
    assert.deepEqual(j('[[],[[]],[1,[2]]]'), [[], [[]], [1, [2]]]);
  });

  test('trailing comma', () => {
    assert.deepEqual(j('[1,]'), [1]);
    assert.deepEqual(j('[1,2,]'), [1, 2]);
    assert.deepEqual(j('[[1,],]'), [[1]]);
    assert.deepEqual(j('[1 , /* c */ ]'), [1]);
  });

  test('errors', () => {
    rejects('[,]');
    rejects('[,1]');
    rejects('[1,,2]');
    rejects('[1,,]');
    rejects('[1 2]');
    rejects('[');
    rejects('[1');
    rejects('[1,');
    rejects(']');
    rejects('[1}');
    rejects('[1]]');
  });
});

describe('json5: objects', () => {
  test('empty, simple, nested', () => {
    assert.deepEqual(j('{}'), {});
    assert.deepEqual(j('{ }'), {});
    assert.deepEqual(j('{"a":1,"b":{"c":[2]}}'), { a: 1, b: { c: [2] } });
  });

  test('trailing comma', () => {
    assert.deepEqual(j('{a:1,}'), { a: 1 });
    assert.deepEqual(j('{a:1,b:2, // c\n}'), { a: 1, b: 2 });
  });

  test('quoted keys, single and double', () => {
    assert.deepEqual(j(`{'a b':1,"c\\n":2}`), { 'a b': 1, 'c\n': 2 });
    assert.deepEqual(j(`{"":1}`), { '': 1 });
  });

  test('unquoted keys: IdentifierName', () => {
    assert.deepEqual(j('{a:1,$:2,_:3,a1:4,$a_b:5,while:6,null:7,true:8,NaN:9,Infinity:10}'), {
      a: 1, $: 2, _: 3, a1: 4, $a_b: 5, while: 6, null: 7, true: 8, NaN: 9, Infinity: 10,
    });
  });

  test('unquoted keys: Unicode ID_Start, ID_Continue, ZWNJ, ZWJ', () => {
    assert.deepEqual(j('{ümlåût:1,日本語:2,Ωmega:3,a\u200cb:4,a\u200db:5,\u2160x:6,x\u0301:7}'), {
      'ümlåût': 1, '日本語': 2, 'Ωmega': 3, 'a\u200cb': 4, 'a\u200db': 5, '\u2160x': 6, 'x\u0301': 7,
    });
    assert.deepEqual(j('{\u{1D4D0}b:1}'), { '\u{1D4D0}b': 1 });
  });

  test('unquoted keys: \\u escapes', () => {
    assert.deepEqual(j('{sig\\u03A3ma:1,\\u0061b:2,c\\u0064:3}'), { 'sig\u03A3ma': 1, ab: 2, cd: 3 });
    assert.deepEqual(j('{\\u0061:1}'), { a: 1 });
    assert.deepEqual(j('{a\\u200c:1}'), { 'a\u200c': 1 });
  });

  test('invalid unquoted keys', () => {
    rejects('{1a:1}');
    rejects('{1:1}');
    rejects('{-a:1}');
    rejects('{a-b:1}');
    rejects('{a b:1}');
    rejects('{a.b:1}');
    rejects('{@:1}');
    rejects('{1:1}'); // escaped digit is not ID_Start
    rejects('{a-:1}'); // escaped hyphen is not ID_Continue
    rejects('{\\x61:1}');
    rejects('{\\u00:1}');
    rejects('{a\\n:1}');
    rejects('{[a]:1}');
    rejects('{\u200cb:1}'); // ZWNJ is not ID_Start
  });

  test('errors', () => {
    rejects('{,}');
    rejects('{a:1,,}');
    rejects('{a:1 b:2}');
    rejects('{a 1}');
    rejects('{a}');
    rejects('{a:}');
    rejects('{a::1}');
    rejects('{:1}');
    rejects('{a:1');
    rejects('{a:1,');
    rejects('{');
    rejects('}');
    rejects('{a:1]');
    rejects('{"a"}');
    rejects('{"a" 1}');
  });

  test('__proto__ becomes an own property and never pollutes', () => {
    const quoted = j('{"__proto__": {"polluted": true}, "x": 1}') as Record<string, unknown>;
    assert.ok(Object.hasOwn(quoted, '__proto__'));
    assert.deepEqual(Object.keys(quoted), ['__proto__', 'x']);
    assert.equal(Object.getPrototypeOf(quoted), Object.prototype);
    assert.equal(({} as Record<string, unknown>)['polluted'], undefined);
    assert.equal((quoted as { polluted?: unknown }).polluted, undefined);
    assert.deepEqual(quoted['__proto__'], { polluted: true });
    const bare = j('{__proto__: 1}') as Record<string, unknown>;
    assert.ok(Object.hasOwn(bare, '__proto__'));
    assert.equal(Object.getPrototypeOf(bare), Object.prototype);
    const nested = j('[{"__proto__": []}]') as Record<string, unknown>[];
    assert.ok(Object.hasOwn(nested[0] as object, '__proto__'));
    assert.equal(Object.getPrototypeOf(nested[0]), Object.prototype);
  });

  test('duplicate keys: last value wins, first position kept', () => {
    const parsed = j('{"a":1,"b":2,"a":3}');
    assert.deepEqual(parsed, { a: 3, b: 2 });
    assert.deepEqual(Object.keys(parsed as object), Object.keys(JSON.parse('{"a":1,"b":2,"a":3}')));
    assert.deepEqual(Object.keys(parsed as object), ['a', 'b']);
    assert.deepEqual(Object.keys(j("{a:1,'b':2,\"a\":3,\\u0062:4}") as object), ['a', 'b']);
    const dupProto = j('{"__proto__":1,"y":2,"__proto__":3}') as Record<string, unknown>;
    assert.deepEqual(Object.keys(dupProto), ['__proto__', 'y']);
    assert.equal(dupProto['__proto__'], 3);
  });

  test('integer-like keys follow JSON.parse ordering', () => {
    const text = '{"b":1,"2":2,"1":3,"a":4}';
    assert.deepEqual(Object.keys(j(text) as object), Object.keys(JSON.parse(text)));
  });
});

describe('json5: documents and trailing content', () => {
  test('values at the top level with surrounding whitespace', () => {
    assert.equal(j('  \n"x"\n '), 'x');
  });

  test('trailing garbage is an error', () => {
    rejects('1 2');
    rejects('[] []');
    rejects('{} x');
    rejects('null,');
    rejects('"a" "b"');
    rejects('true false');
    rejects('1 /* c */ x');
  });

  test('unknown tokens', () => {
    rejects('undefined');
    rejects('nul');
    rejects('tru');
    rejects('True');
    rejects('NULL');
    rejects('@');
    rejects('`x`');
    rejects('#');
  });

  test('a realistic document', () => {
    assert.deepEqual(
      j(`// config
      {
        name: 'x', // inline
        list: [1, 2, 3,],
        /* block */ nested: { 'k': +1.5, hex: 0xFF, },
      }`),
      { name: 'x', list: [1, 2, 3], nested: { k: 1.5, hex: 255 } },
    );
  });
});

describe('json5: error positions', () => {
  test('line and column of the error (1 based)', () => {
    assert.match(syntaxError('{\n  a: 1,\n  b: ?\n}').message, /line 3, column 6/);
  });

  test('first line', () => {
    assert.match(syntaxError('[1, @]').message, /line 1, column 5/);
  });

  test('CRLF counts as one line break', () => {
    assert.match(syntaxError('[\r\n1,\r\n@]').message, /line 3, column 1/);
  });

  test('CR, LS and PS count as line breaks', () => {
    assert.match(syntaxError('[\r1, @]').message, /line 3, column 1/);
    assert.match(syntaxError('[\n1,  @]').message, /line 3, column 2/);
  });

  test('empty input', () => {
    assert.match(syntaxError('').message, /line 1, column 1/);
  });

  test('trailing garbage position', () => {
    assert.match(syntaxError('{}\n  x').message, /line 2, column 3/);
  });

  test('unterminated string reports where it starts', () => {
    assert.match(syntaxError('[\n "abc').message, /line 2, column 2/);
  });

  test('error object carries the syntax category', () => {
    assert.equal(syntaxError('[').category, 'syntax');
  });

  test('truncated inputs always give JSON_SYNTAX', () => {
    for (const text of ['[', '{', '"', '/*', '\\', '{a', '{a:', '[1,', '0x', '.', '-', '{"a"', '{a\\u12']) rejects(text);
  });
});

describe('json5: depth', () => {
  const nest = (n: number): string => '['.repeat(n) + ']'.repeat(n);

  test('scalars have depth 0 and containers depth 1', () => {
    assert.equal(parseJson5('1', { maxDepth: 0 }), 1);
    assert.equal(parseJson5('"x"', { maxDepth: 0 }), 'x');
    assert.deepEqual(parseJson5('[]', { maxDepth: 1 }), []);
    assert.deepEqual(parseJson5('{}', { maxDepth: 1 }), {});
  });

  test('exceeding maxDepth throws DEPTH_LIMIT', () => {
    for (const text of ['[]', '{}', '[1]', '{a:1}']) depthLimit(text, 0);
    depthLimit('[[1]]', 1);
    depthLimit('{a:{b:{}}}', 2);
    depthLimit('[{a:[]}]', 2);
  });

  test('depth exactly at the limit is accepted', () => {
    assert.deepEqual(parseJson5('[[1]]', { maxDepth: 2 }), [[1]]);
    assert.deepEqual(parseJson5('{a:{b:{}}}', { maxDepth: 3 }), { a: { b: {} } });
    assert.deepEqual(parseJson5('[1,[2],[[3]]]', { maxDepth: 3 }), [1, [2], [[3]]]);
  });

  test('siblings do not accumulate depth', () => {
    assert.deepEqual(parseJson5('[[],[],[],{}]', { maxDepth: 2 }), [[], [], [], {}]);
  });

  test('default maxDepth is unlimited', () => {
    assert.ok(Array.isArray(parseJson5(nest(5000))));
  });

  test('100000 levels deep arrays do not overflow the stack', () => {
    const n = 100000;
    let v = parseJson5(nest(n)) as unknown[];
    let depth = 1;
    while (v.length === 1) {
      v = v[0] as unknown[];
      depth++;
    }
    assert.equal(depth, n);
    assert.equal(v.length, 0);
  });

  test('100000 levels deep objects do not overflow the stack', () => {
    const n = 100000;
    let v = parseJson5('{' + 'a:{'.repeat(n - 1) + '}'.repeat(n)) as Record<string, unknown>;
    let depth = 1;
    while ('a' in v) {
      v = v['a'] as Record<string, unknown>;
      depth++;
    }
    assert.equal(depth, n);
  });

  test('100000 levels deep but limited: DEPTH_LIMIT, not a crash', () => {
    depthLimit(nest(100000), 64);
  });

  test('100000 levels deep unterminated is a syntax error', () => {
    rejects('['.repeat(100000));
  });
});

describe('json5: plain JSON agrees with JSON.parse', () => {
  const documents = [
    'null', 'true', 'false', '0', '-0', '1', '-1', '1.5', '-1.5e10', '1E+2', '1e-2', '123456789012345678901234567890',
    '""', '"a"', '"\\"\\\\\\/\\b\\f\\n\\r\\t"', '"\\u0041\\ud83d\\ude00"', '"é \u{1F600}"',
    '[]', '[ ]', '[1]', '[1,2,3]', '[null,true,false]', '[[],[[]],{}]', '[ 1 , 2 ]',
    '{}', '{ }', '{"a":1}', '{"a":1,"b":[1,2,{"c":null}]}', '{"":""}', '{"a b":"c d"}', '{"a":1,"a":2}',
    '{"__proto__":1}', '{"1":1,"0":2,"b":3}', ' \t\r\n[ 1 ,\n 2 ] \n',
    '{"a":{"b":{"c":{"d":[[[[1]]]]}}}}', '[1.0,2.50,0.0,-0.0]', '"\\u2028\\u2029"',
  ];
  for (const text of documents) {
    test(`same as JSON.parse: ${JSON.stringify(text).slice(0, 60)}`, () => {
      const expected: unknown = JSON.parse(text);
      const actual = parseJson5(text);
      assert.deepEqual(actual, expected); // strict: distinguishes -0 from 0
      assert.equal(JSON.stringify(actual), JSON.stringify(expected));
      if (typeof expected === 'object' && expected !== null) {
        assert.deepEqual(Object.keys(actual as object), Object.keys(expected));
      }
    });
  }

  test('round trip of a generated document', () => {
    const doc = { a: [1, 2.5, -3e-7, 'x\ny', null, true, { z: [] }], b: { c: { d: 'é€\u{1F600}' } }, '': 0 };
    assert.deepEqual(parseJson5(JSON.stringify(doc)), doc);
    assert.deepEqual(parseJson5(JSON.stringify(doc, null, 2)), doc);
  });

  test('invalid JSON texts that JSON5 also rejects', () => {
    for (const text of ['{"a":1 "b":2}', '[1 2]', '{"a"}', '[', '{"a":}', 'tru']) {
      assert.throws(() => JSON.parse(text));
      rejects(text);
    }
  });

  test('numeric literals evaluate like Number()', () => {
    for (const text of ['0.1', '1e21', '1.7976931348623157e308', '5e-324', '123.456', '0xFF', '1E3']) {
      assert.ok(Object.is(parseJson5(text), Number(text)), text);
    }
  });
});

// Files of https://github.com/json5/json5-tests (.json/.json5 are valid, .js/.txt invalid).
const OFFICIAL_VALID: [string, string][] = [
  ['arrays/empty-array.json', "[]"],
  ['arrays/regular-array.json', "[\n    true,\n    false,\n    null\n]"],
  ['arrays/trailing-comma-array.json5', "[\n    null,\n]"],
  ['comments/block-comment-following-array-element.json5', "[\n    false\n    /*\n        true\n    */\n]"],
  ['comments/block-comment-following-top-level-value.json5', "null\n/*\n    Some non-comment top-level value is needed;\n    we use null above.\n*/"],
  ['comments/block-comment-in-string.json', "\"This /* block comment */ isn't really a block comment.\""],
  ['comments/block-comment-preceding-top-level-value.json5', "/*\n    Some non-comment top-level value is needed;\n    we use null below.\n*/\nnull"],
  ['comments/block-comment-with-asterisks.json5', "/**\n * This is a JavaDoc-like block comment.\n * It contains asterisks inside of it.\n * It might also be closed with multiple asterisks.\n * Like this:\n **/\ntrue"],
  ['comments/inline-comment-following-array-element.json5', "[\n    false   // true\n]"],
  ['comments/inline-comment-following-top-level-value.json5', "null // Some non-comment top-level value is needed; we use null here."],
  ['comments/inline-comment-in-string.json', "\"This inline comment // isn't really an inline comment.\""],
  ['comments/inline-comment-preceding-top-level-value.json5', "// Some non-comment top-level value is needed; we use null below.\nnull"],
  ['comments/irregular-block-comment.json', "true\n/*/* This message is inside comment; it is not a nested comment. /*/\n"],
  ['misc/readme-example.json5', "{\n    foo: 'bar',\n    while: true,\n\n    this: 'is a \\\nmulti-line string',\n\n    // this is an inline comment\n    here: 'is another', // inline comment\n\n    /* this is a block comment\n       that continues on another line */\n\n    hex: 0xDEADbeef,\n    half: .5,\n    delta: +10,\n    to: Infinity,   // and beyond!\n\n    finally: 'a trailing comma',\n    oh: [\n        \"we shouldn't forget\",\n        'arrays can have',\n        'trailing commas too',\n    ],\n}\n"],
  ['misc/valid-whitespace.json5', "{\n \f   // An invalid form feed character (\\x0c) has been entered before this comment.\n    // Be careful not to delete it.\n  \"a\": true\n}\n"],
  ['new-lines/comment-cr.json5', "{\r    // This comment is terminated with `\\r`.\r}\r"],
  ['new-lines/comment-crlf.json5', "{\r\n    // This comment is terminated with `\\r\\n`.\r\n}\r\n"],
  ['new-lines/comment-lf.json5', "{\n    // This comment is terminated with `\\n`.\n}\n"],
  ['new-lines/escaped-cr.json5', "{\r    // the following string contains an escaped `\\r`\r    a: 'line 1 \\\rline 2'\r}\r"],
  ['new-lines/escaped-crlf.json5', "{\r\n    // the following string contains an escaped `\\r\\n`\r\n    a: 'line 1 \\\r\nline 2'\r\n}\r\n"],
  ['new-lines/escaped-lf.json5', "{\n    // the following string contains an escaped `\\n`\n    a: 'line 1 \\\nline 2'\n}\n"],
  ['numbers/float-leading-decimal-point.json5', ".5\n"],
  ['numbers/float-leading-zero.json', "0.5\n"],
  ['numbers/float-trailing-decimal-point-with-integer-exponent.json5', "5.e4\n"],
  ['numbers/float-trailing-decimal-point.json5', "5.\n"],
  ['numbers/float-with-integer-exponent.json', "1.2e3\n"],
  ['numbers/float.json', "1.2\n"],
  ['numbers/hexadecimal-lowercase-letter.json5', "0xc8\n"],
  ['numbers/hexadecimal-uppercase-x.json5', "0XC8\n"],
  ['numbers/hexadecimal-with-integer-exponent.json5', "0xc8e4\n"],
  ['numbers/hexadecimal.json5', "0xC8\n"],
  ['numbers/infinity.json5', "Infinity\n"],
  ['numbers/integer-with-integer-exponent.json', "2e23\n"],
  ['numbers/integer-with-negative-integer-exponent.json', "2e-23\n"],
  ['numbers/integer-with-negative-zero-integer-exponent.json', "5e-0\n"],
  ['numbers/integer-with-positive-integer-exponent.json', "1e+2\n"],
  ['numbers/integer-with-positive-zero-integer-exponent.json', "5e+0\n"],
  ['numbers/integer-with-zero-integer-exponent.json', "5e0\n"],
  ['numbers/integer.json', "15\n"],
  ['numbers/nan.json5', "NaN\n"],
  ['numbers/negative-float-leading-decimal-point.json5', "-.5\n"],
  ['numbers/negative-float-leading-zero.json', "-0.5\n"],
  ['numbers/negative-float-trailing-decimal-point.json5', "-5.\n"],
  ['numbers/negative-float.json', "-1.2\n"],
  ['numbers/negative-hexadecimal.json5', "-0xC8\n"],
  ['numbers/negative-infinity.json5', "-Infinity\n"],
  ['numbers/negative-integer.json', "-15\n"],
  ['numbers/negative-zero-float-leading-decimal-point.json5', "-.0\n"],
  ['numbers/negative-zero-float-trailing-decimal-point.json5', "-0.\n"],
  ['numbers/negative-zero-float.json', "-0.0\n"],
  ['numbers/negative-zero-hexadecimal.json5', "-0x0\n"],
  ['numbers/negative-zero-integer.json', "-0\n"],
  ['numbers/positive-float-leading-decimal-point.json5', "+.5\n"],
  ['numbers/positive-float-leading-zero.json5', "+0.5\n"],
  ['numbers/positive-float-trailing-decimal-point.json5', "+5.\n"],
  ['numbers/positive-float.json5', "+1.2\n"],
  ['numbers/positive-hexadecimal.json5', "+0xC8\n"],
  ['numbers/positive-infinity.json5', "+Infinity\n"],
  ['numbers/positive-integer.json5', "+15\n"],
  ['numbers/positive-zero-float-leading-decimal-point.json5', "+.0\n"],
  ['numbers/positive-zero-float-trailing-decimal-point.json5', "+0.\n"],
  ['numbers/positive-zero-float.json5', "+0.0\n"],
  ['numbers/positive-zero-hexadecimal.json5', "+0x0\n"],
  ['numbers/positive-zero-integer.json5', "+0\n"],
  ['numbers/zero-float-leading-decimal-point.json5', ".0\n"],
  ['numbers/zero-float-trailing-decimal-point.json5', "0.\n"],
  ['numbers/zero-float.json', "0.0\n"],
  ['numbers/zero-hexadecimal.json5', "0x0\n"],
  ['numbers/zero-integer-with-integer-exponent.json', "0e23\n"],
  ['numbers/zero-integer.json', "0\n"],
  ['objects/duplicate-keys.json', "{\n    \"a\": true,\n    \"a\": false\n}\n"],
  ['objects/empty-object.json', "{}"],
  ['objects/reserved-unquoted-key.json5', "{\n    while: true\n}"],
  ['objects/single-quoted-key.json5', "{\n    'hello': \"world\"\n}"],
  ['objects/trailing-comma-object.json5', "{\n    \"foo\": \"bar\",\n}"],
  ['objects/unquoted-keys.json5', "{\n    hello: \"world\",\n    _: \"underscore\",\n    $: \"dollar sign\",\n    one1: \"numerals\",\n    _$_: \"multiple symbols\",\n    $_$hello123world_$_: \"mixed\"\n}"],
  ['strings/escaped-single-quoted-string.json5', "'I can\\'t wait'"],
  ['strings/multi-line-string.json5', "'hello\\\n world'"],
  ['strings/single-quoted-string.json5', "'hello world'"],
  ['todo/unicode-escaped-unquoted-key.json5', "{\n    sig\\u03A3ma: \"the sum of all things\"\n}"],
  ['todo/unicode-unquoted-key.json5', "{\n    ümlåût: \"that's not really an ümlaüt, but this is\"\n}"],
];

const OFFICIAL_INVALID: [string, string][] = [
  ['arrays/leading-comma-array.js', "[\n    ,null\n]"],
  ['arrays/lone-trailing-comma-array.js', "[\n    ,\n]"],
  ['arrays/no-comma-array.txt', "[\n    true\n    false\n]"],
  ['comments/top-level-block-comment.txt', "/*\n    This should fail;\n    comments cannot be the only top-level value.\n*/"],
  ['comments/top-level-inline-comment.txt', "// This should fail; comments cannot be the only top-level value."],
  ['comments/unterminated-block-comment.txt', "true\n/*\n    This block comment doesn't terminate.\n    There was a legitimate value before this,\n    but this is still invalid JS/JSON5.\n"],
  ['misc/empty.txt', ""],
  ['numbers/hexadecimal-empty.txt', "0x\n"],
  ['numbers/integer-with-float-exponent.txt', "1e2.3\n"],
  ['numbers/integer-with-hexadecimal-exponent.txt', "1e0x4\n"],
  ['numbers/integer-with-negative-float-exponent.txt', "1e-2.3\n"],
  ['numbers/integer-with-negative-hexadecimal-exponent.txt', "1e-0x4\n"],
  ['numbers/integer-with-positive-float-exponent.txt', "1e+2.3\n"],
  ['numbers/integer-with-positive-hexadecimal-exponent.txt', "1e+0x4\n"],
  ['numbers/lone-decimal-point.txt', ".\n"],
  ['numbers/negative-noctal.js', "-098\n"],
  ['numbers/negative-octal.txt', "-0123\n"],
  ['numbers/negative-zero-octal.txt', "-00\n"],
  ['numbers/noctal-with-leading-octal-digit.js', "0780\n"],
  ['numbers/noctal.js', "080\n"],
  ['numbers/octal.txt', "010\n"],
  ['numbers/positive-noctal.js', "+098\n"],
  ['numbers/positive-octal.txt', "+0123\n"],
  ['numbers/positive-zero-octal.txt', "+00\n"],
  ['numbers/zero-octal.txt', "00\n"],
  ['objects/illegal-unquoted-key-number.txt', "{\n    10twenty: \"ten twenty\"\n}"],
  ['objects/illegal-unquoted-key-symbol.txt', "{\n    multi-word: \"multi-word\"\n}"],
  ['objects/leading-comma-object.txt', "{\n    ,\"foo\": \"bar\"\n}"],
  ['objects/lone-trailing-comma-object.txt', "{\n    ,\n}"],
  ['objects/no-comma-object.txt', "{\n    \"foo\": \"bar\"\n    \"hello\": \"world\"\n}"],
  ['strings/unescaped-multi-line-string.txt', "\"foo\nbar\"\n"],
];

describe('json5: official json5-tests, valid inputs', () => {
  for (const [name, text] of OFFICIAL_VALID) {
    test(name, () => {
      const actual = parseJson5(text);
      // irregular-block-comment.json holds a comment, so it is not plain JSON despite its extension
      if (name.endsWith('.json') && name !== 'comments/irregular-block-comment.json') assert.deepEqual(actual, JSON.parse(text));
    });
  }

  test('expected values of selected .json5 files', () => {
    const byName = new Map(OFFICIAL_VALID);
    const get = (n: string) => parseJson5(byName.get(n) as string);
    assert.deepEqual(get('arrays/trailing-comma-array.json5'), [null]);
    assert.deepEqual(get('comments/block-comment-following-array-element.json5'), [false]);
    assert.equal(get('comments/block-comment-with-asterisks.json5'), true);
    assert.equal(get('comments/irregular-block-comment.json'), true);
    assert.deepEqual(get('comments/inline-comment-following-array-element.json5'), [false]);
    assert.equal(get('strings/single-quoted-string.json5'), 'hello world');
    for (const nl of ['cr', 'crlf', 'lf']) {
      assert.deepEqual(get(`new-lines/escaped-${nl}.json5`), { a: 'line 1 line 2' });
      assert.deepEqual(get(`new-lines/comment-${nl}.json5`), {});
    }
    assert.deepEqual(get('todo/unicode-escaped-unquoted-key.json5'), { 'sigΣma': 'the sum of all things' });
    assert.deepEqual(get('todo/unicode-unquoted-key.json5'), { 'ümlåût': "that's not really an ümlaüt, but this is" });
    assert.deepEqual(get('misc/valid-whitespace.json5'), { a: true });
    assert.deepEqual(get('misc/readme-example.json5'), {
      foo: 'bar',
      while: true,
      this: 'is a multi-line string',
      here: 'is another',
      hex: 0xdeadbeef,
      half: 0.5,
      delta: 10,
      to: Infinity,
      finally: 'a trailing comma',
      oh: ["we shouldn't forget", 'arrays can have', 'trailing commas too'],
    });
  });
});

describe('json5: official json5-tests, invalid inputs', () => {
  for (const [name, text] of OFFICIAL_INVALID) {
    test(name, () => rejects(text));
  }
});
