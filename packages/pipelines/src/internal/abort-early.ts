// The abort-early setting: lets validators stop after a failure while `validate()`, `validateAndFormatResult()` or
// `is()` runs. It holds while they run synchronously, and the combinators that go on after an `await` set it again for
// what they call next, with `callWithAbortEarly` or `afterAnswer`. What it promises is `ValidateOptions.abortEarly`'s.
//
// Not part of the package's API. The schema entry's `_getAbortEarly` and `_withAbortEarly` read and set it.

let abortEarly = false;

/** Whether validators may stop at the first failure now. */
export const getAbortEarly = (): boolean => abortEarly;

/**
 * Runs `fn` with the setting at `enabled`, and puts it back as it was when `fn` returns or throws.
 *
 * @param enabled - The setting while `fn` runs
 * @param fn - What runs with it
 * @returns What `fn` returns
 */
export const withAbortEarly = <T>(enabled: boolean, fn: () => T): T => {
  const before = abortEarly;
  abortEarly = enabled;
  try {
    return fn();
  } finally {
    abortEarly = before;
  }
};

/**
 * Calls `validator(value, path)` with the setting at `enabled`, as {@link withAbortEarly} would, with no closure: for a
 * combinator that goes on after an `await` and calls one validator at a time.
 *
 * @param enabled - The setting while the validator runs, as it was when the combinator ran
 * @param validator - The validator to call
 * @param value - Its value
 * @param path - Its path
 * @returns What the validator answers
 */
export const callWithAbortEarly = <V, P, A>(
  enabled: boolean,
  validator: (value: V, path: P) => A,
  value: V,
  path: P,
): A => {
  const before = abortEarly;
  abortEarly = enabled;
  try {
    return validator(value, path);
  } finally {
    abortEarly = before;
  }
};

/**
 * Runs `then` once `answer` settles, with the setting as it is now: for a combinator that goes on after a step or a
 * predicate that answers later. A native promise of what `then` answers.
 *
 * @param answer - What answers later
 * @param then - What runs with its settled value
 * @returns A native promise of what `then` answers
 */
export const afterAnswer = <S, R>(answer: PromiseLike<S>, then: (settled: S) => R | PromiseLike<R>): Promise<R> => {
  const enabled = abortEarly;
  return Promise.resolve(answer).then((settled) => withAbortEarly(enabled, () => then(settled)));
};
