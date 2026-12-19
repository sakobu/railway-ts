/* eslint-disable security/detect-object-injection -- keys Object.keys gives of a schema's record */
import { isPromiseLike } from '../internal/answers';
import {
  asAnswer,
  decided,
  fieldRuleOf,
  innerOf,
  isRecord,
  knownOf,
  misfitAt,
  NO_RECORD,
  outer,
  own,
  toInner,
  type FieldRule,
  type Inner,
  type Misfit,
} from '../internal/own';
import { below, depthOf, pathOf, type At } from '../internal/paths';
import { gathered, settled, type Piece } from '../internal/pieces';
import { getAbortEarly, withAbortEarly } from '../internal/run';
import { err, isOk, ok, type Result } from '../result';

import { DEEPEST, finishInOrder, NO_ANSWER, tooDeep } from './children';
import { mark, markAsked, markFixed, markValue, TAKES_NULL } from './parts';
import { isObjectRecord, isPlainObject, isPrimitive, keysNotFieldsOf, nameInMessage, setKey, tagOf } from './plain';

/**
 * Represents a validation error with path information and a message.
 */
export type ValidationError = {
  path: string[];
  message: string;
  /** The errors that explain this one, like `Error.cause`. Set by `decodeResult` or your own validators; validators that combine others, such as `union`, keep it unchanged. */
  cause?: ValidationError[] | undefined;
};

/**
 * A synchronous validator function that checks if a value meets certain criteria.
 *
 * @param value - The value to validate
 * @param path - The path to the current value (used for nested objects)
 * @returns A Result containing either the validated value or validation errors
 */
export type Validator<I, O = I> = (value: I, path?: string[]) => Result<O, ValidationError[]>;

/**
 * An asynchronous validator function that always returns a Promise.
 *
 * @param value - The value to validate
 * @param path - The path to the current value (used for nested objects)
 * @returns A Promise resolving to a Result
 */
export type AsyncValidator<I, O = I> = (value: I, path?: string[]) => Promise<Result<O, ValidationError[]>>;

/**
 * A validator function that may return either a synchronous Result or a Promise.
 * Use this type when a validator accepts both sync and async validators
 * (e.g., in `object()` schemas that mix sync and async field validators).
 *
 * `object()`, `array()`, `tuple()` and `tupleOf()` give the same answer whether a child answers now or later: errors
 * in schema order, and an object's output keys in the schema's order.
 *
 * @param value - The value to validate
 * @param path - The path to the current value (used for nested objects)
 * @returns A Result or Promise of Result
 */
export type MaybeAsyncValidator<I, O = I> = (
  value: I,
  path?: string[],
) => Result<O, ValidationError[]> | Promise<Result<O, ValidationError[]>>;

// `extends infer U ? U : never` resolves the union, so editors show its members rather than this alias.
/**
 * Extracts the union of output types from a validator map.
 * Used by {@link discriminatedUnion} to infer the output type from the map's validators.
 */
export type ValidatorMapOutput<M extends Record<string, MaybeAsyncValidator<unknown, unknown>>> = {
  [K in keyof M]: M[K] extends MaybeAsyncValidator<unknown, infer O> ? O : never;
}[keyof M] extends infer U
  ? U
  : never;

// A key whose type accepts undefined is optional, and keeps undefined: the key can be missing or hold undefined.
type ObjectOutput<T> = {
  [K in keyof T as undefined extends T[K] ? never : K]: T[K];
} & {
  [K in keyof T as undefined extends T[K] ? K : never]?: T[K];
} extends infer O
  ? { [K in keyof O]: O[K] }
  : never;

/**
 * The output type of a validator: what it returns in `ok`, the same type `validate()` gives.
 * Class instances such as `URL` or `File` keep their type.
 */
export type InferSchemaType<V> = V extends MaybeAsyncValidator<never, infer O> ? O : never;

/**
 * A validation schema where each key maps to a synchronous validator for that field.
 */
export type SyncSchema<T = Record<string, unknown>> = {
  [K in keyof T]: Validator<unknown, T[K]>;
};

