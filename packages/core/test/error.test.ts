import { assert, harness } from '../../../test-support/harness.ts';
const { describe, test } = harness(import.meta.url);
import { EcsonError, UnknownTag, createCodec, createErrorSet, defineType, error, parse, stringify } from '@ecson/core';

// The Error type set is active by default.
const codec = createCodec();
const stackCodec = createCodec({ typeSets: { error: { stack: true } } });

function throwsCode(fn: () => unknown, code: string, rule?: string): void {
  assert.throws(fn, (e: unknown) => {
    assert.ok(e instanceof EcsonError, `expected EcsonError, got ${String(e)}`);
    assert.equal(e.code, code);
    if (rule !== undefined) assert.equal(e.rule, rule);
    return true;
  });
}

const malformed = (text: string): void => throwsCode(() => codec.parse(text), 'TYPEDEF_VALIDATE', 'ERROR_FORM');

const NATIVE = ['Error', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError'] as const;

describe('conformance', () => {
  test('active by default: Core + References + Error', () => {
    assert.equal(codec.conformance.level, 'Core + References + Error');
    assert.deepEqual(codec.conformance.typeSets, ['References', 'Error']);
    assert.equal(stackCodec.conformance.level, 'Core + References + Error');
    assert.ok(codec.tags.includes('$error'));
    assert.equal(error.name, 'error');
    assert.equal(createCodec({ typeSets: { error: false } }).conformance.level, 'Core + References');
    assert.equal(createCodec({ typeSets: { error: false }, types: [error] }).conformance.level, 'Core + References + Error');
  });

  test('the top-level functions know $error', () => {
    assert.equal(stringify(new TypeError('x')), '{"$error":{"name":"TypeError","message":"x"}}');
    assert.ok(parse('{"$error":{"name":"RangeError","message":"y"}}') instanceof RangeError);
  });

  test('typeSets.error false: $error is an unknown tag and is preserved', () => {
    const plain = createCodec({ typeSets: { error: false } });
    const text = '{"$error":{"name":"Error","message":"x"}}';
    const value = plain.parse(text);
    assert.ok(value instanceof UnknownTag);
    assert.equal(plain.stringify(value), text);
  });

  test('applications cannot define $error (TAG_RESERVED)', () => {
    throwsCode(() => createCodec({ types: [defineType({ tag: '$error', is: () => false, serialize: () => null, deserialize: () => null })] }), 'TAG_RESERVED');
  });
});

describe('ERROR_FORM: serialize', () => {
  test('each native type: name and message, in this order', () => {
    for (const name of NATIVE) {
      const Ctor = (globalThis as unknown as Record<string, ErrorConstructor>)[name] as ErrorConstructor;
      assert.equal(codec.stringify(new Ctor('boom')), `{"$error":{"name":"${name}","message":"boom"}}`);
    }
  });

  test('message defaults to the empty string', () => {
    assert.equal(codec.stringify(new Error()), '{"$error":{"name":"Error","message":""}}');
  });

  test('cause only when it is an own property, any ECSON value', () => {
    assert.equal(
      codec.stringify(new TypeError('amount must be a string', { cause: new Error('invalid input') })),
      '{"$error":{"name":"TypeError","message":"amount must be a string","cause":{"$error":{"name":"Error","message":"invalid input"}}}}',
    );
    assert.equal(
      codec.stringify(new Error('x', { cause: { at: new Date(0), $kind: 1n } })),
      '{"$error":{"name":"Error","message":"x","cause":{"at":{"$date":"1970-01-01T00:00:00.000Z"},"$$kind":{"$bigint":"1"}}}}',
    );
    assert.equal(codec.stringify(new Error('x', { cause: undefined })), '{"$error":{"name":"Error","message":"x","cause":{"$undefined":true}}}');
  });

  test('AggregateError writes errors', () => {
    const value = new AggregateError([new RangeError('r'), 1, 'two'], 'many');
    assert.equal(
      codec.stringify(value),
      '{"$error":{"name":"AggregateError","message":"many","errors":[{"$error":{"name":"RangeError","message":"r"}},1,"two"]}}',
    );
  });

  test('a custom name and a subclass keep the name; other own enumerable properties go in props', () => {
    class HttpError extends Error {
      override name = 'HttpError';
      code = 404;
    }
    assert.equal(codec.stringify(new HttpError('not found')), '{"$error":{"name":"HttpError","message":"not found","props":{"code":404}}}');
  });

  test('ERROR_PROPS: props are serialized as ECSON and restored as own enumerable properties', () => {
    const value = Object.assign(new Error('file not found'), { code: 'ENOENT', at: new Date(0), $k: 1n, f() {} });
    const text = codec.stringify(value);
    assert.equal(text, '{"$error":{"name":"Error","message":"file not found","props":{"code":"ENOENT","at":{"$date":"1970-01-01T00:00:00.000Z"},"$$k":{"$bigint":"1"}}}}');
    const back = codec.parse(text) as Error & Record<string, unknown>;
    assert.deepEqual(Object.keys(back), ['code', 'at', '$k']);
    assert.equal(back.code, 'ENOENT');
    assert.ok(back.at instanceof Date);
    assert.equal(back.$k, 1n);
    assert.equal(codec.stringify(back), text);
  });

  test('ERROR_PROPS: props with only functions is not written; symbol keys and non-enumerable properties are left out', () => {
    const value = Object.assign(new Error('x'), { f() {}, [Symbol('s')]: 1 });
    Object.defineProperty(value, 'hidden', { value: 1, enumerable: false });
    assert.equal(codec.stringify(value), '{"$error":{"name":"Error","message":"x"}}');
  });

  test('ERROR_PROPS: props that is not an object or is a typed value is malformed', () => {
    for (const props of ['1', '[]', 'null', '{"$date":0}', '{"$acme.x":1}']) {
      throwsCode(() => codec.parse(`{"$error":{"name":"Error","message":"x","props":${props}}}`), 'TYPEDEF_VALIDATE', 'ERROR_FORM');
    }
  });

  test('ERROR_PROPS_KEYS: props with a member name fails; empty props is valid', () => {
    for (const key of ['name', 'message', 'cause', 'errors', 'stack']) {
      throwsCode(() => codec.parse(`{"$error":{"name":"Error","message":"x","props":{"${key}":1}}}`), 'TYPEDEF_VALIDATE', 'ERROR_PROPS_KEYS');
    }
    assert.deepEqual(Object.keys(codec.parse('{"$error":{"name":"Error","message":"x","props":{}}}') as Error), []);
  });

  test('ERROR_PROPS: a __proto__ key in props is an own property', () => {
    const back = codec.parse('{"$error":{"name":"Error","message":"x","props":{"__proto__":{"a":1}}}}') as Error;
    assert.ok(Object.hasOwn(back, '__proto__'));
    assert.equal(Object.getPrototypeOf(back), Error.prototype);
  });

  test('non-string name and message are converted with String', () => {
    const value = new Error('x');
    Object.defineProperty(value, 'name', { value: 42 });
    Object.defineProperty(value, 'message', { value: null });
    assert.equal(codec.stringify(value), '{"$error":{"name":"42","message":"null"}}');
  });

  test('an error that is its own cause fails with CIRCULAR_FAIL', () => {
    const value = new Error('loop');
    value.cause = value;
    throwsCode(() => codec.stringify(value), 'CIRCULAR_FAIL');
  });

  test('errors nested in objects and arrays', () => {
    assert.equal(codec.stringify({ e: [new URIError('u')] }), '{"e":[{"$error":{"name":"URIError","message":"u"}}]}');
  });
});

describe('ERROR_STACK_OPT_IN', () => {
  test('stack is never written by default', () => {
    const value = new Error('x');
    assert.equal(typeof value.stack, 'string');
    assert.equal(codec.stringify(value), '{"$error":{"name":"Error","message":"x"}}');
  });

  test('createErrorSet({ stack: true }) writes stack last', () => {
    const value = new Error('x', { cause: 1 });
    Object.defineProperty(value, 'stack', { value: 'Error: x\n    at f (a.js:1:1)', configurable: true, writable: true });
    assert.equal(stackCodec.stringify(value), '{"$error":{"name":"Error","message":"x","cause":1,"stack":"Error: x\\n    at f (a.js:1:1)"}}');
  });

  test('createErrorSet({ stack: true }) skips a non-string stack', () => {
    const value = new Error('x');
    Object.defineProperty(value, 'stack', { value: undefined, configurable: true, writable: true });
    assert.equal(stackCodec.stringify(value), '{"$error":{"name":"Error","message":"x"}}');
  });

  test('a set from createErrorSet given in types replaces the default one', () => {
    const value = new Error('x');
    Object.defineProperty(value, 'stack', { value: 'Error: x', configurable: true, writable: true });
    const viaTypes = createCodec({ types: [createErrorSet({ stack: true })] });
    assert.equal(viaTypes.stringify(value), '{"$error":{"name":"Error","message":"x","stack":"Error: x"}}');
    assert.equal(createCodec({ typeSets: { error: true } }).stringify(value), '{"$error":{"name":"Error","message":"x"}}');
  });

  test('createErrorSet() and createErrorSet({ stack: false }) behave as error', () => {
    for (const set of [createErrorSet(), createErrorSet({ stack: false })]) {
      assert.equal(createCodec({ types: [set] }).stringify(new Error('x')), '{"$error":{"name":"Error","message":"x"}}');
    }
  });

  test('stack is always read, with or without the option', () => {
    const value = codec.parse('{"$error":{"name":"Error","message":"x","stack":"S"}}') as Error;
    assert.equal(value.stack, 'S');
    const d = Object.getOwnPropertyDescriptor(value, 'stack');
    assert.equal(d?.enumerable, false);
  });
});

describe('ERROR_NATIVE: deserialize', () => {
  test('each native name creates the native type', () => {
    for (const name of NATIVE) {
      const value = codec.parse(`{"$error":{"name":"${name}","message":"m"}}`) as Error;
      const Ctor = (globalThis as unknown as Record<string, ErrorConstructor>)[name] as ErrorConstructor;
      assert.equal(Object.getPrototypeOf(value), Ctor.prototype);
      assert.equal(value.name, name);
      assert.equal(value.message, 'm');
      assert.equal(Object.hasOwn(value, 'name'), false);
      assert.equal(Object.hasOwn(value, 'cause'), false);
    }
  });

  test('AggregateError with errors', () => {
    const value = codec.parse('{"$error":{"name":"AggregateError","message":"m","errors":[{"$error":{"name":"TypeError","message":"t"}},{"$bigint":"5"}]}}') as AggregateError;
    assert.equal(Object.getPrototypeOf(value), AggregateError.prototype);
    assert.equal(value.errors.length, 2);
    assert.ok(value.errors[0] instanceof TypeError);
    assert.equal(value.errors[1], 5n);
  });

  test('ERROR_ERRORS_READ: AggregateError without errors fails; with an empty list it is valid', () => {
    throwsCode(() => codec.parse('{"$error":{"name":"AggregateError","message":"m"}}'), 'TYPEDEF_VALIDATE', 'ERROR_ERRORS_READ');
    throwsCode(() => codec.parse('{"a":[{"$error":{"name":"AggregateError","message":"m","cause":1}}]}'), 'TYPEDEF_VALIDATE', 'ERROR_ERRORS_READ');
    const value = codec.parse('{"$error":{"name":"AggregateError","message":"m","errors":[]}}') as AggregateError;
    assert.ok(value instanceof AggregateError);
    assert.deepEqual(value.errors, []);
    // Another name is not AggregateError: no errors needed.
    assert.ok(codec.parse('{"$error":{"name":"aggregateError","message":"m"}}') instanceof Error);
  });

  test('another name creates an Error with name as own property', () => {
    const value = codec.parse('{"$error":{"name":"HttpError","message":"not found"}}') as Error;
    assert.equal(Object.getPrototypeOf(value), Error.prototype);
    assert.equal(value.name, 'HttpError');
    assert.deepEqual(Object.getOwnPropertyDescriptor(value, 'name'), { value: 'HttpError', writable: true, enumerable: false, configurable: true });
    assert.equal(String(value), 'HttpError: not found');
  });

  test('names are matched exactly (no prototype lookup, case sensitive)', () => {
    for (const name of ['typeerror', 'toString', '__proto__', 'constructor', 'Object']) {
      const value = codec.parse(JSON.stringify({ $error: { name, message: '' } })) as Error;
      assert.equal(Object.getPrototypeOf(value), Error.prototype);
      assert.equal(value.name, name);
    }
  });

  test('cause, including a nested error and typed values', () => {
    const value = codec.parse('{"$error":{"name":"TypeError","message":"a","cause":{"$error":{"name":"Error","message":"b","cause":{"at":{"$date":"1970-01-01T00:00:00.000Z"},"$$k":1}}}}}') as Error;
    assert.ok(value instanceof TypeError);
    const cause = value.cause as Error;
    assert.ok(cause instanceof Error);
    assert.equal(cause.message, 'b');
    const inner = cause.cause as Record<string, unknown>;
    assert.ok(inner.at instanceof Date);
    assert.equal(inner.$k, 1);
    assert.equal(Object.getOwnPropertyDescriptor(value, 'cause')?.enumerable, false);
  });

  test('cause present with null or $undefined stays present', () => {
    const a = codec.parse('{"$error":{"name":"Error","message":"","cause":null}}') as Error;
    assert.equal(Object.hasOwn(a, 'cause'), true);
    assert.equal(a.cause, null);
    const b = codec.parse('{"$error":{"name":"Error","message":"","cause":{"$undefined":true}}}') as Error;
    assert.equal(Object.hasOwn(b, 'cause'), true);
    assert.equal(b.cause, undefined);
  });

  test('ERROR_ERRORS_READ: errors on another name is an own non-enumerable property, written back', () => {
    const value = codec.parse('{"$error":{"name":"HttpError","message":"m","errors":[1]}}') as Error & { errors: unknown[] };
    assert.deepEqual(value.errors, [1]);
    assert.equal(Object.getOwnPropertyDescriptor(value, 'errors')?.enumerable, false);
    const t = codec.parse('{"$error":{"name":"TypeError","message":"m","errors":[]}}') as Error & { errors: unknown[] };
    assert.ok(t instanceof TypeError);
    assert.deepEqual(t.errors, []);
    // The round trip keeps it.
    for (const text of ['{"$error":{"name":"HttpError","message":"m","errors":[1,{"$bigint":"2"}]}}', '{"$error":{"name":"TypeError","message":"m","errors":[]}}']) {
      assert.equal(codec.stringify(codec.parse(text)), text);
    }
  });

  test('ERROR_FORM: errors is written for AggregateError and for any error whose own errors is an array', () => {
    // Enumerable or not; not in props (ERROR_PROPS_KEYS).
    assert.equal(codec.stringify(Object.assign(new RangeError('r'), { errors: [new Error('e')] })), '{"$error":{"name":"RangeError","message":"r","errors":[{"$error":{"name":"Error","message":"e"}}]}}');
    const hidden = new TypeError('t');
    Object.defineProperty(hidden, 'errors', { value: [1n], enumerable: false });
    assert.equal(codec.stringify(Object.assign(hidden, { code: 'E' })), '{"$error":{"name":"TypeError","message":"t","errors":[{"$bigint":"1"}],"props":{"code":"E"}}}');
    // An own errors that is not an array, or an errors array that is not own, is not written.
    assert.equal(codec.stringify(Object.assign(new Error('x'), { errors: 'not a list' })), '{"$error":{"name":"Error","message":"x"}}');
    class Inherited extends Error {}
    Object.defineProperty(Inherited.prototype, 'errors', { value: [1] });
    assert.equal(codec.stringify(new Inherited('i')), '{"$error":{"name":"Error","message":"i"}}');
  });

  test('ERROR_STACK_READ: a received stack replaces the stack of the created error', () => {
    for (const name of ['Error', 'TypeError', 'AggregateError', 'HttpError']) {
      const errors = name === 'AggregateError' ? ',"errors":[]' : '';
      const value = codec.parse(`{"$error":{"name":"${name}","message":"m"${errors},"stack":"sender stack\\n    at x (a.js:1:1)"}}`) as Error;
      assert.equal(value.stack, 'sender stack\n    at x (a.js:1:1)');
    }
    assert.equal((codec.parse('{"$error":{"name":"Error","message":"m","stack":""}}') as Error).stack, '');
  });

  test('members in any order', () => {
    const value = codec.parse('{"$error":{"message":"m","cause":1,"name":"RangeError"}}') as Error;
    assert.ok(value instanceof RangeError);
    assert.equal(value.cause, 1);
  });
});

describe('ERROR_FORM: malformed', () => {
  test('form is not an object', () => {
    for (const form of ['"x"', '1', 'null', '[]', 'true']) malformed(`{"$error":${form}}`);
  });
  test('missing name or message', () => {
    malformed('{"$error":{"message":"x"}}');
    malformed('{"$error":{"name":"Error"}}');
    malformed('{"$error":{}}');
  });
  test('name or message not a string', () => {
    malformed('{"$error":{"name":1,"message":"x"}}');
    malformed('{"$error":{"name":"Error","message":null}}');
    malformed('{"$error":{"name":"Error","message":{"$bigint":"1"}}}');
  });
  test('extra member', () => {
    malformed('{"$error":{"name":"Error","message":"x","code":404}}');
    malformed('{"$error":{"name":"Error","message":"x","__proto__":{}}}');
  });
  test('errors not an array, stack not a string', () => {
    malformed('{"$error":{"name":"AggregateError","message":"x","errors":{}}}');
    malformed('{"$error":{"name":"AggregateError","message":"x","errors":{"$set":[]}}}');
    malformed('{"$error":{"name":"Error","message":"x","stack":1}}');
  });
  test('malformed nested value inside cause fails with its own rule', () => {
    throwsCode(() => codec.parse('{"$error":{"name":"Error","message":"x","cause":{"$bigint":"1.5"}}}'), 'TYPEDEF_VALIDATE', 'TYPE_BIGINT');
  });
  test('the path points inside the form', () => {
    try {
      codec.parse('{"a":{"$error":{"name":"Error","message":"x","cause":{"$bigint":"x"}}}}');
      assert.fail('expected failure');
    } catch (e) {
      assert.ok(e instanceof EcsonError);
      assert.deepEqual(e.path, ['a', '$error', 'cause', '$bigint']);
    }
  });
});

describe('plain JSON form and round trip', () => {
  test('plain form is the serialized form without the tag (PLAIN_FORM_DEFAULT)', () => {
    const value = new TypeError('a', { cause: { at: new Date(0), $k: 1n } });
    assert.equal(codec.stringifyPlain({ e: value }), '{"e":{"name":"TypeError","message":"a","cause":{"at":"1970-01-01T00:00:00.000Z","$k":1}}}');
  });

  test('round trip keeps the form', () => {
    for (const text of [
      '{"$error":{"name":"TypeError","message":"a","cause":{"$error":{"name":"Error","message":"b"}}}}',
      '{"$error":{"name":"AggregateError","message":"m","errors":[{"$error":{"name":"SyntaxError","message":"s"}},{"$$x":1}]}}',
      '{"$error":{"name":"HttpError","message":"not found"}}',
    ]) {
      assert.equal(codec.stringify(codec.parse(text)), text);
    }
  });

  test('stack round trip with the option', () => {
    const text = '{"$error":{"name":"EvalError","message":"e","stack":"EvalError: e"}}';
    assert.equal(stackCodec.stringify(stackCodec.parse(text)), text);
    assert.equal(codec.stringify(codec.parse(text)), '{"$error":{"name":"EvalError","message":"e"}}');
  });
});

describe('priority', () => {
  test('an application type that recognizes an error class wins', () => {
    class HttpError extends Error {
      status: number;
      constructor(status: number) {
        super(`HTTP ${status}`);
        this.status = status;
      }
    }
    const httpType = defineType<HttpError>({
      tag: '$acme.httpError',
      is: (v) => v instanceof HttpError,
      serialize: (v) => v.status,
      deserialize: (form) => new HttpError(form as number),
    });
    const both = createCodec({ types: [error, httpType] });
    assert.equal(both.stringify([new HttpError(404), new Error('x')]), '[{"$acme.httpError":404},{"$error":{"name":"Error","message":"x"}}]');
  });

  test('CLASS_OVER_ERROR: a registered Error subclass is written as $class, other errors keep $error', () => {
    class Problem extends Error {
      code: string;
      constructor(message: string, code: string) {
        super(message);
        this.code = code;
      }
      toJSON() {
        return { message: this.message, code: this.code };
      }
      static fromJSON(value: { message: string; code: string }): Problem {
        return new Problem(value.message, value.code);
      }
    }
    class Plain extends Problem {} // a subclass is not the registered class
    const both = createCodec({ types: [error], classes: { 'acme.Problem': Problem } });
    const text = both.stringify([new Problem('bad', 'E1'), new Error('x'), new Plain('p', 'E2')]);
    assert.equal(
      text,
      '[{"$class":{"ctor":"acme.Problem","value":{"message":"bad","code":"E1"}}},' +
        '{"$error":{"name":"Error","message":"x"}},' +
        '{"$error":{"name":"Error","message":"p","props":{"code":"E2"}}}]',
    );
    const [problem, plain] = both.parse(text) as Error[];
    assert.ok(problem instanceof Problem);
    assert.equal((problem as Problem).code, 'E1');
    assert.ok(!(plain instanceof Problem));
    assert.equal(both.stringifyPlain(new Problem('bad', 'E1')), '{"message":"bad","code":"E1"}');
    // An application type that claims the class still comes first.
    const problemType = defineType<Problem>({
      tag: '$acme.problem',
      is: (v) => v instanceof Problem,
      serialize: (v) => v.code,
      deserialize: (form) => new Problem('', form as string),
    });
    const withType = createCodec({ types: [error, problemType], classes: { 'acme.Problem': Problem } });
    assert.equal(withType.stringify(new Problem('bad', 'E1')), '{"$acme.problem":"E1"}');
  });

  test('only the first error set given is used', () => {
    const c = createCodec({ types: [error, createErrorSet({ stack: true })] });
    assert.equal(c.stringify(new Error('x')), '{"$error":{"name":"Error","message":"x"}}');
  });
});

describe('is', () => {
  test('recognizes native errors and subclasses, not error-like objects', () => {
    const def = error.types[0]!;
    assert.equal(error.types.length, 1);
    assert.equal(def.tag, '$error');
    for (const value of [new Error('x'), new AggregateError([]), new (class extends RangeError {})()]) assert.equal(def.is(value), true);
    for (const value of [{ name: 'Error', message: 'x' }, 'Error', null, undefined, Error]) assert.equal(def.is(value), false);
  });
});

describe('review findings', () => {
  test('a function cause is omitted, as an object member', () => {
    const text = codec.stringify(new Error('x', { cause: () => 1 }));
    assert.equal(text, '{"$error":{"name":"Error","message":"x"}}');
    assert.equal(codec.stringifyPlain(new Error('x', { cause: () => 1 })), '{"name":"Error","message":"x"}');
  });

  test('an error read without stack does not carry the stack of the reader', () => {
    const read = codec.parse('{"$error":{"name":"TypeError","message":"bad"}}') as Error;
    assert.equal(read.stack, 'TypeError: bad');
    assert.equal(stackCodec.stringify(read), '{"$error":{"name":"TypeError","message":"bad","stack":"TypeError: bad"}}');
    assert.equal((codec.parse('{"$error":{"name":"Error","message":""}}') as Error).stack, 'Error');
  });

  test('plain form of a cause with a registered class does not call fromJSON', () => {
    class Money {
      toJSON() { return 5; }
      static fromJSON(v: unknown): Money {
        if (typeof v !== 'string') throw new Error('expects a string');
        return new Money();
      }
    }
    const c = createCodec({ types: [error], classes: { 'acme.Money': Money } });
    assert.equal(c.stringifyPlain(new Error('x', { cause: new Money() })), '{"name":"Error","message":"x","cause":5}');
  });
});
