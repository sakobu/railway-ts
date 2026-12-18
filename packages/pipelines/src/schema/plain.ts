import type { ValuePrimitive } from './parts';

/**
 * The type tag of an object, as `Object.prototype.toString` gives it, such as `[object Date]`. Reading it reads the
 * object's `Symbol.toStringTag`, which runs a getter or a Proxy's `get` trap: where that throws, the tag is
 * `[object Object]`, the tag of an object read by its own keys.
 *
 * Not part of the package's API.
 *
 * @param value - The object
 * @returns Its type tag
 */
export const tagOf = (value: object): string => {
  try {
    return Object.prototype.toString.call(value);
  } catch {
    return '[object Object]';
  }
};

/**
 * Whether a value is a record, an object read by its own keys: a non-null object that is no list, whose type tag is
 * `Object`, as `Object.prototype.toString` gives it. An object literal, what `JSON.parse` gives for `{…}`, an
 * `Object.create(null)`, an instance of a class that sets no type tag of its own, Node's `process.env` and an object
 * literal from another realm, such as an iframe or `node:vm`, are records. So is an object whose tag can't be read,
 * such as a strict config object behind a Proxy that throws for a key it doesn't hold: it is read by its own keys.
 *
 * A list is not, whatever its prototype or its tag was set to. Nor is a value with a type tag of its own: a `Date`, a
 * `Map`, a `Set`, a `RegExp`, a typed array, a `FormData`, a `URLSearchParams`, an `Error`, a promise, `Math`, `JSON`
 * or `arguments`. Nor is a `Blob`, a `File` among them, even where a DOM library such as happy-dom builds one without a
 * tag of its own. happy-dom builds a `FormData` without a tag too, and there it is a record with no fields of its own:
 * a test run under happy-dom that gives one to `object()` sees its fields missing, where Node and the browsers give
 * `Expected an object`.
 *
 * `object()`, `discriminatedUnion()` and `decodeResult()` take a record only.
 *
 * Every plain object ({@link isPlainObject}) is a record.
 *
 * The guard is meant for a value typed `unknown`. Given a value whose type is already an object type alias, such as an
 * `InferSchemaType`, TypeScript takes the `false` branch for unreachable (`never`), though a list or a `Date` with those
 * fields gets there when the code runs.
 *
 * @example
 * isObjectRecord({ name: 'Ada' });         // true
 * isObjectRecord(new (class User {})());   // true
 * isObjectRecord([]);                      // false
 * isObjectRecord(new Date());              // false
 * isObjectRecord(new Map());               // false
 * isObjectRecord(null);                    // false
 *
 * @param value - Any value
 * @returns Whether the value is a record, which narrows it to a record read by key
 */
export const isObjectRecord = (value: unknown): value is Record<string, unknown> =>
  // A list is never a record, whatever its tag was set to
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  tagOf(value) === '[object Object]' &&
  // happy-dom builds a Blob, and so a File, with no tag: it holds its contents out of its own fields all the same
  !(typeof Blob !== 'undefined' && value instanceof Blob);

/**
 * Whether a value is a plain object: a record ({@link isObjectRecord}) whose prototype is `null` or a root object,
 * meaning one whose own prototype is `null`. An object literal, an `Object.create(null)` and what `JSON.parse` gives
 * for `{…}` are plain. So is a plain object from another realm: an iframe, `node:vm`, or a test runner reading JSON
 * from Node's own `fetch`.
 *
 * An instance of a class is a record, and is not plain. Neither is an object made with `Object.create(proto)`, unless
 * `proto` is itself a root object, which is what another realm's `Object.prototype` is.
 *
 * The guard is meant for a value typed `unknown`. Given a value whose type is already an object type alias, such as an
 * `InferSchemaType`, TypeScript takes the `false` branch for unreachable (`never`), though an instance of a class with
 * those fields gets there when the code runs.
 *
 * @example
 * isPlainObject({ name: 'Ada' });       // true
 * isPlainObject(Object.create(null));   // true
 * isPlainObject(JSON.parse('{}'));      // true
 * isPlainObject([]);                    // false
 * isPlainObject(new Date());            // false
 * isPlainObject(new (class User {})()); // false
 * isPlainObject(null);                  // false
 *
 * @param value - Any value
 * @returns Whether the value is a plain object, which narrows it to a record read by key
 */