/**
 * A validation schema that accepts both sync and async validators.
 * Use {@link SyncSchema} when all validators are synchronous to preserve sync return types.
 */
export type Schema<T = Record<string, unknown>> = {
  [K in keyof T]: MaybeAsyncValidator<unknown, T[K]>;
};

/**
 * The result of a validation operation.
 */
export type ValidationResult<T> = { valid: true; data: T } | { valid: false; errors: Record<string, string> };

// --- Abort-early context (internal) ---
// The setting lives in internal/run.ts; these two read it and start a run with it, as they did before it moved there.

/** @internal */
export function _getAbortEarly(): boolean {
  return getAbortEarly();
}

/** @internal - Sets abortEarly for the duration of fn's synchronous execution */
export function _withAbortEarly<T>(enabled: boolean, fn: () => T): T {
  return withAbortEarly(enabled, fn);
}

/**
 * Create a validator for objects based on a schema.
 *
 * The value must be a record ({@link isObjectRecord}): a list, a `Date`, a `Map` and every other value with a type tag
 * of its own fail with `Expected an object`. An instance of a class is read by its own keys, as an object literal is,
 * unless its class sets a type tag of its own (`Symbol.toStringTag`).
 *
 * A key whose validator can return `undefined` (such as `optional(…)`) is an optional key in the output:
 * `object({ age: optional(number()) })` outputs `{ age?: number | undefined }`, the same type `InferSchemaType` gives.
 * The output has a key when the input has it as an own property, or when its validator returns a value: `{}` gives
 * `{}`, and `{ age: null }` gives `{ age: undefined }`. A key the input inherits, like `toString`, is missing. A field
 * named `__proto__` is a key of the output like any other.
 *
 * The schema's fields are the keys `Object.keys` gives of the record: its own enumerable string keys. With `strict`,
 * the default, every other key of the value fails with `Unexpected field`.
 *
 * A key of the record whose entry is `undefined`, `null` or otherwise falsy is skipped: the input may have it, the
 * output doesn't, and it is not among the fields the schema says it has (`partsOf`). The types reject such an entry,
 * but for an `undefined` one under an optional key when `exactOptionalPropertyTypes` is off.
 *
 * The record is never read as the schema is built. The schema reads it each time it runs, and each time it is asked
 * what it is made of (`partsOf`), by the same rule, so a field added to the record afterwards is both checked and said.
 * A schema names itself through `lazy()`, whose function is called then too, never as the schema is built. A getter in
 * the record does the same, and costs the same: it is read then too. Either way the schema says it has that field, and
 * what `lazy()`'s function or the getter gives when it is asked. A getter that keeps what it built builds it once, so
 * the schema checks faster than with one that builds it each time it is read. A field that is a function of your own
 * works too, but the schema says nothing below it, and the library calls it with a path array made for it and takes
 * the list of errors it gives, at each level, so a value that fails costs its size times its depth.
 *
 * Called at a path of 500 keys or more, it fails at once with one error there, `Nested too deep: 500 keys or more`,
 * before it reads the value, so no value nested deep can run the stack out.
 *
 * @example
 * const userSchema = object({
 *   name: required(string()),
 *   age: required(chain(parseNumber(), min(18))),
 * });
 * userSchema({ name: 'John', age: 25 }); // ok({ name: "John", age: 25 })
 *
 * @example
 * // A schema that names itself through lazy(), whose function is called only when the schema is used
 * const category: Validator<unknown, Category> = object({
 *   name: required(string()),
 *   children: required(array(lazy(() => category))),
 * });
 *
 * @example
 * // The same, with a getter that keeps what it built
 * let children: Validator<unknown, Category[]> | undefined;
 * const category: Validator<unknown, Category> = object({
 *   name: required(string()),
 *   get children(): Validator<unknown, Category[]> {
 *     return (children ??= required(array(category)));
 *   },
 * });
 *
 * @param schema - An object where each key contains a validator for that property
 * @param options - Options object. `strict` (default true) rejects extra properties
 * @returns A validator that validates objects against the schema
 */
