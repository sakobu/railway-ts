import { describe, test, expect } from 'bun:test';

import { foreignPromiseOf, thenableOf } from '@tests/fixtures/thenables';

import { err, ok } from '@/result';
import { unique } from '@/schema/array';
import { string, minLength } from '@/schema/string';
import { chain, refine, refineAsync, refineAt, when, whenAsync } from '@/schema/utils';

import type { MaybeAsyncValidator } from '@/schema/core';

// What #85 filed: a sync helper given an async step or predicate went on as if the check had run.

const free = refineAsync<string>(async () => true, 'Taken');
const taken = refineAsync<string>(async () => false, 'Taken');
const tooShort = minLength(5, 'too short');
const isAPromise = (answer: unknown) => answer instanceof Promise;

describe('chain() given a step that answers later', () => {
  test('waits for it and runs the steps after it (#85)', async () => {
    const answer = chain(string(), free, tooShort)('ab');

    expect(isAPromise(answer)).toBe(true);
    expect(await answer).toEqual(err([{ path: [], message: 'too short' }]));
    expect(await chain(string(), free, tooShort)('abcdef')).toEqual(ok('abcdef'));
  });

  test('ends at a step that fails later, and runs no step after it', async () => {
    let ran = false;
    const after: MaybeAsyncValidator<string, string> = (value) => {
      ran = true;
      return ok(value);
    };

    expect(await chain(string(), taken, after)('abcdef')).toEqual(err([{ path: [], message: 'Taken' }]));
    expect(ran).toBe(false);
  });

  test('answers now when a step fails before the async one, and while every step answers now', () => {
    expect(chain(string(), tooShort, free)('ab')).toEqual(err([{ path: [], message: 'too short' }]));
    expect(chain(string(), tooShort)('abcdef')).toEqual(ok('abcdef'));
  });

  test('gives each step the path it was given, after an await too', async () => {
    const at: MaybeAsyncValidator<string, string> = (_value, path = []) => err([{ path, message: 'at' }]);

    expect(await chain(string(), free, at)('abcdef', ['name'])).toEqual(err([{ path: ['name'], message: 'at' }]));
  });

  test('gives a native promise for a step that answers with a thenable, or a promise of another realm', async () => {
    const thenable: MaybeAsyncValidator<string, string> = (value) =>
      thenableOf(Promise.resolve(ok(value))) as Promise<ReturnType<typeof ok<string>>>;
    const foreign: MaybeAsyncValidator<string, string> = (value) =>
      foreignPromiseOf(ok(value)) as Promise<ReturnType<typeof ok<string>>>;

    for (const step of [thenable, foreign]) {
      const answer = chain(string(), step, tooShort)('ab');
      expect(isAPromise(answer)).toBe(true);
      expect(await answer).toEqual(err([{ path: [], message: 'too short' }]));
    }
  });
});

describe('refine() and refineAt() given a predicate that answers later', () => {
  test('refine() fails or passes once it settles (#85)', async () => {
    const answer = refine(async () => false, 'no')('x');

    expect(isAPromise(answer)).toBe(true);
    expect(await answer).toEqual(err([{ path: [], message: 'no' }]));
    expect(await refine(async () => true, 'no')('x')).toEqual(ok('x'));
  });

  test('refineAt() fails at its path once it settles (#85)', async () => {
    expect(await refineAt('a', async () => false, 'no')({ a: 1 }, ['form'])).toEqual(
      err([{ path: ['form', 'a'], message: 'no' }]),
    );
    expect(await refineAt(['a', 'b'], async () => true, 'no')({ a: 1 })).toEqual(ok({ a: 1 }));
  });

  test('a predicate that answers now still gives a Result now', () => {
    expect(refine((s: string) => s.length > 2, 'short')('ab')).toEqual(err([{ path: [], message: 'short' }]));
    expect(refineAt('a', () => true, 'no')({ a: 1 })).toEqual(ok({ a: 1 }));
  });

  test('a predicate that answers with a thenable gives a native promise', async () => {
    const answer = refine(() => thenableOf(Promise.resolve(false)), 'no')('x');

    expect(isAPromise(answer)).toBe(true);
    expect(await answer).toEqual(err([{ path: [], message: 'no' }]));
  });
});

