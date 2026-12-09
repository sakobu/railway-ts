/**
 * The `Date` of the realm a date belongs to, found through the date `make` gives: the constructor of the last
 * prototype on its chain that holds a `getTime` of its own, when that constructor's prototype is that prototype. So a
 * subclass of `Date` leads to `Date`, one that overrides `getTime` included, and so does the real date a clock fake
 * written as a plain function gives. A root object, one whose own prototype is `null`, such as `Object.prototype`, is
 * no date's prototype, so a `getTime` set on it leads nowhere. `undefined` when `make` throws, or gives anything else.
 *
 * Not part of the package's API.
 *
 * @param make - Makes a date, as `() => new Date(0)` does
 * @returns The `Date` the date was made by, or `undefined`
 */
export const realmDateOf = (make: () => unknown): DateConstructor | undefined => {
  try {
    const made = make();
    if (typeof made !== 'object' || made === null) return undefined;
    // The last one, so a subclass whose prototype holds a getTime of its own leads past itself
    let found: object | undefined;
    let prototype = Reflect.getPrototypeOf(made);
    while (prototype !== null) {
      const above = Reflect.getPrototypeOf(prototype);
      // A date's prototype inherits from Object.prototype: a root object holds a getTime only when one was set there
      if (above !== null && Object.hasOwn(prototype, 'getTime')) found = prototype;
      prototype = above;
    }
    if (found === undefined) return undefined;
    const constructor: unknown = Reflect.get(found, 'constructor');
    return isConstructorOf(constructor, found) ? constructor : undefined;
  } catch {
    return undefined;
  }
};

/** Whether `value` is a function whose `prototype` is `prototype`: a `Date` when that prototype is a date's. */
const isConstructorOf = (value: unknown, prototype: object): value is DateConstructor =>
  typeof value === 'function' && Reflect.get(value, 'prototype') === prototype;

/**
 * This realm's own `Date`, found as this module loads through a date `Date` makes ({@link realmDateOf}). The schema
 * module checks and makes every date through it, so a clock fake that replaces `Date`, before this module loads or
 * after, as a subclass or as a plain function that gives a date, changes none of them: only now is read through `Date`
 * as it is at each check. `Date` itself when no date is found.
 *
 * Not part of the package's API.
 */
export const RealmDate: DateConstructor = /* @__PURE__ */ realmDateOf(() => new Date(0)) ?? Date;

/** A method that reads a time, called on any value: a date's `valueOf` gives its time, and throws for what is no date. */
type ReadsTime = (this: unknown) => unknown;

/** Whether a value can be called as a method. */
const isMethod = (value: unknown): value is ReadsTime => typeof value === 'function';

/** What reads time where no `valueOf` was found: it throws for anything, as a date's does for what is no date. */
const readsNoTime: ReadsTime = () => {
  throw new TypeError('No Date was found as the schema module loaded');
};

/**
 * The `valueOf` the prototype of a `Date` holds: a date's time, as `getTime` gives it, with the same check. When no
 * date was found as the module loaded, and `Date` has no prototype with a `valueOf`, as a clock fake written as an
 * arrow function has none, it is one that throws for anything, so the module still loads and nothing is a date.
 *
 * Not part of the package's API.
 *
 * @param DateOfRealm - The `Date` whose prototype holds it
 * @returns Its `valueOf`
 */
export const valueOfDates = (DateOfRealm: DateConstructor): ReadsTime => {
  try {
    const valueOf: unknown = Reflect.get(DateOfRealm.prototype, 'valueOf');
    return isMethod(valueOf) ? valueOf : readsNoTime;
  } catch {
    return readsNoTime;
  }
};

/**
 * The `valueOf` of {@link RealmDate}, taken as this module loads. Every time the schema module reads, now's included,
 * is read with it: `valueOf`, and not `getTime`, so a spy or a mock on `Date.prototype.getTime` changes none, whenever
 * it is set. A mock on `Date.prototype.valueOf` set after this module loads changes none either; one set before is the
 * `valueOf` taken.
 */
const realmValueOf = /* @__PURE__ */ valueOfDates(RealmDate);

/**
 * The time `valueOf` gives a value, or `undefined` when it gives none: for what is no object, for what it throws for,
 * and for what it gives anything other than a number for, as `Object.prototype.valueOf` does, which is the `valueOf`
 * found where a clock fake that makes no date replaced `Date` as the module loaded.
 *
 * Not part of the package's API.
 *
 * @param valueOf - What reads the time ({@link valueOfDates})
 * @param value - The value to read
 * @returns The time, or `undefined`
 */
export const timeReadWith = (valueOf: ReadsTime, value: unknown): number | undefined => {
  // A date is an object: anything else is told apart without a throw
  if (typeof value !== 'object' || value === null) return undefined;
  try {
    const time: unknown = valueOf.call(value);
    return typeof time === 'number' ? time : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Whether a value is a `Date`, valid or not, one from another realm included, such as an iframe or `node:vm` makes.
 * It runs none of the value's own code, and a clock fake that replaces `Date` doesn't change it. A value that only
 * inherits from `Date.prototype`, such as `Object.create(Date.prototype)`, is none. `date()` and `parseDate()` tell a
 * `Date` with it, and so does `@railway-ts/use-form`.
 *
 * @example
 * isDate(new Date());             // true
 * isDate(new Date('nope'));       // true: an invalid date is a Date
 * isDate('2023-06-15');           // false
 *
 * @param value - The value to check
 * @returns Whether the value is a `Date`
 */
export const isDate = (value: unknown): value is Date => timeReadWith(realmValueOf, value) !== undefined;

/**
 * The time of a `Date`, one from another realm included, as its `getTime()` gives it, or `NaN` for an invalid date and
 * for anything that is no `Date` ({@link isDate}). It runs none of the value's own code, so a subclass whose `getTime`
 * says another time is read by the time it holds. The date validators read every time with it.
 *
 * @example
 * timeOf(new Date('2023-06-15T00:00:00Z')); // 1686787200000
 * timeOf(new Date('nope'));                 // NaN
 * timeOf(1686787200000);                    // NaN: a number is no Date
 *
 * @param value - The value to read
 * @returns The date's time in milliseconds since the epoch, or `NaN`
 */
export const timeOf = (value: unknown): number => timeReadWith(realmValueOf, value) ?? Number.NaN;
