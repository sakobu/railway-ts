// The library's own validators, as this copy of the package knows them: each has an inner form, which takes its path as
// a link (`At`) and gives its errors as a piece (`Answer`), so a combinator calls a child of its own through it, and any
// other child as before, with an array made for it, its list held as it gave it. A check of one value is also known by
// what it says it takes (`describedBy`), and a combinator by how it tells a value it certainly fails (`misfit`), which
// a union reads to set aside the members a value can't fit (`decided`). Known by identity, in WeakMaps of this copy: a Proxy around
// a validator, a bound or wrapped one, and another copy's are not in them, and are called as a validator of your own
// is, so a Proxy's apply trap runs and nothing of it is read, and no union sets one aside.
//
// Not part of the package's API.

import { err, type Result } from '../result';
import { isDate } from '../schema/dates';
import { isObjectRecord, sameValueZero } from '../schema/plain';

import { isPromiseLike } from './answers';
import { pathOf, type At } from './paths';
import { asGiven, firstOf, listOf, settled, type Answer } from './pieces';
import { callInRun, type Run } from './run';

import type { MaybeAsyncValidator, ValidationError } from '../schema/core';
import type { SchemaParts, ValueKind, ValuePrimitive } from '../schema/parts';
import type { Voice } from './places';

/** What a validator answers to whoever calls it from outside the library: its errors as a list. */
type Listed<O> = Result<O, ValidationError[]>;

/** A validator as the library's own call it: with its path as a link, giving its errors as a piece. */
export type Inner<I, O> = (value: I, at: At) => Answer<O> | Promise<Answer<O>>;

/**
 * What a member set aside was expecting at its place: the kind a check of one value takes, or `'object'` or `'array'`
 * for a combinator that takes one, or the values a check says it takes. A check that says both expects its values, but
 * one whose list of values is empty beside a kind, as `stringEnum([])`'s, expects its kind.
 */
export type Expected = ValueKind | 'object' | 'array' | readonly ValuePrimitive[];

/**
 * Why a union sets a member aside for a value, which it certainly fails ({@link decided}): a check did
 * ({@link CheckMisfit}), or the member is a `union()` and the value fits none of its members ({@link MembersMisfit}).
 */
export type Misfit = CheckMisfit | MembersMisfit;

/**
 * Why a union sets aside a member that is a `union()`: the value fits none of its members, each set aside as `misfits`
 * say, in its order. `voice` is what that union says at its places, its own `message` and `errorPrefix`, which the
 * union above says there as a check's own message is said ({@link placesOf}).
 */
export type MembersMisfit = {
  readonly by: 'members';
  readonly misfits: readonly Misfit[];
  readonly voice: Voice | undefined;
};

/**
 * Why a check set a member aside:
 * - `kind`: the value isn't of the kind the member takes.
 * - `value`: the value is of its kind, but the check takes only some values, and the value isn't one of them.
 * - `field`: the member is an `object()` whose field `key` takes only some values, and the value's own property there
 *   isn't one of them: the first such field in the schema's order. `key` is undefined for the other two. `matched` is
 *   how many of its fields that take only some values the value's properties were one of before that one, 0 for the
 *   other two.
 *
 * `message()` gives what the check says there, the message it gives when it runs: made when a union reports it, and not
 * before.
 */
export type CheckMisfit = {
  readonly by: 'kind' | 'value' | 'field';
  readonly key: string | undefined;
  readonly expected: Expected;
  readonly matched: number;
  message(): string;
};

/**
 * A {@link CheckMisfit}: its message made from the check run on the value when asked, or, for a check that ran to tell,
 * kept from that run. A class where it pays: each reason is one object, its message a method of all of them, where a
 * function made for each was a closure and its context more, for each member a union sets aside. A failing
 * union([string(), number()]) called on its own took 77-79 ns under Bun, where it takes 68-69 (Node: 84-86, 82-84).
 */
class Reason<I> implements CheckMisfit {
  readonly by: 'kind' | 'value' | 'field';
  readonly key: string | undefined;
  readonly expected: Expected;
  readonly matched: number;
  private readonly check: Inner<I, unknown> | undefined;
  private readonly given: I;
  private readonly told: string;

