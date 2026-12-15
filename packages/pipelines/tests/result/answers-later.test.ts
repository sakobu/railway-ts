import { describe, test, expect } from 'bun:test';

import { foreignPromiseOf, thenableOf } from '@tests/fixtures/thenables';

import {
  err,
  filter,
  filterWith,
  flatMap,
  flatMapWith,
  ok,
  orElse,
  orElseWith,
  tap,
  tapErr,
  unwrapOrElse,
  type Result,
} from '@/result';

// A helper that reads a callback's answer, or hands it on, reads one that answers later as object() does.

const isAPromise = (answer: unknown) => answer instanceof Promise;
const later = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 1));
const two: Result<number, string> = ok(2);
const failed: Result<number, string> = err('failed');

describe('Result helpers given a callback that answers later', () => {
  test('flatMap() hands on its promise, and an Err comes back now without calling it', async () => {
    let called = false;
    const step = (n: number) => {
      called = true;
      return later(ok(n + 1));
    };

    expect(await flatMap(two, step)).toEqual(ok(3));
    expect(called).toBe(true);
    called = false;
    expect(flatMap(failed, step)).toBe(failed);
    expect(called).toBe(false);
  });

  test('flatMap() nests a helper that may answer later', async () => {
    const positive = (n: number) => filter(ok(n), async (v) => v > 0, 'not positive');

    expect(await flatMap(two, positive)).toEqual(ok(2));
    expect(await flatMap(ok(-1), positive)).toEqual(err('not positive'));
  });

  test('orElse() and orElseWith() hand on its promise, and an Ok comes back now', async () => {
    const recover = async (e: string) => ok(e.length);

    expect(await orElse(failed, recover)).toEqual(ok(6));
    expect(isAPromise(orElse(two, recover))).toBe(false);
    expect(orElse(two, recover)).toEqual(ok(2));
    expect(await orElseWith(recover)(failed)).toEqual(ok(6));
  });

  test('filter() and filterWith() wait for the predicate, and give a native promise', async () => {
    const answer = filter(two, async (n) => n > 5, 'too small');

    expect(isAPromise(answer)).toBe(true);
    expect(await answer).toEqual(err('too small'));
    expect(await filter(two, async (n) => n > 1, 'too small')).toBe(two);
    expect(await filterWith(async (n: number) => n > 5, 'too small')(two)).toEqual(err('too small'));
    expect(filter(failed, async () => true, 'too small')).toBe(failed);
  });

  test('filter() given a predicate whose promise rejects rejects, and keeps no value', async () => {
    const down = () => Promise.reject(new Error('lookup down'));

    expect(filter(two, down, 'too small')).rejects.toThrow('lookup down');
    expect(filterWith(down, 'too small')(two)).rejects.toThrow('lookup down');
  });

  test('filter() given a thenable, or a promise of another realm, gives a native promise', async () => {
    for (const holds of [() => thenableOf(Promise.resolve(false)), () => foreignPromiseOf(false)]) {
      const answer = filter(two, holds, 'no');
      expect(isAPromise(answer)).toBe(true);
      expect(await answer).toEqual(err('no'));
    }
  });

  test('unwrapOrElse() hands on its promise, and an Ok’s value comes back now', async () => {
    expect(await unwrapOrElse(failed, async () => 7)).toBe(7);
    expect(unwrapOrElse(two, async () => 7)).toBe(2);
  });

  test('tap() waits for a side effect that answers later, and gives the same Result', async () => {
    const order: string[] = [];
    const answer = tap(two, async (n) => {
      await later(undefined);
      order.push(`tapped ${n}`);
    });
    order.push('returned');

    expect(isAPromise(answer)).toBe(true);
    expect(await answer).toBe(two);
    expect(order).toEqual(['returned', 'tapped 2']);
  });

  test('tap() and tapErr() reject when the side effect does, and leave the other branch alone', async () => {
    const fails = async () => {
      await later(undefined);
      throw new Error('effect failed');
    };

    expect(tap(two, fails)).rejects.toThrow('effect failed');
    expect(tapErr(failed, fails)).rejects.toThrow('effect failed');
    expect(tap(failed, fails)).toBe(failed);
    expect(tapErr(two, fails)).toBe(two);
  });

  test('tapErr() waits for a side effect that answers later', async () => {
    const seen: string[] = [];

    expect(
      await tapErr(failed, async (e) => {
        await later(undefined);
        seen.push(e);
      }),
    ).toBe(failed);
    expect(seen).toEqual(['failed']);
  });

  test('a callback that answers now still gives an answer now', () => {
    expect(flatMap(two, (n) => ok(n * 2))).toEqual(ok(4));
    expect(filter(two, (n) => n > 5, 'too small')).toEqual(err('too small'));
    expect(tap(two, () => undefined)).toBe(two);
    expect(unwrapOrElse(failed, () => 0)).toBe(0);
  });

  test('flatMapWith() given a step that answers later gives an Err back now', () => {
    expect(flatMapWith(async (n: number) => ok(n))(failed)).toBe(failed);
  });
});