export function object<T extends Record<string, unknown>>(
  schema: SyncSchema<T>,
  options?: { strict?: boolean | undefined },
): Validator<unknown, ObjectOutput<T>>;
export function object<T extends Record<string, unknown>>(
  schema: Schema<T>,
  options?: { strict?: boolean | undefined },
): MaybeAsyncValidator<unknown, ObjectOutput<T>>;
export function object<T extends Record<string, unknown>>(
  schema: Schema<T>,
  { strict = true }: { strict?: boolean | undefined } = {},
): MaybeAsyncValidator<unknown, T> {
  // What a union's check of which members a value fits read of the record when its keys were last new: those keys,
  // and the fields among them that hold their validator as data, in the schema's order; and for each such field, the
  // validator it held at the last check and how a union tells a property it certainly fails ({@link fieldRuleOf})
  let scannedKeys: readonly string[] = [];
  let dataFields: readonly string[] = [];
  let held: unknown[] = [];
  let rules: (FieldRule | undefined)[] = [];

  // Why a union sets it aside for a record, given the keys Object.keys just gave of the schema's record: at the first
  // field, in the schema's order, that takes only some values that the value's own property isn't one of. A field the
  // record holds through a getter is passed over without being read, so the check runs no code of the record. Which
  // fields hold data is read again only when the keys change, so a field added or removed is seen, and a field
  // redefined from data to a getter under the same keys is not: its getter runs here. Each data field's validator is
  // read at each check, and what it takes read again when it is another
  const fieldsMisfit = (
    record: Readonly<Record<string, unknown>>,
    fields: readonly string[],
    why: boolean,
  ): Misfit | undefined => {
    // Compared here, and not through a helper, which made a union of 3 tagged objects on 100,000 rows 1 to 2% slower
    let same = fields.length === scannedKeys.length;
    for (let i = 0; same && i < fields.length; i += 1) same = fields[i] === scannedKeys[i];
    if (!same) {
      dataFields = fields.filter((key) => {
        const field = Object.getOwnPropertyDescriptor(schema, key);
        return field !== undefined && Object.hasOwn(field, 'value');
      });
      scannedKeys = fields;
      held = [];
      rules = [];
    }
    // How many fields of fixed values the record's properties were one of, before the one it is set aside at
    let matched = 0;
    for (let i = 0; i < dataFields.length; i += 1) {
      const key = dataFields[i]!;
      const validator = schema[key];
      if (!validator) continue;
      if (validator !== held[i]) {
        held[i] = validator;
        rules[i] = fieldRuleOf(validator);
      }
      const rule = rules[i];
      if (rule === undefined) continue;
      const found = misfitAt(rule, record, key, why, matched);
      if (found === true) matched += 1;
      else if (found !== false) return found;
    }
    return undefined;
  };

  // The validator each field held at the last run, by its place among the keys, and its inner form, which is the same
  // for a validator always: read from the registry again only for another validator
  const ranWith: unknown[] = [];
  const ranInner: (Inner<unknown, unknown> | undefined)[] = [];
  const innerAt = (
    i: number,
    validator: MaybeAsyncValidator<unknown, unknown>,
  ): Inner<unknown, unknown> | undefined => {
    if (ranWith[i] === validator) return ranInner[i];
    const found = innerOf(validator);
    ranWith[i] = validator;
    ranInner[i] = found;
    return found;
  };

  // What the library's own call: its errors are pieces, and the function users call makes their list once
  const inner: Inner<unknown, T> = (obj, at) => {
    if (depthOf(at) >= DEEPEST) return tooDeep(at);
    if (!isObjectRecord(obj)) {
      return err([{ path: pathOf(at), message: 'Expected an object' }]);
    }

    const abortEarly = getAbortEarly();
    const pieces: Piece[] = [];
    const validatedObj: Record<string, unknown> = {};
    const fields = Object.keys(schema);

    if (strict !== false) {
      const extraKeys = keysNotFieldsOf(obj, schema, fields);

      if (extraKeys.length > 0) {
        if (abortEarly) {
          return err([{ path: pathOf(below(at, extraKeys[0]!)), message: `Unexpected field: '${extraKeys[0]}'` }]);
        }
        const unexpected: ValidationError[] = [];
        for (const key of extraKeys) {
          unexpected.push({
            path: pathOf(below(at, key)),
            message: `Unexpected field: '${key}'`,
          });
        }
        pieces.push(unexpected);
      }
    }

    for (let i = 0; i < fields.length; i += 1) {
      const key = fields[i]!;
      const validator = schema[key];
      if (!validator) continue;

      // The input has a key when it's an own property; a key it inherits, like `toString`, is missing.
      // The output has the key when the input has it, or when the validator returns a value.
      const present = Object.hasOwn(obj, key);
      const fieldInner = innerAt(i, validator);
      // Called here, and not through a helper, so each level of a value takes the frames it took with a path
      const result =
        fieldInner === undefined
          ? asAnswer(validator(present ? obj[key] : undefined, pathOf(below(at, key))))
          : fieldInner(present ? obj[key] : undefined, below(at, key));

      if (isPromiseLike(result)) {
        // From here on, each field's answer is kept in its place, so keys and errors come in schema order
        const presentAt: boolean[] = [];
        presentAt[i] = present;
        return finishInOrder(
          i,
          result,
          fields.length,
          (j) => {
            const nextKey = fields[j]!;
            const next = schema[nextKey];
            if (!next) return NO_ANSWER;
            presentAt[j] = Object.hasOwn(obj, nextKey);
            const nextInner = innerAt(j, next);
            return nextInner === undefined
              ? asAnswer(next(presentAt[j] ? obj[nextKey] : undefined, pathOf(below(at, nextKey))))
              : nextInner(presentAt[j] ? obj[nextKey] : undefined, below(at, nextKey));
          },
          (j, value) => {
            if (presentAt[j] || value !== undefined) setKey(validatedObj, fields[j]!, value);
          },
          pieces,
          abortEarly,
          validatedObj as T,
        );
      }

      if (isOk(result)) {
        if (present || result.value !== undefined) setKey(validatedObj, key, result.value);
      } else {
        pieces.push(settled(result.error));
        if (abortEarly) break;
      }
    }

    if (pieces.length > 0) return err(gathered(pieces));
    return ok(validatedObj as T);
  };
  return markAsked(
    own(
      outer(inner),
      inner,
      // A union sets it aside for a value that is no record, and at a field ({@link fieldsMisfit})
      (value, facts, _trying, why) =>
        isRecord(facts, value) ? fieldsMisfit(value, Object.keys(schema), why) : NO_RECORD,
    ),
    { kind: 'object', fields: schema, strict },
  );
}

