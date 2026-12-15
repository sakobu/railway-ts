// Answers that settle later and are no Promise of this realm: what a validator or a side effect gives when its promise
// comes from another realm, such as an iframe's or node:vm's, or from a library whose promise is a thenable of its own.

import { runInNewContext } from 'node:vm';

/** A thenable that settles as `settled` settles, and is no Promise of any realm, as a library's lazy query is. */
export const thenableOf = <T>(settled: Promise<T>): PromiseLike<T> => ({
  // eslint-disable-next-line unicorn/no-thenable -- a thenable is what these tests are about
  then: settled.then.bind(settled),
});

/** A promise of `value` made by another realm's `Promise`, so it is no `instanceof Promise` here. */
export const foreignPromiseOf = <T>(value: T): PromiseLike<T> => runInNewContext('Promise.resolve(value)', { value });

/** An object whose `then` throws as it is read. */
export const throwingThen = (): object => ({
  // eslint-disable-next-line unicorn/no-thenable -- a thenable is what these tests are about
  get then(): never {
    throw new Error('then');
  },
});

/** A side effect that ends a millisecond later, as a thenable that is no Promise of any realm, and logs `'effect'`. */
export const laterEffect = (order: string[]): PromiseLike<void> =>
  thenableOf(
    new Promise<void>((resolve) => {
      setTimeout(() => {
        order.push('effect');
        resolve();
      }, 1);
    }),
  );

/** A native promise of `value`, settled `ms` milliseconds later. */
export const later = <T>(value: T, ms = 1): Promise<T> =>
  new Promise((resolve) => {
    setTimeout(() => resolve(value), ms);
  });

/** Whether an answer is a native promise of this realm, as a helper gives for one that answers later. */
export const isAPromise = (answer: unknown): boolean => answer instanceof Promise;
