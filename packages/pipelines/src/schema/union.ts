import { isPromiseLike } from '../internal/answers';
import {
  asAnswer,
  callAtIn,
  innerOf,
  isRecord,
  listedNowOrLater,
  misfitOf,
  NO_RECORD,
  own,
  type Expected,
  type Facts,
  type Misfit,
} from '../internal/own';
import { below, depthOf, pathOf, type At } from '../internal/paths';
import { settled, type Answer, type Given, type Piece } from '../internal/pieces';
import { afterKeeping, currentRun, handing, keepingIn, type Answers, type Run } from '../internal/run';
import { err, isOk, type Result } from '../result';

import { markAsked } from './parts';
import {
  holdsSame,
  isObjectLike,
  isObjectRecord,
  isOwnField,
  nameInMessage,
  oneOfMessage,
  rememberedMessage,
} from './plain';

import type { MaybeAsyncValidator, ValidatorMapOutput, ValidationError, Validator } from './core';

/** Options for {@link union}. */
export type UnionOptions = {
  /**
   * When true (the default), a union that fails reports the errors of every member the value fits; when false, only
   * the first's.
   */
  collectAllErrors?: boolean | undefined;
  /** Put before each error message, as `${errorPrefix}: ${message}`. */
  errorPrefix?: string | undefined;
  /**
   * What each place says when the value fits no member, in place of what the members set aside there expected. The
   * places stay: one error for each. A union with members the value fits, which all fail, reports their errors.
   */
  message?: string | undefined;
};

