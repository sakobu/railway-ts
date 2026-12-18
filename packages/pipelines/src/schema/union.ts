import { isPromiseLike } from '../internal/answers';
import { asAnswer, callAtIn, innerOf, listedNowOrLater, own } from '../internal/own';
import { below, depthOf, pathOf, type At } from '../internal/paths';
import { settled, type Answer, type Given, type Piece } from '../internal/pieces';
import { belowAUnion, callInRun, currentRun, type Run } from '../internal/run';
import { err, isOk, type Result } from '../result';

import { markAsked } from './parts';
import { isObjectLike, isObjectRecord, isOwnField } from './plain';

import type { MaybeAsyncValidator, ValidatorMapOutput, ValidationError, Validator } from './core';

/** Options for {@link union}. */
export type UnionOptions = {
  /** When true (the default), a union that fails reports every validator's errors; when false, only the first's. */
  collectAllErrors?: boolean | undefined;
  /** Put before each error message, as `${errorPrefix}: ${message}`. */
  errorPrefix?: string | undefined;
};

/**
 * Create a validator that checks if a value matches any of the provided validators.
 * Returns the result of the first validator that accepts the value. If none does, returns every
 * validator's errors, or only the first validator's with `collectAllErrors: false`, each error once.
 *
 * In one run, a call of `validate()`, `validateAndFormatResult()`, `is()`, a Standard Schema's `validate`, or of the
 * union itself outside them, a union that another union's members reach again for the same object at the same path
 * gives the answer it gave there, and doesn't try its members again: so members that reach the same part of a value,
 * as a tree's members reach its children, check it once, and the time no longer doubles with each level. A value that
 * passes then costs time in proportion to its size; one that fails, to its size times its depth, since each level
 * lists the errors below it, and the depth is at most 500 keys. Its members' predicates, transforms and getters run
 * once for that object at that path in the run, and the answer is the same `Result` each time, its output and its
 * errors the same objects: a validator that changes the value it is given, or an output it hands on, in place would see
 * that, so none does. Each error keeps the place it was first listed at, in the order the union tried its members.
 * Runs at the same time keep their answers apart, and a run's answers go when it ends. A value that is no object or
 * function is tried each time. A union built anew each time it is read, as by a getter that returns `union([...])`, is
 * a new union each time: build it once and name it. A validator of your own that calls a union after an `await` starts
 * a new run.
 *
 * The list is read by its indexes, from 0 while the index is below its length, which is read again before each index:
 * no method of the list is called. It is read each time the union runs, and each time it is asked what it is made of
 * (`partsOf`), never as it is built.
 *
 * @example
 * const validate = union([string(), number()]);
 * validate('hello'); // ok("hello")
 * validate(42);      // ok(42)
 * validate(true);    // err([...all errors...])
 *
 * @param validators - Array of validators to try in order
 * @param options - Configuration options
 * @returns A validator that succeeds if any of the provided validators succeed
 */
export function union<I>(validators: [], options?: UnionOptions): Validator<I, never>;

export function union<I, O1>(validators: [Validator<I, O1>], options?: UnionOptions): Validator<I, O1>;
export function union<I, O1>(
  validators: [MaybeAsyncValidator<I, O1>],
  options?: UnionOptions,
): MaybeAsyncValidator<I, O1>;

export function union<I, O1, O2>(
  validators: [Validator<I, O1>, Validator<I, O2>],
  options?: UnionOptions,
): Validator<I, O1 | O2>;
export function union<I, O1, O2>(
  validators: [MaybeAsyncValidator<I, O1>, MaybeAsyncValidator<I, O2>],
  options?: UnionOptions,
): MaybeAsyncValidator<I, O1 | O2>;

export function union<I, O1, O2, O3>(
  validators: [Validator<I, O1>, Validator<I, O2>, Validator<I, O3>],
  options?: UnionOptions,
): Validator<I, O1 | O2 | O3>;
export function union<I, O1, O2, O3>(
  validators: [MaybeAsyncValidator<I, O1>, MaybeAsyncValidator<I, O2>, MaybeAsyncValidator<I, O3>],
  options?: UnionOptions,
): MaybeAsyncValidator<I, O1 | O2 | O3>;

export function union<I, O1, O2, O3, O4>(
  validators: [Validator<I, O1>, Validator<I, O2>, Validator<I, O3>, Validator<I, O4>],
  options?: UnionOptions,
): Validator<I, O1 | O2 | O3 | O4>;
export function union<I, O1, O2, O3, O4>(
  validators: [
    MaybeAsyncValidator<I, O1>,
    MaybeAsyncValidator<I, O2>,
    MaybeAsyncValidator<I, O3>,
    MaybeAsyncValidator<I, O4>,
  ],
  options?: UnionOptions,
): MaybeAsyncValidator<I, O1 | O2 | O3 | O4>;

