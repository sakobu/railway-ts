// The run: what validators share while `validate()`, `validateAndFormatResult()`, `is()` or a Standard Schema's
// `validate` runs, or while a union called outside any of them runs. It holds the abort-early setting, which lets
// validators stop after a failure, and it is what a union keeps its answers by, so that a union reached again in the
// same run for the same value at the same path gives the answer it gave. It holds while validators run synchronously,
// and the combinators that go on after an `await` enter it again for what they call next, with `callInRun` or
// `afterAnswer`. What the setting promises is `ValidateOptions.abortEarly`'s.
//
// Not part of the package's API. The schema entry's `_getAbortEarly` and `_withAbortEarly` read the setting and start a
// run with it.

/** One run: a new object each time one starts, holding its abort-early setting. */
export type Run = { readonly abortEarly: boolean };

/** No run: what holds while no entry and no union runs. */
const OUTSIDE: Run = { abortEarly: false };

let current: Run = OUTSIDE;

/** Whether validators may stop at the first failure now. */
export const getAbortEarly = (): boolean => current.abortEarly;

/**
 * The run validators share now, or `undefined` when none holds: a combinator that goes on after an `await` keeps it to
 * enter it again, and a union keeps its answers by it.
 *
 * @returns The run that holds now, or `undefined`
 */
export const currentRun = (): Run | undefined => (current === OUTSIDE ? undefined : current);

/**
 * Calls `validator(value, path)` in `run`, and puts back the run that held when it returns or throws: for a combinator
 * that goes on after an `await` and calls one validator at a time, or a union that starts a run.
 *
 * @param run - The run while the validator runs; `undefined` for none
 * @param validator - The validator to call
 * @param value - Its value
 * @param path - Its path
 * @returns What the validator answers
 */
export const callInRun = <V, P, A>(run: Run | undefined, validator: (value: V, path: P) => A, value: V, path: P): A => {
  const before = current;
  current = run ?? OUTSIDE;
  try {
    return validator(value, path);
  } finally {
    current = before;
  }
};

/**
 * Runs `fn` in `run`, and puts back the run that held when `fn` returns or throws.
 *
 * @param run - The run while `fn` runs; `undefined` for none
 * @param fn - What runs in it
 * @returns What `fn` returns
 */
const inRun = <T>(run: Run | undefined, fn: () => T): T => {
  const before = current;
  current = run ?? OUTSIDE;
  try {
    return fn();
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
export const withAbortEarly = <T>(enabled: boolean, fn: () => T): T => inRun({ abortEarly: enabled }, fn);

/**
 * A new run with the setting as it is now: what an entry starts when its options don't set it, and what a union called
 * outside any run starts.
 *
 * @returns A run no union has answered in yet
 */
export const newRun = (): Run => ({ abortEarly: current.abortEarly });

/**
 * Runs `fn` in a {@link newRun}.
 *
 * @param fn - What runs in it
 * @returns What `fn` returns
 */
export const inNewRun = <T>(fn: () => T): T => inRun(newRun(), fn);

/**
 * Runs `then` once `answer` settles, in the run that holds now: for a combinator that goes on after a step or a
 * predicate that answers later. A native promise of what `then` answers.
 *
 * @param answer - What answers later
 * @param then - What runs with its settled value
 * @returns A native promise of what `then` answers
 */
export const afterAnswer = <S, R>(answer: PromiseLike<S>, then: (settled: S) => R | PromiseLike<R>): Promise<R> => {
  const run = currentRun();
  return Promise.resolve(answer).then((settled) => inRun(run, () => then(settled)));
};
