type EnumObject = Readonly<Record<string, string | number>>;

/**
 * The key of a reverse entry whose value is `member`, when `member` names a numeric member of the enum.
 * `enum Level { Low }` compiles to `{ Low: 0, 0: 'Low' }`: the reverse entry of `Low` has the value `'Low'` and the
 * key `'0'`, its number as a key. An entry is a reverse entry when its key is the one this gives for its value: told by
 * what it is, not by how its key reads, so a member named `'01'` or `200` stays a member, and the reverse entry of a
 * member such as `Half = 0.5` is one.
 */
const reverseKeyOf = (enumObject: EnumObject, member: string | number): string | undefined => {
  if (typeof member !== 'string' || !Object.hasOwn(enumObject, member)) return undefined;
  // eslint-disable-next-line security/detect-object-injection -- an own key of the enum, checked above
  const named = enumObject[member];
  return typeof named === 'number' ? String(named) : undefined;
};

/**
 * The members of a TypeScript enum, each as its name and its value, without the reverse entries a numeric enum
 * compiles to: `enum Level { Low }` compiles to `{ Low: 0, 0: 'Low' }`, whose members are `[['Low', 0]]`. A string
 * enum has none.
 *
 * Not part of the package's API.
 *
 * @param enumObject - The enum object
 * @returns Its members, in the order of its keys
 */
export const enumMembers = (enumObject: EnumObject): [string, string | number][] =>
  Object.entries(enumObject).filter(([key, member]) => reverseKeyOf(enumObject, member) !== key);

/**
 * The values of a TypeScript enum's members, as `enumMembers` gives them, without making a pair for each: what
 * `enumValue` reads at each run.
 *
 * Not part of the package's API.
 *
 * @param enumObject - The enum object
 * @returns Its members' values, in the order of its keys
 */
export const enumValues = (enumObject: EnumObject): (string | number)[] => {
  const values = Object.values(enumObject);
  // A reverse entry is a numeric member's, so an enum with no number among its values has none
  if (!values.some((value) => typeof value === 'number')) return values;
  // Object.keys gives the keys in the order Object.values gives the values
  const keys = Object.keys(enumObject);
  return values.filter(
    // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
    (member, index) => reverseKeyOf(enumObject, member) !== keys[index],
  );
};