export function union<I, O1, O2, O3, O4, O5>(
  validators: [Validator<I, O1>, Validator<I, O2>, Validator<I, O3>, Validator<I, O4>, Validator<I, O5>],
  options?: UnionOptions,
): Validator<I, O1 | O2 | O3 | O4 | O5>;
export function union<I, O1, O2, O3, O4, O5>(
  validators: [
    MaybeAsyncValidator<I, O1>,
    MaybeAsyncValidator<I, O2>,
    MaybeAsyncValidator<I, O3>,
    MaybeAsyncValidator<I, O4>,
    MaybeAsyncValidator<I, O5>,
  ],
  options?: UnionOptions,
): MaybeAsyncValidator<I, O1 | O2 | O3 | O4 | O5>;

export function union<I, O>(validators: Array<Validator<I, O>>, options?: UnionOptions): Validator<I, O>;
export function union<I, O>(
  validators: Array<MaybeAsyncValidator<I, O>>,
  options?: UnionOptions,
): MaybeAsyncValidator<I, O>;

export function union<I, O>(
  validators: Array<MaybeAsyncValidator<I, O>>,
  options?: UnionOptions,
): MaybeAsyncValidator<I, O> {
  const { collectAllErrors = true, errorPrefix } = options || {};

  // A failing union's piece holds its members' pieces, a list a validator not in the registry gave read and copied here,
  // once every member has run, as 0.17.1 read it; the list is made where the answer leaves the library, each error once
  const failed = (pieces: (Piece | Given)[]): Answer<never> =>
    err({
      kind: 'union',
      pieces: (collectAllErrors ? pieces : pieces.slice(0, 1)).map((piece) => settled(piece)),
      prefix: errorPrefix,
    });

  // From the first member that answers later: awaits it, then runs each member after it in order, in the run the union
  // ran in. Apart from the inner form: written in it as a closure, it took more of the stack at each level of a value
  const finishLater = async (
    first: number,
    answer: PromiseLike<Answer<O>>,
    pieces: (Piece | Given)[],
    value: I,
    at: At,
    run: Run,
  ): Promise<Answer<O>> => {
    for (let j = first; j < validators.length; j++) {
      const r = await (j === first
        ? answer
        : // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
          callAtIn(run, validators[j]!, value, at));
      if (isOk(r)) return r;
      pieces.push(r.error);
    }
    return failed(pieces);
  };

  // The answers this union gave below another union, by run
  const kept: Kept<Answer<O> | Promise<Answer<O>>> = new WeakMap();

  // What the library's own call: the first member's answer that passes, or every member's piece. Below a union, for an
  // object, the answer it kept in this run for that object at this path, or the one it gives, kept there. It calls its
  // members itself, and not through a helper, so each level of a value takes one frame of the union's. With
  // `outermost`, it was called by itself, in the run it started for its members, and keeps nothing
  const inner = (value: I, at: At, outermost?: true): Answer<O> | Promise<Answer<O>> => {
    let answers: Map<object, Entry<Answer<O> | Promise<Answer<O>>>> | undefined;
    let key: string | undefined;
    // A value with nothing below it is tried each time: no union can be reached again below it
    if (!outermost && isObjectLike(value)) {
      const run = currentRun();
      // With no union above it trying members, nothing reaches it again for this value at this path: it keeps nothing,
      // and tries its members below a union, where the unions they reach keep their answers. Called outside any run, it
      // starts one
      if (!run.belowAUnion) return callInRun(belowAUnion(), tryOutermost, value, at);
      answers = kept.get(run.answers);
      if (answers === undefined) kept.set(run.answers, (answers = new Map()));
      const entry = answers.get(value);
      if (entry !== undefined) {
        if (samePlace(entry.at, at)) return entry.answer;
        key = keyOf(at);
        const other = entry.others?.get(key);
        if (other !== undefined) return other;
      }
    }

    let answer: Answer<O> | Promise<Answer<O>> | undefined;
    if (validators.length === 0) {
      answer = failed([[{ path: pathOf(at), message: 'No validators provided to union' }]]);
    } else {
      const pieces: (Piece | Given)[] = [];
      // Try each validator in order
      for (let i = 0; i < validators.length; i++) {
        // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
        const validator = validators[i]!;
        const memberInner = innerOf(validator);
        const result = memberInner === undefined ? asAnswer(validator(value, pathOf(at))) : memberInner(value, at);
        if (isPromiseLike(result)) {
          // Switch to async path: await this result, then continue sequentially, each member after it run again in the
          // run the union ran in
          answer = finishLater(i, result, pieces, value, at, currentRun());
          break;
        }
        if (isOk(result)) {
          // The first successful result
          answer = result;
          break;
        }
        // Collect errors for error reporting
        pieces.push(result.error);
      }
      // Every validator failed
      answer ??= failed(pieces);
    }

    // Kept for an object below a union: what `answers` is set for
    if (answers !== undefined && isObjectLike(value)) {
      if (isPromiseLike(answer)) keepOnceSettled(answers, value, at, key, answer);
      else keep(answers, value, at, key, answer);
    }
    return answer;
  };

  // The outermost union, in the run it started for its members: it tries them, and keeps nothing
  const tryOutermost = (value: I, at: At): Answer<O> | Promise<Answer<O>> => inner(value, at, true);

  // What the function users call gave for each answer kept in a run, so that one reached again gives the same Result
  const given = new WeakMap<object, Result<O, ValidationError[]> | Promise<Result<O, ValidationError[]>>>();

  return markAsked(
    own((value, path = []) => {
      const answer = inner(value, path);
      if (!isPromiseLike(answer) && answer.ok) return answer;
      // An answer is kept only for a value with something below it, below a union trying its members
      if (!isObjectLike(value) || !currentRun().belowAUnion) return listedNowOrLater(answer);
      let result = given.get(answer);
      if (result === undefined) given.set(answer, (result = listedNowOrLater(answer)));
      return result;
    }, inner),
    { kind: 'union', members: validators },
  );
}

