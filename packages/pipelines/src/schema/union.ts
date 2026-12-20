import { isPromiseLike } from '../internal/answers';
import {
  asAnswer,
  decided,
  fieldMisfit,
  innerOf,
  isRecord,
  knownOf,
  listedNowOrLater,
  NO_RECORD,
  own,
  ruleNow,
  ruleOf,
  SET_ASIDE,
  tellBy,
  TRYING,
  valuesOf,
  type Facts,
  type Known,
  type MembersMisfit,
  type Misfit,
  type LiveRule,
  type RuleNow,
  type ThroughRule,
} from '../internal/own';
import { below, depthOf, Link, pathOf, type At } from '../internal/paths';
import { failedUnion, settled, type Answer, type Given, type Piece, type UnionPieces } from '../internal/pieces';
import { membersMisfit, placesOf, voiceOf } from '../internal/places';
import {
  askingWhy,
  askWhy,
  currentRun,
  enter,
  keepingNow,
  leave,
  tableIn,
  type Answers,
  type Ask,
  type Run,
} from '../internal/run';
import { err, isOk, type Result } from '../result';

import { notARecord } from './children';
import { markAsked } from './parts';
import { holdsSame, isObjectLike, isObjectRecord, isOwnField, oneOfMessage, rememberedMessage } from './plain';

import type { MaybeAsyncValidator, ValidatorMapOutput, ValidationError, Validator } from './core';
import type { ValuePrimitive } from './parts';

/** Options for {@link union}. */
export type UnionOptions = {
  /**
   * When true (the default), a union that fails reports the errors of every member the value fits; when false, only
   * the first's.
   */
  collectAllErrors?: boolean | undefined;
  /**
   * Put before each error message, as `${errorPrefix}: ${message}`. A union that is a member of another, or the field of
   * an `object()` member of another, which sets it aside, puts it before what it says at its places, as below.
   */
  errorPrefix?: string | undefined;
  /**
   * What each place says when the value fits no member, in place of what the members set aside there expected. The
   * places stay: one error for each. A union with members the value fits, which all fail, reports their errors. A union
   * that is a member of another, or the field of an `object()` member of another, which sets it aside, says it at its
   * places as a check says a message of its own: where it is the only member set aside there, or every member there
   * expected the same; and the other union's own `message`, when it has one, is what each place says.
   */
  message?: string | undefined;
};

