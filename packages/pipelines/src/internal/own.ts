// The library's own validators, as this copy of the package knows them: each has an inner form, which takes its path as
// a link (`At`) and gives its errors as a piece (`Answer`), so a combinator calls a child of its own through it, and any
// other child as before, with an array made for it, its list held as it gave it. A check of one value is also known by
// what it says it takes (`said`), and a combinator by how it tells a value it certainly fails (`misfit`), and a
// property at a field by the fixed values it reads (`rule`), which a union reads to set aside the members a value
// can't fit (`decided`). Known by identity, in WeakMaps of this copy: a Proxy
// around a validator, a bound or wrapped one, and another copy's are not in them, and are called as a validator of your
// own is, so a Proxy's apply trap runs and nothing of it is read, and no union sets one aside.
//
// Not part of the package's API.

import { err, type Result } from '../result';
import { EXPECTED_ARRAY, EXPECTED_OBJECT } from '../schema/children';
import { isDate } from '../schema/dates';
import { holdsSame, isObjectRecord, sameValueZero } from '../schema/plain';

import { isPromiseLike, mapAnswer } from './answers';
import { pathOf, type At } from './paths';
import { asGiven, firstOf, listOf, settled, type Answer } from './pieces';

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
 * `message(value)` gives what the check says there, the message it gives when it runs: at a field, for the property
 * there, which the reason holds; anywhere else, for `value`, the value the union that reports was given, which every
 * member it set aside was given too. Made when a union reports it, and not before.
 */
export type CheckMisfit = {
  readonly by: 'kind' | 'value' | 'field';
  readonly key: string | undefined;
  readonly expected: Expected;
  readonly matched: number;
  message(value: unknown): string;
};

/**
 * A {@link CheckMisfit} that holds what its message is made of: for a check at a field, the property there, which the
 * check runs on when asked; for a check that ran to tell, its message, kept from that run. A class where it pays: each
 * reason is one object, its message a method of all of them, where a function made for each was a closure and its
 * context more, for each member a union sets aside. A failing union([string(), number()]) called on its own took 77-79
 * ns under Bun, where it takes 68-69 (Node: 84-86, 82-84).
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
 * Why a check that says what it takes once set a member aside, by its kind or by its values ({@link checkMisfit}): it
 * holds nothing of the value, so one for each check and each way serves every value, and setting a member aside makes
 * nothing. Its message is the check's, run on the value the union reports for when asked.
 */
class Aside<I> implements CheckMisfit {
  readonly by: 'kind' | 'value';
  readonly key: undefined;
  readonly expected: Expected;
  readonly matched: number;
  private readonly check: Inner<I, unknown>;

  /**
   * @param by - How the check sets a member aside
   * @param expected - What the check expects
   * @param check - The check, run on the value for the message
   */
  constructor(by: 'kind' | 'value', expected: Expected, check: Inner<I, unknown>) {
    this.by = by;
    this.key = undefined;
    this.expected = expected;
    this.matched = 0;
    this.check = check;
  }

  // The value the union that reports was given, as it reads a message of any reason: the one the check was given
  message(value: I): string {
    return messageOf(this.check(value, ROOT));
  }
}

/**
 * What a union's check of which members a value fits has read of the value, so that it reads it once however many
 * members read it: whether it is a record ({@link isRecord}).
 */
export type Facts = { record: boolean | undefined };

/**
 * What a union answers, as it is about to try it, for a member it can tell the fit of only by trying it: a union, there
 * or below `lazy()`, `required()`, `optional()` or `emptyAsOptional()`, which decides which of its members the value
 * fits as it runs, and answers that it fits none of them when it fits none ({@link decided}).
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
  /**
   * How a union tells that a field holding it certainly fails a property, by the fixed values it reads
   * ({@link FieldRule}), `false` for a validator that reads none: made at the first ask, and kept ({@link ruleOf}).
   */
  rule?: FieldRule<I> | false | undefined;
  /**
   * For a combinator, what makes its rule at the first ask ({@link ruleOf}): undefined for one that reads no fixed
   * values, and for a check of one value, whose rule is made from what it says.
   */
  readonly makeRule?: (() => FieldRule<I> | undefined) | undefined;
  /**
   * For a check of one value that takes every value of the kind it says and hands it on as it is, as `string()`,
   * `number()`, `boolean()` and `bigint()` do: true, so a union reads a chain past it ({@link stepsOf}). False for any
   * other validator, a parser that says a kind among them, as it hands on another value.
   */
  readonly handsOn?: boolean | undefined;
  /**
   * For a check of one value, what it says it takes, or, for one that reads its values from a list each time it runs,
   * what reads them then ({@link describeAs}).
   */
  readonly said?: ValueParts | (() => ValueParts | undefined) | undefined;
  /** The kind and the values it says, read as its own at the first read, for what it says once ({@link takenBy}). */
  taken?: Taken | undefined;
  /**
   * For a check that reads its values from a list each time it runs, what it said last, and its kind and values read as
   * their own: given again while it says the same object, as it does while its list holds the same values.
   */
  lastSaid?: ValueParts | undefined;
  lastTaken?: Taken | undefined;
  /**
   * For a check that says what it takes once, why a union sets it aside by its kind, and by its values, made at the
   * first: the same for every value ({@link Aside}).
   */
  byKind?: Aside<I> | undefined;
  byValue?: Aside<I> | undefined;
};

