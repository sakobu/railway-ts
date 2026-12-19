import { ignoreRejections, isPromiseLike } from '../internal/answers';
import { pathOf, type At } from '../internal/paths';
import { gathered, settled, type Answer, type Piece } from '../internal/pieces';
import { err, ok, type Result } from '../result';

import type { ValidationError } from './core';

/**
 * What `run` gives for an index with no child, such as an `object()` field whose validator is missing, and what stands
 * in a later answer's place until it settles. Apart from every value a child can give, so a child that answers
 * `undefined`, or a promise of it, is read as a Result and throws, as it does before `first`.
 *
 * Not part of the package's API.
 */
export const NO_ANSWER: unique symbol = Symbol('no answer');

/**
 * How deep, in path keys, a combinator that runs children at a longer path runs: `object()`, `array()`, `tuple()` and
 * `tupleOf()` called at a path of this many keys or more (`depthOf`: the root's keys and the links' below it) fail at
 * once with one error there ({@link TOO_DEEP}), before they read the value. A sync run takes call frames in proportion
 * to depth, so without it a value nested deep enough runs the stack out and throws, as a sender could make a server's
 * check do. Under Node, the densest shape measured, an object whose optional field names a union of `null` and that
 * object through `lazy()`, runs the stack out at about 1,140 keys, and the docs' tree schema at about 2,400 through
 * `lazy()` and 3,040 through a getter. `tests/package/margin.mjs` checks that each shape measured runs twice as far as
 * this limit takes it.
 *
 * Not part of the package's API.
 */
export const DEEPEST = 500;

/** The message of the error a combinator gives at a path of {@link DEEPEST} keys or more. */
const TOO_DEEP = `Nested too deep: ${DEEPEST} keys or more`;

/**
 * The error a combinator gives at a path of {@link DEEPEST} keys or more, without reading its value.
 *
 * @param at - The combinator's path, {@link DEEPEST} keys or more
 * @returns One error at that path
 */
export const tooDeep = (at: At): Result<never, ValidationError[]> => err([{ path: pathOf(at), message: TOO_DEEP }]);

/**
 * The message of the error `object()` and `discriminatedUnion()` give for a value that is no record, and of why a union
 * sets one aside for it.
 *
 * Not part of the package's API.
 */
export const EXPECTED_OBJECT = 'Expected an object';

/**
 * The message of the error `array()`, `tuple()` and `tupleOf()` give for a value that is no array, and of why a union
 * sets one aside for it.
 *
 * Not part of the package's API.
 */
export const EXPECTED_ARRAY = 'Expected an array';

/**
 * The error `object()` and `discriminatedUnion()` give for a value that is no record.
 *
 * @param at - The combinator's path
 * @returns One error at that path
 */
export const notARecord = (at: At): Result<never, ValidationError[]> =>
  err([{ path: pathOf(at), message: EXPECTED_OBJECT }]);

/**
 * The error `array()`, `tuple()` and `tupleOf()` give for a value that is no array.
 *
 * @param at - The combinator's path
 * @returns One error at that path
 */
export const notAnArray = (at: At): Result<never, ValidationError[]> =>
  err([{ path: pathOf(at), message: EXPECTED_ARRAY }]);

/** What one child of a combinator answers: now, later, or `NO_ANSWER` when it has no validator. */
type ChildAnswer<V> = Answer<V> | PromiseLike<Answer<V>> | typeof NO_ANSWER;

/**
 * Finishes a combinator's run from its first child that answers later, so that `object()`, `array()`, `tuple()` and
 * `tupleOf()` give the same answer whether a child is sync or async. Each runs its children in a loop of its own while
 * they answer now, and hands over here at the first that answers later: this runs the children after it, in order,
 * then waits for every answer from `first` on and takes them in order, so each passing child's value is kept in the
 * children's order and the errors come in that order too, after the ones found before `first`. Each failing child's
 * piece is kept as it came, but a list a validator not in the registry gave, which is read and copied here, as it was
 * read on 0.17.1, once every answer has settled.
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
 * @param run - Runs the child at an index and gives its answer, or `NO_ANSWER` for an index with no child
 * @param take - Keeps a passing child's value
 * @param pieces - The errors found before `first`, which come first, as pieces
 * @param abortEarly - Whether a child that fails now stops the loop
 * @param output - The combinator's value, which `take` fills, given once every child passed
 * @returns A native promise of the combinator's answer
 */
export const finishInOrder = <V, T>(
  first: number,
  answer: PromiseLike<Answer<V>>,
  count: number,
  run: (index: number) => ChildAnswer<V>,
  take: (index: number, value: V) => void,
  pieces: Piece[],
  abortEarly: boolean,
  output: T,
): Promise<Answer<T>> => {
  // Each child's answer from `first` on, in order: an answer now, or NO_ANSWER, for an index with no child and in a later
  // answer's place until it settles and fills it. Only the answers that come later wait, so a child that answers now
  // costs no promise
  const results: (Answer<V> | typeof NO_ANSWER)[] = [NO_ANSWER];
  const later: PromiseLike<Answer<V>>[] = [answer];
  const laterAt: number[] = [0];

  try {
    for (let i = first + 1; i < count; i += 1) {
      const next = run(i);
      if (next !== NO_ANSWER && isPromiseLike(next)) {
        laterAt.push(results.length);
        later.push(next);
        results.push(NO_ANSWER);
        continue;
      }
      results.push(next);
      // Read now, as the loop before `first` reads it, so an answer that is no Result throws now
      if (next !== NO_ANSWER && !next.ok && abortEarly) break;
    }
  } catch (error) {
    // A child threw: the throw is the answer, and the children started before it are left to settle unheard
    ignoreRejections(later);
    throw error;
  }

  return Promise.all(later).then((answers) => {
    for (const [n, result] of answers.entries()) results[laterAt[n]!] = result;
    for (const [k, result] of results.entries()) {
      if (result === NO_ANSWER) continue;
      if (result.ok) take(first + k, result.value);
      else pieces.push(settled(result.error));
    }
    return pieces.length > 0 ? err(gathered(pieces)) : ok(output);
  });
};