/**
 * Create a validator that checks if a value matches any of the provided validators.
 * Returns the result of the first validator that accepts the value.
 *
 * It comes to its members in order, and sets aside each that the value certainly fails, by what the member says it
 * takes: a check of one value that takes another kind, such as `string()` for a number, or `number()` for `NaN`, or
 * that takes only some values the value isn't, such as `literal('a')` for `'b'`; an `object()` or a
 * `discriminatedUnion()` for a value that is no record; an `object()` whose field takes only some values (a
 * `literal()`, `matches()`, `oneOf()` or `stringEnum()`, or a combinator over one, as below) that the value's own
 * property there isn't, the first such field in the schema's order; a `discriminatedUnion()` at its field, for a record
 * whose own tag names no variant, is missing or is no string, expecting its variants there; an `array()`, `tuple()` or
 * `tupleOf()` for a value that is no array; a `union()` whose members are all set aside, which it tries to tell, and
 * which runs none of them then; `lazy()` as what its `get` gives is; `chain()` and `chainAsync()` as their leading
 * `string()`, `number()`, `boolean()` and `bigint()` checks are, each for a value not of its kind, and then as the step
 * after them is, as such a check hands on every value of its kind as it is (a parser that says a kind, such as
 * `parseISODate()`, hands on another value, and a chain is not read past it); `required()`, `optional()` and
 * `emptyAsOptional()` as their validator is, for a value they hand it; and `required()` for `null` or `undefined`,
 * which it refuses, when its validator reads fixed values that don't hold it, expecting them. A field takes only some
 * values when its validator reads fixed values, every value it takes being one of them but those it takes itself: such
 * a check, a `union()` whose members all do, `lazy()` whose `get` gives one, a chain whose leading kind checks lead to
 * one, and `required()`, `optional()` or `emptyAsOptional()` of one, read as a member is, `optional()` taking a missing
 * property and `emptyAsOptional()` an empty one too, and `required()` refusing a missing one, so `union([object({ kind:
 * required(union([literal('a'), literal('b')])) }), object({ kind: literal('c') })])` given `{}` gives `kind: Value
 * must be one of: a, b, c`. A union at a field is set aside there as its members, saying its own `message` and
 * `errorPrefix` there as a union member does. Whether a field's validator reads fixed values is read at each check, as
 * the union reads what the validator holds: a union's members as it reads them as it runs, up to the first that reads
 * none, and what `lazy()`'s `get` gives, `get` called once to tell. Under any other field, the union reads no property,
 * and no getter of the value runs for it there: a field of `union([string(), number()])`, of `lazy(() => object(…))`,
 * of `when()`, of a validator `withParts()` gave, whatever its parts say, or of your own. Any other member is tried, a
 * validator of your own among them. The first member tried that passes is the answer, and no member after it is tried.
 * A member set aside doesn't run for that value: its predicates, transforms and getters don't run. To tell, the union
 * runs no getter of a member's record, nor of a `discriminatedUnion()`'s map: a field held through a getter is passed
 * over unread, and a variant held through one counts as a variant. It reads which fields of an `object()`'s record hold
 * their validator as data again only when the keys `Object.keys` gives of the record change, so a field redefined from
 * data to a getter under the same keys has its getter run as the union tells. A union whose async members are all set
 * aside gives its answer at once.
 *
 * When every member tried fails, it reports their errors, each error once, in the order it tried them, or only the
 * first's with `collectAllErrors: false`. When the value fits no member, no member runs, and it reports one error for
 * each place. The places are the fields members were set aside at, when there is one, in member order, and of those
 * the fields of the members set aside after the most fields of fixed values the value matched, all of them on a tie,
 * so a field the value got right for the member it is meant for gets no error; members set aside by kind or by value
 * add nothing then. Else its own path. A member that is a union whose members are all set aside counts as its members.
 * Where one check set members aside at a place, or several that expected the same, the place says that check's
 * message, its own or its default; where they expected different things, only fixed values, the message `oneOf()`
 * gives for them (`Value must be one of: circle, square`), else `Expected ` and what each takes, in member order, each
 * once, a kind by its noun and a value as `literal()` names it (`Expected 'auto' or a number`). Members' own messages
 * are not joined. A union member set aside says its own `message` and `errorPrefix` as a check says its own message
 * ({@link UnionOptions}). Its `message`, when given, is what each place says. `collectAllErrors` has no effect there;
 * `errorPrefix` goes before every error a union reports.
 *
 * In one run, a call of `validate()`, `validateAndFormatResult()`, `is()`, a Standard Schema's `validate`, or of the
 * union itself outside them, while a union is trying a member that could follow into the parts of the value (any member
 * but a check of one value), and a later member fits the value too, the unions below keep their answers: one reached
 * again there for the same object at the same path gives the answer it gave, and doesn't try its members again. So a
 * union may skip checking again a part of a value that another of its members already checked, members that overlap
 * check each part once, and the time doesn't double with each level. The union reads the members after the one it
 * tries, up to the first the value fits, only when a union below would keep its answer, and tries that member next, as
 * it read it. A union whose members take different fixed values, as a tree's tagged nodes do, keeps nothing. A value
 * then costs time in proportion to its size, and one that fails also to the size of its list of errors, each error with
 * its whole path, which is at most 500 keys: at any depth, for a schema of the library's validators, one that names
 * itself through `lazy()` or a getter included. Validators, predicates, transforms and getters don't change what they
 * are given or what they hand on, so a part checked once gives the answer it would give again. Each error keeps the
 * place it was first listed at, in the order the union tried its members. Runs at the same time keep their answers
 * apart, and a run's answers go when it ends. A value that is no object or function is tried each time. A union built
 * anew each time it is read, as by a getter that returns `union([...])`, is a new union each time: build it once and
 * name it. A validator of your own that calls a union after an `await` starts a new run.
 *
 * The list is read each time the union runs, as it comes to each member, and each time it is asked what it is made of
 * (`partsOf`), never as it is built: by its indexes, from 0 while the index is below its length, which is read again
 * before each index. A union above that tells whether the value fits this one without trying it,
 * as it looks ahead or through `chain()`, reads it then too, up to the first member the value fits. No method of the
 * list is called.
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
  // An empty prefix is none: the union's errors and what it says at its places go without one
  const prefix = errorPrefix || undefined;

  // A failing union's piece holds its members' pieces, a list a validator not in the registry gave read and copied here,
  // once every member has run, as 0.17.1 read it; the list is made where the answer leaves the library, each error once,
  // and a prefixed union's copies as it fails
  const failed = (pieces: (Piece | Given)[]): Answer<never> =>
    err(
      failedUnion({
        kind: 'union',
        pieces: (collectAllErrors ? pieces : pieces.slice(0, 1)).map((piece) => settled(piece)),
        prefix,
      }),
    );

  // What it says at its places when the value fits none of its members, and what they said last
  const voice = voiceOf(message, prefix);

  // The member last read at each index, and what the registry holds of it, which is the same for a validator always:
  // read from the registry again only for another member. Its own, and not slots(), which keeps inner forms for object()
  // and tuple(): through a helper shared with them, a union of 50 tagged objects on 100,000 rows took 6% more under Bun
  const readAt: unknown[] = [];
  const knownAt: (Known<I, O> | undefined)[] = [];
  const entryAt = (i: number, member: MaybeAsyncValidator<I, O>): Known<I, O> | undefined => {
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own arrays
    if (readAt[i] === member) return knownAt[i];
    const known = knownOf(member);
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own arrays
    readAt[i] = member;
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own arrays
    knownAt[i] = known;
    return known;
  };

  // When the value fits no member: one error for each place, handed on as that list, which lists as a node holding it
  // does. With `why`, or a prefix, in a node that also holds why each member was set aside, which a union above that
  // tried this one reads, to set it aside as its members: `why` is for an answer a union above asks why of
  // ({@link askingWhy}), one kept, which such a union may reach again, and one given later, where what asks is no
  // longer known. In a node always, a failing union([string(), number()]) called on its own took 82-84 ns under Node
  // and 68-69 under Bun, where it takes 69-70 and 59-60
  const fitsNone = (misfits: readonly Misfit[], value: I, at: At, why: boolean): Answer<never> => {
    const places = placesOf(misfits, value, at, voice);
    return why || prefix !== undefined
      ? err(failedUnion({ kind: 'union', pieces: [places], prefix, misfit: membersMisfit(misfits, voice) }))
      : err(places);
  };

  // The answer once each member read is tried or set aside: the errors of those the value fits, or, when it fits none,
  // one a place ({@link fitsNone}). A union whose list held no member as it read it, though it said a length first,
  // fails with no error
  const ended = (
    pieces: (Piece | Given)[] | undefined,
    misfits: Misfits,
    value: I,
    at: At,
    why: boolean,
  ): Answer<O> => {
    if (pieces !== undefined) return failed(pieces);
    return misfits === undefined ? failed([]) : fitsNone(asList(misfits), value, at, why);
  };
  const ending = (trial: Trial<I, O>, why: boolean): Answer<O> =>
    ended(trial.pieces, trial.misfits, trial.value, trial.at, why);

  // The rules for each member, deciding it (pick, or decided in tryEach), asking why of a union tried to tell (askWhy,
  // put back in a finally), and taking its failing answer (settle, or written out in tryEach), are written in three
  // loops, each for its own case: tryEach, for a value with nothing below it; the inner form's, for an object; and
  // finishLater's, after a member that answers later. They are not one helper, which would take a frame more at each
  // level of a value: a change to one is made in all three.

  // Whether the union tries member i, read now, or as the union looked ahead to it, and kept as the trial's member:
  // not when the value certainly fails it, which is kept while the value fits no member yet, for the union to report.
  // A union, there or below lazy(), required() or optional(), is tried to tell
  const pick = (trial: Trial<I, O>, i: number): boolean => {
    // The member the union looked ahead to, which is member i: each loop goes on from where it looked ahead
    if (trial.found) {
      trial.member = trial.ahead!;
      trial.entry = trial.aheadEntry;
      trial.trying = false;
      return true;
    }
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
    const member = validators[i]!;
    const entry = entryAt(i, member);
    trial.member = member;
    // Why it is set aside is kept only while the value fits no member yet
    const misfit = decided(entry, trial.value, trial, true, trial.pieces === undefined);
    trial.trying = misfit === TRYING;
    if (misfit === undefined || misfit === TRYING) {
      trial.entry = entry;
      return true;
    }
    if (trial.pieces === undefined) trial.misfits = add(trial.misfits, misfit);
    return false;
  };

  // From member `from` on, the first the value fits, read and decided now: the member a union tries after the one it is
  // trying, when that fails. While a union tried to tell runs and no member fits yet, why each it passes over is set
  // aside, for the union to report when none after it fits either
  const lookAhead = (trial: Trial<I, O>, from: number): void => {
    // Why each member passed over is set aside, kept to report only while the union tried to tell may fit none
    const reporting = trial.trying && trial.pieces === undefined;
    let passed: Misfits;
    let j = from;
    for (; j < validators.length; j += 1) {
      // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
      const member = validators[j]!;
      const entry = entryAt(j, member);
      // Not about to be tried, so a union says why, never TRYING
      const misfit = decided(entry, trial.value, trial, false, reporting);
      if (misfit === undefined) {
        trial.found = true;
        trial.next = j;
        trial.ahead = member;
        trial.aheadEntry = entry;
        return;
      }
      if (reporting) passed = add(passed, misfit);
    }
    trial.next = j;
    trial.passed = passed;
  };

  // The run member i runs in. A member that can reach a part of an object, in a run no union above keeps answers in,
  // runs in one of its own, which looks up what the members before it kept, and asks the union, the first time a union
  // below would keep its answer, whether a member after it fits the value too ({@link keepingNow})
  const runFor = (trial: Trial<I, O>, i: number, member: MaybeAsyncValidator<I, O>): Run => {
    const { run } = trial;
    trial.found = false;
    trial.next = i + 1;
    trial.passed = undefined;
    // A check of one value the library made, whose inner form is itself, reaches no part of the value
    if (!trial.looking || trial.entry?.inner === member) return run;
    return {
      abortEarly: run.abortEarly,
      answers: trial.answers ?? run.answers,
      keeping: false,
      ask: trial,
      from: i + 1,
    };
  };

  // A member's failing answer: a union tried to tell that the value fits none of its members is set aside as its
  // members, and the members the union passed over looking ahead after it; any other is a member the value fits, whose
  // errors the union reports
  const settle = (trial: Trial<I, O>, piece: Piece | Given): void => {
    if (trial.trying && fitsNoMember(piece)) {
      if (trial.pieces === undefined) trial.misfits = addAll(add(trial.misfits, piece.misfit), trial.passed);
      return;
    }
    (trial.pieces ??= []).push(piece);
  };

  // From the first member that answers later: awaits it, then tries each member after it as the union does, in order,
  // in the run it ran in. Apart from the inner form: written in it as a closure, it took more of the stack at each level
  // of a value
  const finishLater = async (trial: Trial<I, O>, answer: PromiseLike<Answer<O>>): Promise<Answer<O>> => {
    const first = await answer;
    if (isOk(first)) return first;
    settle(trial, first.error);
    for (let i = trial.next; i < validators.length; i += 1) {
      if (!pick(trial, i)) continue;
      const { entry } = trial;
      // A hole in the list is no validator, and throws as it is called, as on 0.17.1
      const member = trial.member!;
      // In the run made for it, as the inner form calls it
      const before = enter(runFor(trial, i, member));
      // It asks why of a member it tries to tell, and of no other
      const asked = askWhy(trial.trying);
      let answer: Answer<O> | Promise<Answer<O>>;
      try {
        answer =
          entry === undefined ? asAnswer(member(trial.value, pathOf(trial.at))) : entry.inner(trial.value, trial.at);
      } finally {
        askWhy(asked);
        leave(before);
      }
      const result = await answer;
      if (isOk(result)) return result;
      settle(trial, result.error);
      i = trial.next - 1;
    }
    return ending(trial, true);
  };

  // A value with nothing below it, tried here, apart from the inner form: no union below keeps or looks up an answer,
  // so no member looks ahead, and each runs in the run that holds. Its loop in the inner form took more of the stack at
  // each level of an object
  const tryEach = (value: I, at: At, run: Run): Answer<O> | Promise<Answer<O>> => {
    // What the union knows of the value is kept here, until a member answers later
    let misfits: Misfits;
    let pieces: (Piece | Given)[] | undefined;
    for (let i = 0; i < validators.length; i += 1) {
      // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
      const member = validators[i]!;
      const entry = entryAt(i, member);
      // Why it is set aside is kept only while the value fits no member yet
      const misfit = decided(entry, value, NO_RECORD_HERE, true, pieces === undefined);
      const trying = misfit === TRYING;
      if (!trying && misfit !== undefined) {
        if (pieces === undefined) misfits = add(misfits, misfit);
        continue;
      }
      // It asks why of a member it tries to tell, and of no other
      const asked = askWhy(trying);
      let result: Answer<O> | Promise<Answer<O>>;
      try {
        result = entry === undefined ? asAnswer(member(value, pathOf(at))) : entry.inner(value, at);
      } finally {
        askWhy(asked);
      }
      if (isPromiseLike(result)) {
        const trial = trialOf(value, at, run, false);
        trial.trying = trying;
        trial.misfits = misfits;
        trial.pieces = pieces;
        trial.next = i + 1;
        return finishLater(trial, result);
      }
      if (isOk(result)) return result;
      // A union tried to tell that the value fits none of its members is set aside as its members
      if (trying && fitsNoMember(result.error)) {
        if (pieces === undefined) misfits = add(misfits, result.error.misfit);
      } else {
        (pieces ??= []).push(result.error);
      }
    }
    return ended(pieces, misfits, value, at, askingWhy());
  };

  // The answers this union kept, by the run's answers
  const kept: Kept<Answer<O> | Promise<Answer<O>>> = new WeakMap();

  // What the union knows of the value it tries, as it starts
  const trialOf = (value: I, at: At, run: Run, looking: boolean): Trial<I, O> =>
    new Trial(lookAhead, value, at, run, looking, askingWhy());

  // Its rule at a field of an object() a union above reads, over its members' rules as they read now: set aside there
  // when each member is, as its members, with what it says at its places; the property told by each in order, up to the
  // first that may take it
  const fieldUnion = (rules: readonly RuleNow<I>[]): ThroughRule<I> => ({
    check: undefined,
    tell: (given, key, why, matched) => {
      let misfits: Misfits;
      for (let i = 0; i < rules.length; i += 1) {
        // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
        const found = tellBy(rules[i]!, given, key, why, matched);
        if (typeof found === 'boolean') return found;
        misfits = why ? add(misfits, found) : found;
      }
      return why ? membersMisfit(asList(misfits), voice) : SET_ASIDE;
    },
    values: () => {
      const all: ValuePrimitive[] = [];
      for (let i = 0; i < rules.length; i += 1) {
        // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
        const values = valuesOf(rules[i]!);
        if (values === undefined) return;
        all.push(...values);
      }
      return Object.freeze(all);
    },
    now: undefined,
  });

  // Its members' rules as they read at its field the last time, and its own over them, made again only when one reads
  // otherwise, or the list holds another number of members
  let lastRules: readonly RuleNow<I>[] = [];
  let lastRule: RuleNow<I> | undefined;

  // The index and the member the union last found there reading no fixed values, whose rule is none always, as it is no
  // rule read at each ask: while the list holds it there, the union reads none at a field, told with nothing called
  let noneAt = 0;
  let noneMember: unknown;
  // Whether its members are being read for its rule at a field, so a union reached again through its members, as one
  // that holds itself, reads none there, and the reading ends
  let reading = false;

  // Its rule at a field, read now from its members, as the union reads them as it runs, up to the first that reads none,
  // before the property is read ({@link fieldUnion}). A union with no member read reads none
  const membersNow = (): RuleNow<I> | undefined => {
    if (reading) return;
    reading = true;
    try {
      let rules: RuleNow<I>[] | undefined;
      let i = 0;
      for (; i < validators.length; i += 1) {
        // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
        const member = validators[i]!;
        const entry = entryAt(i, member);
        const rule = entry === undefined ? undefined : ruleOf(entry);
        if (rule === undefined) {
          noneAt = i;
          noneMember = member;
          return;
        }
        const now = ruleNow(rule);
        if (now === undefined) return;
        // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
        if (rules === undefined && now !== lastRules[i]) rules = lastRules.slice(0, i);
        rules?.push(now);
      }
      if (i === 0) return;
      if (rules === undefined && i === lastRules.length) return lastRule;
      lastRules = rules ?? lastRules.slice(0, i);
      return (lastRule = fieldUnion(lastRules));
    } finally {
      reading = false;
    }
  };

  // Its rule at a field of an object() a union above reads, read at each ask: none while the member it found reading none
  // is still where it was, else read from its members. The first check in a closure of its own, which the union above
  // calls: written into the reading, the review's union of 3 objects { a, b, c: optional(union([string(), number()])),
  // kind } whose third passes took 331-337 ns a call under Bun, where it takes 324-328
  const atField: LiveRule<I> = {
    check: undefined,
    tell: undefined,
    now: () =>
      // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
      noneAt < validators.length && validators[noneAt] === noneMember ? undefined : membersNow(),
  };

  // What the library's own call: the answer of the first member the value fits that passes, or the pieces of the members
  // it fits, which all fail; one error a place, when it fits none. For a value with something below it, the answer this
  // union kept in the run for that value at this path, when it kept one; and it keeps the one it gives while a union
  // above is trying a member that a later member could follow into the same parts. It calls its members itself, and
  // not through a helper, so each level of a value takes one frame of the union's
  const inner = (value: I, at: At): Answer<O> | Promise<Answer<O>> => {
    const run = currentRun();
    const objectLike = isObjectLike(value);
    // Whether it keeps its answer: a union above, about to try a member, asks it then, for a value with something below
    const keeping = objectLike && keepingNow(run);
    // A value with nothing below it is tried each time: no union can be reached again below it
    if (objectLike && run.answers.count > 0) {
      const answer = keptOf(kept.get(run.answers), value, at);
      if (answer !== undefined) return answer;
    }

    let answer: Answer<O> | Promise<Answer<O>> | undefined;
    // The list read by its indexes, as each member is reached, its length read first, whether it is empty, and again
    // before each index, as 0.17.1 read it
    if (validators.length === 0) {
      answer = failed([[{ path: pathOf(at), message: 'No validators provided to union' }]]);
    } else if (objectLike) {
      const trial = trialOf(value, at, run, !keeping);
      for (let i = 0; i < validators.length; i += 1) {
        if (!pick(trial, i)) continue;
        const { entry } = trial;
        // A hole in the list is no validator, and throws as it is called, as on 0.17.1
        const member = trial.member!;
        // Called here, in the run made for it, and not through a helper, so each level of a value takes one frame of
        // the union's
        const before = enter(runFor(trial, i, member));
        // It asks why of a member it tries to tell, and of no other, and puts back what held as it started, which the
        // trial holds: a local of its own here took more of the stack at each level of a value
        askWhy(trial.trying);
        let result: Answer<O> | Promise<Answer<O>>;
        try {
          result = entry === undefined ? asAnswer(member(value, pathOf(at))) : entry.inner(value, at);
        } finally {
          askWhy(trial.asked);
          leave(before);
        }
        if (isPromiseLike(result)) {
          // Switch to async path: await this result, then go on in order, each member after it run again in the run the
          // union ran in
          answer = finishLater(trial, result);
          break;
        }
        if (isOk(result)) {
          // The first successful result
          answer = result;
          break;
        }
        settle(trial, result.error);
        // The members up to the one the union looked ahead to are set aside
        i = trial.next - 1;
      }
      answer ??= ending(trial, keeping || trial.asked);
    } else {
      answer = tryEach(value, at, run);
    }

    // Kept for a value with something below it, while a union above is trying a member a later one could follow
    if (keeping) {
      let answers = kept.get(run.answers);
      if (answers === undefined) kept.set(run.answers, (answers = new Map()));
      if (isPromiseLike(answer)) keepOnceSettled(answers, run.answers, value, at, answer);
      else keep(answers, run.answers, value, at, answer);
    }
    return answer;
  };

  // What the function users call gave for each answer kept in a run, so that the list of one reached again is made once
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
      // Set aside when the value fits none of its members, read in order until one fits; about to be tried, it tells by
      // its answer. A union with no member read fits, so that it runs and fails as it does
      (value, facts, trying, why) => {
        if (trying) return TRYING;
        let misfits: Misfits;
        for (let i = 0; i < validators.length; i += 1) {
          // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
          const misfit = decided(entryAt(i, validators[i]!), value, facts, false, why);
          if (misfit === undefined) return;
          // Why each was set aside is kept only when the union asking reports it: else the last tells that one was read
          misfits = why ? add(misfits, misfit) : misfit;
        }
        if (misfits === undefined) return;
        return why ? membersMisfit(asList(misfits), voice) : SET_ASIDE;
      },
      // At a field of an object() a union above reads, its rule, which reads its members at each ask ({@link atField})
      atField,
    ),
    { kind: 'union', members: validators },
  );
}

/** How a union looks ahead from member `from` for the first the value fits ({@link union}'s `lookAhead`). */
type LookAhead<I, O> = (trial: Trial<I, O>, from: number) => void;

