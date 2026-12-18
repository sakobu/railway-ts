// The library's own validators, as this copy of the package knows them: each has an inner form, which takes its path as
// a link (`At`) and gives its errors as a piece (`Answer`), so a combinator calls a child of its own through it, and any
// other child as before, with an array made for it, its list held as it gave it. A check of one value is also known by
// what it says it takes (`describedBy`), and a combinator by how it tells a value it certainly fails (`misfitOf`), which
// a union reads to set aside the members a value can't fit. Known by identity, in WeakMaps of this copy: a Proxy around
// a validator, a bound or wrapped one, and another copy's are not in them, and are called as a validator of your own
// is, so a Proxy's apply trap runs and nothing of it is read, and no union sets one aside.
//
// Not part of the package's API.

import { err, type Result } from '../result';
import { isDate } from '../schema/dates';
import { isObjectRecord } from '../schema/plain';

import { isPromiseLike } from './answers';
import { pathOf, type At } from './paths';
import { asGiven, firstOf, listOf, settled, type Answer } from './pieces';
import { callInRun, type Run } from './run';

import type { MaybeAsyncValidator, ValidationError } from '../schema/core';
import type { SchemaParts, ValueKind, ValuePrimitive } from '../schema/parts';

/** What a validator answers to whoever calls it from outside the library: its errors as a list. */
type Listed<O> = Result<O, ValidationError[]>;

/** A validator as the library's own call it: with its path as a link, giving its errors as a piece. */
export type Inner<I, O> = (value: I, at: At) => Answer<O> | Promise<Answer<O>>;

/**
 * What a member set aside was expecting at its place: the kind a check of one value takes, or `'object'` or `'array'`
 * for a combinator that takes one, or the only values a check takes, when it takes only some, which it is set aside by
 * whatever its kind.
 */
export type Expected = ValueKind | 'object' | 'array' | readonly ValuePrimitive[];

/**
 * Why a union sets a member aside for a value, which it certainly fails ({@link misfitOf}):
 * - `kind`: the value isn't of the kind the member takes. `messageOf` gives what the check that set it aside says for
 *   the value, the message it gives when it runs, made when asked.
 * - `value`: the value is of its kind, but the check takes only some values, and the check fails it, with `message`.
 * - `field`: the member is an `object()` whose field `key` takes only some values, and the field's validator fails the
 *   value's own property there, with `message`: the first such field in the schema's order.
 * - `members`: the member is a `union()`, and the value fits none of its members, each set aside as `misfits` say, in
 *   its order.
 */
export type Misfit =
  | { readonly by: 'kind'; readonly expected: Expected; readonly messageOf: () => string }
  | { readonly by: 'value'; readonly expected: readonly ValuePrimitive[]; readonly message: string }
  | {
      readonly by: 'field';
      readonly key: string;
      readonly expected: readonly ValuePrimitive[];
      readonly message: string;
    }
  | { readonly by: 'members'; readonly misfits: readonly Misfit[] };

/**
 * What a union's check of which members a value fits has read of the value, so that it reads it once however many
 * members read it: whether it is a record ({@link isRecord}).
 */
export type Facts = { record: boolean | undefined };

/** Why a combinator is set aside for a value, or undefined when it may pass it ({@link misfitOf}). */
export type MisfitOf<I> = (value: I, facts: Facts) => Misfit | undefined;

/** What a check of one value says it takes. */
type ValueParts = Extract<SchemaParts, { kind: 'value' }>;

/** What the registry holds of a validator of the library's own. */
type Known<I, O> = {
  /** Its inner form. */
  readonly inner: Inner<I, O>;
  /**
   * For a combinator, why it is set aside for a value, or undefined when it may pass it: what {@link misfitOf} gives.
   * Undefined for a check of one value, told by what it says it takes, and for a combinator no value is set aside for.
   */
  readonly misfit?: MisfitOf<I> | undefined;
  /** For `required()`: the validator it runs for a value that is neither `null` nor `undefined`. */
  readonly requires?: object | undefined;
  /**
   * For a check of one value, what it says it takes, or, for one that reads its values from a list each time it runs,
   * what reads them then ({@link describeAs}).
   */
  said?: ValueParts | (() => ValueParts | undefined);
  /** The kind and the values it says, read as its own at the first read, for what it says once ({@link takenBy}). */
  taken?: Taken | undefined;
};

/** The kind a check of one value says it takes, and the only values it takes, each as its own ({@link takenOf}). */
type Taken = { readonly takes: ValueKind | undefined; readonly values: readonly ValuePrimitive[] | undefined };

