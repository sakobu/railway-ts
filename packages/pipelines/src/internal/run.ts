// The run: what validators share while `validate()`, `validateAndFormatResult()`, `is()` or a Standard Schema's
// `validate` runs, or while a union called outside any of them runs. It holds the abort-early setting, which lets
// validators stop after a failure, and the table the unions keep their answers in, so that a union reached again in the
// same run for the same value at the same path gives the answer it gave. A union keeps its answer only while a union
// above it is trying a member that could reach a part of the value, and a later member fits the value too: two members
// that may overlap. It holds while validators run synchronously, and the combinators that go on after an `await` enter it
// again for what they call next, with `callInRun` or `afterAnswer`. What the setting promises is
// `ValidateOptions.abortEarly`'s. Beside the run, whether a union above asks the union that runs now why the value fits
// none of its members (`askingWhy`).
//
// Not part of the package's API. The schema entry's `_getAbortEarly` and `_withAbortEarly` read the setting and start a
// run with it.

/**
 * What a run's unions keep their answers by: one object for each run, which each union's table of answers is kept
 * under, and how many answers they keep, so that a union looks none up while there is none.
 */
export type Answers = { count: number };

/**
 * One run, as validators see it: its abort-early setting, what its unions keep their answers by and look them up in
 * ({@link Answers}, the same object below a union as above it), and whether a union below keeps its answer now. A run
 * a union's member runs in asks the union, once, the first time a union below would keep its answer: until then,
 * `ask` says from which member on to look ({@link keepingNow}).
 */
export type Run = {
  readonly abortEarly: boolean;
  answers: Answers;
  keeping: boolean;
  ask: Ask | undefined;
  readonly from: number;
};

/**
 * What a run a union's member runs in asks, once: the union's trial of the value, whether a member from `from` on fits
 * the value too, and could follow this one into the same parts of it. The table the unions below keep their answers in
 * when one does, else undefined. A method of the trial, so that no function is made for each call of a union.
 */
export type Ask = { answersFrom(from: number): Answers | undefined };

/** No run: what holds while no entry and no union runs. Nothing is ever kept in it, so its count stays 0. */
const OUTSIDE: Run = { abortEarly: false, answers: { count: 0 }, keeping: false, ask: undefined, from: 0 };

let current: Run = OUTSIDE;

/**
 * Whether a union above asks the union that runs now why the value fits none of its members: it tries that union to
 * tell, by its answer, there or below `lazy()`, `required()` or `optional()`, which hand the answer on. A union that
 * fits none answers with why each member was set aside then, which the union above reads; else with its errors alone. A
 * union says it while it calls each member ({@link askWhy}): true for one it tries so, false for any other, and puts
 * back what held when the member returns or throws. Outside any union, and after an `await`, nothing asks.
 */
let asking = false;

/**
 * Whether a union above asks the union that runs now why the value fits none of its members ({@link asking}).
 *
 * @returns Whether one asks
 */
export const askingWhy = (): boolean => asking;

/**
 * Says whether the union asks the member it calls now why the value fits none of its members ({@link asking}), and
 * gives what held, which the union puts back when the member returns or throws.
 *
 * @param now - Whether the union tries the member to tell
 * @returns What held before
 */
export const askWhy = (now: boolean): boolean => {
  const before = asking;
  asking = now;
  return before;
};

/** Whether validators may stop at the first failure now. */
export const getAbortEarly = (): boolean => current.abortEarly;

/**
 * The run validators share now, no run included: a combinator that goes on after an `await` keeps it to enter it
 * again, and a union keeps and looks up its answers by it.
 *
 * @returns The run that holds now
 */
export const currentRun = (): Run => current;

/**
 * Calls `validator(value, path)` in `run`, and puts back the run that held when it returns or throws: for a combinator
 * that goes on after an `await` and calls one validator at a time, and for whatever starts a run.
 *
 * @param run - The run while the validator runs
 * @param validator - The validator to call
 * @param value - Its value
 * @param path - Its path
 * @returns What the validator answers
 */
export const callInRun = <V, P, A>(run: Run, validator: (value: V, path: P) => A, value: V, path: P): A => {
  const before = current;
  current = run;
  try {
    return validator(value, path);
  } finally {
    current = before;
  }
};

/**
 * Runs `fn` in a new run with the setting at `enabled`: no union has answered in it yet.
 *
 * @param enabled - The setting while `fn` runs
 * @param fn - What runs with it
 * @returns What `fn` returns
 */
export const withAbortEarly = <T>(enabled: boolean, fn: () => T): T =>
  callInRun(
    { abortEarly: enabled, answers: { count: 0 }, keeping: false, ask: undefined, from: 0 },
    fn,
    undefined,
    undefined,
  );

/**
 * Runs `fn` in a new run with the setting as it is now: what an entry does when its options don't set it.
 *
 * @param fn - What runs in it
 * @returns What `fn` returns
 */
export const inNewRun = <T>(fn: () => T): T => withAbortEarly(current.abortEarly, fn);

/**
 * Whether the unions below keep their answers now in `run`, asking the union above the first time, for a run its member
 * runs in: then, when a later member fits the value too, the run keeps them in the table the union gives.
 *
 * @param run - The run that holds
 * @returns Whether the unions in it keep their answers
 */
export const keepingNow = (run: Run): boolean => {
  const { ask } = run;
  if (ask === undefined) return run.keeping;
  run.ask = undefined;
  const answers = ask.answersFrom(run.from);
  if (answers === undefined) return false;
  run.answers = answers;
  run.keeping = true;
  return true;
};

/**
 * The table a union's members keep their answers in, in `run`: `run`'s own, or, outside any run, a new one, which goes
 * with the union's answer.
 *
 * @param run - The run the union runs in
 * @returns The table
 */
export const tableIn = (run: Run): Answers => (run.answers === OUTSIDE.answers ? { count: 0 } : run.answers);

/**
 * Makes `run` the run that holds, and gives the one that held, for a union, which calls its member in the run it made
 * for it, and not through a helper, so each level of a value takes no frame more ({@link leave}).
 *
 * @param run - The run while the member runs
 * @returns The run that held
 */
export const enter = (run: Run): Run => {
  const before = current;
  current = run;
  return before;
};

/**
 * Makes the run that held before {@link enter} hold again, when the member returns or throws.
 *
 * @param before - The run {@link enter} gave
 */
export const leave = (before: Run): void => {
  current = before;
};

/**
 * Runs `then` once `answer` settles, in the run that holds now: for a combinator that goes on after a step or a
 * predicate that answers later. A native promise of what `then` answers.
 *
 * @param answer - What answers later
 * @param then - What runs with its settled value
 * @returns A native promise of what `then` answers
 */
export const afterAnswer = <S, R>(answer: PromiseLike<S>, then: (settled: S) => R | PromiseLike<R>): Promise<R> => {
  const run = current;
  return Promise.resolve(answer).then((settled) => callInRun(run, then, settled, undefined));
};
