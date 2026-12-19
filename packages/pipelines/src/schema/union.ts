import { isPromiseLike } from '../internal/answers';
import {
  asAnswer,
  callAtIn,
  decided,
  innerOf,
  isRecord,
  knownOf,
  listedNowOrLater,
  NO_RECORD,
  own,
  SET_ASIDE,
  TRYING,
  type CheckMisfit,
  type Expected,
  type Facts,
  type Known,
  type Misfit,
} from '../internal/own';
import { below, depthOf, Link, pathOf, type At } from '../internal/paths';
import { settled, type Answer, type Given, type Piece, type UnionPieces } from '../internal/pieces';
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
 * It comes to its members in order, and sets aside each that the value certainly fails, by what the member says it
 * takes: a check of one value that takes another kind, such as `string()` for a number, or `number()` for `NaN`, or
 * that takes only some values the value isn't, such as `literal('a')` for `'b'`; an `object()` or a
 * `discriminatedUnion()` for a value that is no record; an `object()` whose field takes only some values (a `literal()`,
 * `oneOf()` or `stringEnum()`, or `required()` of one) that the value's own property there isn't, the first such field
 * in the schema's order; an `array()`, `tuple()` or `tupleOf()` for a value that is no array; a `union()` whose members
 * are all set aside, which it tries to tell, and which runs none of them then; and `lazy()`, `chain()`, `chainAsync()`,
 * `required()` and `optional()` as what they run first is, the last two for a value that is neither `null` nor
 * `undefined`. Any other member is tried, a validator of your own among them. The first member tried that passes is
 * the answer, and no member after it is read. A member set aside doesn't run for that value: its predicates,
 * transforms and getters don't run, and the fit check reads no getter of a member's record. It reads which fields of an
 * `object()`'s record hold their validator as data again only when the keys `Object.keys` gives of the record change,
 * so a field redefined from data to a getter under the same keys has its getter run by the fit check. A member whose
 * async validators are all set aside gives its answer at once.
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

  // A failing union's piece holds its members' pieces, a list a validator not in the registry gave read and copied here,
  // once every member has run, as 0.17.1 read it; the list is made where the answer leaves the library, each error once
  const failed = (pieces: (Piece | Given)[]): Answer<never> =>
    err({
      kind: 'union',
      pieces: (collectAllErrors ? pieces : pieces.slice(0, 1)).map((piece) => settled(piece)),
      prefix: errorPrefix,
    });

  // What the places say where members expected different things, given again while they expect the same
  const said: Said = { expected: undefined, message: '' };

  // The member last read at each index, and what the registry holds of it, which is the same for a validator always:
  // read from the registry again only for another member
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
  const fitsNone = (misfits: readonly Misfit[], at: At, why: boolean): Answer<never> => {
    const places = placesOf(misfits, at, message, said);
    return why || errorPrefix !== undefined
      ? err({ kind: 'union', pieces: [places], prefix: errorPrefix, misfits })
      : err(places);
  };

  // The answer once each member read is tried or set aside: the errors of those the value fits, or, when it fits none,
  // one a place ({@link fitsNone}). A union whose list held no member as it read it, though it said a length first,
  // fails with no error
  const ended = (
    fitted: boolean,
    pieces: (Piece | Given)[] | undefined,
    misfits: Misfits,
    at: At,
    why: boolean,
  ): Answer<O> => {
    if (fitted) return failed(pieces ?? []);
    return misfits === undefined ? failed([]) : fitsNone(asList(misfits), at, why);
  };
  const ending = (trial: Trial<I, O>, why: boolean): Answer<O> =>
    ended(trial.fitted, trial.pieces, trial.misfits, trial.at, why);

  // Whether the union tries member i, read now, or as the union looked ahead to it, and kept as the trial's member:
  // not when the value certainly fails it, which is kept while the value fits no member yet, for the union to report.
  // A union, there or below lazy(), required() or optional(), is tried to tell
  const pick = (trial: Trial<I, O>, i: number): boolean => {
    trial.trying = false;
    if (trial.found && i === trial.next) {
      trial.member = trial.ahead!;
      trial.entry = trial.aheadEntry;
      trial.fitted = true;
      return true;
    }
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
    const member = validators[i]!;
    const entry = entryAt(i, member);
    trial.member = member;
    // Why it is set aside is kept only while the value fits no member yet
    const misfit = decided(entry, trial.value, trial, true, !trial.fitted);
    if (misfit === undefined || misfit === TRYING) {
      trial.entry = entry;
      if (misfit === TRYING) trial.trying = true;
      else trial.fitted = true;
      return true;
    }
    if (!trial.fitted) trial.misfits = add(trial.misfits, misfit);
    return false;
  };

  // From member `from` on, the first the value fits, read and decided now: the member a union tries after the one it is
  // trying, when that fails. While a union tried to tell runs and no member fits yet, why each it passes over is set
  // aside, for the union to report when none after it fits either
  const lookAhead = (trial: Trial<I, O>, from: number): void => {
    const keeping = trial.trying && !trial.fitted;
    let passed: Misfits;
    let j = from;
    for (; j < validators.length; j += 1) {
      // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
      const member = validators[j]!;
      const entry = entryAt(j, member);
      const misfit = decided(entry, trial.value, trial, false, keeping);
      if (misfit === undefined || misfit === TRYING) {
        trial.found = true;
        trial.next = j;
        trial.ahead = member;
        trial.aheadEntry = entry;
        return;
      }
      if (keeping) passed = add(passed, misfit);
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
      if (!trial.fitted)
        trial.misfits = addAll(add(trial.misfits, { by: 'members', misfits: piece.misfits }), trial.passed);
      return;
    }
    trial.fitted = true;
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
      // A hole in the list is no validator, and throws as it is called, as on 0.17.1
      const member = trial.member!;
      // It asks why of a member it tries to tell, and of no other
      const asked = askWhy(trial.trying);
      let answer: Answer<O> | Promise<Answer<O>>;
      try {
        answer = callAtIn(runFor(trial, i, member), member, trial.value, trial.at);
      } finally {
        askWhy(asked);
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
    let fitted = false;
    let misfits: Misfits;
    let pieces: (Piece | Given)[] | undefined;
    for (let i = 0; i < validators.length; i += 1) {
      // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
      const member = validators[i]!;
      const entry = entryAt(i, member);
      // Why it is set aside is kept only while the value fits no member yet
      const misfit = decided(entry, value, NO_RECORD_HERE, true, !fitted);
      const trying = misfit === TRYING;
      if (!trying && misfit !== undefined) {
        if (!fitted) misfits = add(misfits, misfit);
        continue;
      }
      if (!trying) fitted = true;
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
        trial.fitted = fitted;
        trial.misfits = misfits;
        trial.pieces = pieces;
        trial.next = i + 1;
        return finishLater(trial, result);
      }
      if (isOk(result)) return result;
      // A union tried to tell that the value fits none of its members is set aside as its members
      if (trying && fitsNoMember(result.error)) {
        if (!fitted) misfits = add(misfits, { by: 'members', misfits: result.error.misfits });
      } else {
        fitted = true;
        (pieces ??= []).push(result.error);
      }
    }
    return ended(fitted, pieces, misfits, at, askingWhy());
  };

  // The answers this union kept, by the run's answers
  const kept: Kept<Answer<O> | Promise<Answer<O>>> = new WeakMap();

  // What the union knows of the value it tries, as it starts
  const trialOf = (value: I, at: At, run: Run, looking: boolean): Trial<I, O> =>
    new Trial(lookAhead, value, at, run, looking, askingWhy());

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
        let fits = false;
        for (let i = 0; !fits && i < validators.length; i += 1) {
          // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
          const misfit = decided(entryAt(i, validators[i]!), value, facts, false, why);
          if (misfit === undefined || misfit === TRYING) fits = true;
          else misfits = add(misfits, misfit);
        }
        // A union with no member read fits, so that it runs and fails as it does
        if (fits || misfits === undefined) return;
        return why ? { by: 'members', misfits: asList(misfits) } : SET_ASIDE;
      },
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
 * and what the registry holds of it. Whether the value fits a member yet; why each member was set aside, while it fits
 * none; the pieces of the members it fits, which failed. Where it looked ahead: the index it goes on from, whether it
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
  fitted = false;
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
 * given later, or the union has a prefix: with why each member was set aside.
 */