/** Each validator of the library's own, with its inner form, how it is set aside, and what it says it takes. */
const known = new WeakMap<object, Known<never, unknown>>();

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
 * call, and how it is set aside: the function users call gives the list, and is written where it is passed, as above.
 *
 * @param validator - The function users call
 * @param inner - What the library's own call: what it takes and gives, with a link and a piece
 * @param misfit - Why a value certainly fails it, or undefined when it may pass ({@link misfitOf}); none for a
 * combinator that may pass any value
 * @param requires - For `required()`, the validator it runs: a field whose validator is `required()` of a check that
 * takes only some values takes those values ({@link misfitAt})
 * @returns The function users call
 */
export function own<I, O, A extends Listed<O> | Promise<Listed<O>>>(
  validator: (value: I, path?: string[]) => A,
  inner: Inner<I, O>,
  misfit?: MisfitOf<I>,
  requires?: object,
): (value: I, path?: string[]) => A;
export function own(
  ...args:
    | [Inner<never, unknown>]
    | [object, Inner<never, unknown>, (MisfitOf<never> | undefined)?, (object | undefined)?]
): object {
  const [validator] = args;
  known.set(validator, args.length === 1 ? { inner: args[0] } : { inner: args[1], misfit: args[2], requires: args[3] });
  return validator;
}

/**
 * What the registry holds of a validator, when it is one of the library's own.
 *
 * @param validator - Any validator
 * @returns Its inner form and how it is set aside, or undefined for a validator of your own, a Proxy, or another copy's
 */
const knownOf = <I, O>(validator: MaybeAsyncValidator<I, O>): Known<I, O> | undefined =>
  // SAFETY: own() registers a validator only with its own inner form and misfit, which take and give what the validator
  // does; the map loses that tie, holding each as one that takes nothing and gives anything
  known.get(validator) as Known<I, O> | undefined;

/**
 * A validator's inner form, when it is one of the library's own: the function to call with a link.
 *
 * @param validator - Any validator
 * @returns Its inner form, or undefined for a validator of your own, a Proxy, or another copy's
 */
export const innerOf = <I, O>(validator: MaybeAsyncValidator<I, O>): Inner<I, O> | undefined =>
  knownOf(validator)?.inner;

/**
 * Keeps what a check of one value the library just built says it takes, for the library's own to read
 * ({@link describedBy}), in the registry beside its inner form ({@link own}, which registers it first). Set as the
 * check is marked, and never by `withParts()`: what that says is a caller's, and nothing the library trusts.
 *
 * @param validator - The check the library just built
 * @param description - What it says, or what reads it at each call
 */
export const describeAs = (validator: object, description: ValueParts | (() => ValueParts | undefined)): void => {
  const entry = known.get(validator);
  if (entry !== undefined) entry.said = description;
};

/**
 * The kind and the values a check says, read as the description's own: a kind or values planted on `Object.prototype`
 * are none.
 */
const takenOf = (said: ValueParts): Taken => ({
  takes: Object.hasOwn(said, 'takes') ? said.takes : undefined,
  values: Object.hasOwn(said, 'values') ? said.values : undefined,
});

/**
 * The kind and the values an entry of the registry says, read now: kept at the first read for a check that says them
 * once, and read at each for one that reads its list each time.
 */
const takenBy = (entry: Known<never, unknown> | undefined): Taken | undefined => {
  if (entry === undefined || entry.taken !== undefined) return entry?.taken;
  const said = entry.said;
  if (typeof said !== 'function') return said === undefined ? undefined : (entry.taken = takenOf(said));
  const now = said();
  return now === undefined ? undefined : takenOf(now);
};

/** What an entry of the registry says it takes, read now. */
const saidBy = (entry: Known<never, unknown> | undefined): ValueParts | undefined => {
  const said = entry?.said;
  return typeof said === 'function' ? said() : said;
};

/**
 * What a check of one value the library made says it takes, as `partsOf()` says it, read now: its kind and its fixed
 * values. Undefined for any other validator: a combinator, a validator of your own, one `withParts()` built, a Proxy,
 * a bound one, another copy's, and a check whose list of values holds something that is no primitive.
 *
 * @param validator - Any validator
 * @returns What it says it takes, or undefined
 */
export const describedBy = (validator: object): ValueParts | undefined => saidBy(known.get(validator));

/**
 * The message of what a check answered, when it failed: its first error's. Empty for an answer that passed or comes
 * later, which no check that sets a member aside gives.
 */
const messageOf = (answer: Answer<unknown> | Promise<Answer<unknown>>): string =>
  (isPromiseLike(answer) || answer.ok ? undefined : firstOf(answer.error)?.message) ?? '';

/** Whether a value is of a kind a check of one value takes ({@link ValueKind}), told as the checks tell it. */
const isOfKind = (value: unknown, kind: ValueKind): boolean => {
  if (kind === 'null') return value === null;
  return kind === 'date' ? isDate(value) : typeof value === kind;
};

/**
 * The only values a check of one value takes, as it says them now, read as its own: a value planted on
 * `Object.prototype` is none. Undefined for a validator that says none, and for any that isn't such a check.
 */
