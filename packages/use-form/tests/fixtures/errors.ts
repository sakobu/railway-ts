// Errors whose message is read through a getter, as the form's value comparison meets them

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
