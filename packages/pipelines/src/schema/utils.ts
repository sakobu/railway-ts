/* eslint-disable unicorn/no-array-reduce */
import { isPromiseLike, mapAnswer } from '../internal/answers';
import { decided, knownOf, own, toInner } from '../internal/own';
import { pathOf, type At } from '../internal/paths';
import { afterAnswer, callInRun, currentRun, inNewRun, withAbortEarly } from '../internal/run';
import { ok, err, type Result, match } from '../result';

import { markAsked } from './parts';

import type { AsyncValidator, MaybeAsyncValidator, ValidationError, ValidationResult, Validator } from './core';

/**
 * Options for controlling validation behavior.
 */
export type ValidateOptions = {
  /**
   * When true, a failing validation gives one error: the first a full validation lists, in schema order (an object's
   * unexpected keys, then its fields in the schema's order; a list's items by index; a union's members in order; a
   * chain's first failing step), the same whether a validator is sync or async. Validators stop at the first failure
   * where they can, and so do the ones that `chain()`, `chainAsync()`, `union()`, `when()` and `whenAsync()` call after
   * an `await`. That holds for the error, not for which validators run: a validator that throws or rejects can still
   * reach you once it has started. An object's, a list's or a tuple's children start in order, so one starts while an
   * earlier one is still waiting for its answer; a union tries each member the value fits until one passes; and a
   * validator of your own that calls another after an `await` does its full work.
   */
  abortEarly?: boolean | undefined;
};

/** A failing result cut to its first error, as `abortEarly` gives it. */
const toFirstError = <T>(result: Result<T, ValidationError[]>): Result<T, ValidationError[]> =>
  result.ok || result.error.length <= 1 ? result : err([result.error[0]!]);

/**
 * The key used in formatted error objects for root-level validation errors (i.e. errors with an empty path).
 */
export const ROOT_ERROR_KEY = '_root';

/**
 * Combine multiple validators into a single validator, applying them in sequence.
 * Each validator's output feeds into the next. Short-circuits on first error.
 */