const valuesOf = (entry: Known<never, unknown> | undefined): readonly ValuePrimitive[] | undefined =>
  takenBy(entry)?.values;

/**
 * The root path the fit check runs a check at: one array, made once, which the error the check makes holds, and which
 * is never read, since only the error's message is.
 */
const ROOT: string[] = [];

/**
 * Whether the value a union checks its members against is a record ({@link isObjectRecord}), read once for all of
 * them: its type tag is read once, whatever getter it is.
 *
 * @param facts - What the check has read of the value
 * @param value - The value
 * @returns Whether it is a record
 */
export const isRecord = (facts: Facts, value: unknown): value is Readonly<Record<string, unknown>> =>
  (facts.record ??= isObjectRecord(value));

/**
 * Why a check of one value is set aside for a value, by what it says it takes ({@link describedBy}): by its kind, when
 * it says one and the value isn't of it; by its values, when it says some and the check itself fails the value, so
 * that its own test decides, as `literal()` matches `NaN` and `oneOf()` reads its list with `includes`.
 */
const checkMisfit = <I>(entry: Known<I, unknown>, value: I): Misfit | undefined => {
  const taken = takenBy(entry);
  if (taken === undefined) return undefined;
  const { takes, values } = taken;
  if (takes !== undefined && !isOfKind(value, takes)) {
    return { by: 'kind', expected: values ?? takes, messageOf: () => messageOf(entry.inner(value, ROOT)) };
  }
  if (values === undefined) return undefined;
  const answer = entry.inner(value, ROOT);
  return isPromiseLike(answer) || answer.ok ? undefined : { by: 'value', expected: values, message: messageOf(answer) };
};

/**
 * Why a union sets a member aside for a value: undefined when the value fits it, so that it may pass it, else why it
 * certainly fails it ({@link Misfit}), read before the member runs, without running anything it would not run, nor any
 * getter of what it is made of, but a getter that replaced a field of an `object()`'s record under the same keys, which
 * it reads as the data the field held. A check of one value is set aside by what it says it takes, and each combinator by
 * what it registered ({@link own}); every other validator fits: a check that says no kind and no values, a combinator
 * that may pass any value (`emptyAsOptional()`, `when()`), a validator of your own, one `withParts()` built, a Proxy,
 * and another copy's. A member whose reading throws fits, so that it runs and throws where it throws.
 *
 * @param validator - The member
 * @param value - The value
 * @param facts - What the union's check has read of the value, shared by every member it checks; none read yet when
 * none is given
 * @returns Why the value certainly fails it, or undefined
 */
export const misfitOf = <I>(
  validator: MaybeAsyncValidator<I, unknown>,
  value: I,
  facts?: Facts,
): Misfit | undefined => {
  const entry = knownOf(validator);
  if (entry === undefined) return undefined;
  try {
    return entry.misfit === undefined ? checkMisfit(entry, value) : entry.misfit(value, facts ?? { record: undefined });
  } catch {
    return undefined;
  }
};

/**
 * Why an `object()` is set aside at one of its fields, for a record: when the field's validator takes only some values
 * (a check of one value that says them, or `required()` of one) and fails the record's own property there, read as
 * `object()` reads it, `undefined` when it has none. Undefined for any other field, whose property isn't read, and for a
 * property the validator passes.
 *
 * @param validator - The field's validator
 * @param record - The value
 * @param key - The field
 * @returns Why the object is set aside there, or undefined
 */
export const misfitAt = <O>(
  validator: MaybeAsyncValidator<unknown, O>,
  record: Readonly<Record<string, unknown>>,
  key: string,
): Misfit | undefined => {
  const entry = knownOf(validator);
  if (entry === undefined) return undefined;
  const values = valuesOf(entry) ?? (entry.requires === undefined ? undefined : valuesOf(known.get(entry.requires)));
  if (values === undefined) return undefined;
  // eslint-disable-next-line security/detect-object-injection -- a field of the schema, read as object() reads it
  const answer = entry.inner(Object.hasOwn(record, key) ? record[key] : undefined, ROOT);
  return isPromiseLike(answer) || answer.ok
    ? undefined
    : { by: 'field', key, expected: values, message: messageOf(answer) };
};

/** Why an `object()` or a `discriminatedUnion()` is set aside for a value that is no record: one object. */
export const NO_RECORD: Misfit = /* @__PURE__ */ Object.freeze({
  by: 'kind',
  expected: 'object',
  messageOf: () => 'Expected an object',
});

/** Why an `array()`, a `tuple()` or a `tupleOf()` is set aside for a value that is no array: one object. */
export const NO_ARRAY: Misfit = /* @__PURE__ */ Object.freeze({
  by: 'kind',
  expected: 'array',
  messageOf: () => 'Expected an array',
});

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
