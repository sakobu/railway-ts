/**
 * Whether a value is an `Error` of any realm: one of this realm by its prototype, and one of another realm, such as an
 * iframe's or `node:vm`'s, by its type tag, `[object Error]`, as `@railway-ts/use-form` tells one. It never throws: a
 * value whose type can't be read, such as a revoked `Proxy`, is none.
 *
 * Not part of the package's API.
 *
 * @param value - The value
 * @returns Whether it is an `Error`
 */
export const isErrorOfAnyRealm = (value: unknown): value is Error => {
  try {
    return value instanceof Error || Object.prototype.toString.call(value) === '[object Error]';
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