export const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (!isObjectRecord(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  // This realm's Object.prototype first: the usual case, in one read
  return proto === Object.prototype || proto === null || Object.getPrototypeOf(proto) === null;
};

/**
 * The name a record gives itself, as `String` reads it when a default message names it. There is none for any other
 * object, for an empty name or a type tag such as `[object Object]`, or where telling a record or reading its name
 * throws: a revoked Proxy fails the record check, and an object without a prototype or with a `toString` that throws
 * fails `String`.
 *
 * @param value - The object a schema was given
 * @returns Its own name, or `undefined`
 */
const recordName = (value: object): string | undefined => {
  try {
    if (!isObjectRecord(value)) return undefined;
    const name = String(value);
    return name === '' || name.startsWith('[object ') ? undefined : name;
  } catch {
    return undefined;
  }
};

/**
 * How a default message names a value that a schema was given. It never throws.
 *
 * - A primitive, as `String` names it, between two `quote`s.
 * - A function, as `the expected function`, with no quotes. Its code never runs.
 * - A record ({@link isObjectRecord}) by its own name ({@link recordName}), between two `quote`s.
 * - Any other object, such as a list, a `Date`, a `URL`, an `Error` or a boxed primitive, and a record with no name,
 *   as `the expected object`, with no quotes.
 *
 * Not part of the package's API.
 *
 * @param value - The value the schema was given
 * @param quote - What a name the value gives is put between
 * @returns The value's name in a message
 */
export const nameInMessage = (value: unknown, quote = ''): string => {
  if (typeof value === 'function') return 'the expected function';
  const name = typeof value === 'object' && value !== null ? recordName(value) : String(value);
  return name === undefined ? 'the expected object' : `${quote}${name}${quote}`;
};

/**
 * How a default message names the values of a list: each value once, as `includes` matches them, so `NaN` once and
 * `0` and `-0` as one value, named as the first of them; each as {@link nameInMessage} names it, joined by `, `. Two
 * objects are two values, though both may be named `the expected object`. It reads the list by its indexes, up to the
 * length it has when naming starts, as `join` does: a value whose own code adds to the list while it is named doesn't
 * make naming go on. A hole is named `undefined`, the value `includes` matches there.
 *
 * Not part of the package's API.
 *
 * @param values - The list the schema was given
 * @returns The names in a message
 */
const namesInMessage = (values: readonly unknown[]): string => {
  const names: string[] = [];
  const named = new Set<unknown>();
  const { length } = values;
  for (let i = 0; i < length; i += 1) {
    // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
    const value = values[i];
    // A Set matches values as includes does
    if (named.has(value)) continue;
    named.add(value);
    names.push(nameInMessage(value));
  }
  return names.join(', ');
};

/**
 * The default message of a check that a value is one of a list's values, made when a value fails, from the list as it
 * is then: `Value must be one of: ` and its values, each once ({@link namesInMessage}), or `No value is allowed` for an
 * empty list. It never throws.
 *
 * Not part of the package's API.
 *
 * @param values - The list the check read
 * @returns The message
 */
export const oneOfMessage = (values: readonly unknown[]): string =>
  values.length === 0 ? 'No value is allowed' : `Value must be one of: ${namesInMessage(values)}`;

/**
 * Whether two values are the same as `includes` and a `Set` match them: `NaN` is `NaN`, and `0` is `-0`.
 *
 * Not part of the package's API.
 *
 * @param a - A value
 * @param b - Another
 * @returns Whether they are the same
 */
export const sameValueZero = (a: unknown, b: unknown): boolean => a === b || (Number.isNaN(a) && Number.isNaN(b));

/**
 * Whether a value is a primitive, `null` included, whose name in a message can't change.
 *
 * Not part of the package's API.
 *
 * @param value - The value
 * @returns Whether it is a primitive
 */
export const isPrimitive = (value: unknown): value is ValuePrimitive => !isObjectLike(value);

/**
 * Whether a value is an object or a function, `null` left out: a value with an identity, and keys of its own.
 *
 * Not part of the package's API.
 *
 * @param value - The value
 * @returns Whether it is an object or a function
 */
export const isObjectLike = (value: unknown): value is object =>
  (typeof value === 'object' && value !== null) || typeof value === 'function';

/**
 * Whether a list holds `named`, value by value, as {@link sameValueZero} matches them, and no more. It reads the list
 * by its indexes and makes nothing.
 *
 * Not part of the package's API.
 *
 * @param values - The list as it is now
 * @param named - The values a message was made from
 * @returns Whether the list holds the same values
 */
export const holdsSame = (values: readonly unknown[], named: readonly unknown[]): boolean => {
  const { length } = values;
  if (length !== named.length) return false;
  for (let i = 0; i < length; i += 1) {
    // eslint-disable-next-line security/detect-object-injection -- an index below both lengths
    const value = values[i];
    // eslint-disable-next-line security/detect-object-injection -- an index below both lengths
    const kept = named[i];
    // sameValueZero, written out: this runs over the whole list at each failure
    if (value !== kept && !(Number.isNaN(value) && Number.isNaN(kept))) return false;
  }
  return true;
};

/**
 * A copy of a list's values, read by its indexes, when every one is a primitive, or `undefined` when one is an object
 * or a function, whose name its own code gives and may give differently next time.
 *
 * Not part of the package's API.
 *
 * @param values - The list
 * @returns The copy, or `undefined`
 */
const primitivesOf = (values: readonly unknown[]): unknown[] | undefined => {
  const copy: unknown[] = [];
  const { length } = values;
  for (let i = 0; i < length; i += 1) {
    // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
    const value = values[i];
    if (!isPrimitive(value)) return undefined;
    copy.push(value);
  }
  return copy;
};

/**
 * One validator's default message for a list, made by `make` from the list as it is when a value fails, and given
 * again while a later failure finds the list holding the same values ({@link holdsSame}). It is kept only for a list
 * of primitives ({@link primitivesOf}): a list that holds an object is named at each failure. So a failing value costs
 * a pass through the list, not a new message, and failing values share one message, whatever the list's length.
 *
 * Not part of the package's API.
 *
 * @param make - Makes the message from the list
 * @returns The validator's message for a list
 */
export const rememberedMessage = (
  make: (values: readonly unknown[]) => string,
): ((values: readonly unknown[]) => string) => {
  let named: readonly unknown[] | undefined;
  let message = '';
  return (values) => {
    if (named !== undefined && holdsSame(values, named)) return message;
    // The values kept are the ones the message names: read first, so a value whose own code changes the list as it is
    // named leaves no other values kept
    named = primitivesOf(values);
    message = make(named ?? values);
    return message;
  };
};

/**
 * Writes `key` of an object as a key of its own. Assigning a key named `__proto__` sets the object's prototype and
 * writes no key, so that one is defined. Every other key is assigned, which is the fast way.
 *
 * Not part of the package's API, as {@link isObjectRecord} and {@link isPlainObject} are.
 *
 * @param target - The object to write to
 * @param key - The key, whatever it is named
 * @param value - What the key holds afterwards
 */
export const setKey = <T>(target: Record<string, T>, key: string, value: T): void => {
  if (key === '__proto__') {
    Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });
  } else {
    // eslint-disable-next-line security/detect-object-injection -- every key but __proto__ is written as an own key
    target[key] = value;
  }
};