export function chain<A, B>(v1: Validator<A, B>): Validator<A, B>;
export function chain<A, B, C>(v1: Validator<A, B>, v2: Validator<B, C>): Validator<A, C>;
export function chain<A, B, C, D>(v1: Validator<A, B>, v2: Validator<B, C>, v3: Validator<C, D>): Validator<A, D>;
export function chain<A, B, C, D, E>(
  v1: Validator<A, B>,
  v2: Validator<B, C>,
  v3: Validator<C, D>,
  v4: Validator<D, E>,
): Validator<A, E>;
export function chain<A, B, C, D, E, F>(
  v1: Validator<A, B>,
  v2: Validator<B, C>,
  v3: Validator<C, D>,
  v4: Validator<D, E>,
  v5: Validator<E, F>,
): Validator<A, F>;
export function chain<A, B, C, D, E, F, G>(
  v1: Validator<A, B>,
  v2: Validator<B, C>,
  v3: Validator<C, D>,
  v4: Validator<D, E>,
  v5: Validator<E, F>,
  v6: Validator<F, G>,
): Validator<A, G>;
export function chain<A, B, C, D, E, F, G, H>(
  v1: Validator<A, B>,
  v2: Validator<B, C>,
  v3: Validator<C, D>,
  v4: Validator<D, E>,
  v5: Validator<E, F>,
  v6: Validator<F, G>,
  v7: Validator<G, H>,
): Validator<A, H>;
export function chain<A, B, C, D, E, F, G, H, I>(
  v1: Validator<A, B>,
  v2: Validator<B, C>,
  v3: Validator<C, D>,
  v4: Validator<D, E>,
  v5: Validator<E, F>,
  v6: Validator<F, G>,
  v7: Validator<G, H>,
  v8: Validator<H, I>,
): Validator<A, I>;
export function chain<A, B, C, D, E, F, G, H, I, J>(
  v1: Validator<A, B>,
  v2: Validator<B, C>,
  v3: Validator<C, D>,
  v4: Validator<D, E>,
  v5: Validator<E, F>,
  v6: Validator<F, G>,
  v7: Validator<G, H>,
  v8: Validator<H, I>,
  v9: Validator<I, J>,
): Validator<A, J>;
export function chain<A, B, C, D, E, F, G, H, I, J, K>(
  v1: Validator<A, B>,
  v2: Validator<B, C>,
  v3: Validator<C, D>,
  v4: Validator<D, E>,
  v5: Validator<E, F>,
  v6: Validator<F, G>,
  v7: Validator<G, H>,
  v8: Validator<H, I>,
  v9: Validator<I, J>,
  v10: Validator<J, K>,
): Validator<A, K>;
// A step that may answer later makes the chain one that may answer later
export function chain<A, B>(v1: MaybeAsyncValidator<A, B>): MaybeAsyncValidator<A, B>;
export function chain<A, B, C>(v1: MaybeAsyncValidator<A, B>, v2: MaybeAsyncValidator<B, C>): MaybeAsyncValidator<A, C>;
export function chain<A, B, C, D>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
): MaybeAsyncValidator<A, D>;
export function chain<A, B, C, D, E>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
): MaybeAsyncValidator<A, E>;
export function chain<A, B, C, D, E, F>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
  v5: MaybeAsyncValidator<E, F>,
): MaybeAsyncValidator<A, F>;
export function chain<A, B, C, D, E, F, G>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
  v5: MaybeAsyncValidator<E, F>,
  v6: MaybeAsyncValidator<F, G>,
): MaybeAsyncValidator<A, G>;
export function chain<A, B, C, D, E, F, G, H>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
  v5: MaybeAsyncValidator<E, F>,
  v6: MaybeAsyncValidator<F, G>,
  v7: MaybeAsyncValidator<G, H>,
): MaybeAsyncValidator<A, H>;
export function chain<A, B, C, D, E, F, G, H, I>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
  v5: MaybeAsyncValidator<E, F>,
  v6: MaybeAsyncValidator<F, G>,
  v7: MaybeAsyncValidator<G, H>,
  v8: MaybeAsyncValidator<H, I>,
): MaybeAsyncValidator<A, I>;
export function chain<A, B, C, D, E, F, G, H, I, J>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
  v5: MaybeAsyncValidator<E, F>,
  v6: MaybeAsyncValidator<F, G>,
  v7: MaybeAsyncValidator<G, H>,
  v8: MaybeAsyncValidator<H, I>,
  v9: MaybeAsyncValidator<I, J>,
): MaybeAsyncValidator<A, J>;
export function chain<A, B, C, D, E, F, G, H, I, J, K>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
  v5: MaybeAsyncValidator<E, F>,
  v6: MaybeAsyncValidator<F, G>,
  v7: MaybeAsyncValidator<G, H>,
  v8: MaybeAsyncValidator<H, I>,
  v9: MaybeAsyncValidator<I, J>,
  v10: MaybeAsyncValidator<J, K>,
): MaybeAsyncValidator<A, K>;

/**
 * Combine multiple validators into a single validator, applying them in sequence.
 * Each validator's output feeds into the next. Short-circuits on first error.
 *
 * A step may answer later, as `object()` reads one: the chain waits for it and goes on with the next step, and its
 * answer is then a native promise of the `Result`. While each step answers now, the chain answers now. Use
 * {@link chainAsync} for a chain that always gives a promise.
 *
 * @example
 * const validate = chain(string(), nonEmpty(), minLength(8));
 * validate('password123'); // ok("password123")
 * validate('abc');         // err([{ path: [], message: 'Must be at least 8 characters' }])
 *
 * @param validators - A list of validators to compose
 * @returns A combined validator that applies all validators in sequence
 */