/**
 * Create a validator that checks if a value matches any of the provided validators.
 * Returns the result of the first validator that accepts the value.
 *
 * Before it tries them, it sets aside each member the value certainly fails, by what the member says it takes, and
 * tries the rest in order: a check of one value that takes another kind, such as `string()` for a number, or that
 * takes only some values the value isn't, such as `literal('a')` for `'b'`; an `object()` or a `discriminatedUnion()`
 * for a value that is no record; an `object()` whose field takes only some values (a `literal()`, `oneOf()` or
 * `stringEnum()`, or `required()` of one) that the value's own property there isn't, the first such field in the
 * schema's order; an `array()`, `tuple()` or `tupleOf()` for a value that is no array; a `union()` whose members are all
 * set aside; and `lazy()`, `chain()`, `chainAsync()`, `required()` and `optional()` as what they run first is, the last
 * two for a value that is neither `null` nor `undefined`. Any other member is tried, a validator of your own among them.
 * A member set aside doesn't run for that value: its predicates, transforms and getters don't run, and the fit check
 * reads no getter of a member's record. It reads which fields of an `object()`'s record hold their validator as data
 * again only when the keys `Object.keys` gives of the record change, so a field redefined from data to a getter under
 * the same keys has its getter run by the fit check. A member whose async validators are all set aside gives its answer
 * at once.
 *
 * When every member tried fails, it reports their errors, each error once, in the order it tried them, or only the
 * first's with `collectAllErrors: false`. When the value fits no member, no member runs, and it reports one error for
 * each place: each field a member was set aside at, when there is one, in member order, members set aside by kind or
 * by value adding nothing then; else its own path. A member that is a union whose members are all set aside counts as
 * its members. Where one check set members aside at a place, or several that expected the same, the place says that
 * check's message, its own or its default; where they expected different things, only fixed values, the message
 * `oneOf()` gives for them (`Value must be one of: circle, square`), else `Expected ` and what each takes, in member
 * order, each once, a kind by its noun and a value as `literal()` names it (`Expected 'auto' or a number`). Members'
 * own messages are not joined. Its `message`, when given, is what each place says. `collectAllErrors` has no effect
 * there; `errorPrefix` goes before every error a union reports.
 *
 * In one run, a call of `validate()`, `validateAndFormatResult()`, `is()`, a Standard Schema's `validate`, or of the
 * union itself outside them, while a union is trying a member that a later member the value fits could follow into the
 * same parts of the value (any member but a check of one value), the unions below keep their answers: one reached again
 * there for the same object at the same path gives the answer it gave, and doesn't try its members again, so members
 * that overlap check each part once, and the time doesn't double with each level. A union whose members take different
 * fixed values, as a tree's tagged nodes do, keeps nothing. A value that passes then costs time in proportion to its
 * size; one that fails, to its size times its depth, since each level lists the errors below it, and the depth is at
 * most 500 keys. A union reached again gives the same `Result`, its output and its errors the same objects: a validator
 * that changes the value it is given, or an output it hands on, in place would see that, so none does. Each error
 * keeps the place it was first listed at, in the order the union tried its members. Runs at the same time keep their
 * answers apart, and a run's answers go when it ends. A value that is no object or function is tried each time. A union
 * built anew each time it is read, as by a getter that returns `union([...])`, is a new union each time: build it once
 * and name it. A validator of your own that calls a union after an `await` starts a new run.
 *
 * The list is read once each time the union runs, before any member is tried, and each time it is asked what it is
 * made of (`partsOf`), never as it is built: by its indexes, from 0 while the index is below its length, which is read
 * again before each index. No method of the list is called.
 *
 * @example
 * const validate = union([string(), number()]);
 * validate('hello'); // ok("hello")
 * validate(42);      // ok(42)
 * validate(true);    // err([{ path: [], message: 'Expected a string or a number' }])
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
  const { collectAllErrors = true, errorPrefix, message } = options || {};

  // A failing union's piece holds its members' pieces, a list a validator not in the registry gave read and copied here,
  // once every member has run, as 0.17.1 read it; the list is made where the answer leaves the library, each error once
  const failed = (pieces: (Piece | Given)[]): Answer<never> =>
    err({
      kind: 'union',
      pieces: (collectAllErrors ? pieces : pieces.slice(0, 1)).map((piece) => settled(piece)),
      prefix: errorPrefix,
    });

  // Which members a value fits: the list read by its indexes, its length read once as it starts, whether it is empty,
  // and again before each index, as 0.17.1 read it; each member's misfit, the value read once for all of them, and what
  // a union a member runs read of the value as this one read its members
  const fitOf = (value: I, facts: Facts | undefined): Fit<I, O> => {
    // The runs are the run that holds now until the union runs ({@link trialOf})
    const run = currentRun();
    const fit: Fit<I, O> = {
      record: undefined,
      value,
      empty: validators.length === 0,
      members: [],
      misfits: [],
      made: undefined,
      fitting: 0,
      run,
      last: 0,
      keeping: run,
      after: run,
    };
    for (let i = 0; i < validators.length; i += 1) {
      // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
      const member = validators[i]!;
      lastMade = undefined;
      // What the union above read of the value, or this union's own read: the value is read once for all members
      const misfit = misfitOf(member, value, facts ?? fit);
      fit.members.push(member);
      fit.misfits.push(misfit);
      // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
      if (lastMade !== undefined) (fit.made ??= [])[i] = lastMade;
      if (misfit === undefined) fit.fitting += 1;
    }
    return fit;
  };

  // What this union read of its members for a value as a union above checked it: taken by this union's next run, and
  // only when that union hands it over in the run, for the same value
  let read: Fit<I, O> | undefined;

  // From the first member that answers later: awaits it, then runs each member after it that the union tries, in order,
  // in the run it ran in. Apart from the inner form: written in it as a closure, it took more of the stack at each level
  // of a value
  const finishLater = async (
    first: number,
    answer: PromiseLike<Answer<O>>,
    pieces: (Piece | Given)[],
    value: I,
    at: At,
    fit: Fit<I, O>,
  ): Promise<Answer<O>> => {
    for (let j = first; j < fit.members.length; j++) {
      if (j > first && !tries(fit, j)) continue;
      const r = await (j === first
        ? answer
        : // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
          callAtIn(runOf(fit, j), fit.members[j]!, value, at));
      if (isOk(r)) return r;
      pieces.push(r.error);
    }
    return failed(pieces);
  };

  // What this union tries for a value in `run`: what it read of its members, or what it read as the union above checked
  // it, when that one hands it over now for this value; with the runs its members run in, when a member after the first
  // could follow an earlier one into the same parts and no union above keeps
  const trialOf = (value: I, run: Run): Fit<I, O> => {
    const handed = read;
    read = undefined;
    const fit =
      handed !== undefined && run.handed === handed && Object.is(handed.value, value)
        ? handed
        : fitOf(value, undefined);
    fit.run = run;
    fit.last = isObjectLike(value) && !run.keeping ? lastReaching(fit) : 0;
    fit.keeping = fit.last > 0 ? keepingIn(run) : run;
    fit.after = fit.last > 0 ? afterKeeping(run, fit.keeping) : run;
    return fit;
  };

  // The answers this union kept, by the run's answers
  const kept: Kept<Answer<O> | Promise<Answer<O>>> = new WeakMap();

  // What the library's own call: the answer of the first member the value fits that passes, or the pieces of the members
  // it fits, which all fail; of every member, when it fits none. For a value with something below it, the answer this
  // union kept in the run for that value at this path, when it kept one; and it keeps the one it gives while a union
  // above is trying a member that a later member could follow into the same parts. It calls its members itself, and
  // not through a helper, so each level of a value takes one frame of the union's
  const inner = (value: I, at: At): Answer<O> | Promise<Answer<O>> => {
    const run = currentRun();
    // A value with nothing below it is tried each time: no union can be reached again below it
    if (run.answers.count > 0 && isObjectLike(value)) {
      const answer = keptOf(kept.get(run.answers), value, at);
      if (answer !== undefined) return answer;
    }

    const fit = trialOf(value, run);
    let answer: Answer<O> | Promise<Answer<O>> | undefined;
    if (fit.empty) {
      answer = failed([[{ path: pathOf(at), message: 'No validators provided to union' }]]);
    } else if (fitsNone(fit)) {
      // One error for each place, and no member runs
      answer = failed([placesOf(setAside(fit), at, message)]);
    } else {
      const pieces: (Piece | Given)[] = [];
      // Try each member the value fits, in order
      for (let i = 0; i < fit.members.length; i++) {
        if (!tries(fit, i)) continue;
        // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
        const member = fit.members[i]!;
        const memberRun = runOf(fit, i);
        let result: Answer<O> | Promise<Answer<O>>;
        if (memberRun === run) {
          const memberInner = innerOf(member);
          result = memberInner === undefined ? asAnswer(member(value, pathOf(at))) : memberInner(value, at);
        } else {
          result = callAtIn(memberRun, member, value, at);
        }
        if (isPromiseLike(result)) {
          // Switch to async path: await this result, then continue sequentially, each member after it run again in the
          // run the union ran in
          answer = finishLater(i, result, pieces, value, at, fit);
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
      // Every member tried failed
      answer ??= failed(pieces);
    }

    // Kept for a value with something below it, while a union above is trying a member a later one could follow
    if (run.keeping && isObjectLike(value)) {
      let answers = kept.get(run.answers);
      if (answers === undefined) kept.set(run.answers, (answers = new Map()));
      if (isPromiseLike(answer)) keepOnceSettled(answers, run.answers, value, at, answer);
      else keep(answers, run.answers, value, at, answer);
    }
    return answer;
  };

  // What the function users call gave for each answer kept in a run, so that one reached again gives the same Result
  const given = new WeakMap<object, Result<O, ValidationError[]> | Promise<Result<O, ValidationError[]>>>();

  return markAsked(
    own(
      (value, path = []) => {
        const answer = inner(value, path);
        if (!isPromiseLike(answer) && answer.ok) return answer;
        // An answer is kept only for a value with something below it, in a run whose unions keep answers
        const run = currentRun();
        if (!isObjectLike(value) || (!run.keeping && run.answers.count === 0)) return listedNowOrLater(answer);
        let result = given.get(answer);
        if (result === undefined) given.set(answer, (result = listedNowOrLater(answer)));
        return result;
      },
      inner,
      // Set aside when the value fits none of its members. A union with no member fits, so that it runs and fails as it
      // does
      (value, facts) => {
        const fit = fitOf(value, facts);
        read = fit;
        lastMade = fit;
        return fitsNone(fit) ? { by: 'members', misfits: setAside(fit) } : undefined;
      },
    ),
    { kind: 'union', members: validators },
  );
}

/**
 * What a union read of its members for a value, as it starts to run or as a union above checks whether the value fits
 * it: what it read of the value ({@link Facts}); whether its list is empty, as its length said first; each member, in
 * order; why each is set aside, or undefined
 * for one the value fits ({@link misfitOf}); for each member that leads to a union, what that union read of the value
 * as this one read its members, for it to take when this one runs it (handed over in the run); and how many members
 * the value fits. As the union runs, its run, and the runs its members run in: before `last`, below a member that a later
 * member the union tries could follow into the same parts of the value, where the unions keep their answers
 * (`keeping`); from `last` on, where they look them up (`after`). With `last` 0, every member runs in the union's own
 * run.
 */
