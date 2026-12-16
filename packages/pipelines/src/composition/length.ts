/**
 * The lengths a function's type can state, as `export declare namespace f { export const length: N }` states one, for
 * {@link curry} to read. A composition whose first function states one gives its own function that length.
 */
export type StatedLengths = 0 | 1 | 2 | 3 | 4 | 5;