export function chain(...validators: MaybeAsyncValidator<unknown, unknown>[]): MaybeAsyncValidator<unknown, unknown> {
  // The steps are the chain's own, the same at each run, so how the library's own call each is chosen once
  const inners = validators.map((step) => toInner(step));
  return markAsked(
    own(
      // The function users call hands on what a step gives, as it is
      (value, path = []) => stepsFrom(validators, 0, value, path),
      (value, at) => stepsFrom(inners, 0, value, at),
      // Set aside as its first step is, which fails the chain when it fails; never tried to tell, as the chain gives the
      // answer of its last step
      (value, facts, _trying, why) =>
        validators.length === 0 ? undefined : decided(knownOf(validators[0]!), value, facts, false, why),
    ),
    { kind: 'chain', steps: validators },
  );
}

/**
 * A step of a chain, or a branch of `when()`, as the combinator calls it: the validator itself, with the path as an
 * array, from the function users call, or its inner form, with a link, from the library's own.
 */
type Step<V, P, A> = (value: V, at: P) => A | Promise<A>;

/**
 * Runs a chain's steps from `next` on once `answer`, a step's answer that came later, settles, in the run that step ran
 * in, with its `abortEarly` and the answers its unions keep. Outside {@link stepsFrom}'s loop, so a chain whose steps
 * answer now makes no closure.
 */
const stepsAfter = <P, A extends Result<unknown, unknown>>(
  steps: readonly Step<unknown, P, A>[],
  next: number,
  answer: PromiseLike<A>,
  at: P,
): Promise<A | Result<unknown, never>> =>
  afterAnswer(answer, (result) => (result.ok ? stepsFrom(steps, next, result.value, at) : result));

/**
 * Runs a chain's steps from `from` on, given `current`: now while each answers now, and once a step that answers later
 * settles, on from the step after it, in the run that step ran in.
 */
const stepsFrom = <P, A extends Result<unknown, unknown>>(
  steps: readonly Step<unknown, P, A>[],
  from: number,
  current: unknown,
  at: P,
): A | Result<unknown, never> | Promise<A | Result<unknown, never>> => {
  for (let i = from; i < steps.length; i += 1) {
    // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
    const answer = steps[i]!(current, at);
    if (isPromiseLike(answer)) return stepsAfter(steps, i + 1, answer, at);
    if (!answer.ok) return answer;
    current = answer.value;
  }
  return ok(current);
};

/**
 * Runs a chain's steps one after another, each after an await, in the run the chain ran in: what `chainAsync()` runs.
 */
const stepsLater = async <P, A extends Result<unknown, unknown>>(
  steps: readonly Step<unknown, P, A>[],
  value: unknown,
  at: P,
): Promise<A | Result<unknown, never>> => {
  // Each step after the first runs after an await, so it is run again in the run the chain ran in
  const run = currentRun();
  let current = value;
  for (const step of steps) {
    const result = await callInRun(run, step, current, at);
    if (!result.ok) return result;
    current = result.value;
  }
  return ok(current);
};

/**
 * Combine multiple validators (sync or async) into a single async validator.
 * Each validator's output feeds into the next. Short-circuits on first error.
 * {@link chain} waits for a step that answers later too, and answers now while each step answers now; this one
 * always gives a promise.
 *
 * @example
 * const validate = chainAsync(
 *   string(),
 *   email(),
 *   refineAsync(async (e) => !(await db.users.exists({ email: e })), 'Taken')
 * );
 * const result = await validate('new@example.com'); // ok("new@example.com")
 *
 * @param validators - A list of sync or async validators to compose
 * @returns A combined async validator that applies all validators in sequence
 */
