/**
 * Whether an answer settles later: a value whose `then` is a function, as a `Promise` of any realm has, such as an
 * iframe's or `node:vm`'s, and as any other thenable has, such as a library's lazy query. This is
 * `@railway-ts/use-form`'s rule too. A `Result` or an `Option` has no `then`, so it is never one. `Promise.resolve`
 * turns one into a native promise of this realm.
 *
 * Not part of the package's API.
 *
 * @param answer - What a validator or a callback returned
 * @returns Whether it settles later
 */
export const isPromiseLike = <T>(answer: T | PromiseLike<T>): answer is PromiseLike<T> =>
  (typeof answer === 'object' || typeof answer === 'function') &&
  answer !== null &&
  'then' in answer &&
  typeof answer.then === 'function';

/**
 * Applies `onAnswer` to an answer now, or once it settles: an answer that settles later ({@link isPromiseLike}),
 * whatever thenable it is, becomes a native promise of this realm, and `onFail`, when given, handles its rejection. A
 * sync throw from `onAnswer` reaches the caller. This is `@railway-ts/use-form`'s `mapAnswer`.
 *
 * Not part of the package's API.
 *
 * @param answer - The answer, or a thenable of it
 * @param onAnswer - Maps the settled answer
 * @param onFail - Handles a rejection. Without it, the promise rejects.
 * @returns What `onAnswer` returned, or a native promise of it
 */
export const mapAnswer = <T, U>(
  answer: T | PromiseLike<T>,
  onAnswer: (settled: T) => U,
  onFail?: (error: unknown) => U,
): U | Promise<U> => (isPromiseLike(answer) ? Promise.resolve(answer).then(onAnswer, onFail) : onAnswer(answer));

/** Does nothing with a rejection's reason. */
const ignore = (): void => {};

/**
 * Marks each answer that settles later as handled, so that its rejection isn't reported as unhandled: for answers a
 * helper started and then abandoned, because a later one threw before it could wait for them. The throw is what the
 * caller gets.
 *
 * Not part of the package's API.
 *
 * @param answers - Answers a helper started, some of which may settle later
 */
export const ignoreRejections = (answers: readonly unknown[]): void => {
  for (const answer of answers) {
    if (isPromiseLike(answer)) Promise.resolve(answer).catch(ignore);
  }
};

/**
 * Whether an answer of type `A` comes now, so a helper that reads it gives its own answer now: false when a thenable
 * fits `A`, such as a promise, `unknown` or `object`, or `A` holds one, such as `void | Promise<void>`; true for every
 * other type, `void` included, and for `any`, as every helper reads `any`. Used in the return types of `unique()` and
 * the taps, and exported with them from the result, option and schema entries.
 */
export type AnswersNow<A> = 0 extends 1 & A
  ? true
  : [PromiseLike<unknown>] extends [A]
    ? false
    : [Extract<A, PromiseLike<unknown>>] extends [never]
      ? true
      : false;

/**
 * An answer that is never a thenable, whatever its value: what a helper reads now when the caller gave the type of what
 * the callback is given, so TypeScript infers no type for what it answers. Those overloads, on `unique()` and the taps,
 * read a primitive answer now, `void` now (it can't be told from `unknown` there), and any other may answer later.
 *
 * Not part of the package's API.
 */
export type PrimitiveAnswer = string | number | bigint | boolean | symbol | null | undefined;

/**
 * `Then` when an answer of type `A` may come later, as {@link AnswersNow} reads it, else nothing. The taps give
 * `Result<T, E> | IfLater<A, Promise<Result<T, E>>>`, which is a plain Result for a side effect that answers now and
 * `Result | Promise<Result>` for one that may answer later, and reads as such in generic code, where `A` is still a type
 * parameter. Exported with the taps from the result and option entries.
 */
export type IfLater<A, Then> = AnswersNow<A> extends true ? never : Then;
