import { ignoreRejections, isPromiseLike } from '../internal/answers';
import { err, ok, type Result } from '../result';

import type { ValidationError } from './core';

/** What one child of a combinator answers: now, later, or nothing when it has no validator. */
type ChildAnswer<V> = Result<V, ValidationError[]> | PromiseLike<Result<V, ValidationError[]>> | undefined;

/**
 * Finishes a combinator's run from its first child that answers later, so that `object()`, `array()`, `tuple()` and
 * `tupleOf()` give the same answer whether a child is sync or async. Each runs its children in a loop of its own while
 * they answer now, and hands over here at the first that answers later: this runs the children after it, in order,
 * then waits for every answer from `first` on and takes them in order, so each passing child's value is kept in the
 * children's order and the errors come in that order too, after the ones found before `first`.
 *
 * With `abortEarly`, a child that fails now stops the loop: no later child starts. A child started before it, async
 * ones included, is still awaited, and its errors take their place in order. A child that throws ends the run with its
 * throw, and the answers started before it are marked handled, so their rejections aren't reported as unhandled.
 *
 * Not part of the package's API.
 *
 * @param first - The index of the first child that answered later
 * @param answer - What it answered
 * @param count - How many children there are
 * @param run - Runs the child at an index and gives its answer, or `undefined` for an index with no child
 * @param take - Keeps a passing child's value
 * @param errors - The errors found before `first`, which come first
 * @param abortEarly - Whether a child that fails now stops the loop
 * @param output - The combinator's value, which `take` fills, given once every child passed
 * @returns A native promise of the combinator's answer
 */
export const finishInOrder = <V, T>(
  first: number,
  answer: PromiseLike<Result<V, ValidationError[]>>,
  count: number,
  run: (index: number) => ChildAnswer<V>,
  take: (index: number, value: V) => void,
  errors: ValidationError[],
  abortEarly: boolean,
  output: T,
): Promise<Result<T, ValidationError[]>> => {
  // Each child's answer from `first` on, in order: a Result now, or a place a later answer fills once it settles. Only
  // the answers that come later wait, so a child that answers now costs no promise
  const results: (Result<V, ValidationError[]> | undefined)[] = [undefined];
  const later: PromiseLike<Result<V, ValidationError[]>>[] = [answer];
  const laterAt: number[] = [0];

  try {
    for (let i = first + 1; i < count; i += 1) {
      const next = run(i);
      if (next !== undefined && isPromiseLike(next)) {
        laterAt.push(results.length);
        later.push(next);
        results.push(undefined);
        continue;
      }
      results.push(next);
      if (abortEarly && next !== undefined && !next.ok) break;
    }
  } catch (error) {
    // A child threw: the throw is the answer, and the children started before it are left to settle unheard
    ignoreRejections(later);
    throw error;
  }

  return Promise.all(later).then((settled) => {
    for (const [n, result] of settled.entries()) results[laterAt[n]!] = result;
    for (const [k, result] of results.entries()) {
      if (result === undefined) continue;
      if (result.ok) take(first + k, result.value);
      else errors.push(...result.error);
    }
    return errors.length > 0 ? err(errors) : ok(output);
  });
};