export function chainAsync<A, B>(v1: MaybeAsyncValidator<A, B>): AsyncValidator<A, B>;
export function chainAsync<A, B, C>(v1: MaybeAsyncValidator<A, B>, v2: MaybeAsyncValidator<B, C>): AsyncValidator<A, C>;
export function chainAsync<A, B, C, D>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
): AsyncValidator<A, D>;
export function chainAsync<A, B, C, D, E>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
): AsyncValidator<A, E>;
export function chainAsync<A, B, C, D, E, F>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
  v5: MaybeAsyncValidator<E, F>,
): AsyncValidator<A, F>;
export function chainAsync<A, B, C, D, E, F, G>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
  v5: MaybeAsyncValidator<E, F>,
  v6: MaybeAsyncValidator<F, G>,
): AsyncValidator<A, G>;
export function chainAsync<A, B, C, D, E, F, G, H>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
  v5: MaybeAsyncValidator<E, F>,
  v6: MaybeAsyncValidator<F, G>,
  v7: MaybeAsyncValidator<G, H>,
): AsyncValidator<A, H>;
export function chainAsync<A, B, C, D, E, F, G, H, I>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
  v5: MaybeAsyncValidator<E, F>,
  v6: MaybeAsyncValidator<F, G>,
  v7: MaybeAsyncValidator<G, H>,
  v8: MaybeAsyncValidator<H, I>,
): AsyncValidator<A, I>;
export function chainAsync<A, B, C, D, E, F, G, H, I, J>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
  v5: MaybeAsyncValidator<E, F>,
  v6: MaybeAsyncValidator<F, G>,
  v7: MaybeAsyncValidator<G, H>,
  v8: MaybeAsyncValidator<H, I>,
  v9: MaybeAsyncValidator<I, J>,
): AsyncValidator<A, J>;
export function chainAsync<A, B, C, D, E, F, G, H, I, J, K>(
  v1: MaybeAsyncValidator<A, B>,
  v2: MaybeAsyncValidator<B, C>,
  v3: MaybeAsyncValidator<C, D>,
  v4: MaybeAsyncValidator<D, E>,
  v5: MaybeAsyncValidator<E, F>,
  v6: MaybeAsyncValidator<F, G>,
  v7: MaybeAsyncValidator<G, H>,
  v8: MaybeAsyncValidator<H, I>,
  v9: MaybeAsyncValidator<I, J>,
  v10: MaybeAsyncValidator<J, K>,
): AsyncValidator<A, K>;
export function chainAsync(...validators: MaybeAsyncValidator<unknown, unknown>[]): AsyncValidator<unknown, unknown> {
  // The steps are the chain's own, the same at each run, so how the library's own call each is chosen once
  const inners = validators.map((step) => toInner(step));
  return markAsked(
    own(
      // The function users call is an async function, as on 0.17.1, which gives what the steps give
      async (value, path = []) => stepsLater(validators, value, path),
      (value, at) => stepsLater(inners, value, at),
      // Set aside as its first step is, which fails the chain when it fails; never tried to tell, as the chain gives the
      // answer of its last step
      (value, facts, _trying, why) =>
        validators.length === 0 ? undefined : decided(knownOf(validators[0]!), value, facts, false, why),
    ),
    { kind: 'chain', steps: validators },
  );
}

/**
 * Validate a value against a validator.
 *
 * @example
 * const result = validate(10, chain(number(), min(5)));
 * // ok(10)
 *
 * @example
 * // With abortEarly option — the first error only
 * const result = validate(input, userSchema, { abortEarly: true });
 *
 * @param value - The value to validate
 * @param validator - The validator to apply
 * @param pathOrOptions - Optional base path for error reporting, or options object
 * @param maybeOptions - Options object when path is also provided
 * @returns A Result containing either the validated value or validation errors
 */
