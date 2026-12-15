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

/**
 * A stand-in for a `DOMException` of another realm, such as an iframe's aborted `fetch`, or Node's under a test runner
 * that loads modules in a `node:vm` context, as Jest does: no `vm` context has a `DOMException` of its own, so it is
 * made by a class of another realm that is one as the real one is. It extends that realm's `Error`, holds its message
 * and its name in getters on its prototype, and sets the type tag `DOMException` there, so `String()` gives
 * `'AbortError: …'`.
 */
export const foreignDOMExceptionOf = (message: string, name: string): unknown =>
  runInNewContext(
    `
      class DOMException extends Error {
        #message;
        #name;
        constructor(message, name) {
          super();
          this.#message = message;
          this.#name = name;
        }
        get message() {
          return this.#message;
        }
        get name() {
          return this.#name;
        }
      }
      Object.defineProperty(DOMException.prototype, Symbol.toStringTag, { value: 'DOMException' });
      new DOMException(message, name);
    `,
    { message, name },
  );
