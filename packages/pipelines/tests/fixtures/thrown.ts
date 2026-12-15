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
 * The source of a stand-in for the `DOMException` class, for a realm that has none: no `vm` context has one of its own.
 * It is one as the real one is: it extends that realm's `Error`, holds its message and its name in getters on its
 * prototype, and sets the type tag `DOMException` there, so `String()` gives `'AbortError: …'`.
 */
const DOM_EXCEPTION_CLASS = `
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
`;

/**
 * A stand-in for a `DOMException` of another realm, such as an iframe's aborted `fetch`, or Node's under a test runner
 * that loads modules in a `node:vm` context, as Jest does ({@link DOM_EXCEPTION_CLASS}).
 */
export const foreignDOMExceptionOf = (message: string, name: string): unknown =>
  runInNewContext(`${DOM_EXCEPTION_CLASS} new DOMException(message, name);`, { message, name });

/**
 * A stand-in for a subclass of `DOMException` of another realm that sets a type tag of its own, its name, as Node's
 * `QuotaExceededError` does, which `crypto.getRandomValues()` throws for more than 65,536 bytes. With a `depth` past 1,
 * it is that many classes below `DOMException`, each setting a tag of its own: `name`, then `name` and its layer.
 */
export const foreignDOMExceptionSubclassOf = (message: string, name: string, depth = 1): unknown =>
  runInNewContext(
    `${DOM_EXCEPTION_CLASS}
      let Subclass = class extends DOMException {
        constructor(message) {
          super(message, name);
        }
      };
      Object.defineProperty(Subclass.prototype, Symbol.toStringTag, { value: name });
      for (let layer = 2; layer <= depth; layer += 1) {
        Subclass = class extends Subclass {};
        Object.defineProperty(Subclass.prototype, Symbol.toStringTag, { value: name + ', layer ' + layer });
      }
      new Subclass(message);`,
    { message, name, depth },
  );

/**
 * A stand-in for a subclass of `DOMException` of another realm whose tag, its name, is a getter that reads the
 * instance's own state, so reading the tag of its prototype throws ({@link DOM_EXCEPTION_CLASS}).
 */
export const foreignDOMExceptionWithTagGetterOf = (message: string, name: string): unknown =>
  runInNewContext(
    `${DOM_EXCEPTION_CLASS}
      class Subclass extends DOMException {
        #tag = name;
        constructor(message) {
          super(message, name);
        }
        get [Symbol.toStringTag]() {
          return this.#tag;
        }
      }
      new Subclass(message);`,
    { message, name },
  );

/**
 * An `Error` of another realm whose class sets a type tag of its own, `tag`, and holds its message as `new Error()`
 * does, as a field: no `DOMException` is on its chain.
 */
export const foreignTaggedErrorOf = (message: string, tag: string): unknown =>
  runInNewContext(
    `class Tagged extends Error {}
      Object.defineProperty(Tagged.prototype, Symbol.toStringTag, { value: tag });
      new Tagged(message);`,
    { message, tag },
  );