/**
 * Whether a key is a field of a record: one of its own enumerable keys, which are the keys `Object.keys` gives. A key
 * the record inherits, or holds and doesn't enumerate, is none. `object()` and `discriminatedUnion()` count the keys of
 * their record by it when they run, and say the same keys (`partsOf`).
 *
 * Not part of the package's API, as {@link isObjectRecord} and {@link isPlainObject} are.
 *
 * @param record - The record
 * @param key - The key
 */
export const isOwnField = (record: object, key: string): boolean =>
  Object.prototype.propertyIsEnumerable.call(record, key);

/**
 * The keys of a value that are no field of a record ({@link isOwnField}), in the order `Object.keys` gives them. The
 * record is looked at only when the value has a key. Where the record holds no key of its own, but for a symbol, beyond
 * the keys `Object.keys` gave for it, `Object.hasOwn` answers what `isOwnField` does, faster, so it is asked instead.
 *
 * Not part of the package's API.
 *
 * @param value - The value whose keys are looked at
 * @param record - The record whose fields they are checked against
 * @param fields - The keys `Object.keys` gave for the record
 */
export const keysNotFieldsOf = (value: object, record: object, fields: readonly string[]): string[] => {
  const keys = Object.keys(value);
  if (keys.length === 0) return keys;
  return Object.getOwnPropertyNames(record).length === fields.length
    ? keys.filter((key) => !Object.hasOwn(record, key))
    : keys.filter((key) => !isOwnField(record, key));
};
