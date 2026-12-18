// The library's own validators, as this copy of the package knows them: each takes its path as a link (`At`), so a
// combinator calls a child of its own with one, and any other child as before, with an array made for it. Known by
// identity, in a WeakMap of this copy: a Proxy around a validator, a bound or wrapped one, and another copy's are not in
// it, and are called as a validator of your own is, so a Proxy's apply trap runs and nothing of it is read.
//
// Not part of the package's API.

import { pathOf, type At } from './paths';
import { callInRun, type Run } from './run';

import type { Result } from '../result';
import type { MaybeAsyncValidator, ValidationError } from '../schema/core';

/** A validator as the library's own call it: with its path as a link. */
export type Inner<I, O> = (value: I, at: At) => Result<O, ValidationError[]> | Promise<Result<O, ValidationError[]>>;

/** Each validator of the library's own, with its inner form, which is the validator itself. */
const inners = new WeakMap<object, Inner<never, unknown>>();

/**
 * Registers a validator the library just built as one of its own, its own inner form: it takes its path as a link.
 * Typed by what it takes and what it answers, so the function written in the call takes the type of its value from
 * where it is returned. The function is written where it is passed, never assigned to a name first: a function
 * assigned to a `const` takes that name, and a validator has none.
 *
 * @param validator - The function the library just built
 * @returns The same function
 */
export const own = <I, A extends Result<unknown, ValidationError[]> | Promise<Result<unknown, ValidationError[]>>>(
  validator: (value: I, at?: At) => A,
): ((value: I, at?: At) => A) => {
  inners.set(validator, validator);
  return validator;
};

/**
 * A validator's inner form, when it is one of the library's own: the function to call with a link.
 *
 * @param validator - Any validator
 * @returns Its inner form, or undefined for a validator of your own, a Proxy, or another copy's
 */
export const innerOf = <I, O>(validator: MaybeAsyncValidator<I, O>): Inner<I, O> | undefined =>
  // SAFETY: own() registers a validator only with its own inner form, which takes and gives what the validator does;
  // the map loses that tie, holding every inner form as one that takes nothing and gives anything
  inners.get(validator) as Inner<I, O> | undefined;

/**
 * A validator as the library's own call it: its inner form, or, for any other, a function that calls it with the path
 * as an array made for it. For a combinator whose child is the same at each run, chosen once as it is built, so that
 * each run makes one call, and each level of a value takes the frames it took with a path.
 *
 * @param validator - The combinator's child
 * @returns What the combinator calls with a link
 */
export const toInner = <I, O>(validator: MaybeAsyncValidator<I, O>): Inner<I, O> =>
  innerOf(validator) ?? ((value, at) => validator(value, pathOf(at)));

/**
 * Calls a child at `at`: one of the library's own with the link, and any other with the path as an array made for it,
 * as it was called before paths were links. A combinator that runs its children as it runs writes this call where it
 * makes it ({@link innerOf}), or calls what {@link toInner} chose: through a helper, each level of a value would take a
 * frame more, and a value nested deep would run the stack out sooner.
 *
 * @param child - The validator to call
 * @param value - Its value
 * @param at - Its path
 * @returns What it answers
 */
const callAt = <I, O>(
  child: MaybeAsyncValidator<I, O>,
  value: I,
  at: At,
): Result<O, ValidationError[]> | Promise<Result<O, ValidationError[]>> => {
  const inner = innerOf(child);
  return inner === undefined ? child(value, pathOf(at)) : inner(value, at);
};

/**
 * Calls a child at `at` as {@link callAt} does, in `run`: for a combinator that goes on after an `await`, and runs
 * what it calls next in the run it ran in.
 *
 * @param run - The run while the child runs
 * @param child - The validator to call
 * @param value - Its value
 * @param at - Its path
 * @returns What it answers
 */
export const callAtIn = <I, O>(
  run: Run,
  child: MaybeAsyncValidator<I, O>,
  value: I,
  at: At,
): Result<O, ValidationError[]> | Promise<Result<O, ValidationError[]>> =>
  callInRun(run, (input: I, place: At) => callAt(child, input, place), value, at);