export function validate<T>(value: unknown, validator: Validator<unknown, T>): Result<T, ValidationError[]>;
export function validate<T>(
  value: unknown,
  validator: Validator<unknown, T>,
  path: string[] | undefined,
): Result<T, ValidationError[]>;
export function validate<T>(
  value: unknown,
  validator: Validator<unknown, T>,
  options: ValidateOptions | undefined,
): Result<T, ValidationError[]>;
export function validate<T>(
  value: unknown,
  validator: Validator<unknown, T>,
  path: string[] | undefined,
  options: ValidateOptions | undefined,
): Result<T, ValidationError[]>;
export function validate<T>(
  value: unknown,
  validator: MaybeAsyncValidator<unknown, T>,
): Result<T, ValidationError[]> | Promise<Result<T, ValidationError[]>>;
export function validate<T>(
  value: unknown,
  validator: MaybeAsyncValidator<unknown, T>,
  path: string[] | undefined,
): Result<T, ValidationError[]> | Promise<Result<T, ValidationError[]>>;
export function validate<T>(
  value: unknown,
  validator: MaybeAsyncValidator<unknown, T>,
  options: ValidateOptions | undefined,
): Result<T, ValidationError[]> | Promise<Result<T, ValidationError[]>>;
export function validate<T>(
  value: unknown,
  validator: MaybeAsyncValidator<unknown, T>,
  path: string[] | undefined,
  options: ValidateOptions | undefined,
): Result<T, ValidationError[]> | Promise<Result<T, ValidationError[]>>;
export function validate<T>(
  value: unknown,
  validator: MaybeAsyncValidator<unknown, T>,
  pathOrOptions: string[] | ValidateOptions = [],
  maybeOptions?: ValidateOptions,
): Result<T, ValidationError[]> | Promise<Result<T, ValidationError[]>> {
  const path = Array.isArray(pathOrOptions) ? pathOrOptions : [];
  const options = Array.isArray(pathOrOptions) ? maybeOptions : pathOrOptions;

  if (options?.abortEarly) {
    return mapAnswer(
      withAbortEarly(true, () => validator(value, path)),
      toFirstError,
    );
  }
  const answer = inNewRun(() => validator(value, path));
  // A thenable, or a promise of another realm, is handed back as a native promise
  return isPromiseLike(answer) ? Promise.resolve(answer) : answer;
}

/**
 * Check whether a value satisfies a validator, returning a boolean.
 * Runs with `abortEarly`, so validators stop at the first failure where they can.
 *
 * @example
 * is('hello', string());       // true
 * is(42, string());            // false
 * is(input, asyncValidator()); // Promise<boolean>
 *
 * @param value - The value to check
 * @param validator - The validator to apply
 * @returns `true` if valid, `false` otherwise (or a Promise for async validators)
 */
export function is(value: unknown, validator: Validator<unknown, unknown>): boolean;
export function is(value: unknown, validator: MaybeAsyncValidator<unknown, unknown>): boolean | Promise<boolean>;
export function is(value: unknown, validator: MaybeAsyncValidator<unknown, unknown>): boolean | Promise<boolean> {
  return mapAnswer(
    withAbortEarly(true, () => validator(value)),
    (result) => result.ok,
  );
}

/**
 * Format validation errors into a user-friendly object.
 * Converts array paths to dot/bracket notation strings. Each path is a key of the object's own, one named
 * `__proto__` included.
 *
 * @example
 * formatErrors([
 *   { path: ['name'], message: 'Required' },
 *   { path: ['items', '1'], message: 'Must be a number' },
 * ]);
 * // { name: 'Required', 'items[1]': 'Must be a number' }
 *
 * @param errors - The array of validation errors to format
 * @returns An object mapping paths to error messages
 */
export function formatErrors(errors: ValidationError[]): Record<string, string> {
  // Object.fromEntries defines each key, so a path named __proto__ is a key like any other
  return Object.fromEntries(
    errors.map((error) => {
      const formattedPath = error.path.reduce((path, segment, index) => {
        if (/^\d+$/.test(segment)) {
          return `${path}[${segment}]`;
        }
        return index === 0 ? segment : `${path}.${segment}`;
      }, '');

      return [formattedPath || ROOT_ERROR_KEY, error.message];
    }),
  );
}

/**
 * Validate input and return a formatted ValidationResult in one call.
 * Combines validate() + formatErrors() + match() into a single operation.
 *
 * @example
 * const result = validateAndFormatResult(input, userSchema);
 * // { valid: true, data: { email: "user@example.com", age: 25 } }
 * // or { valid: false, errors: { email: "Invalid email", age: "Must be at least 18" } }
 *
 * @param input - The untrusted input to validate
 * @param schema - The validator/schema to validate against
 * @returns An object with either `{ valid: true, data }` or `{ valid: false, errors }`
 */