type Fit<I, O> = Facts & {
  readonly value: I;
  readonly empty: boolean;
  readonly members: MaybeAsyncValidator<I, O>[];
  readonly misfits: (Misfit | undefined)[];
  made: (object | undefined)[] | undefined;
  fitting: number;
  run: Run;
  last: number;
  keeping: Run;
  after: Run;
};

/**
 * What the union checked last read of its members for a value: set as a union above checks it, and read by that one
 * right after, for the member it checked.
 */
let lastMade: object | undefined;

/**
 * Whether a union tries member `i`: one the value fits.
 *
 * @param fit - What the union read of its members
 * @param i - The member's index
 * @returns Whether it tries it
 */
// eslint-disable-next-line security/detect-object-injection -- numeric index over own array
const tries = <I, O>(fit: Fit<I, O>, i: number): boolean => fit.misfits[i] === undefined;

/**
 * Whether the value fits none of a union's members: it has one at least, and sets each aside. A union whose list held
 * no member as it read it, though it said a length first, has none to set aside, and fails with no error, as before.
 *
 * @param fit - What the union read of its members
 * @returns Whether it fits none
 */
const fitsNone = <I, O>(fit: Fit<I, O>): boolean => fit.fitting === 0 && fit.members.length > 0;

/**
 * Why each member a union sets aside is set aside, in member order: every member, when the value fits none.
 *
 * @param fit - What the union read of its members
 * @returns Each misfit
 */