/**
 * The kind a check of one value says it takes, and the values it says it takes, each as its own ({@link takenOf}); what a
 * member it sets aside expects ({@link Expected}); and whether it says them once, as `literal()` and `matches()` do: a
 * check that says its values once takes exactly them, as `literal()` matches its value (`NaN` matches `NaN`, `0` matches
 * `-0`), so a union decides it by them without running it. One that reads its values from a list each time it runs, as
 * `oneOf()` and `stringEnum()` do, runs to decide: a list can be an `Array` whose `includes` says otherwise
 * ({@link listMisfit}).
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
 * An entry of the registry, with every field {@link Known} has as its own, those it doesn't hold `undefined`: so no field
 * is read from `Object.prototype`, where a key planted by a merge of JSON's `__proto__`, such as `said`, `taken` or
 * `byKind`, would set aside a member that passes, or make a union that reports it throw.
 *
 * @param inner - Its inner form
 * @param misfit - For a combinator, how it is set aside
 * @param makeRule - For a combinator, what makes its rule at the first ask
 * @param said - For a check of one value, what it says it takes
 * @param handsOn - Whether it is a check that takes every value of its kind and hands it on as it is
 * @returns The entry
 */
const entryOf = <I, O>(
  inner: Inner<I, O>,
  misfit: MisfitOf<I> | undefined,
  makeRule: (() => FieldRule<I> | undefined) | undefined,
  said: Known<I, O>['said'],
  handsOn: boolean,
): Known<I, O> => ({
  inner,
  misfit,
  rule: undefined,
  makeRule,
  handsOn,
  said,
  taken: undefined,
  lastSaid: undefined,
  lastTaken: undefined,
  byKind: undefined,
  byValue: undefined,
});

/**
 * Registers a validator the library just built as one of its own, its own inner form, as a check of one value is: it
 * takes its path as a link, and gives its errors as a list. For a check that says nothing of what it takes: one that
 * does is registered as it is marked ({@link describeAs}). Typed by what it takes and what it answers, so the function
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
 * @param misfit - Why a value certainly fails it, or undefined when it may pass ({@link decided}); none for a
 * combinator that may pass any value
 * @param makeRule - What makes, at the first ask, how a field holding it tells a property by the fixed values it reads
 * ({@link ruleOf}); none for a combinator that reads none
 * @returns The function users call
 */
