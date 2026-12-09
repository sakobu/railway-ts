/**
 * The members of a TypeScript enum, each as its name and its value, without the reverse entries a numeric enum
 * compiles to: `enum Level { Low }` compiles to `{ Low: 0, 0: 'Low' }`, whose members are `[['Low', 0]]`. A key that
 * is an integer is such an entry, since no member's name is one. A string enum has none.
 *
 * Not part of the package's API.
 *
 * @param enumObject - The enum object
 * @returns Its members, in the order of its keys
 */
export const enumMembers = (enumObject: Readonly<Record<string, string | number>>): [string, string | number][] =>
  Object.entries(enumObject).filter(([key]) => !Number.isInteger(Number(key)));
