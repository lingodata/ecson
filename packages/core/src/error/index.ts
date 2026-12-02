// The Error type set (spec section 4.3): serializes ECMAScript error objects
// under the tag `$error` and creates native errors when deserializing. Active by
// default in every codec; `createCodec({ typeSets: { error: false } })` leaves it out.
import { isPlainObject, setOwn, type JsonValue } from '../json.ts';
import { defineOfficialTypeSet } from '../official.ts';
import { defineTypeSet, type DecodeContext, type EncodeContext, type TypeDefinition, type TypeSet } from '../typedef.ts';

/** Options of {@link createErrorSet}. */
export interface ErrorSetOptions {
  /**
   * ERROR_STACK_OPT_IN: write `stack` when it is a string. Default `false`.
   * Stack traces expose file paths and the internal structure of the sender.
   * `stack` is always read, whatever this option.
   */
  stack?: boolean;
}

/** ERROR_NATIVE: native error constructors created from `name`, besides `AggregateError`. */
const NATIVE: readonly string[] = ['Error', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError'];

/** Members of the serialized form (ERROR_FORM). */
const MEMBERS: ReadonlySet<string> = new Set(['name', 'message', 'cause', 'errors', 'stack', 'props']);

/** Properties that have their own member in the form, so never go in `props` (ERROR_PROPS_KEYS). */
const OWN_MEMBERS: ReadonlySet<string> = new Set(['name', 'message', 'cause', 'errors', 'stack']);

type ErrorCtor = new (message?: string, options?: { cause?: unknown }) => Error;
type AggregateCtor = new (errors: Iterable<unknown>, message?: string, options?: { cause?: unknown }) => Error;

const natives = globalThis as unknown as Record<string, unknown>;

const isErrorNative = (Error as unknown as { isError?: (value: unknown) => boolean }).isError;

/** `Error.isError` when the runtime has it (also across realms), else `instanceof Error`. */
const isError: (value: unknown) => boolean =
  typeof isErrorNative === 'function' ? (value) => isErrorNative(value) : (value) => value instanceof Error;

/** Sets an own property with the attributes of the built-in error properties (non-enumerable). */
function defineHidden(target: Error, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, writable: true, enumerable: false, configurable: true });
}

function serializeError(value: Error, ctx: EncodeContext, stack: boolean): JsonValue {
  const name: unknown = value.name;
  const message: unknown = value.message;
  const out: Record<string, JsonValue> = {
    name: typeof name === 'string' ? name : String(name),
    message: typeof message === 'string' ? message : String(message),
  };
  if (Object.hasOwn(value, 'cause')) {
    const cause = ctx.encode(value.cause, 'cause');
    // `cause` is an object member: a function is omitted (FUNCTION_NOT_SERIALIZED, OUT_OF_MODEL_JSON).
    if (!(typeof value.cause === 'function' && cause === null)) out.cause = cause;
  }
  const Aggregate = natives.AggregateError as AggregateCtor | undefined;
  const errors: unknown = (value as { errors?: unknown }).errors;
  if (typeof Aggregate === 'function' && value instanceof Aggregate) {
    // A copy, so that an application type claiming arrays cannot change the form.
    const list = Array.isArray(errors) ? Array.from(errors as unknown[]) : [];
    out.errors = ctx.encode(list, 'errors');
  } else if (Object.hasOwn(value, 'errors') && Array.isArray(errors)) {
    // ERROR_FORM: an own `errors` array is written for any error (ERROR_ERRORS_READ restores it, so the round trip keeps it).
    out.errors = ctx.encode(Array.from(errors as unknown[]), 'errors');
  }
  if (stack && typeof value.stack === 'string') out.stack = value.stack;
  // ERROR_FORM: the other own enumerable string-keyed properties (such as `code`), as ECSON.
  const props: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  let hasProps = false;
  for (const key of Object.keys(value)) {
    if (OWN_MEMBERS.has(key)) continue;
    const prop: unknown = (value as unknown as Record<string, unknown>)[key];
    setOwn(props, key, prop);
    // Functions are omitted from objects (OUT_OF_MODEL_JSON): props with only functions is not written.
    if (typeof prop !== 'function') hasProps = true;
  }
  if (hasProps) out.props = ctx.encode(props, 'props');
  return out;
}