/**
 * What a union answered for one value in a run: the first path it was reached at and its answer, then any other path,
 * by its segments, which only a value held at two places reaches.
 */
type Entry<A> = { readonly at: At; answer: A; others: Map<string, A> | undefined };

/** What a union answered below another union, by run (what the run keeps answers by), then by value. */
type Kept<A> = WeakMap<object, Map<object, Entry<A>>>;

/**
 * Whether two paths name the same place: the same segments, in order.
 *
 * @param a - A path
 * @param b - Another
 * @returns Whether they are the same
 */
const samePath = (a: readonly string[], b: readonly string[]): boolean => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own arrays
    if (a[i] !== b[i]) return false;
  }
  return true;
};

/**
 * Whether two paths name the same place: the same link, or links with the same key whose paths above name the same
 * place, walked up in a loop; once either is a root, the same segments, as the path a validator of your own passed on
 * names the place a link does.
 *
 * @param a - A path
 * @param b - Another
 * @returns Whether they are the same
 */
const samePlace = (a: At, b: At): boolean => {
  if (depthOf(a) !== depthOf(b)) return false;
  let left = a;
  let right = b;
  while (left !== right && !Array.isArray(left) && !Array.isArray(right)) {
    if (left.key !== right.key) return false;
    left = left.above;
    right = right.above;
  }
  return left === right || samePath(pathOf(left), pathOf(right));
};

/** A path's key among a value's other paths: its segments. */
const keyOf = (at: At): string => JSON.stringify(pathOf(at));

/**
 * Keeps `answer` for `value` at `at`, against what `answers` holds for `value` now: a union reached again for this
 * value from inside its answer, at another path, may have kept one meanwhile.
 *
 * @param answers - The run's answers, by value
 * @param value - The value
 * @param at - Its path
 * @param key - Its key among the value's other paths, when already made
 * @param answer - What the union answered
 */
const keep = <A>(answers: Map<object, Entry<A>>, value: object, at: At, key: string | undefined, answer: A): void => {
  const entry = answers.get(value);
  if (entry === undefined) answers.set(value, { at, answer, others: undefined });
  else if (samePlace(entry.at, at)) entry.answer = answer;
  else (entry.others ??= new Map()).set(key ?? keyOf(at), answer);
};

/**
 * Keeps an answer that settles later once it settles ({@link keep}), so that the union reached again for this value at
 * this path from inside that answer tries again meanwhile, rather than waiting for itself.
 *
 * @param answers - The run's answers, by value
 * @param value - The value
 * @param at - Its path
 * @param key - Its key among the value's other paths, when already made
 * @param answer - What the union answered, later
 */
const keepOnceSettled = <A>(
  answers: Map<object, Entry<A>>,
  value: object,
  at: At,
  key: string | undefined,
  answer: A & PromiseLike<unknown>,
): void => {
  const settled = (): void => keep(answers, value, at, key, answer);
  answer.then(settled, settled);
};

