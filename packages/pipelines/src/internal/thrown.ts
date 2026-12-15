/** The type tag a `DOMException` sets on its prototype. */
const DOM_EXCEPTION_TAG = '[object DOMException]';

/**
 * The type tags of an `Error` of another realm: `[object Error]`, which every `Error` has unless its class sets a tag
 * of its own, and {@link DOM_EXCEPTION_TAG}, which a `DOMException` has, as an aborted `fetch` gives one.
 */
const ERROR_TAGS: ReadonlySet<string> = new Set(['[object Error]', DOM_EXCEPTION_TAG]);

/**
 * The type tag of an object, as `Object.prototype.toString` gives it, or `''` where reading it throws, as a tag getter
 * that reads an instance's own state does on its prototype: as `@railway-ts/use-form` reads one, so the two tell the
 * same values apart.
 */
const tagOf = (value: object): string => {
  try {
    return Object.prototype.toString.call(value);
  } catch {
    return '';
  }
};

/**
 * Whether a prototype on an object's chain has the type tag {@link DOM_EXCEPTION_TAG} ({@link tagOf}), as a subclass
 * of `DOMException` that sets a tag of its own has, such as Node's `QuotaExceededError`.
 */
const inheritsDOMException = (value: object): boolean => {
  for (let at = Reflect.getPrototypeOf(value); at !== null; at = Reflect.getPrototypeOf(at)) {
    if (tagOf(at) === DOM_EXCEPTION_TAG) return true;
  }
  return false;
};

/**
 * Whether a value is an `Error` of any realm: one of this realm by its prototype, and one of another realm, such as an
 * iframe's or `node:vm`'s, by its type tag ({@link ERROR_TAGS}) or by a `DOMException` on its chain
 * ({@link inheritsDOMException}), as `@railway-ts/use-form` tells one. Any other class of another realm that sets a tag
 * of its own is none. It never throws: a value whose type can't be read, such as a revoked `Proxy`, is none.
 *
 * Not part of the package's API.
 *
 * @param value - The value
 * @returns Whether it is an `Error`
 */
export const isErrorOfAnyRealm = (value: unknown): value is Error => {
  try {
    if (value instanceof Error) return true;
    // A function can be tagged Error too, as in 0.14.0; a primitive has no chain to look up
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null) return false;
    return ERROR_TAGS.has(tagOf(value)) || inheritsDOMException(value);
  } catch {
    return false;
  }
};

/**
 * A value as `String` gives it, or `fallback` when that throws, as it does for an object with no prototype, one whose
 * `toString` throws, or a revoked `Proxy`.
 *
 * Not part of the package's API.
 *
 * @param value - The value
 * @param fallback - What to give when `String` throws
 * @returns The string
 */
export const textOf = (value: unknown, fallback: string): string => {
  try {
    return String(value);
  } catch {
    return fallback;
  }
};

/**
 * What a thrown or rejected value says: an `Error`'s `message`, for an `Error` of any realm
 * ({@link isErrorOfAnyRealm}), when that is a string; or else the value as `String` gives it; or `fallback`, when
 * reading or making either throws.
 *
 * Not part of the package's API.
 *
 * @param value - What was thrown or rejected with
 * @param fallback - What to give when nothing else can be read
 * @returns The message
 */
export const thrownMessage = (value: unknown, fallback: string): string => {
  try {
    if (isErrorOfAnyRealm(value)) {
      // Read once, and as what it may be at run time: code can set an Error's message to anything
      const message: unknown = value.message;
      if (typeof message === 'string') return message;
    }
    return textOf(value, fallback);
  } catch {
    return fallback;
  }
};