const setAside = <I, O>(fit: Fit<I, O>): Misfit[] => fit.misfits.filter((misfit) => misfit !== undefined);

/** A check that set a member aside at a place: by kind, by value, or at a field. */
type Check = Exclude<Misfit, { readonly by: 'members' }>;

/**
 * The checks that set members aside, in member order: a member that is a union whose members are all set aside counts
 * as its members, however deep, read with a stack of its own.
 *
 * @param misfits - Why each member is set aside
 * @returns Each check
 */
const checksOf = (misfits: readonly Misfit[]): Check[] => {
  const checks: Check[] = [];
  // The next misfit is the last on the stack: a list goes on it from its end
  const stack: Misfit[] = [];
  const pushAll = (list: readonly Misfit[]): void => {
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
    for (let i = list.length - 1; i >= 0; i -= 1) stack.push(list[i]!);
  };
  pushAll(misfits);
  for (let misfit = stack.pop(); misfit !== undefined; misfit = stack.pop()) {
    if (misfit.by === 'members') pushAll(misfit.misfits);
    else checks.push(misfit);
  }
  return checks;
};

/**
 * What a union that no member fits reports: one error for each place. The places are the fields members were set aside
 * at, in member order, when the value is a record some member was set aside at a field of, and members set aside by
 * kind or by value add nothing then; else the union's own path. Each place says `message`, when the union has one, or
 * what the checks that set members aside there expected ({@link saidAt}).
 *
 * @param misfits - Why each member is set aside, in member order
 * @param at - The union's path
 * @param message - The union's own message, or undefined
 * @returns The errors, one for each place
 */