/**
 * Create a validator that requires a value to be defined (not null or undefined).
 *
 * @example
 * const validate = required(string());
 * validate('hello');   // ok("hello")
 * validate(undefined); // err([{ path: [], message: 'Field is required' }])
 *
 * @param validator - The validator to apply if the value is defined
 * @param message - Error message when value is null or undefined
 * @returns A validator that checks the value is defined
 */
export function required<I, O>(validator: Validator<I, O>, message?: string): Validator<I | undefined | null, O>;
export function required<I, O>(
  validator: MaybeAsyncValidator<I, O>,
  message?: string,
): MaybeAsyncValidator<I | undefined | null, O>;
export function required<I, O>(
  validator: MaybeAsyncValidator<I, O>,
  message: string = 'Field is required',
): MaybeAsyncValidator<I | undefined | null, O> {
  // The validator is the same at each run, so how the library's own call it is chosen once
  const inner = toInner(validator);
  return mark(
    own(
      // The function users call hands on what the validator gives, as it is
      (value, path = []) =>
        value === undefined || value === null ? err([{ path: pathOf(path), message }]) : validator(value, path),
      (value, at) => (value === undefined || value === null ? err([{ path: pathOf(at), message }]) : inner(value, at)),
      // Set aside as its validator is, for a value it runs it for, and tried as it is: it hands its answer on
      (value, facts, trying, why) =>
        value === undefined || value === null ? undefined : decided(knownOf(validator), value, facts, trying, why),
      validator,
    ),
    { kind: 'required', inner: validator },
  );
}

