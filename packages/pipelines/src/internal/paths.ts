// Paths as the library's own validators hand them to each other: a link to the path above and one key, so a combinator
// gives each child its path without copying the keys above it. The array a path is to anyone outside the library is
// made only where one is needed, for an error or for a validator of your own (`pathOf`), so a value costs the same per
// key at any depth.
//
// Not part of the package's API.

/**
 * A path one key below another: the path above, the key, and how many keys the path has, the root's included. A class,
 * so that a link is known by how it was made: an object of the same shape given from outside the library is no path.
 */
export class Link {
  readonly above: At;
  readonly key: string;
  readonly depth: number;

  /**
   * @param above - The path above
   * @param key - The key below it
   * @param depth - How many keys the path has, the root's included
   */
  constructor(above: At, key: string, depth: number) {
    this.above = above;
    this.key = key;
    this.depth = depth;
  }
}

/**
 * The path a library validator takes: an array, the root, as the function users call was given it (by `validate()`,
 * by a validator of your own, or `[]`), or a link below one. A second argument that is neither, which the types
 * reject, such as the index `map()` passes, counts as the root `[]`: it has no keys, and no error is made at it.
 */
export type At = string[] | Link;

/**
 * How many keys a path has, the root's included: what the 500-key limit counts. A root that is no array has none.
 *
 * @param at - The path
 * @returns Its keys
 */
export const depthOf = (at: At): number => {
  if (at instanceof Link) return at.depth;
  return Array.isArray(at) ? at.length : 0;
};

/**
 * The path one key below `at`: a new link, the keys above it not copied.
 *
 * @param at - The path above
 * @param key - The key below it
 * @returns The link
 */
export const below = (at: At, key: string): Link => new Link(at, key, depthOf(at) + 1);

/**
 * A path as an array: a root as it was given, `[]` for a root that is no array, and a link as a new array of every key
 * from the root's first, made in a loop (a path 500 keys deep takes no frames), so each error and each validator of
 * your own gets one of its own.
 *
 * @param at - The path
 * @returns Its keys, in order
 */
export const pathOf = (at: At): string[] => {
  if (!(at instanceof Link)) return Array.isArray(at) ? at : [];
  // Of its length at once, and filled from its end up the links: under Node, a third of the time of Array.from or of
  // gathering the keys first
  // eslint-disable-next-line unicorn/no-new-array -- a length, never an item
  const path = new Array<string>(at.depth);
  let index = at.depth;
  let up: At = at;
  while (up instanceof Link) {
    index -= 1;
    // eslint-disable-next-line security/detect-object-injection -- an index below the path's length
    path[index] = up.key;
    up = up.above;
  }
  // The root's keys: none for a root that is no array, whose depth is 0
  // eslint-disable-next-line security/detect-object-injection -- an index below the root's length
  for (let i = 0; i < index; i += 1) path[i] = up[i]!;
  return path;
};