  /**
   * @param by - How the check set the member aside
   * @param key - The field, for `field`
   * @param expected - What the check expected there
   * @param matched - For `field`, how many fields of fixed values matched before it
   * @param check - The check to run on `given` for its message, or undefined for one `told`
   * @param given - The value, or the property at the field
   * @param told - The message, for no `check`
   */
  constructor(
    by: 'kind' | 'value' | 'field',
    key: string | undefined,
    expected: Expected,
    matched: number,
    check: Inner<I, unknown> | undefined,
    given: I,
    told: string,
  ) {
    this.by = by;
    this.key = key;
    this.expected = expected;
    this.matched = matched;
    this.check = check;
    this.given = given;
    this.told = told;
  }

  message(): string {
    const { check, told } = this;
    return check === undefined ? told : messageOf(check(this.given, ROOT));
  }
}

/**
 * What a union's check of which members a value fits has read of the value, so that it reads it once however many
 * members read it: whether it is a record ({@link isRecord}).
 */
export type Facts = { record: boolean | undefined };

/**
 * What a union answers, as it is about to try it, for a member it can tell the fit of only by trying it: a union, there
 * or below `lazy()`, `required()` or `optional()`, which decides which of its members the value fits as it runs, and
 * answers that it fits none of them when it fits none ({@link decided}).
 */
export const TRYING: unique symbol = Symbol('trying');

/** What {@link TRYING} is. */
export type Trying = typeof TRYING;

/**
 * Why a combinator is set aside for a value, or undefined when it may pass it ({@link decided}). `trying`: the union
 * asking is about to try it, so a union may answer {@link TRYING} and tell by its answer; it never does when `trying`
 * is false, and a combinator that hands its answer on passes `trying` on as it was given. `why`: the union asking
 * reports why; else {@link SET_ASIDE} says that it is set aside, and nothing is made for it.
 */
export type MisfitOf<I> = (value: I, facts: Facts, trying: boolean, why: boolean) => Misfit | Trying | undefined;

/**
 * What says a member is set aside when the union asking reports nothing of it: a member the value fits is before it, or
 * the union only looks ahead for one. A union that reported it would fail at once, as it holds no check.
 */
export const SET_ASIDE: Misfit = /* @__PURE__ */ Object.freeze({
  by: 'members',
  misfits: /* @__PURE__ */ Object.freeze([]),
  voice: undefined,
});

/** What a check of one value says it takes. */
type ValueParts = Extract<SchemaParts, { kind: 'value' }>;