/**
 * What a union knows of the value it tries as it runs: whether it is a record ({@link Facts}), read once for all its
 * members; the value, its path, the run; whether a member that can reach a part of it looks ahead ({@link runFor}): an
 * object, in a run no union above keeps answers in; whether a union above asked it why the value fits none of its
 * members, as it started ({@link askingWhy}). Of the member it tries: the member, whether it is a union tried to tell,
 * and what the registry holds of it. Why each member was set aside, while it fits none; the pieces of the members it
 * fits, which failed, none while it fits none yet. Where it looked ahead: the index it goes on from, whether it
 * found a member the value fits there, that member and what the registry holds of it, and why the members it passed
 * over were set aside, when it kept them. The table the unions below its members keep their answers in, once one keeps.
 *
 * The runs its members run in ask the trial itself ({@link answersFrom}). A class: its method is one for every trial,
 * where a function was made for each call of the union, which the trial held; 2 to 4 ns a call of a union of 3 tagged
 * objects whose first passes, under Node and Bun.
 */
class Trial<I, O> implements Facts, Ask {
  record: boolean | undefined = undefined;
  member: MaybeAsyncValidator<I, O> | undefined = undefined;
  trying = false;
  entry: Known<I, O> | undefined = undefined;
  misfits: Misfits = undefined;
  pieces: (Piece | Given)[] | undefined = undefined;
  next = 0;
  found = false;
  ahead: MaybeAsyncValidator<I, O> | undefined = undefined;
  aheadEntry: Known<I, O> | undefined = undefined;
  passed: Misfits = undefined;
  answers: Answers | undefined = undefined;
  readonly value: I;
  readonly at: At;
  readonly run: Run;
  readonly looking: boolean;
  readonly asked: boolean;
  private readonly lookAhead: LookAhead<I, O>;