const placesOf = (misfits: readonly Misfit[], at: At, message: string | undefined): ValidationError[] => {
  const checks = checksOf(misfits);
  const fields = new Map<string, Check[]>();
  for (const check of checks) {
    if (check.by !== 'field') continue;
    const there = fields.get(check.key);
    if (there === undefined) fields.set(check.key, [check]);
    else there.push(check);
  }
  if (fields.size === 0) return [{ path: pathOf(at), message: message ?? saidAt(checks) }];
  return Array.from(fields, ([key, there]) => ({ path: pathOf(below(at, key)), message: message ?? saidAt(there) }));
};

/**
 * What one place says: where the checks that set members aside there all expected the same, the message of the first,
 * its own or its default; else what each expected ({@link expectedMessage}). Their own messages are never joined.
 *
 * @param checks - The checks that set members aside there, in member order: one at least
 * @returns The message
 */
const saidAt = (checks: readonly Check[]): string => {
  const expected: Expected[] = [];
  for (const check of checks) {
    if (!expected.some((one) => sameExpected(one, check.expected))) expected.push(check.expected);
  }
  if (expected.length > 1) return expectedMessage(expected);
  const first = checks[0]!;
  return first.by === 'kind' ? first.messageOf() : first.message;
};

/**
 * Whether two checks expected the same: the same kind, or the same values in the same order, as `oneOf()` compares the
 * values it named.
 */
const sameExpected = (a: Expected, b: Expected): boolean =>
  typeof a === 'string' || typeof b === 'string' ? a === b : holdsSame(a, b);

/** How a message names a kind a check expected. */
const NOUNS: Readonly<Record<Exclude<Expected, readonly unknown[]>, string>> = {
  string: 'a string',
  number: 'a number',
  boolean: 'a boolean',
  bigint: 'a bigint',
  null: 'null',
  date: 'a Date',
  object: 'an object',
  array: 'an array',
};

/**
 * The message of a place where checks expected different things: where they all expected fixed values, the message
 * `oneOf()` gives for those values (`Value must be one of: circle, square`); else `Expected ` and what each takes, in
 * order, each once, a kind by its noun and a value as `literal()` names it, joined by commas and a last `or`
 * (`Expected 'auto' or a number`).
 *
 * @param expected - What the checks expected, each once, in member order: two at least
 * @returns The message
 */
const expectedMessage = (expected: readonly Expected[]): string => {
  if (expected.every((one) => typeof one !== 'string')) return oneOfMessage(expected.flat());
  const names: string[] = [];
  // Each value once, as a Set matches them: NaN once, and 0 and -0 as one
  const named = new Set<unknown>();
  for (const one of expected) {
    if (typeof one === 'string') {
      // eslint-disable-next-line security/detect-object-injection -- a kind, one of NOUNS' keys
      names.push(NOUNS[one]);
      continue;
    }
    for (const value of one) {
      if (named.has(value)) continue;
      named.add(value);
      names.push(nameInMessage(value, "'"));
    }
  }
  const last = names.pop()!;
  return `Expected ${names.length === 0 ? last : `${names.join(', ')} or ${last}`}`;
};

/**
 * The index of the last member a union tries that can reach a part of the value: any but a check of one value the
 * library made, whose inner form is itself. 0 when no member after the first can, and then no member keeps.
 *
 * @param fit - What the union read of its members
 * @returns The index
 */
const lastReaching = <I, O>(fit: Fit<I, O>): number => {
  for (let i = fit.members.length - 1; i > 0; i -= 1) {
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own arrays
    const member = fit.members[i]!;
    if (tries(fit, i) && innerOf(member) !== member) return i;
  }
  return 0;
};

/**
 * The run a union's member `i` runs in: the union's own, or as the fit says, handing over what a union the member leads
 * to read of the value.
 *
 * @param fit - What the union read of its members, as it runs
 * @param i - The member's index
 * @returns The run
 */