export function validateAndFormatResult<T>(
  input: unknown,
  schema: Validator<unknown, T>,
  options?: ValidateOptions,
): ValidationResult<T>;
export function validateAndFormatResult<T>(
  input: unknown,
  schema: MaybeAsyncValidator<unknown, T>,
  options?: ValidateOptions,
): ValidationResult<T> | Promise<ValidationResult<T>>;
export function validateAndFormatResult<T>(
  input: unknown,
  schema: MaybeAsyncValidator<unknown, T>,
  options?: ValidateOptions,
): ValidationResult<T> | Promise<ValidationResult<T>> {
  const format = (result: Result<T, ValidationError[]>): ValidationResult<T> =>
    match(result, {
      ok: (data) => ({ valid: true as const, data }),
      err: (errors) => ({ valid: false as const, errors: formatErrors(errors) }),
    });
  if (options?.abortEarly) {
    return mapAnswer(
      withAbortEarly(true, () => schema(input)),
      (result) => format(toFirstError(result)),
    );
  }
  return mapAnswer(
    inNewRun(() => schema(input)),
    format,
  );
}

/**
 * Create a validator that transforms a value during validation.
 * The transformer function must be pure and not throw exceptions.
 *
 * @example
 * const normalize = chain(string(), email(), transform(s => s.toLowerCase()));
 * normalize('User@Example.COM'); // ok("user@example.com")
 *
 * @param transformer - A pure function that transforms the input value
 * @returns A validator that applies the transformation
 */
export function transform<I, O>(transformer: (value: I) => O): Validator<I, O> {
  return own((value: I) => ok(transformer(value)));
}

/**
 * Create a validator that refines a value with a custom predicate.
 *
 * @example
 * const isEven = refine<number>(n => n % 2 === 0, 'Must be even');
 * isEven(4); // ok(4)
 * isEven(3); // err([{ path: [], message: 'Must be even' }])
 *
 * A predicate may answer later, as `object()` reads an answer: the validator then gives a native promise of the
 * `Result`. Use {@link refineAsync} for one that always gives a promise.
 *
 * @param predicate - A function that returns true if the value is valid, now or later
 * @param message - The error message if validation fails
 * @returns A validator that checks the predicate
 */
export function refine<T>(predicate: (value: T) => boolean, message?: string): Validator<T, T>;
export function refine<T>(
  predicate: (value: T) => boolean | PromiseLike<boolean>,
  message?: string,
): MaybeAsyncValidator<T, T>;
export function refine<T>(
  predicate: (value: T) => boolean | PromiseLike<boolean>,
  message: string = 'Custom validation failed',
): MaybeAsyncValidator<T, T> {
  return own((value, at: At = []) => {
    const holds = predicate(value);
    if (isPromiseLike(holds)) {
      return Promise.resolve(holds).then((held) => (held ? ok(value) : err([{ path: pathOf(at), message }])));
    }
    return holds ? ok(value) : err([{ path: pathOf(at), message }]);
  });
}

/**
 * Create an async validator that refines a value with an asynchronous predicate.
 * {@link refine} waits for a predicate that answers later too, and answers now while its predicate answers now; this one
 * always gives a promise.
 *
 * @example
 * const unique = refineAsync<string>(
 *   async (name) => !(await db.users.exists({ name })),
 *   'Already taken'
 * );
 *
 * @param predicate - An async function returning true if the value is valid
 * @param message - The error message if validation fails
 * @returns An async validator that checks the predicate
 */
export function refineAsync<T>(
  predicate: (value: T) => Promise<boolean>,
  message: string = 'Custom validation failed',
): AsyncValidator<T, T> {
  return own(async (value, at: At = []) => {
    if (!(await predicate(value))) {
      return err([{ path: pathOf(at), message }]);
    }
    return ok(value);
  });
}