/**
 * Create a discriminated union validator that selects the validator based on
 * a discriminant field's value.
 *
 * The value must be a record ({@link isObjectRecord}), as for `object`: a list, a `Date`, a `Map` and every other value
 * with a type tag of its own fail with `Expected an object`.
 *
 * Its variants are the keys `Object.keys` gives of the map, as an object's fields are: a value whose discriminant is
 * any other key fails with `fallbackMessage`. The map is read as `object` reads its record: each time the union runs,
 * and each time it is asked what it is made of (`partsOf`), never as it is built, so a variant can name the union
 * through a getter. A key of the map whose entry is `undefined`, `null` or otherwise falsy is no variant: its value
 * fails with `fallbackMessage`, and it is not among the variants the union says it has.
 *
 * @example
 * const validate = discriminatedUnion('type', {
 *   text: object({ type: required(literal('text')), content: required(string()) }),
 *   image: object({ type: required(literal('image')), url: required(string()) }),
 * });
 * validate({ type: 'text', content: 'hello' }); // ok(...)
 * validate({ type: 'unknown' });                 // err(...)
 *
 * @param discriminantField - The name of the field to use as discriminant
 * @param validatorMap - Map of discriminant values to validators
 * @param fallbackMessage - Message when the discriminant value is not found
 * @returns A validator that selects the appropriate schema based on the discriminant
 */
export function discriminatedUnion<const M extends Record<string, Validator<unknown, unknown>>>(
  discriminantField: string,
  validatorMap: M,
  fallbackMessage?: string,
): Validator<unknown, ValidatorMapOutput<M>>;
export function discriminatedUnion<const M extends Record<string, MaybeAsyncValidator<unknown, unknown>>>(
  discriminantField: string,
  validatorMap: M,
  fallbackMessage?: string,
): MaybeAsyncValidator<unknown, ValidatorMapOutput<M>>;
export function discriminatedUnion<const M extends Record<string, MaybeAsyncValidator<unknown, unknown>>>(
  discriminantField: string,
  validatorMap: M,
  fallbackMessage: string = `Invalid discriminant value for '${discriminantField}'`,
): MaybeAsyncValidator<unknown, ValidatorMapOutput<M>> {
  /** The discriminant a value holds, or, when it holds none, its error at `at`. */
  const discriminantOf = (value: unknown, at: At): string | Result<never, ValidationError[]> => {
    // Ensure value is a record, as object() does
    if (!isObjectRecord(value)) {
      return err([{ path: pathOf(at), message: 'Expected an object' }]);
    }

    // Extract the discriminant value from the input's own properties, as object() reads its fields
    // eslint-disable-next-line security/detect-object-injection -- discriminantField is a schema-defined string literal
    const discriminantValue = Object.hasOwn(value, discriminantField) ? value[discriminantField] : undefined;

    // Ensure discriminant value exists and is a string
    if (typeof discriminantValue !== 'string') {
      return err([
        {
          path: pathOf(below(at, discriminantField)),
          message: `Missing or invalid discriminant field '${discriminantField}'`,
        },
      ]);
    }
    return discriminantValue;
  };

  /**
   * The validator for a discriminant value, from the map's fields, the keys Object.keys gives (isOwnField), so a value
   * like 'constructor' or 'toString' can't reach Object.prototype and run a built-in as the validator.
   */
  const variantOf = (discriminantValue: string): MaybeAsyncValidator<unknown, ValidatorMapOutput<M>> | undefined =>
    // SAFETY: ValidatorMapOutput<M> is derived from the validators in M, so the
    // cast is sound — the variant's output is always one of the branch output types.
    // eslint-disable-next-line security/detect-object-injection -- discriminantValue is one of validatorMap's fields
    (isOwnField(validatorMap, discriminantValue) ? validatorMap[discriminantValue] : undefined) as
      | MaybeAsyncValidator<unknown, ValidatorMapOutput<M>>
      | undefined;

  /** The error for a discriminant value no variant has. */
  const noVariant = (at: At, discriminantValue: string): Result<never, ValidationError[]> =>
    err([{ path: pathOf(below(at, discriminantField)), message: `${fallbackMessage}: '${discriminantValue}'` }]);

  return markAsked(
    own(
      (value, path = []) => {
        const discriminantValue = discriminantOf(value, path);
        if (typeof discriminantValue !== 'string') return discriminantValue;
        const variant = variantOf(discriminantValue);
        // The function users call hands on what the variant gives, as it is, settled or not: what reads it turns a
        // thenable into a promise
        return variant ? variant(value, path) : noVariant(path, discriminantValue);
      },
      (value, at) => {
        const discriminantValue = discriminantOf(value, at);
        if (typeof discriminantValue !== 'string') return discriminantValue;
        const variant = variantOf(discriminantValue);
        if (!variant) return noVariant(at, discriminantValue);
        // Called here, and not through a helper, so each level of a value takes the frames it took with a path
        const inner = innerOf(variant);
        return inner === undefined ? asAnswer(variant(value, pathOf(at))) : inner(value, at);
      },
    ),
    { kind: 'discriminatedUnion', field: discriminantField, variants: validatorMap },
  );
}