const runOf = <I, O>(fit: Fit<I, O>, i: number): Run => {
  const memberRun = i < fit.last ? fit.keeping : fit.after;
  // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
  const made = fit.made?.[i];
  return made === undefined ? memberRun : handing(memberRun, made);
};

/**
 * What a union answered for one value in a run: the first path it was reached at and its answer, then any other path,
 * by its segments, which only a value held at two places reaches.
 */
type Entry<A> = { readonly at: At; answer: A; others: Map<string, A> | undefined };

/** What a union kept in each run, by the run's answers, then by value. */
type Kept<A> = WeakMap<object, Map<object, Entry<A>>>;

/**
 * The answer a union kept in the run for `value` at `at`, when it kept one.
 *
 * @param answers - What it kept in the run, by value
 * @param value - The value
 * @param at - Its path
 * @returns The answer it kept, or undefined
 */
const keptOf = <A>(answers: Map<object, Entry<A>> | undefined, value: object, at: At): A | undefined => {
  const entry = answers?.get(value);
  if (entry === undefined) return undefined;
  return samePlace(entry.at, at) ? entry.answer : entry.others?.get(keyOf(at));
};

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
 * value from inside its answer, at another path, may have kept one meanwhile. Each answer kept is counted in the run's
 * answers, so a union looks one up only once there is one.
 *
 * @param answers - What the union kept in the run, by value
 * @param run - The run's answers
 * @param value - The value
 * @param at - Its path
 * @param answer - What the union answered
 */
const keep = <A>(answers: Map<object, Entry<A>>, run: Answers, value: object, at: At, answer: A): void => {
  const entry = answers.get(value);
  if (entry === undefined) answers.set(value, { at, answer, others: undefined });
  else if (samePlace(entry.at, at)) entry.answer = answer;
  else (entry.others ??= new Map()).set(keyOf(at), answer);
  run.count += 1;
};

/**
 * Keeps an answer that settles later once it settles ({@link keep}), so that the union reached again for this value at
 * this path from inside that answer tries again meanwhile, rather than waiting for itself.
 *
 * @param answers - What the union kept in the run, by value
 * @param run - The run's answers
 * @param value - The value
 * @param at - Its path
 * @param answer - What the union answered, later
 */
const keepOnceSettled = <A>(
  answers: Map<object, Entry<A>>,
  run: Answers,
  value: object,
  at: At,
  answer: A & PromiseLike<unknown>,
): void => {
  const settled = (): void => keep(answers, run, value, at, answer);
  answer.then(settled, settled);
};

/**
 * The error of a `discriminatedUnion()` for a value that is no record, at `at`, as `object()` gives it.
 *
 * @param at - The union's path
 * @returns The error
 */
const noRecord = (at: At): Result<never, ValidationError[]> =>
  err([{ path: pathOf(at), message: 'Expected an object' }]);