/**
 * Create a validator that makes a field optional.
 * Returns undefined for null/undefined values, otherwise applies the validator.
 *
 * @example
 * const validate = optional(string());
 * validate(undefined); // ok(undefined)
 * validate('hello');   // ok("hello")
 *
 * @param validator - The validator to apply if the value is defined
 * @returns A validator that allows undefined values
 */
export function optional<I, O>(validator: Validator<I, O>): Validator<I | undefined | null, O | undefined>;
export function optional<I, O>(
  validator: MaybeAsyncValidator<I, O>,
): MaybeAsyncValidator<I | undefined | null, O | undefined>;
export function optional<I, O>(
  validator: MaybeAsyncValidator<I, O>,
): MaybeAsyncValidator<I | undefined | null, O | undefined> {
  // The validator is the same at each run, so how the library's own call it is chosen once
  const inner = toInner(validator);
  return mark(
    own(
      // The function users call hands on what the validator gives, as it is
      (value, path = []) => (value === undefined || value === null ? ok(undefined) : validator(value, path)),
      (value, at) => (value === undefined || value === null ? ok(undefined) : inner(value, at)),
      // Set aside as its validator is, for a value it runs it for, and tried as it is: it hands its answer on
      (value, facts, trying, why) =>
        value === undefined || value === null ? undefined : decided(knownOf(validator), value, facts, trying, why),
    ),
    { kind: 'optional', inner: validator },
  );
}

/**
 * Create a validator that only accepts null values.
 *
 * @example
 * const validate = nullable();
 * validate(null);        // ok(null)
 * validate('some value'); // err([{ path: [], message: 'Must be null' }])
 *
 * @param message - Custom error message
 * @returns A validator that ensures the value is exactly null
 */
export function nullable(message: string = 'Must be null'): Validator<unknown, null> {
  return markValue(
    own((value, at: At = []) => {
      if (value !== null) {
        return err([{ path: pathOf(at), message }]);
      }
      // eslint-disable-next-line unicorn/no-null
      return ok(null);
    }),
    TAKES_NULL,
  );
}

/**
 * Whether a value is a `File`: one of this realm's, or one whose type tag says `File`, as another realm's says, such as
 * Node's own where a DOM library such as happy-dom replaced the global `File`.
 */
const isFile = (value: object): boolean =>
  (typeof File !== 'undefined' && value instanceof File) || tagOf(value) === '[object File]';

/** What a blank file input sends in a `FormData`: a `File` with no name and no bytes. */
const isBlankFile = (value: object): boolean =>
  isFile(value) && 'name' in value && value.name === '' && 'size' in value && value.size === 0;

/** What a blank file input's `files` is: a `FileList`, by its type tag, with no file in it. */
const isEmptyFileList = (value: object): boolean =>
  tagOf(value) === '[object FileList]' && 'length' in value && value.length === 0;

/**
 * Whether `emptyAsOptional` takes a value for empty: an empty string, an empty array, an empty plain object, the
 * `File` a blank file input sends, or an empty `FileList`. A `Date` or a `File` someone chose has no keys, and is not
 * empty.
 */
const isEmpty = (value: unknown): boolean => {
  if (value === '') return true;
  if (typeof value !== 'object' || value === null) return false;
  if (Array.isArray(value)) return value.length === 0;
  return isPlainObject(value) ? Object.keys(value).length === 0 : isBlankFile(value) || isEmptyFileList(value);
};

/**
 * Create a validator that treats an empty string, an empty array, an empty plain object ({@link isPlainObject}), the
 * `File` a blank file input sends, which has no name and no bytes, and an empty `FileList`, such as `input.files` of a
 * blank file input, as optional.
 *
 * No other object is empty: a `Date`, a `File` someone chose, an empty one included, a `FileList` with a file in it, or
 * a `Blob` goes to the validator.
 *
 * @example
 * const schema = object({
 *   bio: emptyAsOptional(chain(string(), maxLength(500))),
 * });
 * schema({ bio: '' });      // ok({ bio: undefined })
 * schema({ bio: 'Hello' }); // ok({ bio: "Hello" })
 *
 * @param validator - The validator to apply if the value is not empty
 * @returns A validator that treats empty values as undefined
 */