/** The failure `refineAt()` and `refineAtAsync()` give: `message` at `targetPath` below `at`. */
const failAt = (at: At, targetPath: string | string[], message: string) =>
  err([{ path: [...pathOf(at), ...(Array.isArray(targetPath) ? targetPath : [targetPath])], message }]);

/**
 * Create a validator that targets a specific field path with cross-field validation.
 * Unlike `refine`, receives the entire parent object and attaches errors to a specific field.
 *
 * @example
 * const validate = chain(
 *   object({ password: required(string()), confirm: required(string()) }),
 *   refineAt('confirm', (d) => d.password === d.confirm, 'Passwords must match')
 * );
 *
 * A predicate may answer later, as for {@link refine}: the validator then gives a native promise of the `Result`.
 *
 * @param targetPath - The field path where the error should be attached
 * @param predicate - Validation function that receives the entire parent object, answering now or later
 * @param message - Error message when validation fails
 * @returns A validator for cross-field validation
 *
 * @see refine - For single-field validation without cross-field dependencies
 */
export function refineAt<T>(
  targetPath: string | string[],
  predicate: (value: T) => boolean,
  message: string,
): Validator<T, T>;
export function refineAt<T>(
  targetPath: string | string[],
  predicate: (value: T) => boolean | PromiseLike<boolean>,
  message: string,
): MaybeAsyncValidator<T, T>;
export function refineAt<T>(
  targetPath: string | string[],
  predicate: (value: T) => boolean | PromiseLike<boolean>,
  message: string,
): MaybeAsyncValidator<T, T> {
  return own((value: T, at: At = []) => {
    const holds = predicate(value);
    if (isPromiseLike(holds)) {
      return Promise.resolve(holds).then((held) => (held ? ok(value) : failAt(at, targetPath, message)));
    }
    return holds ? ok(value) : failAt(at, targetPath, message);
  });
}

/**
 * Create an async validator that targets a specific field path with cross-field validation.
 * {@link refineAt} waits for a predicate that answers later too, and answers now while its predicate answers now; this one
 * always gives a promise.
 *
 * @example
 * const validate = chainAsync(
 *   object({ username: required(string()), email: required(email()) }),
 *   refineAtAsync(
 *     'username',
 *     async (d) => !(await db.users.exists({ username: d.username })),
 *     'Username taken'
 *   )
 * );
 *
 * @param targetPath - The field path where the error should be attached
 * @param predicate - An async function that receives the entire parent object
 * @param message - Error message when validation fails
 * @returns An async validator for cross-field validation
 *
 * @see refineAt - Which waits for an async predicate too, and answers now while its predicate does
 */
export function refineAtAsync<T>(
  targetPath: string | string[],
  predicate: (value: T) => Promise<boolean>,
  message: string,
): AsyncValidator<T, T> {
  return own(async (value: T, at: At = []) => {
    if (!(await predicate(value))) {
      return failAt(at, targetPath, message);
    }
    return ok(value);
  });
}

/**
 * Runs the branch the predicate picks for `when()`: `thenStep`, else `elseStep`, else the value passes through. A
 * predicate that answers later picks the branch once it settles, in the run this ran in. Each branch is called here,
 * and not through a helper, so each level of a value takes the frames it took with a path.
 */
const branch = <T, P, A>(
  predicate: (data: T) => boolean | PromiseLike<boolean>,
  value: T,
  at: P,
  thenStep: Step<T, P, A>,
  elseStep: Step<T, P, A> | undefined,
): A | Result<T, never> | Promise<A | Result<T, never>> => {
  const holds = predicate(value);
  if (isPromiseLike(holds)) {
    return afterAnswer(holds, (held) => {
      if (held) return thenStep(value, at);
      return elseStep ? elseStep(value, at) : ok(value);
    });
  }
  if (holds) return thenStep(value, at);
  return elseStep ? elseStep(value, at) : ok(value);
};

/**
 * Runs the branch the predicate picks for `whenAsync()`, after an await, in the run this ran in.
 */
