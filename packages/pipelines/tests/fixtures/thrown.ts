// What code can throw or reject with that is hard to name, and Errors of another realm: what the rule for what a thrown
// value says is tested against.

import { runInNewContext } from 'node:vm';

/** An `Error` whose `message` getter throws as it is read. */
export const errorWithThrowingMessage = (): Error =>
  Object.defineProperty(new Error('hidden'), 'message', {
    get() {
      throw new Error('inner');
    },
  });

/** Each value `String()` can't make a string, and an `Error` whose message can't be read, with a label. */
export const cantBeNamed: ReadonlyArray<readonly [string, () => unknown]> = [
  ['an object with no prototype', () => Object.create(null)],
  [
    'an object whose toString throws',
    () => ({
      toString() {
        throw new Error('inner');
      },
    }),
  ],
  ['an Error whose message throws as it is read', errorWithThrowingMessage],
  [
    'a revoked Proxy',
    () => {
      const { proxy, revoke } = Proxy.revocable({}, {});
      revoke();
      return proxy;
    },
  ],
];

/** An `Error` whose `message` is set to `message`, whatever it is. */
export const errorWithMessage = (message: unknown): Error => Object.assign(new Error('replaced'), { message });

/** An `Error` made by another realm's `Error`, so it is no `instanceof Error` here. */
export const foreignErrorOf = (message: string): unknown => runInNewContext('new Error(message)', { message });
