// The library's own validators, as this copy of the package knows them: each has an inner form, which takes its path as
// a link (`At`) and gives its errors as a piece (`Answer`), so a combinator calls a child of its own through it, and any
// other child as before, with an array made for it, its list held as it gave it. A check of one value is also known by
// what it says it takes (`describedBy`). Known by identity, in WeakMaps of this copy: a Proxy around a validator, a
// bound or wrapped one, and another copy's are not in them, and are called as a validator of your own is, so a Proxy's
// apply trap runs and nothing of it is read.
//
// Not part of the package's API.

import { err, type Result } from '../result';

import { isPromiseLike } from './answers';
import { pathOf, type At } from './paths';
import { asGiven, listOf, settled, type Answer } from './pieces';
import { callInRun, type Run } from './run';

import type { MaybeAsyncValidator, ValidationError } from '../schema/core';
import type { SchemaParts } from '../schema/parts';

/** What a validator answers to whoever calls it from outside the library: its errors as a list. */
type Listed<O> = Result<O, ValidationError[]>;

/** A validator as the library's own call it: with its path as a link, giving its errors as a piece. */
export type Inner<I, O> = (value: I, at: At) => Answer<O> | Promise<Answer<O>>;

/** Each validator of the library's own, with its inner form. */
const inners = new WeakMap<object, Inner<never, unknown>>();

/**
 * Registers a validator the library just built as one of its own, its own inner form, as a check of one value is: it
 * takes its path as a link, and gives its errors as a list. Typed by what it takes and what it answers, so the function
 * written in the call takes the type of its value from where it is returned. The function is written where it is
 * passed, never assigned to a name first: a function assigned to a `const` takes that name, and a validator has none.
 *
 * @param validator - The function the library just built
 * @returns The same function
 */
export function own<I, A extends Listed<unknown> | Promise<Listed<unknown>>>(
  validator: (value: I, at?: At) => A,
): (value: I, at?: At) => A;
/**
 * Registers a combinator the library just built, the function users call, with its inner form, which the library's own
 * call: the function users call gives the list, and is written where it is passed, as above.
 *
 * @param validator - The function users call
 * @param inner - What the library's own call: what it takes and gives, with a link and a piece
 * @returns The function users call
 */
export function own<I, O, A extends Listed<O> | Promise<Listed<O>>>(
  validator: (value: I, path?: string[]) => A,
  inner: Inner<I, O>,
): (value: I, path?: string[]) => A;
export function own(...args: [Inner<never, unknown>] | [object, Inner<never, unknown>]): object {
  const [validator] = args;
  inners.set(validator, args.length === 1 ? args[0] : args[1]);
  return validator;
}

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

/** What a check of one value says it takes. */
type ValueParts = Extract<SchemaParts, { kind: 'value' }>;

/**
 * What each check of one value the library made says it takes: what it says, or, for one that reads its values from a
 * list each time it runs, what reads them then.
 */
const descriptions = new WeakMap<object, ValueParts | (() => ValueParts | undefined)>();

/**
 * Keeps what a check of one value the library just built says it takes, for the library's own to read
 * ({@link describedBy}). Set as the check is marked, and never by `withParts()`: what that says is a caller's, and
 * nothing the library trusts.
 *
 * @param validator - The check the library just built
 * @param description - What it says, or what reads it at each call
 */
export const describeAs = (validator: object, description: ValueParts | (() => ValueParts | undefined)): void => {
  descriptions.set(validator, description);
};

/**
 * What a check of one value the library made says it takes, as `partsOf()` says it, read now: its kind and its fixed
 * values. Undefined for any other validator: a combinator, a validator of your own, one `withParts()` built, a Proxy,
 * a bound one, another copy's, and a check whose list of values holds something that is no primitive.
 *
 * @param validator - Any validator
 * @returns What it says it takes, or undefined
 */
export const describedBy = (validator: object): ValueParts | undefined => {
  const description = descriptions.get(validator);
  return typeof description === 'function' ? description() : description;
};

/**
 * What a validator not in the registry answered, as the library's own read it: now, or once it settles, as a native
 * promise. A failing answer holds its list as it was given, which the combinator that reads it copies ({@link settled}).
 *
 * @param answer - What the validator answered
 * @returns The same answer, for the library's own
 */
export const asAnswer = <O>(answer: Listed<O> | Promise<Listed<O>>): Answer<O> | Promise<Answer<O>> =>
  isPromiseLike(answer) ? Promise.resolve(answer).then(asGiven) : asGiven(answer);

/**
 * A validator as the library's own call it: its inner form, or, for any other, a function that calls it with the path
 * as an array made for it. For a combinator whose child is the same at each run, chosen once as it is built, so that
 * each run makes one call, and each level of a value takes the frames it took with a path; `lazy()`, whose child is
 * read at each run, chooses at each run, and calls what this returns.
 *
 * @param validator - The combinator's child
 * @returns What the combinator calls with a link
 */
export const toInner = <I, O>(validator: MaybeAsyncValidator<I, O>): Inner<I, O> =>
  innerOf(validator) ?? ((value, at) => asAnswer(validator(value, pathOf(at))));

/**
 * A failing answer's list, made once, as the function users call gives it.
 *
 * @param answer - What an inner form answered
 * @returns The answer with its errors as a list
 */
export const listed = <O>(answer: Answer<O>): Listed<O> => (answer.ok ? answer : err(listOf(settled(answer.error))));

/**
 * What an inner form answered, as the function users call gives it: a failing answer's list made once, now or once it
 * settles.
 *
 * @param answer - What an inner form answered, now or later
 * @returns The answer with its errors as a list, now or later
 */
export const listedNowOrLater = <O>(answer: Answer<O> | Promise<Answer<O>>): Listed<O> | Promise<Listed<O>> =>
  isPromiseLike(answer) ? answer.then(listed) : listed(answer);

/**
 * The function users call for a combinator whose inner form is `inner`: it runs the inner form with the path it is
 * given, and makes the list of a failing answer once, now or once it settles. Written where it is returned, so it has
 * no name, and its path has a default, so its length is 1.
 *
 * @param inner - The combinator's inner form
 * @returns The function users call
 */
export const outer =
  <I, O>(inner: Inner<I, O>): MaybeAsyncValidator<I, O> =>
  (value, path = []) =>
    listedNowOrLater(inner(value, path));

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
const callAt = <I, O>(child: MaybeAsyncValidator<I, O>, value: I, at: At): Answer<O> | Promise<Answer<O>> => {
  const inner = innerOf(child);
  return inner === undefined ? asAnswer(child(value, pathOf(at))) : inner(value, at);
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
): Answer<O> | Promise<Answer<O>> => callInRun(run, (input: I, place: At) => callAt(child, input, place), value, at);
