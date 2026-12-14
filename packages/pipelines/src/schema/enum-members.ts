import { isOwnField, isPrimitive, sameValueZero } from './plain';

type EnumObject = Readonly<Record<string, string | number>>;

/** A member of an enum, as its name and its value. */
export type EnumMember<V> = readonly [name: string, value: V];

/**
 * The key of a reverse entry whose value is `member`, when `member` names a numeric member of the enum: a key of the
 * enum as `Object.keys` gives them, as every reading of the enum takes its keys.
 * `enum Level { Low }` compiles to `{ Low: 0, 0: 'Low' }`: the reverse entry of `Low` has the value `'Low'` and the
 * key `'0'`, its number as a key. An entry is a reverse entry when its key is the one this gives for its value: told by
 * what it is, not by how its key reads, so a member named `'01'` or `200` stays a member, and the reverse entry of a
 * member such as `Half = 0.5` is one.
 */
const reverseKeyOf = (enumObject: EnumObject, member: unknown): string | undefined => {
  if (typeof member !== 'string') return undefined;
  // The value first: only a number makes a reverse entry, and only under a key of the enum as Object.keys gives them,
  // as every reading of the enum takes its keys, which is asked last, since it costs the most
  // eslint-disable-next-line security/detect-object-injection -- read only to be checked, as an own key, below
  const named = enumObject[member];
  return typeof named === 'number' && isOwnField(enumObject, member) ? String(named) : undefined;
};

/**
 * The members of a TypeScript enum, each as its name and its value, without the reverse entries a numeric enum
 * compiles to: `enum Level { Low }` compiles to `{ Low: 0, 0: 'Low' }`, whose members are `[['Low', 0]]`. A string
 * enum has none. Read key by key over the enum's own keys, in the order `Object.keys` gives, so each value keeps the
 * enum's own type and a key the enum only inherits is no member.
 *
 * Not part of the package's API.
 *
 * @param enumObject - The enum object
 * @returns Its members, in the order of its keys
 */
export const enumMembers = <T extends EnumObject>(enumObject: T): EnumMember<T[keyof T]>[] => {
  const members: EnumMember<T[keyof T]>[] = [];
  for (const key in enumObject) {
    if (!Object.hasOwn(enumObject, key)) continue;
    // eslint-disable-next-line security/detect-object-injection -- an own key of the enum, checked above
    const member = enumObject[key];
    if (reverseKeyOf(enumObject, member) !== key) members.push([key, member]);
  }
  return members;
};

/** An enum's own enumerable entries, read as {@link enumMembers} reads the enum: its keys, and their values. */
export type EnumEntries = { readonly keys: readonly string[]; readonly values: readonly unknown[] };

/**
 * An enum's own enumerable entries, reverse entries included, in the order `for…in` gives them, or `undefined` when a
 * value is no primitive, whose name in a message its own code gives. Two reads that give the same entries give the same
 * members.
 *
 * Not part of the package's API.
 *
 * @param enumObject - The enum object
 * @returns Its entries, or `undefined`
 */
export const entriesOf = (enumObject: EnumObject): EnumEntries | undefined => {
  const keys: string[] = [];
  const values: unknown[] = [];
  for (const key in enumObject) {
    if (!Object.hasOwn(enumObject, key)) continue;
    // eslint-disable-next-line security/detect-object-injection -- an own key of the enum, checked above
    const value: unknown = enumObject[key];
    if (!isPrimitive(value)) return undefined;
    keys.push(key);
    values.push(value);
  }
  return { keys, values };
};

/**
 * Whether an enum holds the entries {@link entriesOf} read from it, key by key and value by value, as `includes` matches
 * values, and no more. It makes nothing.
 *
 * Not part of the package's API.
 *
 * @param enumObject - The enum object as it is now
 * @param entries - The entries read before
 * @returns Whether they are the same
 */
export const holdsEntries = (enumObject: EnumObject, entries: EnumEntries): boolean => {
  let i = 0;
  for (const key in enumObject) {
    if (!Object.hasOwn(enumObject, key)) continue;
    // eslint-disable-next-line security/detect-object-injection -- an own key of the enum, checked above; an index below the length, checked first
    if (i >= entries.keys.length || key !== entries.keys[i] || !sameValueZero(enumObject[key], entries.values[i])) {
      return false;
    }
    i += 1;
  }
  return i === entries.keys.length;
};

/**
 * The member a value is, as `includes` finds it: `-0` is the member `0`, and `NaN` a member whose value is `NaN`.
 * Read as {@link enumMembers} reads the enum, but it stops at its member without listing the others.
 *
 * Not part of the package's API.
 *
 * @param enumObject - The enum object
 * @param value - The value
 * @returns The member, or `undefined`
 */
export const memberOfValue = <T extends EnumObject>(
  enumObject: T,
  value: unknown,
): EnumMember<T[keyof T]> | undefined => {
  const isNaNValue = Number.isNaN(value);
  for (const key in enumObject) {
    if (!Object.hasOwn(enumObject, key)) continue;
    // eslint-disable-next-line security/detect-object-injection -- an own key of the enum, checked above
    const member = enumObject[key];
    // The value before the reverse entry: a member that doesn't match needs no lookup of its own
    if ((member === value || (isNaNValue && Number.isNaN(member))) && reverseKeyOf(enumObject, member) !== key) {
      return [key, member];
    }
  }
  return undefined;
};