type FitsNoMember = UnionPieces & { readonly misfits: readonly Misfit[] };

/**
 * Whether a member's failing answer is a union's that the value fits none of its members of: what a union tried to tell
 * answers then, through `lazy()`, `required()` and `optional()`, which hand its answer on.
 *
 * @param piece - What the member's failing answer holds
 * @returns Whether it is
 */
const fitsNoMember = (piece: Piece | Given): piece is FitsNoMember => Object.hasOwn(piece, 'misfits');

/** A check that set a member aside at a place: by kind, by value, or at a field. */
type Check = CheckMisfit;

/**
 * Whether no member set aside is a union: then each is a check.
 *
 * @param misfits - Why each member is set aside
 * @returns Whether each is a check
 */
const allChecks = (misfits: readonly Misfit[]): misfits is readonly Check[] => {
  for (const misfit of misfits) if (misfit.by === 'members') return false;
  return true;
};

/**
 * The checks that set members aside, in member order: a member that is a union whose members are all set aside counts
 * as its members, however deep, read with a stack of its own.
 *
 * @param misfits - Why each member is set aside
 * @returns Each check
 */
const checksOf = (misfits: readonly Misfit[]): readonly Check[] => {
  if (allChecks(misfits)) return misfits;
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
 * @param said - What the union's places said last where members expected different things
 * @returns The errors, one for each place
 */
const placesOf = (misfits: readonly Misfit[], at: At, message: string | undefined, said: Said): ValidationError[] => {
  const checks = checksOf(misfits);
  if (!atAField(checks)) return [{ path: pathOf(at), message: message ?? saidAt(checks, said) }];
  // The fields, each once, in member order
  const keys: string[] = [];
  for (const { key } of checks) {
    if (key !== undefined && !keys.includes(key)) keys.push(key);
  }
  return keys.map((key) => ({
    path: pathOf(below(at, key)),
    message:
      message ??
      saidAt(
        checks.filter((check) => check.key === key),
        said,
      ),
  }));
};

/**
 * Whether a check set a member aside at a field.
 *
 * @param checks - The checks that set members aside
 * @returns Whether one did
 */
const atAField = (checks: readonly Check[]): boolean => {
  for (const check of checks) if (check.key !== undefined) return true;
  return false;
};

/**
 * What one place says: where the checks that set members aside there all expected the same, the message of the first,
 * its own or its default; else what each expected ({@link expectedMessage}). Their own messages are never joined.
 *
 * @param checks - The checks that set members aside there, in member order: one at least
 * @param said - What the union's places said last where members expected different things
 * @returns The message
 */
const saidAt = (checks: readonly Check[], said: Said): string => {
  const first = checks[0]!;
  const expected: Expected[] = [first.expected];
  for (let i = 1; i < checks.length; i += 1) {
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
    const { expected: one } = checks[i]!;
    if (!holdsExpected(expected, one)) expected.push(one);
  }
  return expected.length > 1 ? expectedMessage(expected, said) : first.message();
};

/**
 * Whether what checks expected holds one more already.
 *
 * @param expected - What the checks before expected, each once
 * @param one - What the next expected
 * @returns Whether it holds it
 */
const holdsExpected = (expected: readonly Expected[], one: Expected): boolean => {
  for (const each of expected) if (sameExpected(each, one)) return true;
  return false;
};

/**
 * Whether two checks expected the same: the same kind, or the same values in the same order, as `oneOf()` compares the
 * values it named.
 */
const sameExpected = (a: Expected, b: Expected): boolean =>
  typeof a === 'string' || typeof b === 'string' ? a === b : holdsSame(a, b);

/**
 * What a union's places said last where members expected different things, and what they expected: each kind, and each
 * list of values, which is frozen, so one that is the same list holds the same values.
 */
type Said = { expected: readonly Expected[] | undefined; message: string };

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
 * (`Expected 'auto' or a number`). Given again while the checks expect the same kinds and the same lists of values.
 *
 * @param expected - What the checks expected, each once, in member order: two at least
 * @param said - What the union's places said last where members expected different things
 * @returns The message
 */
const expectedMessage = (expected: readonly Expected[], said: Said): string => {
  if (holdsSameExpected(said.expected, expected)) return said.message;
  said.expected = expected;
  said.message = expectedNow(expected);
  return said.message;
};

/**
 * Whether a place's checks expect what they expected last: the same kinds, and the same lists of values, in order.
 *
 * @param last - What they expected last, or undefined
 * @param expected - What they expect now
 * @returns Whether it is the same
 */
const holdsSameExpected = (last: readonly Expected[] | undefined, expected: readonly Expected[]): boolean => {
  if (last?.length !== expected.length) return false;
  for (let i = 0; i < expected.length; i += 1) {
    // eslint-disable-next-line security/detect-object-injection -- an index below both lengths
    if (last[i] !== expected[i]) return false;
  }
  return true;
};

/**
 * The message of a place where checks expected different things, made now ({@link expectedMessage}).
 *
 * @param expected - What the checks expected, each once, in member order: two at least
 * @returns The message
 */
const expectedNow = (expected: readonly Expected[]): string => {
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
