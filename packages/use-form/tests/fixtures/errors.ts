// Errors whose message is read through a getter, as the form's value comparison meets them

import { runInNewContext } from 'node:vm';

/**
 * A DOMException of the engine's own: happy-dom replaces the global, but not the one `structuredClone` throws. Its
 * `name` and `message` are getters on its prototype, as in every engine.
 *
 * @param message - Its message
 * @param name - Its name, such as `'AbortError'`
 * @returns The DOMException
 */
export const engineDomException = (message: string, name: string): Error => {
  let thrown: unknown;
  try {
    structuredClone(() => 0);
  } catch (error) {
    thrown = error;
  }
  const { constructor: Native } = Object.getPrototypeOf(thrown) as {
    constructor: new (message: string, name: string) => Error;
  };
  return new Native(message, name);
};

/**
 * An Error class whose message is a getter on its prototype, as a DOMException's is: an instance made with no message
 * holds none of its own, so it reads the getter's.
 *
 * @param read - The getter, which a test can count calls of
 * @returns The class
 */
export const lazyErrorClass = (read: () => string = () => 'lazy'): new () => Error => {
  class Lazy extends Error {}
  Object.defineProperty(Lazy.prototype, 'message', { get: read });
  return Lazy;
};

/** What {@link foreignDOMExceptions} makes, each in one other realm. */
export type ForeignDOMExceptions = {
  /** A `DOMException`, its message held as a field over the getter on its prototype */
  domException: (message: string) => unknown;
  /** A subclass of it that sets a type tag of its own, `QuotaExceededError`, its message held the same way */
  quota: (message: string) => unknown;
  /** One forty classes below `DOMException`, each setting a tag of its own, its message held the same way */
  deepest: (message: string) => unknown;
  /** An `Error` whose class sets a tag of its own, `PaymentError`, with no `DOMException` on its chain */
  payment: (message: string) => unknown;
};

/**
 * Makers of values of one other realm, as the form's value comparison meets a `DOMException` from an iframe or a
 * `node:vm` context. No `vm` context has a `DOMException` of its own, so the realm's is a class that is one as the real
 * one is: it extends that realm's `Error` and holds its message in a getter on its prototype, which sets the type tag
 * `DOMException`. Each value but `payment` holds its message as a field over that getter, so two compare by it only as
 * `Error`s. They come from one realm, since the comparison tells classes apart.
 *
 * @returns The makers
 */
export const foreignDOMExceptions = (): ForeignDOMExceptions =>
  runInNewContext(`
    class DOMException extends Error {
      get message() {
        return '';
      }
    }
    Object.defineProperty(DOMException.prototype, Symbol.toStringTag, { value: 'DOMException' });
    class QuotaExceededError extends DOMException {}
    Object.defineProperty(QuotaExceededError.prototype, Symbol.toStringTag, { value: 'QuotaExceededError' });
    let Deepest = QuotaExceededError;
    for (let layer = 2; layer <= 40; layer += 1) {
      Deepest = class extends Deepest {};
      Object.defineProperty(Deepest.prototype, Symbol.toStringTag, { value: 'QuotaExceededError, layer ' + layer });
    }
    class PaymentError extends Error {}
    Object.defineProperty(PaymentError.prototype, Symbol.toStringTag, { value: 'PaymentError' });
    const holding = (made, message) =>
      Object.defineProperty(made, 'message', { value: message, writable: true, configurable: true });
    ({
      domException: (message) => holding(new DOMException(), message),
      quota: (message) => holding(new QuotaExceededError(), message),
      deepest: (message) => holding(new Deepest(), message),
      payment: (message) => new PaymentError(message),
    });
  `) as ForeignDOMExceptions;
