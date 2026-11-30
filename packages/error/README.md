# @ecson/error

The official error type set of [ECSON](../../spec/README.md) (spec section 4.3): ECMAScript error objects, serialized under the tag `$error` and read back as native errors.

The package is standard ECMAScript only and depends only on `@ecson/core`.

## Install

```sh
npm install @ecson/core @ecson/error
```

ESM only, Node >= 24.

## Conformance

Used together with `@ecson/core`, an implementation conforms to **Core + Error** (`CONFORMANCE_DECLARE`):

```ts
import { createCodec } from '@ecson/core';
import { error } from '@ecson/error';

const codec = createCodec({ types: [error] });
codec.conformance.level; // 'Core + Error'
```

The set has one tag, `$error`. Without the set, `$error` is an unknown tag and is preserved (spec section 7); applications cannot define it (`TAG_RESERVED`).

## Usage

```ts
import { createCodec } from '@ecson/core';
import { error } from '@ecson/error';

const codec = createCodec({ types: [error] });

const text = codec.stringify(new TypeError('amount must be a string', { cause: new Error('invalid input') }));
// {"$error":{"name":"TypeError","message":"amount must be a string",
//  "cause":{"$error":{"name":"Error","message":"invalid input"}}}}

const back = codec.parse(text) as TypeError;
back instanceof TypeError; // true
(back.cause as Error).message; // 'invalid input'

codec.stringifyPlain({ failure: new RangeError('too big') });
// {"failure":{"name":"RangeError","message":"too big"}}
```

## API

- `error`: the type set (`TypeSet` named `error`), without stack traces. Pass it in `createCodec({ types: [error] })`.
- `createErrorSet(options?)`: creates the same set. With `{ stack: true }`, `stack` is serialized (see below). `createErrorSet()` behaves as `error`.

## Form

`{ "$error": { "name": <string>, "message": <string>, "cause"?: <ECSON value>, "errors"?: [<ECSON value>, ...], "stack"?: <string>, "props"?: { <key>: <ECSON value>, ... } } }` (`ERROR_FORM`).

Writing:

- Any value for which `Error.isError` is true (or `instanceof Error` on runtimes without `Error.isError`) is an error, subclasses included, except an `Error` subclass registered in the codec option `classes`, which is written as `$class` (`CLASS_OVER_ERROR`). Objects that only look like errors, such as `{ name, message }`, are not.
- Members are written in the order `name`, `message`, `cause`, `errors`, `stack`, `props`. A `name` or `message` that is not a string is converted with `String()`.
- `cause` is written only when it is an own property of the error, whatever its value (`undefined` becomes `{ "$undefined": true }`). It is any ECSON value: other errors, dates, objects with keys starting with `$` (escaped as usual).
- `errors` is written for `AggregateError` instances, each item as an ECSON value, and for any other error whose own `errors` property is an array, enumerable or not (`ERROR_FORM`; the reader restores it, `ERROR_ERRORS_READ`, so the round trip keeps it).
- `props` holds the other own enumerable string-keyed properties of the error, such as `code` or `status`, in their order, as an object serialized as ECSON (a `Date` becomes `$date`, a key `$ref` is escaped as `$$ref`). `name`, `message`, `cause`, `errors` and `stack` never go in `props`; functions are omitted, and `props` is not written when it would be empty. Symbol keys and non-enumerable properties are left out.
- An error that is its own cause fails with `CIRCULAR_FAIL`, like any circular reference.

Reading:

- The form must be an object with a string `name` and a string `message`. `cause` may be any ECSON value, `errors` must be an array, `stack` a string and `props` an object (not a typed value). Any other member, or a member of the wrong type, fails with `EcsonError` code `TYPEDEF_VALIDATE` and rule `ERROR_FORM`. Members may come in any order.
- `ERROR_NATIVE`: for `Error`, `EvalError`, `RangeError`, `ReferenceError`, `SyntaxError`, `TypeError` and `URIError` the native error is created; for `AggregateError`, a native `AggregateError` with `errors`; an `AggregateError` without `errors` fails with `TYPEDEF_VALIDATE` and rule `ERROR_ERRORS_READ`. Any other name, such as `HttpError`, creates an `Error` whose own `name` property is the received name. Names are compared exactly: `typeerror` or `toString` create an `Error`. Constructors come from `globalThis`, never from data.
- `cause` is passed to the constructor, so it is an own property only when it was in the form. `errors` on a name other than `AggregateError` (`ERROR_ERRORS_READ`), and `stack` (`ERROR_STACK_READ`, in place of the local one), become own non-enumerable properties.
- `ERROR_PROPS`: each member of `props` becomes an own enumerable property of the error (a key `__proto__` too, never the prototype). A `props` member named `name`, `message`, `cause`, `errors` or `stack` fails with `TYPEDEF_VALIDATE` and rule `ERROR_PROPS_KEYS`: the form has its own member for each of them. An empty `props` is valid.

### Plain JSON form (spec section 5.3)

The default: the serialized form without the tag, for example `{ "name": "TypeError", "message": "...", "props": { "code": "E" } }`, with nested values in their plain form.

## Stack traces (`ERROR_STACK_OPT_IN`)

By default `stack` is never sent. To send it, create the set with the option:

```ts
import { createCodec } from '@ecson/core';
import { createErrorSet } from '@ecson/error';

const debugCodec = createCodec({ types: [createErrorSet({ stack: true })] });
debugCodec.stringify(new Error('x'));
// {"$error":{"name":"Error","message":"x","stack":"Error: x\n    at ..."}}
```

> **Security.** Stack traces expose file paths and the internal structure of the sender. Send them only to trusted receivers, for example between services of the same system or in development, never in responses to clients.

`stack` is written only when it is a string. Reading always accepts `stack`, with or without the option, and sets it on the created error in place of the local stack.

## What is lost

The form keeps `name`, `message`, `cause`, `errors` (for `AggregateError`, or an own `errors` array), the other own enumerable properties (`props`) and, on request, `stack`. Everything else is dropped:

- non-enumerable and symbol-keyed own properties;
- the class of subclasses: a `class HttpError extends Error` with `name` `HttpError` comes back as an `Error` named `HttpError`, and a subclass of `TypeError` that keeps the name `TypeError` comes back as a plain `TypeError`;
- an own `errors` property that is not an array, on errors that are not `AggregateError`.

When these matter, register the class with `toJSON` and a static `fromJSON` in the codec option `classes`: a registered `Error` subclass is written as `$class`, not `$error` (`CLASS_OVER_ERROR`, see the `@ecson/core` README). Or define an application type for the class: application types are tried before the official sets, so a `defineType` that recognizes the same error class wins over `$error` (and over `$class`):

```ts
import { createCodec, defineType } from '@ecson/core';
import { error } from '@ecson/error';

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const httpError = defineType<HttpError>({
  tag: '$acme.httpError',
  is: (value) => value instanceof HttpError,
  serialize: (value) => ({ status: value.status, message: value.message }),
  deserialize: (form, ctx) => {
    const f = form as { status?: unknown; message?: unknown };
    if (typeof f.status !== 'number' || typeof f.message !== 'string') return ctx.malformed('expected { status, message }');
    return new HttpError(f.status, f.message);
  },
});

const codec = createCodec({ types: [error, httpError] });
codec.stringify([new HttpError(404, 'not found'), new Error('x')]);
// [{"$acme.httpError":{"status":404,"message":"not found"}},{"$error":{"name":"Error","message":"x"}}]
```

## Conformance vectors

`conformance/vectors/error.json` holds the language independent vectors of this type set, checked by `bun run conformance`. They use the host value description `error` and the option `errorStack` (see `conformance/README.md`).

## License

Apache 2.0. Copyright 2026 Gustavo Gondim. See [LICENSE](LICENSE).
