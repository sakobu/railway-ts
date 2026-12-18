// The run: what validators share while `validate()`, `validateAndFormatResult()`, `is()` or a Standard Schema's
// `validate` runs, or while a union called outside any of them runs. It holds the abort-early setting, which lets
// validators stop after a failure, and the table the unions keep their answers in, so that a union reached again in the
// same run for the same value at the same path gives the answer it gave. A union keeps its answer only while a union
// above it is trying a member that a later member it tries could follow into the same parts of the value: two members
// that overlap. It holds while validators run synchronously, and the combinators that go on after an `await` enter it
// again for what they call next, with `callInRun` or `afterAnswer`. What the setting promises is
// `ValidateOptions.abortEarly`'s.
//
// Not part of the package's API. The schema entry's `_getAbortEarly` and `_withAbortEarly` read the setting and start a
// run with it.

/**
 * What a run's unions keep their answers by: one object for each run, which each union's table of answers is kept
 * under, and how many answers they keep, so that a union looks none up while there is none.
 */
export type Answers = { count: number };

/**
 * One run, as validators see it: its abort-early setting, what its unions keep their answers by ({@link Answers}, the
 * same object below a union as above it), whether a union below keeps its answer now ({@link keepingIn}), and what a
 * union above made of a union it is about to run ({@link handing}).
 */
export type Run = {
  readonly abortEarly: boolean;
  readonly answers: Answers;
  readonly keeping: boolean;
  readonly handed: object | undefined;
};

/** No run: what holds while no entry and no union runs. Nothing is ever kept in it, so its count stays 0. */
const OUTSIDE: Run = { abortEarly: false, answers: { count: 0 }, keeping: false, handed: undefined };

let current: Run = OUTSIDE;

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
    { abortEarly: enabled, answers: { count: 0 }, keeping: false, handed: undefined },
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
 * The run a union's member runs in while a later member the union tries could follow it into the same parts of the
 * value: the unions below it keep their answers, in `run`'s table, or, outside any run, in a new one, which goes with
 * the union's answer. Told by the table, which a run a union hands over in shares ({@link handing}).
 *
 * @param run - The run the union runs in, whose unions keep nothing now
 * @returns The run its member runs in
 */
export const keepingIn = (run: Run): Run => ({
  abortEarly: run.abortEarly,
  answers: run.answers === OUTSIDE.answers ? { count: 0 } : run.answers,
  keeping: true,
  handed: undefined,
});

/**
 * The run a union's later members run in, once no member after them could follow them into the same parts: `run`
 * itself, or, outside any run, one that looks up what the members before them kept in `keeping`.
 *
 * @param run - The run the union runs in
 * @param keeping - The run its earlier members ran in ({@link keepingIn})
 * @returns The run its later members run in
 */
export const afterKeeping = (run: Run, keeping: Run): Run =>
  run.answers === OUTSIDE.answers
    ? { abortEarly: run.abortEarly, answers: keeping.answers, keeping: false, handed: undefined }
    : run;

/**
 * The run a union's member runs in when the union read, as it checked which members the value fits, what a union that
 * member runs makes of the value: `run`, handing that over, for that union to take rather than read it again.
 *
 * @param run - The run the member runs in
 * @param handed - What the union below made of the value
 * @returns The run the member runs in, handing it over
 */
export const handing = (run: Run, handed: object): Run => ({
  abortEarly: run.abortEarly,
  answers: run.answers,
  keeping: run.keeping,
  handed,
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