export function emptyAsOptional<I, O>(validator: Validator<I, O>): Validator<I | undefined | null, O | undefined>;
export function emptyAsOptional<I, O>(
  validator: MaybeAsyncValidator<I, O>,
): MaybeAsyncValidator<I | undefined | null, O | undefined>;
export function emptyAsOptional<I, O>(
  validator: MaybeAsyncValidator<I, O>,
): MaybeAsyncValidator<I | undefined | null, O | undefined> {
  // The validator is the same at each run, so how the library's own call it is chosen once
  const inner = toInner(validator);
  // An empty value gives undefined, and so does a missing one, as optional() gives it
  return mark(
    own(
      // The function users call hands on what the validator gives, as it is
      (value, path = []) =>
        isEmpty(value) || value === undefined || value === null ? ok(undefined) : validator(value, path),
      (value, at) => (isEmpty(value) || value === undefined || value === null ? ok(undefined) : inner(value, at)),
    ),
    { kind: 'emptyAsOptional', inner: validator },
  );
}

/**
 * Create a validator that checks if a value exactly matches the expected literal.
 *
 * Values compare as `includes` compares them in `oneOf()`: `NaN` matches `NaN`, and `0` and `-0` match each other.
 * An object, a list or a function matches by reference, so only that very value passes.
 *
 * The default message is made when a value fails, and names a primitive: `Value must be 'active'`. A record
 * ({@link isObjectRecord}: a plain object, or an instance of a class that sets no type tag of its own) is named by the
 * string `String` gives it then: `Value must be 'RED'` for a `Color` whose `toString` returns its name. A record that
 * `String` can't convert, or whose string is empty or a type tag such as `[object Object]`, any other object (a list, a
 * `Date`, a `URL`, an `Error`, a `RegExp`) and a function are named `the expected object` or `the expected function`.
 * Naming a value never throws, so a failing value always gets its message.
 *
 * @example
 * const validate = literal('active');
 * validate('active');    // ok("active")
 * validate('completed'); // err([{ path: [], message: "Value must be 'active'" }])
 *
 * @param expectedValue - The exact value that should be matched
 * @param message - Custom error message
 * @returns A validator that checks if the value matches the literal
 */
export function literal<T>(
  expectedValue: T,
  // A default, not an optional parameter, so that literal.length is 1, as curry() reads it and the namespace below states
  // eslint-disable-next-line unicorn/no-useless-undefined
  message: string | undefined = undefined,
): Validator<unknown, T> {
  // An object, an array or a function matches by reference, so it can hold more than one value: that says nothing
  return markFixed(literalCheck(expectedValue, message), expectedValue);
}
export declare namespace literal {
  export const length: 1;
}

/**
 * The validator `literal()` builds, made apart so that `literal()` marks it for a primitive only. The function is
 * returned where it is written, so it takes no name.
 */
const literalCheck = <T>(
  expectedValue: T,
  message: string | undefined,
): ((value: unknown, at?: At) => Result<T, ValidationError[]>) => {
  // NaN is not equal to itself, so it is matched apart, as `includes` matches it in oneOf()
  const isNaNLiteral = Number.isNaN(expectedValue);
  // A primitive's name can't change, so its message, made at its first failure, is kept; a record names itself at each
  let kept: string | undefined;
  const defaultMessage = (): string => {
    if (kept !== undefined) return kept;
    const made = `Value must be ${nameInMessage(expectedValue, "'")}`;
    if (isPrimitive(expectedValue)) kept = made;
    return made;
  };
  return own((value, at: At = []) => {
    if (value !== expectedValue && !(isNaNLiteral && Number.isNaN(value))) {
      return err([{ path: pathOf(at), message: message ?? defaultMessage() }]);
    }
    return ok(expectedValue);
  });
};