export function own<I, O, A extends Listed<O> | Promise<Listed<O>>>(
  validator: (value: I, path?: string[]) => A,
  inner: Inner<I, O>,
  misfit?: MisfitOf<I>,
  makeRule?: () => FieldRule<I> | undefined,
): (value: I, path?: string[]) => A;
export function own(
  ...args:
    | [Inner<never, unknown>]
    | [
        object,
        Inner<never, unknown>,
        (MisfitOf<never> | undefined)?,
        ((() => FieldRule<never> | undefined) | undefined)?,
      ]
): object {
  const [validator] = args;
  known.set(
    validator,
    args.length === 1
      ? entryOf(args[0], undefined, undefined, undefined, false)
      : entryOf(args[1], args[2], args[3], undefined, false),
  );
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
 * The inner form of the validator a combinator read last at each index of its list or record, for `object()` and
 * `tuple()`, which read theirs again at each run ({@link innerOf}): read from the registry again only for another
 * validator at that index, as a validator's inner form is the same always. One for each combinator, made as it is
 * built, and called before the child runs, so it puts no frame between them. `union()` keeps its own, of what the
 * registry holds of each member: through this one, its fit check of 50 tagged objects on 100,000 rows took 6% more
 * under Bun.
 *
 * @returns The inner form of the validator at an index, or undefined for one not in the registry
 */
export const slots = <I, O>(): ((i: number, validator: MaybeAsyncValidator<I, O>) => Inner<I, O> | undefined) => {
  const held: unknown[] = [];
  const inners: (Inner<I, O> | undefined)[] = [];
  return (i, validator) => {
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own arrays
    if (held[i] === validator) return inners[i];
    const inner = innerOf(validator);
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own arrays
    held[i] = validator;
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own arrays
    inners[i] = inner;
    return inner;
  };
};

/**
 * Registers a check of one value the library just built as one of its own, its own inner form, as {@link own} registers
 * a check, with what it says it takes, for the library's own to read ({@link Known}'s `said`): a marked check is
 * registered here, and never by {@link own} too. Its type asks for a function that takes its path as a link, as every
 * check the library registers does. Set as the check is marked, and never by `withParts()`: what that says is a
 * caller's, and nothing the library trusts.
 *
 * @param validator - The check the library just built
 * @param description - What it says, or what reads it at each call
 * @param handsOn - Whether it takes every value of the kind it says and hands it on as it is ({@link Known})
 */
export const describeAs = (
  validator: Inner<never, unknown>,
  description: ValueParts | (() => ValueParts | undefined),
  handsOn: boolean,
): void => {
  known.set(validator, entryOf(validator, undefined, undefined, description, handsOn));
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
 * once, and read at each for one that reads its list each time, kept while it says the same object.
 */
const takenBy = (entry: Known<never, unknown> | undefined): Taken | undefined => {
  if (entry === undefined || entry.taken !== undefined) return entry?.taken;
  const said = entry.said;
  if (typeof said !== 'function') return said === undefined ? undefined : (entry.taken = takenOf(said, true));
  const now = said();
  if (now === undefined) return undefined;
  if (entry.lastSaid !== now) {
    entry.lastSaid = now;
    entry.lastTaken = takenOf(now, false);
  }
  return entry.lastTaken;
};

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
 * Why a check of one value is set aside for a value, by what it says it takes ({@link takenBy}): by its kind, when
 * it says one and the value isn't of it ({@link isOfKind}); by its values, when it says some and the value isn't one of
 * them, told by them ({@link holds}): one reason for each way, made at the first ({@link Aside}). A check that reads
 * its values from a list each time it runs is decided by running it ({@link listMisfit}).
 */
const checkMisfit = <I>(entry: Known<I, unknown>, value: I, why: boolean): Misfit | undefined => {
  if (typeof entry.said === 'function') return listMisfit(entry, value, why);
  const taken = takenBy(entry);
  const expected = taken?.expected;
  if (taken === undefined || expected === undefined) return undefined;
  const { takes, values } = taken;
  if (takes !== undefined && !isOfKind(value, takes, values)) {
    return why ? (entry.byKind ??= new Aside('kind', expected, entry.inner)) : SET_ASIDE;
  }
  if (values === undefined || holds(values, value)) return undefined;
  return why ? (entry.byValue ??= new Aside('value', expected, entry.inner)) : SET_ASIDE;
};

/**
 * Why a check that reads its values from a list each time it runs is set aside for a value, as `oneOf()` and
 * `stringEnum()` are: decided by running it, as a list can be an `Array` whose `includes` says otherwise, so a value it
 * passes fits, and its list is not read. For a value it fails, the list is read by its indexes, as `partsOf()` reads
 * it: the check is set aside while the list holds primitives only, which it says, by its kind when it says one the
 * value isn't of, else by its values, with the message it gave; a list that holds something else says nothing, and
 * the member is tried.
 */
const listMisfit = <I>(entry: Known<I, unknown>, value: I, why: boolean): Misfit | undefined => {
  const answer = entry.inner(value, ROOT);
  if (isPromiseLike(answer) || answer.ok) return undefined;
  const taken = takenBy(entry);
  const expected = taken?.expected;
  if (taken === undefined || expected === undefined) return undefined;
  if (!why) return SET_ASIDE;
  const { takes, values } = taken;
  const by = takes !== undefined && !isOfKind(value, takes, values) ? 'kind' : 'value';
  return new Reason(by, undefined, expected, 0, undefined, undefined, messageOf(answer));
};

/**
 * Why a union sets a member aside for a value, from what the registry holds of it ({@link knownOf}): undefined when the
 * value fits it, so that it may pass it, else why it certainly fails it ({@link Misfit}), read before the member runs,
 * without running anything it would not run, nor any getter of what it is made of, but a getter that replaced a field of
 * an `object()`'s record under the same keys, which it reads as the data the field held. A check of one value is set
 * aside by what it says it takes, and each combinator by what it registered ({@link own}); every other validator fits:
 * a check that says no kind and no values, a combinator that may pass any value (`when()`), a validator of your own,
 * one `withParts()` built, a Proxy, and another copy's, none of which is in the registry. A member whose reading throws
 * fits, so that it runs and throws where it throws. A union about to be tried, there or below `lazy()`, `required()`,
 * `optional()` or `emptyAsOptional()`, says {@link TRYING}, and never when the union asking isn't about to try it.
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
 * How a field holding a combinator tells a property ({@link ThroughRule}): why the `object()` is set aside there, or
 * `true` for a property that is one of the values it reads, or `false` for one it may take otherwise, as `optional()`
 * takes `undefined`.
 */
export type AtField<I> = (given: I, key: string, why: boolean, matched: number) => Misfit | boolean;

/**
 * How a union tells that a field's validator certainly fails a property, by the fixed values the validator reads
 * ({@link misfitAt}). A validator reads fixed values when every value it takes is one of them, but the values it takes
 * itself, as `optional()` takes `undefined`: a check that says them ({@link CheckRule}); `required()`, `optional()` and
 * `emptyAsOptional()` of a validator that reads them, and a chain whose leading kind checks lead to one
 * ({@link ThroughRule}); `lazy()`, as what its `get` gives does, and a `union()` whose members all do, read as they are
 * when asked ({@link LiveRule}), and a combinator over one of them. Any other validator has no rule, and a union never
 * reads its property. Made once for each validator, at the first ask, and kept ({@link ruleOf}).
 */
export type FieldRule<I = unknown> = CheckRule<I> | ThroughRule<I> | LiveRule<I>;

/** A field's rule as it reads now: by a check's values, or through a combinator ({@link FieldRule}). */
export type RuleNow<I = unknown> = CheckRule<I> | ThroughRule<I>;

/**
 * A field's rule by the values a check says: the check's, or `required()`'s of one, which refuses `null` and `undefined`
 * without running the check, told by its values ({@link misfitAt}).
 */
export type CheckRule<I = unknown> = {
  /** What the registry holds of the check. */
  readonly check: Known<never, unknown>;
  /** What it says, for a check that says its values once; undefined for one that reads them from a list as it runs. */
  readonly taken: Taken | undefined;
  /** What runs on the property for its answer and its message: the check, or `required()` of it. */
  readonly runs: Inner<I, unknown>;
  /** Whether it is `required()` of the check. */
  readonly refuses: boolean;
  readonly tell: undefined;
  readonly now: undefined;
};

/**
 * A field's rule through a combinator over a validator that reads fixed values: how it tells a property
 * ({@link AtField}), and the values it reads now, which `required()` of it expects of a missing property.
 */
export type ThroughRule<I = unknown> = {
  readonly check: undefined;
  readonly tell: AtField<I>;
  /** The values it reads now; undefined where it reads none now, as through `oneOf()` of a list that holds an object. */
  readonly values: () => readonly ValuePrimitive[] | undefined;
  readonly now: undefined;
};

/**
 * A field's rule read as it is when asked, as `lazy()` reads what its `get` gives and `union()` its members: its rule
 * now, or undefined where it reads no fixed values now.
 */
export type LiveRule<I = unknown> = {
  readonly check: undefined;
  readonly tell: undefined;
  readonly now: () => RuleNow<I> | undefined;
};

/**
 * How a union tells that a field holding a validator certainly fails a property ({@link FieldRule}), or none for one
 * that reads no fixed values: made at the first ask, never as the validator is built, and kept on what the registry
 * holds of it. A check's from what it says; a combinator's by what it registered, from what it holds then: what is the
 * same always is read once, and a rule that reads what `lazy()`'s `get` gives or a union's members is kept only where
 * they read fixed values then, and reads them again at each ask ({@link LiveRule}). Where they read none then, the
 * validator reads none from then on, at no cost, though they change: a union is never set aside by a rule that may be
 * out of date, only no longer read. While it is made, it reads none, so a validator reached again through what it
 * reads, as `lazy(() => self)` reaches itself, reads none there. One whose making throws, as a `get` that names a
 * schema not yet built does, is made again at the next ask.
 *
 * @param entry - What the registry holds of the validator
 * @returns Its rule, or undefined
 */
export const ruleOf = <I>(entry: Known<I, unknown>): FieldRule<I> | undefined => {
  let { rule } = entry;
  if (rule === undefined) {
    entry.rule = false;
    try {
      rule = (entry.makeRule === undefined ? checkRule(entry) : entry.makeRule()) ?? false;
    } catch (error) {
      entry.rule = undefined;
      throw error;
    }
    entry.rule = rule;
  }
  return rule === false ? undefined : rule;
};

/** A check's rule ({@link CheckRule}): none for a check that says nothing, or says its values once, and none. */
const checkRule = <I>(entry: Known<I, unknown>): CheckRule<I> | undefined => {
  const { said } = entry;
  if (said === undefined) return undefined;
  const taken = typeof said === 'function' ? undefined : takenBy(entry);
  if (taken !== undefined && taken.values === undefined) return undefined;
  return { check: entry, taken, runs: entry.inner, refuses: false, tell: undefined, now: undefined };
};

/**
 * A field's rule as it reads now: a rule read when asked, read ({@link LiveRule}), or the rule itself.
 *
 * @param rule - The rule
 * @returns The rule as it reads now, or undefined where it reads no fixed values now
 */
export const ruleNow = <I>(rule: FieldRule<I>): RuleNow<I> | undefined => (rule.now === undefined ? rule : rule.now());

/**
 * How a union tells that a field's validator certainly fails a property ({@link FieldRule}): `object()` keeps it while
 * the field holds the same validator.
 *
 * @param validator - The field's validator
 * @returns Its rule, or undefined for a validator that reads no fixed values
 */
export const fieldRuleOf = <O>(validator: MaybeAsyncValidator<unknown, O>): FieldRule | undefined => {
  const entry = knownOf(validator);
  return entry === undefined ? undefined : ruleOf(entry);
};

/**
 * Why an `object()` is set aside at one of its fields, for a record: when the field's validator certainly fails the
 * record's own property there, read as `object()` reads it, `undefined` when it has none ({@link FieldRule}). The
 * property is read only once the rule says the validator reads fixed values now: for a rule read when asked, once it
 * is read. By the values of a check, as {@link byValues} tells them; through a combinator, by how it tells
 * ({@link AtField}). `true` for a property that is one of the values, and `false` when the field may take it. The
 * check's rule is written out here, and not through byValues(): through it, a union of 3 tagged objects whose third
 * passes took 191–197 ns a call under Bun, where it takes 187–189 (cfda74e3: 181–188).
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
  if (rule.check === undefined) {
    const now = ruleNow(rule);
    if (now === undefined) return false;
    // eslint-disable-next-line security/detect-object-injection -- a field of the schema, read as object() reads it
    const given = Object.hasOwn(record, key) ? record[key] : undefined;
    return now.check === undefined ? now.tell(given, key, why, matched) : byValues(now, given, key, why, matched);
  }
  const { check, runs } = rule;
  const taken = rule.taken ?? takenBy(check);
  const values = taken?.values;
  if (taken === undefined || values === undefined) return false;
  // eslint-disable-next-line security/detect-object-injection -- a field of the schema, read as object() reads it
  const given = Object.hasOwn(record, key) ? record[key] : undefined;
  const expected = taken.expected ?? values;
  if (taken.once || (rule.refuses && (given === undefined || given === null))) {
    if (holds(values, given)) return true;
    return why ? new Reason('field', key, expected, matched, runs, given, '') : SET_ASIDE;
  }
  const answer = runs(given, ROOT);
  if (isPromiseLike(answer) || answer.ok) return true;
  return why ? new Reason('field', key, expected, matched, undefined, undefined, messageOf(answer)) : SET_ASIDE;
};

/**
 * Why an `object()` is set aside at its field for a property, by a field's rule as it reads now, or whether the
 * property is one of the values it reads ({@link misfitAt}): through a combinator by how it tells, by a check's values
 * as {@link byValues} tells them.
 *
 * @param rule - The field's rule, as it reads now
 * @param given - The property
 * @param key - The field
 * @param why - Whether the union reports why: else {@link SET_ASIDE} says it is set aside
 * @param matched - How many fields of fixed values before it the record's properties were one of
 * @returns Why the object is set aside there, or whether the property is one of the values
 */
export const tellBy = <I>(rule: RuleNow<I>, given: I, key: string, why: boolean, matched: number): Misfit | boolean =>
  rule.check === undefined ? rule.tell(given, key, why, matched) : byValues(rule, given, key, why, matched);

/**
 * Why an `object()` is set aside at its field for a property, by the values a check says, or whether the property is
 * one of them: told by them for a check that says them once, and by running the check for one that reads them from a
 * list; under `required()`, `null` and `undefined` by them too, which it never runs the check for. The message is what
 * the field's check, or `required()` of it, says, made when a union reports it.
 *
 * @param rule - The field's rule
 * @param given - The property
 * @param key - The field
 * @param why - Whether the union reports why: else {@link SET_ASIDE} says it is set aside
 * @param matched - How many fields of fixed values before it the record's properties were one of
 * @returns Why the object is set aside there, or whether the property is one of the values
 */
const byValues = <I>(rule: CheckRule<I>, given: I, key: string, why: boolean, matched: number): Misfit | boolean => {
  const { check, runs } = rule;
  const taken = rule.taken ?? takenBy(check);
  const values = taken?.values;
  if (taken === undefined || values === undefined) return false;
  const expected = taken.expected ?? values;
  if (taken.once || (rule.refuses && (given === undefined || given === null))) {
    if (holds(values, given)) return true;
    return why ? new Reason('field', key, expected, matched, runs, given, '') : SET_ASIDE;
  }
  const answer = runs(given, ROOT);
  if (isPromiseLike(answer) || answer.ok) return true;
  return why ? new Reason('field', key, expected, matched, undefined, undefined, messageOf(answer)) : SET_ASIDE;
};

/**
 * The values a field's rule reads now ({@link ThroughRule}'s `values`, a check's values), or undefined where it reads
 * none now.
 *
 * @param rule - The rule, as it reads now
 * @returns Its values
 */
export const valuesOf = <I>(rule: RuleNow<I>): readonly ValuePrimitive[] | undefined =>
  rule.check === undefined ? rule.values() : (rule.taken ?? takenBy(rule.check))?.values;

/**
 * A rule read as it is when asked ({@link LiveRule}), as `lazy()` and `union()` read theirs: it reads none while it is
 * being read, so a validator reached again through what it reads, as `lazy(() => self)` reaches itself, reads no fixed
 * values there, and the reading ends.
 *
 * @param read - Reads the rule now
 * @returns The rule
 */
export const live = <I>(read: () => RuleNow<I> | undefined): LiveRule<I> => {
  let reading = false;
  return {
    check: undefined,
    tell: undefined,
    now: () => {
      if (reading) return;
      reading = true;
      try {
        return read();
      } finally {
        reading = false;
      }
    },
  };
};

/**
 * A combinator's rule over the rule of the validator it hands a property to: made now over a rule that reads the same
 * always; over one read when asked, read so too, and made again only when that one reads otherwise.
 *
 * @param rule - The validator's rule
 * @param make - Makes the combinator's rule over the validator's, as it reads now
 * @returns The combinator's rule
 */
const through = <I, J>(rule: FieldRule<I>, make: (now: RuleNow<I>) => RuleNow<J>): FieldRule<J> => {
  const read = rule.now;
  if (read === undefined) return make(rule);
  let last: RuleNow<I> | undefined;
  let made: RuleNow<J> | undefined;
  return {
    check: undefined,
    tell: undefined,
    now: () => {
      const now = read();
      if (now === undefined) return;
      if (now !== last) {
        made = make(now);
        last = now;
      }
      return made;
    },
  };
};

/**
 * What makes a combinator's rule over the validator it hands a property to ({@link through}), at the first ask: none
 * where the validator reads no fixed values. What the registry holds of the validator is read as the combinator is
 * built, as it is the same always.
 *
 * @param validator - The validator it hands a property to
 * @param make - Makes the combinator's rule over the validator's, as it reads now
 * @returns What makes the combinator's rule
 */
const atFieldOf = <I, J>(
  validator: MaybeAsyncValidator<I, unknown>,
  make: (now: RuleNow<I>) => RuleNow<J>,
): (() => FieldRule<J> | undefined) => {
  const entry = knownOf(validator);
  return () => {
    const rule = entry === undefined ? undefined : ruleOf(entry);
    return rule === undefined ? undefined : through(rule, make);
  };
};

/**
 * What a field holding `optional()` or `emptyAsOptional()` tells of a property: `false` for one it takes itself,
 * `null`, `undefined`, and, for `emptyAsOptional()`, an empty one; any other as its validator does.
 *
 * @param rule - The validator's rule, as it reads now
 * @param takes - What else it takes itself, or undefined for nothing else
 * @returns Its rule
 */
const taking = <I>(
  rule: RuleNow<I>,
  takes: ((given: unknown) => boolean) | undefined,
): ThroughRule<I | undefined | null> => ({
  check: undefined,
  tell: (given, key, why, matched) =>
    given === undefined || given === null || (takes !== undefined && takes(given))
      ? false
      : tellBy(rule, given, key, why, matched),
  values: () => valuesOf(rule),
  now: undefined,
});

/**
 * What `required()` of a validator that reads fixed values remembers of what it expected of `null` or `undefined`
 * ({@link expectedOf}).
 */
type Refused = { last: readonly ValuePrimitive[] | undefined };

/**
 * What `required()` of a validator that reads fixed values expects of `null` or `undefined`, which it refuses without
 * running the validator: the values the validator reads now, `true` where one of them is the value, as a check's
 * values under `required()` tell it, and `false` where it reads none now. Through a combinator, the list given before
 * while it holds the same values, so a union that reports it again finds what it kept ({@link Voice}).
 *
 * @param rule - The validator's rule, as it reads now
 * @param given - `null` or `undefined`
 * @param refused - What it expected before
 * @returns What it expects, or whether it takes the value
 */
const expectedOf = <I>(rule: RuleNow<I>, given: unknown, refused: Refused): Expected | boolean => {
  if (rule.check !== undefined) {
    const taken = rule.taken ?? takenBy(rule.check);
    const values = taken?.values;
    if (taken === undefined || values === undefined) return false;
    return holds(values, given) || (taken.expected ?? values);
  }
  const values = rule.values();
  if (values === undefined) return false;
  if (holds(values, given)) return true;
  if (refused.last === undefined || !holdsSame(values, refused.last)) refused.last = values;
  return refused.last;
};

/**
 * What a field holding `required()` tells of a property: one that is neither `null` nor `undefined` as its validator
 * does; one that is, by the values its validator reads ({@link expectedOf}), with `required()`'s message. Over a check,
 * a check's rule, which `object()` reads written out ({@link misfitAt}).
 *
 * @param rule - The validator's rule, as it reads now
 * @param runs - `required()`'s inner form, which gives its message
 * @returns Its rule
 */
const refusing = <I>(rule: RuleNow<I>, runs: Inner<I | undefined | null, unknown>): RuleNow<I | undefined | null> => {
  if (rule.check !== undefined) {
    return { check: rule.check, taken: rule.taken, runs, refuses: true, tell: undefined, now: undefined };
  }
  const refused: Refused = { last: undefined };
  return {
    check: undefined,
    tell: (given, key, why, matched) => {
      if (given !== undefined && given !== null) return rule.tell(given, key, why, matched);
      const expected = expectedOf(rule, given, refused);
      if (typeof expected === 'boolean') return expected;
      return why ? new Reason('field', key, expected, matched, runs, given, '') : SET_ASIDE;
    },
    values: rule.values,
    now: undefined,
  };
};

/**
 * What makes, at the first ask, how a field holding `required()` tells a property ({@link refusing}): none where its
 * validator reads no fixed values.
 *
 * @param validator - The validator it runs
 * @param runs - `required()`'s inner form
 * @returns What makes its rule
 */
export const requiredAtField = <I>(
  validator: MaybeAsyncValidator<I, unknown>,
  runs: Inner<I | undefined | null, unknown>,
): (() => FieldRule<I | undefined | null> | undefined) => atFieldOf(validator, (rule) => refusing(rule, runs));

/**
 * What makes, at the first ask, how a field holding `optional()` tells a property ({@link taking}): none where its
 * validator reads no fixed values.
 *
 * @param validator - The validator it runs
 * @returns What makes its rule
 */
export const optionalAtField = <I>(
  validator: MaybeAsyncValidator<I, unknown>,
): (() => FieldRule<I | undefined | null> | undefined) => atFieldOf(validator, (rule) => taking(rule, undefined));

/**
 * What makes, at the first ask, how a field holding `emptyAsOptional()` tells a property ({@link taking}): none where
 * its validator reads no fixed values.
 *
 * @param validator - The validator it runs
 * @param isEmpty - Whether it takes a value for empty
 * @returns What makes its rule
 */
export const emptyAtField = <I>(
  validator: MaybeAsyncValidator<I, unknown>,
  isEmpty: (value: unknown) => boolean,
): (() => FieldRule<I | undefined | null> | undefined) => atFieldOf(validator, (rule) => taking(rule, isEmpty));

/** Why an `object()` or a `discriminatedUnion()` is set aside for a value that is no record: one object. */
export const NO_RECORD: Misfit = /* @__PURE__ */ Object.freeze(
  /* @__PURE__ */ new Reason('kind', undefined, 'object', 0, undefined, undefined, EXPECTED_OBJECT),
);

/**
 * Why a member is set aside at a field by a message that holds nothing of the value, as `discriminatedUnion()` is at
 * its discriminant, for a record whose tag names no variant: after no field of fixed values matched.
 *
 * @param key - The field
 * @param expected - What the member expected there
 * @param message - What it says there
 * @returns Why it is set aside, which serves every value set aside so
 */
export const fieldMisfit = (key: string, expected: Expected, message: string): Misfit =>
  new Reason('field', key, expected, 0, undefined, undefined, message);

/** Why an `array()`, a `tuple()` or a `tupleOf()` is set aside for a value that is no array: one object. */
const NO_ARRAY: Misfit = /* @__PURE__ */ Object.freeze(
  /* @__PURE__ */ new Reason('kind', undefined, 'array', 0, undefined, undefined, EXPECTED_ARRAY),
);

/**
 * How an `array()`, a `tuple()` or a `tupleOf()` is set aside: for a value that is no array.
 *
 * @param value - The value
 * @returns Why, or undefined for a list
 */
export const noArray = (value: unknown): Misfit | undefined => (Array.isArray(value) ? undefined : NO_ARRAY);

/**
 * How a combinator that hands its validator's answer on is set aside, as `optional()` is: as its validator is, for a
 * value it runs it for, one that is neither `null` nor `undefined`, and tried as it is. What the registry holds of the
 * validator is read as the combinator is built, as it is the same always.
 *
 * @param validator - The validator it runs
 * @returns Why a value certainly fails it
 */
export const asItsValidator = <I>(validator: MaybeAsyncValidator<I, unknown>): MisfitOf<I | undefined | null> => {
  const entry = knownOf(validator);
  return (value, facts, trying, why) =>
    value === undefined || value === null ? undefined : decided(entry, value, facts, trying, why);
};

/**
 * How a combinator that takes some values itself and hands any other to its validator is set aside, as
 * `emptyAsOptional()` is: as its validator is, for a value it hands on, and tried as it is; a value it takes fits.
 *
 * @param validator - The validator it runs
 * @param takes - What it takes itself, but `null` and `undefined`, which it takes too
 * @returns Why a value certainly fails it
 */
export const asItsValidatorUnless = <I>(
  validator: MaybeAsyncValidator<I, unknown>,
  takes: (value: unknown) => boolean,
): MisfitOf<I | undefined | null> => {
  const entry = knownOf(validator);
  return (value, facts, trying, why) =>
    value === undefined || value === null || takes(value) ? undefined : decided(entry, value, facts, trying, why);
};

/**
 * How `required()` is set aside: as its validator is, for a value it runs it for, one that is neither `null` nor
 * `undefined`, and tried as it is; for one that is, which it refuses without running its validator, when the values
 * its validator reads now don't hold it ({@link expectedOf}): by its value, expecting them, with its own message.
 *
 * @param validator - The validator it runs
 * @param runs - `required()`'s inner form, which gives its message
 * @returns Why a value certainly fails it
 */
export const asRequired = <I>(
  validator: MaybeAsyncValidator<I, unknown>,
  runs: Inner<I | undefined | null, unknown>,
): MisfitOf<I | undefined | null> => {
  const entry = knownOf(validator);
  const refused: Refused = { last: undefined };
  return (value, facts, trying, why) => {
    if (value !== undefined && value !== null) return decided(entry, value, facts, trying, why);
    const rule = entry === undefined ? undefined : ruleOf(entry);
    const now = rule === undefined ? undefined : ruleNow(rule);
    const expected = now === undefined ? false : expectedOf(now, value, refused);
    if (typeof expected === 'boolean') return;
    return why ? new Reason('value', undefined, expected, 0, runs, value, '') : SET_ASIDE;
  };
};

/** A kind check a chain hands a value through as it is: what the registry holds of it, and the kind it takes. */
type Kind = { readonly entry: Known<unknown, unknown>; readonly takes: ValueKind };

/**
 * What a union reads of a chain's steps: its leading kind checks, each of which takes every value of its kind and
 * hands it on as it is ({@link Known}'s `handsOn`), and what the registry holds of the step after them, undefined when
 * there is none or it is not the library's. Read as the chain is built: its steps are its own list, and what the
 * registry holds of a validator is the same always.
 *
 * @param steps - The chain's steps
 * @returns Its leading kind checks, and the step after them
 */
const stepsOf = (
  steps: readonly MaybeAsyncValidator<unknown, unknown>[],
): readonly [readonly Kind[], Known<unknown, unknown> | undefined] => {
  const kinds: Kind[] = [];
  for (const step of steps) {
    const entry = knownOf(step);
    const takes = entry?.handsOn === true ? takenBy(entry)?.takes : undefined;
    if (entry === undefined || takes === undefined) return [kinds, entry];
    kinds.push({ entry, takes });
  }
  return [kinds, undefined];
};

/**
 * How a chain is set aside: as its leading kind checks are, each of which fails the chain for a value not of its kind
 * and hands any other on as it is, and then as the step after them is, which fails the chain when it fails
 * ({@link stepsOf}); never tried to tell, as the chain gives the answer of its last step. A chain read past a parser
 * that says a kind would set aside a value the parser changes into one the next step takes: it stops at any step but
 * those kind checks. A chain of no steps fits, and one of kind checks only fits a value of their kinds.
 *
 * @param steps - The chain's steps
 * @returns Why a value certainly fails it
 */
export const asItsSteps = (steps: readonly MaybeAsyncValidator<unknown, unknown>[]): MisfitOf<unknown> => {
  const [kinds, next] = stepsOf(steps);
  // A step that says nothing and sets nothing aside, as minLength() does, fits every value: not asked, and decided() not
  // called for it, which made union([chain(string(), minLength(1)), chain(number(), min(0))]) given 42 take 58-59 ns a
  // call under Node, where it takes 52-53 (cfda74e3: 54)
  const asked = next?.misfit === undefined && next?.said === undefined ? undefined : next;
  return (value, facts, _trying, why) => {
    for (let i = 0; i < kinds.length; i += 1) {
      // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
      const misfit = checkMisfit(kinds[i]!.entry, value, why);
      if (misfit !== undefined) return misfit;
    }
    return asked === undefined ? undefined : decided(asked, value, facts, false, why);
  };
};

/**
 * What makes, at the first ask, how a field holding a chain tells a property ({@link ThroughRule}): by its leading kind
 * checks, a property not of a kind setting the object aside there as the chain fails at that check, then as the step
 * after them does ({@link stepsOf}). None where that step reads no fixed values, or there is none: a chain of kind
 * checks only takes every value of their kinds. A step after a parser is never read, as the parser hands on another
 * value.
 *
 * @param steps - The chain's steps
 * @returns What makes its rule
 */
export const stepsAtField = (
  steps: readonly MaybeAsyncValidator<unknown, unknown>[],
): (() => FieldRule<unknown> | undefined) => {
  const [kinds, next] = stepsOf(steps);
  return () => {
    const rule = next === undefined ? undefined : ruleOf(next);
    if (rule === undefined) return;
    return kinds.length === 0 ? rule : through(rule, (now) => pastKinds(kinds, now));
  };
};

/**
 * What a field holding a chain whose leading kind checks lead to a validator that reads fixed values tells of a
 * property ({@link stepsAtField}).
 *
 * @param kinds - The chain's leading kind checks
 * @param rule - The rule of the step after them, as it reads now
 * @returns Its rule
 */
const pastKinds = (kinds: readonly Kind[], rule: RuleNow<unknown>): ThroughRule<unknown> => ({
  check: undefined,
  tell: (given, key, why, matched) => {
    for (let i = 0; i < kinds.length; i += 1) {
      // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
      const { entry, takes } = kinds[i]!;
      if (!isOfKind(given, takes, undefined)) {
        return why ? new Reason('field', key, takes, matched, entry.inner, given, '') : SET_ASIDE;
      }
    }
    return tellBy(rule, given, key, why, matched);
  },
  values: () => valuesOf(rule),
  now: undefined,
});

/**
 * What a validator not in the registry answered, as the library's own read it: now, or once it settles, as a native
 * promise. A failing answer holds its list as it was given, which the combinator that reads it copies ({@link settled}).
 *
 * @param answer - What the validator answered
 * @returns The same answer, for the library's own
 */
export const asAnswer = <O>(answer: Listed<O> | Promise<Listed<O>>): Answer<O> | Promise<Answer<O>> =>
  mapAnswer(answer, asGiven);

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
 * settles. Written out, and not through mapAnswer() as asAnswer() is: every call of a combinator from outside the
 * library comes here, and through it an object() of five fields called directly took 2% more under Bun (221 ns, where
 * it takes 217: medians of eight runs). An answer that comes later is an inner form's, a native promise.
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