describe('when() and whenAsync() given a predicate that answers later', () => {
  test('when() picks the branch once it settles (#85)', async () => {
    expect(await when(async () => false, tooShort)('ab')).toEqual(ok('ab'));
    expect(await when(async () => true, tooShort)('ab')).toEqual(err([{ path: [], message: 'too short' }]));
    expect(
      await when(
        async () => false,
        tooShort,
        refine(() => false, 'else'),
      )('ab'),
    ).toEqual(err([{ path: [], message: 'else' }]));
  });

  test('when() hands on a branch that answers later, and answers now while both answer now', async () => {
    expect(await when(() => true, taken)('ab')).toEqual(err([{ path: [], message: 'Taken' }]));
    expect(when(() => false, tooShort)('ab')).toEqual(ok('ab'));
  });

  test('whenAsync() picks the branch once its predicate settles', async () => {
    expect(await whenAsync(async () => false, tooShort)('ab')).toEqual(ok('ab'));
    expect(await whenAsync(async () => true, tooShort)('ab')).toEqual(err([{ path: [], message: 'too short' }]));
    expect(await whenAsync(() => true, tooShort)('ab')).toEqual(err([{ path: [], message: 'too short' }]));
  });
});

describe('unique() given a key that answers later', () => {
  const after = <T>(ms: number, value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));

  test('waits for the keys, so equal keys are a duplicate', async () => {
    const answer = unique('dup', async (x: number) => x)([1, 1]);

    expect(isAPromise(answer)).toBe(true);
    expect(await answer).toEqual(err([{ path: ['1'], message: 'dup' }]));
    expect(await unique('dup', async (x: number) => x)([1, 2])).toEqual(ok([1, 2]));
  });

  test('reports the duplicate sync keys would give, whatever order the keys settle in', async () => {
    const slowFirst = unique('dup', (x: { id: number; ms: number }) => after(x.ms, x.id));

    expect(
      await slowFirst(
        [
          { id: 1, ms: 5 },
          { id: 2, ms: 0 },
          { id: 1, ms: 0 },
        ],
        ['list'],
      ),
    ).toEqual(err([{ path: ['list', '2'], message: 'dup' }]));
  });

  test('finds a duplicate among keys read later, with a key read now between them', async () => {
    const idNowOrLater = unique('dup', (x: { id: number }) => (x.id === 1 ? x.id : after(0, x.id)));

    expect(await idNowOrLater([{ id: 2 }, { id: 1 }, { id: 2 }])).toEqual(err([{ path: ['2'], message: 'dup' }]));
    expect(await idNowOrLater([{ id: 1 }, { id: 2 }, { id: 1 }])).toEqual(err([{ path: ['2'], message: 'dup' }]));
  });

  test('gives a native promise for a key that is a thenable, or a promise of another realm', async () => {
    for (const keyOf of [(x: number) => thenableOf(Promise.resolve(x)), (x: number) => foreignPromiseOf(x)]) {
      const answer = unique('dup', keyOf)([3, 3]);
      expect(isAPromise(answer)).toBe(true);
      expect(await answer).toEqual(err([{ path: ['1'], message: 'dup' }]));
    }
  });

  test('takes keys that settle to NaN as equal, as sync NaN keys are', async () => {
    expect(unique('dup', (_x: number) => NaN)([1, 2])).toEqual(err([{ path: ['1'], message: 'dup' }]));
    expect(await unique('dup', async (_x: number) => NaN)([1, 2])).toEqual(err([{ path: ['1'], message: 'dup' }]));
  });

  test('a key extractor that throws after a key that answers later throws, and leaves no rejection unhandled', async () => {
    const seen: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      seen.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      const keyOf = (x: number) => {
        if (x === 0) return new Promise((_resolve, reject) => setTimeout(() => reject(new Error('lookup down')), 1));
        throw new Error('sync throw');
      };
      expect(() => unique('dup', keyOf)([0, 1])).toThrow('sync throw');
      await new Promise((resolve) => setTimeout(resolve, 10));
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }

    expect(seen).toEqual([]);
  });

  test('answers now, and stops at the first duplicate, while every key answers now', () => {
    const read: number[] = [];
    const answer = unique('dup', (x: number) => {
      read.push(x);
      return x;
    })([1, 1, 2]);

    expect(answer).toEqual(err([{ path: ['1'], message: 'dup' }]));
    expect(read).toEqual([1, 1]);
  });

  test('without a key extractor, compares each item as it is, a promise included', () => {
    const same = Promise.resolve(1);

    expect(unique<Promise<number>>()([same, same])).toEqual(
      err([{ path: ['1'], message: 'Array must contain unique values' }]),
    );
    expect(unique<Promise<number>>()([Promise.resolve(1), Promise.resolve(1)])).toEqual(
      ok([expect.any(Promise), expect.any(Promise)]),
    );
  });
});