  constructor(lookAhead: LookAhead<I, O>, value: I, at: At, run: Run, looking: boolean, asked: boolean) {
    this.lookAhead = lookAhead;
    this.value = value;
    this.at = at;
    this.run = run;
    this.looking = looking;
    this.asked = asked;
  }

  /**
   * What the run a member runs in asks, once, the first time a union below it would keep its answer: whether a member
   * from `from` on fits the value too. Then the unions below keep their answers in the table of the union's members.
   *
   * @param from - The member after the one the run is for
   * @returns The table, or undefined when no member after it fits
   */
  answersFrom(from: number): Answers | undefined {
    this.lookAhead(this, from);
    return this.found ? (this.answers ??= tableIn(this.run)) : undefined;
  }
}

/** What a union knows of a value that is no object: no record, which the members that ask read nothing of. */
const NO_RECORD_HERE: Facts = /* @__PURE__ */ Object.freeze({ record: false });

/** Why members were set aside, in order: none, one, or a list of them, so that one takes no list. */
type Misfits = Misfit | Misfit[] | undefined;

/**
 * Why members were set aside, with one more.
 *
 * @param misfits - Why members were set aside
 * @param misfit - Why the next was
 * @returns Why each was
 */
const add = (misfits: Misfits, misfit: Misfit): Misfits => {
  if (misfits === undefined) return misfit;
  if (!Array.isArray(misfits)) return [misfits, misfit];
  misfits.push(misfit);
  return misfits;
};

