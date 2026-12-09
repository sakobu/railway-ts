/**
 * The `Date` of the realm a date belongs to, found through the date `make` gives: the constructor of the first
 * prototype on its chain that holds a `getTime` of its own, when that constructor's prototype is that prototype. So a
 * subclass of `Date` leads to `Date`, and so does the real date a clock fake written as a plain function gives.
 * `undefined` when `make` throws, or gives anything else.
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
    let prototype = Reflect.getPrototypeOf(made);
    while (prototype !== null && !Object.hasOwn(prototype, 'getTime')) prototype = Reflect.getPrototypeOf(prototype);
    if (prototype === null) return undefined;
    const constructor: unknown = Reflect.get(prototype, 'constructor');
    return isConstructorOf(constructor, prototype) ? constructor : undefined;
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

/**
 * Whether `value` is a `Date`, valid or not, one from another realm included. It runs none of the value's own code.
 *
 * Not part of the package's API.
 */
export const isDate = (value: unknown): value is Date => {
  try {
    RealmDate.prototype.getTime.call(value);
    return true;
  } catch {
    return false;
  }
};

/**
 * The time of a `Date`, one from another realm included, or `NaN` for an invalid date and for anything that is no
 * `Date`. It runs none of the value's own code.
 *
 * Not part of the package's API.
 */
export const timeOf = (value: unknown): number => {
  try {
    return RealmDate.prototype.getTime.call(value);
  } catch {
    return Number.NaN;
  }
};