/** What the registry holds of a validator of the library's own. */
export type Known<I, O> = {
  /** Its inner form. */
  readonly inner: Inner<I, O>;
  /**
   * For a combinator, why it is set aside for a value, or undefined when it may pass it ({@link decided}).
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

/**
 * The kind a check of one value says it takes, and the values it says it takes, each as its own ({@link takenOf}); what a
 * member it sets aside expects ({@link Expected}); and whether it says them once, as `literal()` and `matches()` do: a
 * check that says its values once takes exactly them, as `literal()` matches its value (`NaN` matches `NaN`, `0` matches
 * `-0`), so a union decides it by them without running it. One that reads its values from a list each time it runs, as
 * `oneOf()` and `stringEnum()` do, runs to decide: a list can be an `Array` whose `includes` says otherwise.
 */
type Taken = {
  readonly takes: ValueKind | undefined;
  readonly values: readonly ValuePrimitive[] | undefined;
  readonly expected: Expected | undefined;
  readonly once: boolean;
};

/** Each validator of the library's own, with its inner form, how it is set aside, and what it says it takes. */
const known = new WeakMap<object, Known<never, unknown>>();

/**
 * Registers a validator the library just built as one of its own, its own inner form, as a check of one value is: it
 * takes its path as a link, and gives its errors as a list. What it says it takes, when it was marked first, is kept
 * ({@link describeAs}). Typed by what it takes and what it answers, so the function written in the call takes the type
 * of its value from where it is returned. The function is written where it is passed, never assigned to a name first:
 * a function assigned to a `const` takes that name, and a validator has none.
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
 * What it says it takes, when it was marked first, is kept, as above.
 *
 * @param validator - The function users call
 * @param inner - What the library's own call: what it takes and gives, with a link and a piece
 * @param misfit - Why a value certainly fails it, or undefined when it may pass ({@link decided}); none for a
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
  const entry: Known<never, unknown> =
    args.length === 1 ? { inner: args[0] } : { inner: args[1], misfit: args[2], requires: args[3] };
  // What it says, when it was marked before it was registered
  const said = known.get(validator)?.said;
  if (said !== undefined) entry.said = said;
  known.set(validator, entry);
  return validator;
}

/**
 * What the registry holds of a validator, when it is one of the library's own: its inner form, the function to call
 * with a link, and how it is set aside ({@link decided}).
 *
 * @param validator - Any validator
 * @returns What the registry holds of it, or undefined for a validator of your own, a Proxy, or another copy's
 */
export const knownOf = <I, O>(validator: MaybeAsyncValidator<I, O>): Known<I, O> | undefined =>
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
 * ({@link describedBy}), in the registry beside its inner form: registered as its own inner form, as {@link own}
 * registers a check, when it isn't yet, and kept by {@link own} when it registers the check after, so what it says is
 * kept whichever comes first. Its type asks for a function that takes its path as a link, as every check the library
 * registers does. Set as the check is marked, and never by `withParts()`: what that says is a caller's, and nothing the
 * library trusts.
 *
 * @param validator - The check the library just built
 * @param description - What it says, or what reads it at each call
 */
export const describeAs = (
  validator: Inner<never, unknown>,
  description: ValueParts | (() => ValueParts | undefined),
): void => {
  const entry = known.get(validator);
  if (entry === undefined) known.set(validator, { inner: validator, said: description });
  else entry.said = description;
};

/**
 * The kind and the values a check says, read as the description's own: a kind or values planted on `Object.prototype`
 * are none. What a member it sets aside expects is its values, or, where it says none beside a kind, that kind.
 */
const takenOf = (said: ValueParts, once: boolean): Taken => {
  const takes = Object.hasOwn(said, 'takes') ? said.takes : undefined;
  const values = Object.hasOwn(said, 'values') ? said.values : undefined;
  return {
    takes,
    values,
    expected: values !== undefined && (values.length > 0 || takes === undefined) ? values : takes,
    once,
  };
};

/**
 * The kind and the values an entry of the registry says, read now: kept at the first read for a check that says them
 * once, and read at each for one that reads its list each time.
 */
const takenBy = (entry: Known<never, unknown> | undefined): Taken | undefined => {
  if (entry === undefined || entry.taken !== undefined) return entry?.taken;
  const said = entry.said;
  if (typeof said !== 'function') return said === undefined ? undefined : (entry.taken = takenOf(said, true));
  const now = said();
  return now === undefined ? undefined : takenOf(now, false);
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

/**
 * Whether a value is of the kind a check of one value takes ({@link ValueKind}), told as the checks tell it, for a
 * union: `number()` takes a number that isn't `NaN`, as every check that says `'number'` and no values fails `NaN`
 * (`number()`, `integer()`, `finite()`), while a check that says values is told by them (`literal(NaN)` takes `NaN`).
 */
const isOfKind = (value: unknown, kind: ValueKind, values: readonly ValuePrimitive[] | undefined): boolean => {
  if (kind === 'null') return value === null;
  if (kind === 'date') return isDate(value);
  return typeof value === kind && (kind !== 'number' || values !== undefined || !Number.isNaN(value));
};

/** Whether a check that says its values once takes a value: one of them, as `literal()` matches its value. */
const holds = (values: readonly ValuePrimitive[], value: unknown): boolean => {
  for (let i = 0; i < values.length; i += 1) {
    // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
    if (sameValueZero(values[i], value)) return true;
  }
  return false;
};

/**
 * The root path a union runs a check at to tell whether a member fits, and makes the message of a check that set a
 * member aside at: one array, made once, which the error the check makes holds, and which is never read, since only its
 * message is.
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
 * it says one and the value isn't of it ({@link isOfKind}); by its values, when it says some and the value isn't one of
 * them: told by them for a check that says them once ({@link holds}), and by running the check for one that reads them
 * from a list, as `oneOf()` reads its list with `includes`. The message is made from the value when a union reports it.
 */
const checkMisfit = <I>(entry: Known<I, unknown>, value: I, why: boolean): Misfit | undefined => {
  const taken = takenBy(entry);
  const expected = taken?.expected;
  if (taken === undefined || expected === undefined) return undefined;
  const { takes, values } = taken;
  if (takes !== undefined && !isOfKind(value, takes, values)) {
    return why ? new Reason('kind', undefined, expected, 0, entry.inner, value, '') : SET_ASIDE;
  }
  if (values === undefined) return undefined;
  if (taken.once) {
    if (holds(values, value)) return undefined;
    return why ? new Reason('value', undefined, expected, 0, entry.inner, value, '') : SET_ASIDE;
  }
  const answer = entry.inner(value, ROOT);
  if (isPromiseLike(answer) || answer.ok) return undefined;
  return why ? new Reason('value', undefined, expected, 0, undefined, undefined, messageOf(answer)) : SET_ASIDE;
};

/**
 * Why a union sets a member aside for a value, from what the registry holds of it ({@link knownOf}): undefined when the
 * value fits it, so that it may pass it, else why it certainly fails it ({@link Misfit}), read before the member runs,
 * without running anything it would not run, nor any getter of what it is made of, but a getter that replaced a field of
 * an `object()`'s record under the same keys, which it reads as the data the field held. A check of one value is set
 * aside by what it says it takes, and each combinator by what it registered ({@link own}); every other validator fits:
 * a check that says no kind and no values, a combinator that may pass any value (`emptyAsOptional()`, `when()`), a
 * validator of your own, one `withParts()` built, a Proxy, and another copy's, none of which is in the registry. A
 * member whose reading throws fits, so that it runs and throws where it throws. A union about to be tried, there or
 * below `lazy()`, `required()` or `optional()`, says {@link TRYING}, and never when the union asking isn't about to try
 * it.
 *
 * @param entry - What the registry holds of the member
 * @param value - The value
 * @param facts - What the union's check has read of the value, shared by every member it checks
 * @param trying - Whether the union is about to try the member
 * @param why - Whether the union reports why: else {@link SET_ASIDE} says it is set aside
 * @returns Why the value certainly fails it, {@link TRYING}, or undefined
 */
export function decided<I>(
  entry: Known<I, unknown> | undefined,
  value: I,
  facts: Facts,
  trying: false,
  why: boolean,
): Misfit | undefined;
export function decided<I>(
  entry: Known<I, unknown> | undefined,
  value: I,
  facts: Facts,
  trying: boolean,
  why: boolean,
): Misfit | Trying | undefined;
export function decided<I>(
  entry: Known<I, unknown> | undefined,
  value: I,
  facts: Facts,
  trying: boolean,
  why: boolean,
): Misfit | Trying | undefined {
  if (entry === undefined) return undefined;
  try {
    return entry.misfit === undefined ? checkMisfit(entry, value, why) : entry.misfit(value, facts, trying, why);
  } catch {
    return undefined;
  }
}

/**
 * How a union tells that a field's validator certainly fails a property: it takes only some values, as a check of one
 * value that says them does, or `required()` of one, whose values the check says. Undefined for any other validator,
 * whose property a union never reads. Made once for each validator a field holds ({@link fieldRuleOf}).
 */
export type FieldRule = {
  readonly entry: Known<unknown, unknown>;
  readonly check: Known<never, unknown>;
  /** What the check says, for one that says it once; read at each check for one that reads its list each time. */
  readonly taken: Taken | undefined;
};

/**
 * How a union tells that a field's validator certainly fails a property ({@link FieldRule}): `object()` keeps it while
 * the field holds the same validator, which is what it is made of, and says what it takes, once.
 *
 * @param validator - The field's validator
 * @returns Its rule, or undefined for a validator that may take any property
 */
export const fieldRuleOf = <O>(validator: MaybeAsyncValidator<unknown, O>): FieldRule | undefined => {
  const entry = knownOf(validator);
  if (entry === undefined) return undefined;
  const check = entry.requires === undefined ? entry : known.get(entry.requires);
  if (check?.said === undefined) return undefined;
  const taken = typeof check.said === 'function' ? undefined : takenBy(check);
  // A check that says its values once, and none, never sets a field aside
  return taken !== undefined && taken.values === undefined ? undefined : { entry, check, taken };
};

/**
 * Why an `object()` is set aside at one of its fields, for a record: when the field's validator takes only some values
 * ({@link FieldRule}) and the record's own property there, read as `object()` reads it, `undefined` when it has none,
 * isn't one of them: told by them for a check that says them once, and by running the check for one that reads them
 * from a list; under `required()`, `null` and `undefined` by them too, which it never runs the check for. The message
 * is what the field's validator says, made when a union reports it. `true` for a property that is one of the values,
 * and `false` when the field takes any property now, as a check whose list holds an object does.
 *
 * @param rule - How the union tells it for the field's validator
 * @param record - The value
 * @param key - The field
 * @param why - Whether the union reports why: else {@link SET_ASIDE} says it is set aside
 * @param matched - How many fields of fixed values before it the record's properties were one of
 * @returns Why the object is set aside there, or whether the property is one of the field's values
 */
export const misfitAt = (
  rule: FieldRule,
  record: Readonly<Record<string, unknown>>,
  key: string,
  why: boolean,
  matched: number,
): Misfit | boolean => {
  const { entry, check } = rule;
  const taken = rule.taken ?? takenBy(check);
  const values = taken?.values;
  if (taken === undefined || values === undefined) return false;
  // eslint-disable-next-line security/detect-object-injection -- a field of the schema, read as object() reads it
  const given = Object.hasOwn(record, key) ? record[key] : undefined;
  const expected = taken.expected ?? values;
  if (taken.once || (check !== entry && (given === undefined || given === null))) {
    if (holds(values, given)) return true;
    return why ? new Reason('field', key, expected, matched, entry.inner, given, '') : SET_ASIDE;
  }
  const answer = entry.inner(given, ROOT);
  if (isPromiseLike(answer) || answer.ok) return true;
  return why ? new Reason('field', key, expected, matched, undefined, undefined, messageOf(answer)) : SET_ASIDE;
};

/** Why an `object()` or a `discriminatedUnion()` is set aside for a value that is no record: one object. */
export const NO_RECORD: Misfit = /* @__PURE__ */ Object.freeze(
  /* @__PURE__ */ new Reason('kind', undefined, 'object', 0, undefined, undefined, 'Expected an object'),
);

/** Why an `array()`, a `tuple()` or a `tupleOf()` is set aside for a value that is no array: one object. */
const NO_ARRAY: Misfit = /* @__PURE__ */ Object.freeze(
  /* @__PURE__ */ new Reason('kind', undefined, 'array', 0, undefined, undefined, 'Expected an array'),
);

/**
 * How an `array()`, a `tuple()` or a `tupleOf()` is set aside: for a value that is no array.
 *
 * @param value - The value
 * @returns Why, or undefined for a list
 */
export const noArray = (value: unknown): Misfit | undefined => (Array.isArray(value) ? undefined : NO_ARRAY);

/**
 * How a combinator that hands its validator's answer on is set aside, as `required()` and `optional()` are: as its
 * validator is, for a value it runs it for, one that is neither `null` nor `undefined`, and tried as it is.
 *
 * @param validator - The validator it runs
 * @returns Why a value certainly fails it
 */
export const asItsValidator =
  <I>(validator: MaybeAsyncValidator<I, unknown>): MisfitOf<I | undefined | null> =>
  (value, facts, trying, why) =>
    value === undefined || value === null ? undefined : decided(knownOf(validator), value, facts, trying, why);

/**
 * How a chain is set aside: as its first step is, which fails the chain when it fails; never tried to tell, as the
 * chain gives the answer of its last step. A chain of no steps fits.
 *
 * @param steps - The chain's steps
 * @returns Why a value certainly fails it
 */
export const asItsFirstStep =
  (steps: readonly MaybeAsyncValidator<unknown, unknown>[]): MisfitOf<unknown> =>
  (value, facts, _trying, why) =>
    steps.length === 0 ? undefined : decided(knownOf(steps[0]!), value, facts, false, why);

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