function deserializeError(form: JsonValue, ctx: DecodeContext): Error {
  if (!isPlainObject(form)) return ctx.malformed('$error must be an object with name and message', 'ERROR_FORM');
  for (const key of Object.keys(form)) {
    if (!MEMBERS.has(key)) return ctx.malformed(`$error has an unexpected member ${JSON.stringify(key)}`, 'ERROR_FORM');
  }
  const { name, message } = form;
  if (typeof name !== 'string') return ctx.malformed('$error name must be a string', 'ERROR_FORM');
  if (typeof message !== 'string') return ctx.malformed('$error message must be a string', 'ERROR_FORM');
  if (Object.hasOwn(form, 'errors') && !Array.isArray(form.errors)) {
    return ctx.malformed('$error errors must be an array', 'ERROR_FORM');
  }
  if (Object.hasOwn(form, 'stack') && typeof form.stack !== 'string') {
    return ctx.malformed('$error stack must be a string', 'ERROR_FORM');
  }
  // ERROR_ERRORS_READ: a writer always writes `errors` for an AggregateError.
  if (name === 'AggregateError' && !Object.hasOwn(form, 'errors')) {
    return ctx.malformed('$error AggregateError needs errors', 'ERROR_ERRORS_READ');
  }
  let props: Record<string, unknown> | undefined;
  if (Object.hasOwn(form, 'props')) {
    const decoded = isPlainObject(form.props) ? ctx.decode(form.props as JsonValue, 'props') : undefined;
    if (!isPlainObject(decoded)) return ctx.malformed('$error props must be an object', 'ERROR_FORM');
    for (const key of Object.keys(decoded)) {
      // The form has its own member for these: a writer never puts them in props.
      if (OWN_MEMBERS.has(key)) return ctx.malformed(`$error props must not have ${JSON.stringify(key)}`, 'ERROR_PROPS_KEYS');
    }
    props = decoded as Record<string, unknown>;
  }

  const options = Object.hasOwn(form, 'cause') ? { cause: ctx.decode(form.cause as JsonValue, 'cause') } : undefined;
  const errors = Object.hasOwn(form, 'errors') ? (ctx.decode(form.errors as JsonValue, 'errors') as unknown[]) : undefined;

  // ERROR_NATIVE: exact names only, read from globalThis (no lookup on prototypes).
  const Ctor = NATIVE.includes(name) ? natives[name] : name === 'AggregateError' ? natives.AggregateError : undefined;
  let error: Error;
  if (typeof Ctor !== 'function') {
    error = new Error(message, options);
    defineHidden(error, 'name', name);
  } else if (name === 'AggregateError') {
    error = new (Ctor as AggregateCtor)(errors as unknown[], message, options);
  } else {
    error = new (Ctor as ErrorCtor)(message, options);
  }
  // ERROR_ERRORS_READ: `errors` in an error of another name is an own property, like that of AggregateError.
  if (errors !== undefined && name !== 'AggregateError') defineHidden(error, 'errors', errors);
  // ERROR_PROPS: own enumerable properties, as an assignment would create them.
  for (const key of Object.keys(props ?? {})) {
    Object.defineProperty(error, key, { value: (props as Record<string, unknown>)[key], writable: true, enumerable: true, configurable: true });
  }
  // ERROR_STACK_READ: a received stack replaces the one of the created error.
  // Without a received stack, the local one would describe the reader, not the sender:
  // keep only the header line, so that a resend with stack: true leaks nothing.
  defineHidden(error, 'stack', typeof form.stack === 'string' ? form.stack : `${name}${message === '' ? '' : `: ${message}`}`);
  return error;
}

/**
 * Creates the official error type set (spec section 4.3), `Core + Error`
 * when used with `@ecson/core`. With `{ stack: true }`, `stack` is written
 * (ERROR_STACK_OPT_IN); by default it never is.
 */
export function createErrorSet(options: ErrorSetOptions = {}): TypeSet {
  const stack = options.stack === true;
  const errorType: TypeDefinition<Error> = {
    tag: '$error',
    is: isError,
    serialize: (value, ctx) => serializeError(value, ctx, stack),
    deserialize: deserializeError,
    // Plain JSON form: the default (PLAIN_FORM_DEFAULT), the serialized form without the tag.
  };
  return defineOfficialTypeSet(defineTypeSet('error', [errorType]), { label: 'Error' });
}

/** The official error type set, without stack traces: `Core + Error` when used with `@ecson/core`. */
export const error: TypeSet = createErrorSet();
