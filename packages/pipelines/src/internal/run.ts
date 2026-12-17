// The run: what validators share while `validate()`, `validateAndFormatResult()`, `is()` or a Standard Schema's
// `validate` runs, or while a union called outside any of them runs. It holds the abort-early setting, which lets
// validators stop after a failure, and what the unions below another union keep their answers by, so that a union
// another union's members reach again in the same run for the same value at the same path gives the answer it gave.
// It holds while validators run synchronously, and the combinators that go on after an `await` enter it again for what
// they call next, with `callInRun` or `afterAnswer`. What the setting promises is `ValidateOptions.abortEarly`'s.
//
// Not part of the package's API. The schema entry's `_getAbortEarly` and `_withAbortEarly` read the setting and start a
// run with it.

/**
 * One run, as validators see it: its abort-early setting, what its unions keep their answers by (an object made when
 * the run starts, the same below a union as above it), and whether a union above is trying its members.
 */
export type Run = { readonly abortEarly: boolean; readonly answers: object; readonly belowAUnion: boolean };

/** No run: what holds while no entry and no union runs. Nothing is ever kept by its answers. */
const OUTSIDE: Run = { abortEarly: false, answers: {}, belowAUnion: false };

let current: Run = OUTSIDE;

/** Whether validators may stop at the first failure now. */
export const getAbortEarly = (): boolean => current.abortEarly;

/**
 * The run validators share now, no run included: a combinator that goes on after an `await` keeps it to enter it
 * again, and a union keeps its answers by it.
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
  callInRun({ abortEarly: enabled, answers: {}, belowAUnion: false }, fn, undefined, undefined);

/**
 * Runs `fn` in a new run with the setting as it is now: what an entry does when its options don't set it.
 *
 * @param fn - What runs in it
 * @returns What `fn` returns
 */
export const inNewRun = <T>(fn: () => T): T => withAbortEarly(current.abortEarly, fn);

/**
 * The run that holds now as a union's members see it: below a union, where a union reached again gives the answer it
 * gave. Outside any run, a new one.
 *
 * @returns The run below a union
 */
export const belowAUnion = (): Run => ({
  abortEarly: current.abortEarly,
  answers: current === OUTSIDE ? {} : current.answers,
  belowAUnion: true,
});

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