/**
 * Create a discriminated union validator that selects the validator based on
 * a discriminant field's value.
 *
 * The value must be a record ({@link isObjectRecord}), as for `object`: a list, a `Date`, a `Map` and every other value
 * with a type tag of its own fail with `Expected an object`.
 *
 * Its variants are the keys `Object.keys` gives of the map, as an object's fields are. A record whose discriminant field
 * holds any other key, or no string, or that has no such field of its own, fails at that field with the message
 * `union()` gives where its members take only some values there: the variants as `oneOf()` names its values,
 * `Value must be one of: text, image`, made when a value fails, from the map as it is then. `fallbackMessage`, when
 * given, is the message in its place, as it is. The map is read as `object` reads its record: each time the union runs,
 * and each time it is asked what it is made of (`partsOf`), never as it is built, so a variant can name the union
 * through a getter. A key of the map whose entry is `undefined`, `null` or otherwise falsy is no variant: its value
 * fails as any other key's does, and it is not among the variants the union says it has, nor in the message. The
 * message names a variant held through a getter without running it, so a value that fails runs no getter of the map
 * but the one its discriminant names.
 *
 * @example
 * const validate = discriminatedUnion('type', {
 *   text: object({ type: required(literal('text')), content: required(string()) }),
 *   image: object({ type: required(literal('image')), url: required(string()) }),
 * });
 * validate({ type: 'text', content: 'hello' }); // ok(...)
 * validate({ type: 'unknown' });                 // err([{ path: ['type'], message: 'Value must be one of: text, image' }])
 *
 * @param discriminantField - The name of the field to use as discriminant
 * @param validatorMap - Map of discriminant values to validators
 * @param fallbackMessage - The message, as given, at the discriminant field of a record no variant takes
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
  // A default, not an optional parameter, so that discriminatedUnion.length stays 2
  // eslint-disable-next-line unicorn/no-useless-undefined
  fallbackMessage: string | undefined = undefined,
): MaybeAsyncValidator<unknown, ValidatorMapOutput<M>> {
  /**
   * The validator for a record's discriminant, from the map's fields, the keys Object.keys gives (isOwnField), so a
   * value like 'constructor' or 'toString' can't reach Object.prototype and run a built-in as the validator. Undefined
   * when the record's own discriminant field holds no variant's key, or no string, or it has none.
   */
  const variantOf = (
    record: Readonly<Record<string, unknown>>,
  ): MaybeAsyncValidator<unknown, ValidatorMapOutput<M>> | undefined => {
    // Read from the record's own properties, as object() reads its fields
    // eslint-disable-next-line security/detect-object-injection -- discriminantField is a schema-defined string literal
    const discriminantValue = Object.hasOwn(record, discriminantField) ? record[discriminantField] : undefined;
    if (typeof discriminantValue !== 'string') return undefined;
    // SAFETY: ValidatorMapOutput<M> is derived from the validators in M, so the
    // cast is sound — the variant's output is always one of the branch output types.
    // eslint-disable-next-line security/detect-object-injection -- discriminantValue is one of validatorMap's fields
    return (isOwnField(validatorMap, discriminantValue) ? validatorMap[discriminantValue] : undefined) as
      | MaybeAsyncValidator<unknown, ValidatorMapOutput<M>>
      | undefined;
  };

  // The message names the variants as oneOf() names its values, and is given again while the variants are the same
  const variantsMessage = rememberedMessage(oneOfMessage);

  /**
   * The error at the discriminant field for a record no variant takes: `fallbackMessage` as it is, or the variants as
   * oneOf() names them, the keys Object.keys gives of the map whose entries the union runs, read now: an entry held as
   * data when it isn't falsy, and an entry held through a getter, named without running it.
   */
  const noVariant = (at: At): Result<never, ValidationError[]> =>
    err([
      {
        path: pathOf(below(at, discriminantField)),
        message:
          fallbackMessage ??
          variantsMessage(
            Object.keys(validatorMap).filter((key) => {
              const entry = Object.getOwnPropertyDescriptor(validatorMap, key);
              // eslint-disable-next-line security/detect-object-injection -- a key Object.keys gives of the map
              return entry !== undefined && (!Object.hasOwn(entry, 'value') || validatorMap[key]);
            }),
          ),
      },
    ]);

  return markAsked(
    own(
      (value, path = []) => {
        // A record, as object() takes
        if (!isObjectRecord(value)) return noRecord(path);
        const variant = variantOf(value);
        // The function users call hands on what the variant gives, as it is, settled or not: what reads it turns a
        // thenable into a promise
        return variant ? variant(value, path) : noVariant(path);
      },
      (value, at) => {
        if (!isObjectRecord(value)) return noRecord(at);
        const variant = variantOf(value);
        if (!variant) return noVariant(at);
        // Called here, and not through a helper, so each level of a value takes the frames it took with a path
        const inner = innerOf(variant);
        return inner === undefined ? asAnswer(variant(value, pathOf(at))) : inner(value, at);
      },
      // A union sets it aside for a value that is no record
      (value, facts) => (isRecord(facts, value) ? undefined : NO_RECORD),
    ),
    { kind: 'discriminatedUnion', field: discriminantField, variants: validatorMap },
  );
}
