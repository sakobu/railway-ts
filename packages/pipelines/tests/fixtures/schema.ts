// Helpers the schema tests share: how many errors an answer gives, a tag check a union can't set a member aside by, the
// message of the 500-key limit, and the spine a failing or passing tree is built of.

import * as S from '@/schema';

import type { Result } from '@/result';

/** The message a combinator gives at a path of 500 keys or more. */
export const TOO_DEEP = 'Nested too deep: 500 keys or more';

/**
 * How many errors an answer gives.
 *
 * @param answer - What a validator answered
 * @returns How many errors it holds, 0 for one that passed
 */
export const countOf = (answer: Result<unknown, S.ValidationError[]>): number => (answer.ok ? 0 : answer.error.length);

/**
 * A check of a tag that says nothing of what it takes, so no union sets a member aside by it: the value fits every
 * member that checks it, as it did each on 0.17.1, and each member's errors are listed. Its message is `literal()`'s.
 *
 * @param expected - The tag it takes
 * @returns The check
 */
export const tag = (expected: string | number): S.Validator<unknown, unknown> =>
  S.refine((value: unknown) => value === expected, `Value must be '${expected}'`);

/**
 * 0.17.1's spine.mjs value: a spine `depth` levels deep, each level `width` leaves and the next level.
 *
 * @param depth - How many levels
 * @param width - How many leaves each level holds
 * @param leaf - What each leaf's `value` is
 * @returns The value
 */
export const spine = (depth: number, width: number, leaf: unknown): unknown => {
  let value: unknown;
  for (let i = 0; i < depth; i += 1) {
    const items = Array.from({ length: width }, () => ({ op: 'leaf', value: leaf }));
    value = value === undefined ? { op: 'or', items } : { op: 'or', items, next: value };
  }
  return value;
};