const branchLater = async <T, P, A>(
  predicate: (data: T) => boolean | PromiseLike<boolean>,
  value: T,
  at: P,
  thenStep: Step<T, P, A>,
  elseStep: Step<T, P, A> | undefined,
): Promise<A | Result<T, never>> => {
  // The branch runs after an await, so it is run again in the run this ran in
  const run = currentRun();
  const holds = await predicate(value);
  const chosen = holds ? thenStep : elseStep;
  return chosen ? callInRun(run, chosen, value, at) : ok(value);
};

/**
 * Create a conditional validator that applies different validators based on a predicate.
 * When the predicate returns true, `thenValidator` is applied.
 * When false, `elseValidator` is applied (if provided), otherwise the value passes through.
 *
 * @example
 * const validate = when<FormData>(
 *   (data) => data.contactMethod === 'email',
 *   refineAt('email', (d) => d.email.includes('@'), 'Valid email required'),
 *   refineAt('phone', (d) => d.phone.length > 0, 'Phone required'),
 * );
 *
 * The predicate may answer later, as for {@link refine}, and a branch may be a validator that answers later: the
 * validator then gives a promise of the `Result`. A branch's answer is handed on as it is, as `required()` hands on its
 * validator's. Use {@link whenAsync} for one that always gives a promise.
 *
 * @param predicate - A function that determines which validator to apply, now or later
 * @param thenValidator - Validator applied when predicate returns true
 * @param elseValidator - Optional validator applied when predicate returns false
 * @returns A validator that conditionally applies validation
 */
export function when<T>(
  predicate: (data: T) => boolean,
  thenValidator: Validator<T, T>,
  elseValidator?: Validator<T, T>,
): Validator<T, T>;
export function when<T>(
  predicate: (data: T) => boolean | PromiseLike<boolean>,
  thenValidator: MaybeAsyncValidator<T, T>,
  elseValidator?: MaybeAsyncValidator<T, T>,
): MaybeAsyncValidator<T, T>;
export function when<T>(
  predicate: (data: T) => boolean | PromiseLike<boolean>,
  thenValidator: MaybeAsyncValidator<T, T>,
  elseValidator?: MaybeAsyncValidator<T, T>,
): MaybeAsyncValidator<T, T> {
  // The branches are the same at each run, so how the library's own call each is chosen once
  const thenInner = toInner(thenValidator);
  const elseInner = elseValidator && toInner(elseValidator);
  return own(
    // The function users call hands on what a branch gives, as it is
    (value, path = []) => branch(predicate, value, path, thenValidator, elseValidator),
    (value, at) => branch(predicate, value, at, thenInner, elseInner),
  );
}

/**
 * Create a conditional async validator that applies different validators based on a predicate.
 * {@link when} waits for a predicate that answers later too, and answers now while its predicate answers now; this one
 * always gives a promise.
 *
 * @example
 * const validate = whenAsync<FormData>(
 *   (data) => data.requiresVerification,
 *   refineAtAsync('code', async (d) => await verifyCode(d.code), 'Invalid code'),
 * );
 *
 * @param predicate - A function that determines which validator to apply, now or later
 * @param thenValidator - Validator applied when predicate returns true
 * @param elseValidator - Optional validator applied when predicate returns false
 * @returns An async validator that conditionally applies validation
 */
export function whenAsync<T>(
  predicate: (data: T) => boolean | PromiseLike<boolean>,
  thenValidator: MaybeAsyncValidator<T, T>,
  elseValidator?: MaybeAsyncValidator<T, T>,
): AsyncValidator<T, T> {
  // The branches are the same at each run, so how the library's own call each is chosen once
  const thenInner = toInner(thenValidator);
  const elseInner = elseValidator && toInner(elseValidator);
  return own(
    // The function users call is an async function, as on 0.17.1, which gives what the branch gives
    async (value, path = []) => branchLater(predicate, value, path, thenValidator, elseValidator),
    (value, at) => branchLater(predicate, value, at, thenInner, elseInner),
  );
}
