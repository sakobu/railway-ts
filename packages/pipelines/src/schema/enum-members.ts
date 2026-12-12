type EnumObject = Readonly<Record<string, string | number>>;

/** A member of an enum, as its name and its value. */
export type EnumMember<V> = readonly [name: string, value: V];

/**
 * The key of a reverse entry whose value is `member`, when `member` names a numeric member of the enum.
 * `enum Level { Low }` compiles to `{ Low: 0, 0: 'Low' }`: the reverse entry of `Low` has the value `'Low'` and the
 * key `'0'`, its number as a key. An entry is a reverse entry when its key is the one this gives for its value: told by
 * what it is, not by how its key reads, so a member named `'01'` or `200` stays a member, and the reverse entry of a
 * member such as `Half = 0.5` is one.
 */
const reverseKeyOf = (enumObject: EnumObject, member: unknown): string | undefined => {
  if (typeof member !== 'string' || !Object.hasOwn(enumObject, member)) return undefined;
  // eslint-disable-next-line security/detect-object-injection -- an own key of the enum, checked above
  const named = enumObject[member];
  return typeof named === 'number' ? String(named) : undefined;
};

/**
 * The first member of a TypeScript enum, in the order of its keys, for which `matches` holds, leaving out the reverse
 * entries a numeric enum compiles to: `enum Level { Low }` compiles to `{ Low: 0, 0: 'Low' }`, whose one member is
 * `['Low', 0]`. A string enum has none. Read key by key over the enum's own keys, in the order `Object.keys` gives, so
 * each value keeps the enum's own type, a key the enum only inherits is no member, and the search stops at its match
 * without listing the members after it.
 *
 * Not part of the package's API.
 *
 * @param enumObject - The enum object
 * @param matches - Whether a member, by its name and its value, is the one sought
 * @returns The member, or `undefined`
 */
export const findMember = <T extends EnumObject>(
  enumObject: T,
  matches: (name: string, value: T[keyof T]) => boolean,
): EnumMember<T[keyof T]> | undefined => {
  for (const key in enumObject) {
    if (!Object.hasOwn(enumObject, key)) continue;
    // eslint-disable-next-line security/detect-object-injection -- an own key of the enum, checked above
    const member = enumObject[key];
    if (reverseKeyOf(enumObject, member) !== key && matches(key, member)) return [key, member];
  }
  return undefined;
};

/**
 * The members of a TypeScript enum, each as its name and its value, as {@link findMember} reads them.
 *
 * Not part of the package's API.
 *
 * @param enumObject - The enum object
 * @returns Its members, in the order of its keys
 */
export const enumMembers = <T extends EnumObject>(enumObject: T): EnumMember<T[keyof T]>[] => {
  const members: EnumMember<T[keyof T]>[] = [];
  findMember(enumObject, (name, value) => {
    members.push([name, value]);
    return false;
  });
  return members;
};

/**
 * The member a value is, as `includes` finds it: `-0` is the member `0`, and `NaN` a member whose value is `NaN`.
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