/**
 * Why members were set aside, with those of more after them.
 *
 * @param misfits - Why members were set aside
 * @param more - Why the next were
 * @returns Why each was
 */
const addAll = (misfits: Misfits, more: Misfits): Misfits => {
  if (more === undefined) return misfits;
  if (!Array.isArray(more)) return add(misfits, more);
  let all = misfits;
  for (const misfit of more) all = add(all, misfit);
  return all;
};

/**
 * Why members were set aside, as a list.
 *
 * @param misfits - Why members were set aside
 * @returns The list
 */
const asList = (misfits: Misfits): Misfit[] => {
  if (misfits === undefined) return [];
  return Array.isArray(misfits) ? misfits : [misfits];
};

/**
 * A failing union's piece when the value fits none of its members, and a union above asks why, the answer is kept, or
 * given later, or the union has a prefix: with why it is set aside, as the union above reads it.
 */
type FitsNoMember = UnionPieces & { readonly misfit: MembersMisfit };

/**
 * Whether a member's failing answer is a union's that the value fits none of its members of: what a union tried to tell
 * answers then, through `lazy()`, `required()` and `optional()`, which hand its answer on.
 *
 * @param piece - What the member's failing answer holds
 * @returns Whether it is
 */
const fitsNoMember = (piece: Piece | Given): piece is FitsNoMember => Object.hasOwn(piece, 'misfit');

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
  while (left !== right && left instanceof Link && right instanceof Link) {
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
 * given, is the message in its place, as it is, for a tag that names no variant, is missing or is no string alike. The
 * map is read as `object` reads its record: each time the union runs, and each time it is asked what it is made of
 * (`partsOf`), never as it is built, so a variant can name the union through a getter. A key of the map whose entry is
 * `undefined`, `null` or otherwise falsy is no variant: its value fails as any other key's does, and it is not among
 * the variants the union says it has; a data entry that is falsy is not in the message either. The message names a
 * variant held through a getter without running it, so a value that fails runs no getter of the map but the one its
 * discriminant names. Which entries are held through a getter is read again only when the keys `Object.keys` gives of
 * the map change, as `object()` reads its record's, so an entry redefined from data to a getter under the same keys has
 * its getter run as a failing value's message is made.
 *
 * As a member of a `union()`, it is set aside at its field for a record whose tag names no variant, is missing or is no
 * string, expecting its variants there, so the union names them beside what its other members take there:
 * `union([object({ type: literal('a') }), discriminatedUnion('type', { b, c })])` given `{ type: 'z' }` gives
 * `type: Value must be one of: a, b, c`. The union tells it without running a getter of the map: a key held through a
 * getter names a variant.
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

  // What the last scan of the map read, when its keys were last new: those keys, and which of them hold their variant
  // through a getter. Descriptors are read again only when the keys change, as object() reads its record's
  let scannedKeys: readonly string[] = [];
  let throughGetter: readonly boolean[] = [];

  /**
   * The variants, the keys Object.keys gives of the map whose entries the union runs, read now: an entry held as data
   * when it isn't falsy, and an entry held through a getter, named without running it. Which entries are held through
   * a getter is read again only when the keys change, so a key added, renamed or taken out is seen, and an entry set to
   * a falsy value under the same keys; an entry redefined from data to a getter under the same keys is read as data,
   * its getter run.
   */
  const variantsNow = (): string[] => {
    const keys = Object.keys(validatorMap);
    const variants: string[] = [];
    if (!holdsSame(keys, scannedKeys)) {
      const getters: boolean[] = [];
      for (const key of keys) {
        const entry = Object.getOwnPropertyDescriptor(validatorMap, key);
        const getter = entry !== undefined && !Object.hasOwn(entry, 'value');
        getters.push(getter);
        // A data entry's value read from its descriptor, and not from the map again
        if (getter || entry?.value) variants.push(key);
      }
      scannedKeys = keys;
      throughGetter = getters;
      return variants;
    }
    for (let i = 0; i < keys.length; i += 1) {
      // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
      const key = keys[i]!;
      // eslint-disable-next-line security/detect-object-injection -- an index below the list's length, and a key Object.keys gives of the map
      if (throughGetter[i] || validatorMap[key]) variants.push(key);
    }
    return variants;
  };

  /**
   * The error at the discriminant field for a record no variant takes: `fallbackMessage` as it is, or the variants as
   * oneOf() names them ({@link variantsNow}).
   */
  const noVariant = (at: At): Result<never, ValidationError[]> =>
    err([{ path: pathOf(below(at, discriminantField)), message: fallbackMessage ?? variantsMessage(variantsNow()) }]);

  /**
   * Whether a record's own discriminant names a variant, as variantOf() finds one, but with no getter of the map run: a
   * string that is a key Object.keys gives of the map, whose entry is held through a getter, or as data that isn't
   * falsy. A key whose getter gives no validator names one here, and the record fails as the union runs.
   */
  const namesVariant = (record: Readonly<Record<string, unknown>>): boolean => {
    // eslint-disable-next-line security/detect-object-injection -- discriminantField is a schema-defined string literal
    const tag = Object.hasOwn(record, discriminantField) ? record[discriminantField] : undefined;
    if (typeof tag !== 'string') return false;
    const entry = Object.getOwnPropertyDescriptor(validatorMap, tag);
    return entry?.enumerable === true && (!Object.hasOwn(entry, 'value') || Boolean(entry.value));
  };

  // Why a union sets it aside at its field, the variants it expects there and its message, made when a union reports
  // it, and given again while the variants are the same, so a union that reports it again finds what it expected kept
  let untagged: { readonly variants: readonly string[]; readonly misfit: Misfit } | undefined;
  const untaggedNow = (): Misfit => {
    const variants = variantsNow();
    if (untagged === undefined || !holdsSame(variants, untagged.variants)) {
      const kept = Object.freeze(variants);
      untagged = {
        variants: kept,
        misfit: fieldMisfit(discriminantField, kept, fallbackMessage ?? variantsMessage(kept)),
      };
    }
    return untagged.misfit;
  };

  return markAsked(
    own(
      (value, path = []) => {
        // A record, as object() takes
        if (!isObjectRecord(value)) return notARecord(path);
        const variant = variantOf(value);
        // The function users call hands on what the variant gives, as it is, settled or not: what reads it turns a
        // thenable into a promise
        return variant ? variant(value, pathOf(path)) : noVariant(path);
      },
      (value, at) => {
        if (!isObjectRecord(value)) return notARecord(at);
        const variant = variantOf(value);
        if (!variant) return noVariant(at);
        // Called here, and not through a helper, so each level of a value takes the frames it took with a path
        const inner = innerOf(variant);
        return inner === undefined ? asAnswer(variant(value, pathOf(at))) : inner(value, at);
      },
      // A union sets it aside for a value that is no record, and at its field for a record whose tag names no variant,
      // expecting the variants, so the union names them beside what other members expect there
      (value, facts, _trying, why) => {
        if (!isRecord(facts, value)) return NO_RECORD;
        if (namesVariant(value)) return;
        return why ? untaggedNow() : SET_ASIDE;
      },
    ),
    { kind: 'discriminatedUnion', field: discriminantField, variants: validatorMap },
  );
}
