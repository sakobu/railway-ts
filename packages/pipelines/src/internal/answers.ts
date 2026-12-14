/**
 * Whether an answer settles later: a value whose `then` is a function, as a `Promise` of any realm has, such as an
 * iframe's or `node:vm`'s, and as any other thenable has, such as a library's lazy query. This is `@railway-ts/use-form`'s
 * rule too. A `Result` or an `Option` has no `then`, so it is never one. `Promise.resolve` turns one into a native
 * promise of this realm.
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
