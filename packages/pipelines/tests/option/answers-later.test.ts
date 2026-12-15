import { describe, test, expect } from 'bun:test';

import { foreignPromiseOf, thenableOf } from '@tests/fixtures/thenables';

import { bimap, filter, filterWith, flatMap, flatMapWith, none, some, tap, unwrapOrElse, type Option } from '@/option';

// An Option helper that reads a callback's answer, or hands it on, reads one that answers later as object() does.

const isAPromise = (answer: unknown) => answer instanceof Promise;
const later = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 1));
const two: Option<number> = some(2);
const nothing: Option<number> = none();

describe('Option helpers given a callback that answers later', () => {
  test('flatMap() hands on its promise, and a None comes back now', async () => {
    expect(await flatMap(two, (n) => later(some(n + 1)))).toEqual(some(3));
    expect(flatMap(nothing, (n) => later(some(n + 1)))).toEqual(none());
  });

  test('bimap() hands on the promise of whichever function runs', async () => {
    const someFn = async (n: number) => some(String(n));
    const noneFn = async () => some('fallback');

    expect(await bimap(two, someFn, noneFn)).toEqual(some('2'));
    expect(await bimap(nothing, someFn, noneFn)).toEqual(some('fallback'));
  });

  test('filter() and filterWith() wait for the predicate, and give a native promise', async () => {
    const answer = filter(two, async (n) => n > 5);

    expect(isAPromise(answer)).toBe(true);
    expect(await answer).toEqual(none());
    expect(await filter(two, async (n) => n > 1)).toBe(two);
    expect(await filterWith(async (n: number) => n > 5)(two)).toEqual(none());
    expect(filter(nothing, async () => true)).toEqual(none());
  });

  test('filter() given a thenable, or a promise of another realm, gives a native promise', async () => {
    for (const holds of [() => thenableOf(Promise.resolve(false)), () => foreignPromiseOf(false)]) {
      const answer = filter(two, holds);
      expect(isAPromise(answer)).toBe(true);
      expect(await answer).toEqual(none());
    }
  });

  test('unwrapOrElse() hands on its promise, and a Some’s value comes back now', async () => {
    expect(await unwrapOrElse(nothing, async () => 7)).toBe(7);
    expect(unwrapOrElse(two, async () => 7)).toBe(2);
  });

  test('tap() waits for a side effect that answers later, and rejects when it does', async () => {
    const seen: number[] = [];

    expect(
      await tap(two, async (n) => {
        await later(undefined);
        seen.push(n);
      }),
    ).toBe(two);
    expect(seen).toEqual([2]);
    expect(
      tap(two, async () => {
        await later(undefined);
        throw new Error('effect failed');
      }),
    ).rejects.toThrow('effect failed');
    expect(tap(nothing, async () => undefined)).toBe(nothing);
  });

  test('a callback that answers now still gives an answer now', () => {
    expect(flatMap(two, (n) => some(n * 2))).toEqual(some(4));
    expect(filter(two, (n) => n > 5)).toEqual(none());
    expect(tap(two, () => undefined)).toBe(two);
    expect(
      bimap(
        nothing,
        (n) => some(n),
        () => some(0),
      ),
    ).toEqual(some(0));
  });

  test('flatMapWith() given a step that answers later gives a None back now', () => {
    expect(flatMapWith(async (n: number) => some(n))(nothing)).toBe(nothing);
  });
});
