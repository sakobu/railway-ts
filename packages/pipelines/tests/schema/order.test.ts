import { describe, test, expect } from 'bun:test';

import { foreignPromiseOf, thenableOf } from '@tests/fixtures/thenables';

import { err, ok, type Result } from '@/result';
import { array } from '@/schema/array';
import { _withAbortEarly, object } from '@/schema/core';
import { string } from '@/schema/string';
import { tuple, tupleOf } from '@/schema/tuple';

import type { MaybeAsyncValidator, ValidationError } from '@/schema/core';

// A validator that fails, now or a millisecond later, at the path it is given
const failsNow =
  (message: string): MaybeAsyncValidator<unknown, never> =>
  (_value, path = []) =>
    err([{ path, message }]);
const failsLater =
  (message: string, ms = 1): MaybeAsyncValidator<unknown, never> =>
  (_value, path = []) =>
    new Promise((resolve) => setTimeout(() => resolve(err([{ path, message }])), ms));
const passesLater =
  (ms = 1): MaybeAsyncValidator<unknown, unknown> =>
  (value) =>
    new Promise((resolve) => setTimeout(() => resolve(ok(value)), ms));

// The type says Promise, as MaybeAsyncValidator's does; what runs is a thenable, or a promise of another realm
type Failure = Result<never, ValidationError[]>;
const thenable = (answer: Failure): Promise<Failure> => thenableOf(Promise.resolve(answer)) as Promise<Failure>;
const foreign = (answer: Failure): Promise<Failure> => foreignPromiseOf(answer) as Promise<Failure>;

const messagesOf = async (
  answer: Result<unknown, ValidationError[]> | PromiseLike<Result<unknown, ValidationError[]>>,
) => {
  const result = await answer;
  return result.ok ? [] : result.error.map((error) => error.message);
};

describe('answers in schema order, whether a child answers now or later', () => {
  test('object() lists its fields’ errors in schema order, an async field before a sync one', async () => {
    const schema = object({ a: failsLater('a'), b: failsNow('b'), c: failsLater('c', 0), d: string() });

    expect(await messagesOf(schema({ d: 1 }))).toEqual(['a', 'b', 'c', 'Must be a string']);
  });

  test('object() lists unexpected keys first, then its fields in schema order', async () => {
    const schema = object({ a: failsLater('a'), b: failsNow('b') });

    expect(await messagesOf(schema({ z: 1 }))).toEqual(["Unexpected field: 'z'", 'a', 'b']);
  });

  test('object() gives its output keys in schema order, an async field before a sync one', async () => {
    const schema = object({ a: passesLater(2), b: string(), c: passesLater(0), d: string() });

    const result = await schema({ d: 'd', c: 3, b: 'b', a: 1 });

    expect(result.ok && Object.keys(result.value)).toEqual(['a', 'b', 'c', 'd']);
  });

  test('object() leaves out a key the input lacks whose async validator gives undefined, and keeps one it has', async () => {
    const schema = object({ a: passesLater(), b: passesLater(), c: string() });

    const result = await schema({ c: 'c', b: undefined });

    expect(result.ok && Object.keys(result.value)).toEqual(['b', 'c']);
  });

  test('array() and tupleOf() list their items’ errors by index, an async item before a sync one', async () => {
    const item: MaybeAsyncValidator<unknown, never> = (value, path = []) =>
      typeof value === 'number'
        ? failsLater(`later ${value}`)(value, path)
        : failsNow(`now ${String(value)}`)(value, path);

    expect(await messagesOf(array(item)([1, 'x', 2, 'y']))).toEqual(['later 1', 'now x', 'later 2', 'now y']);
    expect(await messagesOf(tupleOf(item, 4)([1, 'x', 2, 'y']))).toEqual(['later 1', 'now x', 'later 2', 'now y']);
  });

  test('tuple() lists its elements’ errors by index, an async element before a sync one', async () => {
    const schema = tuple([failsLater('0'), failsNow('1'), failsLater('2', 0)]);

    expect(await messagesOf(schema([0, 1, 2]))).toEqual(['0', '1', '2']);
  });

  test('a child after an async one that gives no Result, now or later, makes the answer fail, not pass', async () => {
    // What runs gives no Result, as a validator with a missing `return` does; the types say it gives one
    const noResultLater: MaybeAsyncValidator<unknown, unknown> = (async () => {}) as never;
    const noResultNow: MaybeAsyncValidator<unknown, unknown> = (() => {}) as never;

    await expect(object({ a: passesLater(), b: noResultLater })({ a: 1, b: 2 })).rejects.toThrow(TypeError);
    await expect(array(noResultLater)([1, 2])).rejects.toThrow(TypeError);
    await expect(tupleOf(noResultLater, 2)([1, 2])).rejects.toThrow(TypeError);
    await expect(tuple([passesLater(), noResultLater])([1, 2])).rejects.toThrow(TypeError);
    // One that gives no Result now throws now, as it does before the first async child
    expect(() => object({ a: passesLater(), b: noResultNow })({ a: 1, b: 2 })).toThrow(TypeError);
    expect(() => array((value) => (value === 0 ? passesLater()(value) : noResultNow(value)))([0, 1])).toThrow(
      TypeError,
    );
  });

  test('a child that answers with a thenable, or a promise of another realm, takes its place in order', async () => {
    const schema = object({
      a: (_value, path = []) => thenable(err([{ path, message: 'a' }])),
      b: failsNow('b'),
      c: (_value, path = []) => foreign(err([{ path, message: 'c' }])),
    });

    expect(await messagesOf(schema({}))).toEqual(['a', 'b', 'c']);
  });

  test('while abortEarly is set, a field that fails now starts no later field, and an earlier async one is awaited', async () => {
    let cRan = false;
    const schema = object({
      a: failsLater('a'),
      b: failsNow('b'),
      c: () => {
        cRan = true;
        return ok(1);
      },
    });

    const answer = _withAbortEarly(true, () => schema({}));

    expect(await messagesOf(answer)).toEqual(['a', 'b']);
    expect(cRan).toBe(false);
  });

  test('while abortEarly is set, an item that fails now starts no later item, in array(), tuple() and tupleOf()', async () => {
    const ran: unknown[] = [];
    const item: MaybeAsyncValidator<unknown, never> = (value, path = []) => {
      ran.push(value);
      return value === 0 ? failsLater('0')(value, path) : failsNow(String(value))(value, path);
    };

    expect(await messagesOf(_withAbortEarly(true, () => array(item)([0, 1, 2])))).toEqual(['0', '1']);
    expect(await messagesOf(_withAbortEarly(true, () => tupleOf(item, 3)([0, 1, 2])))).toEqual(['0', '1']);
    expect(await messagesOf(_withAbortEarly(true, () => tuple([item, item, item])([0, 1, 2])))).toEqual(['0', '1']);
    expect(ran).toEqual([0, 1, 0, 1, 0, 1]);
  });

  test('an async field that rejects makes the answer reject, while another field fails now, with abortEarly or without', async () => {
    const down: MaybeAsyncValidator<unknown, never> = () =>
      new Promise((_resolve, reject) => setTimeout(() => reject(new Error('lookup down')), 1));
    const schema = object({ a: down, b: failsNow('b') });

    expect(schema({})).rejects.toThrow('lookup down');
    expect(_withAbortEarly(true, () => schema({}))).rejects.toThrow('lookup down');
  });

  describe('a child that throws now, after an earlier one started an async answer', () => {
    const rejectsLater: MaybeAsyncValidator<unknown, never> = () =>
      new Promise((_resolve, reject) => setTimeout(() => reject(new Error('lookup down')), 1));
    const throwsNow: MaybeAsyncValidator<unknown, never> = () => {
      throw new Error('sync throw');
    };
    // What the runtime reports as unhandled while `run` throws and its started answers settle
    const unhandledWhile = async (run: () => unknown) => {
      const seen: unknown[] = [];
      const onUnhandled = (reason: unknown) => {
        seen.push(reason);
      };
      process.on('unhandledRejection', onUnhandled);
      try {
        expect(run).toThrow('sync throw');
        await new Promise((resolve) => setTimeout(resolve, 10));
      } finally {
        process.off('unhandledRejection', onUnhandled);
      }
      return seen;
    };

    test('object() throws it, and leaves no rejection of the earlier ones unhandled', async () => {
      expect(await unhandledWhile(() => object({ a: rejectsLater, b: rejectsLater, c: throwsNow })({}))).toEqual([]);
    });

    test('array(), tuple() and tupleOf() throw it, and leave no rejection unhandled', async () => {
      const item: MaybeAsyncValidator<unknown, never> = (value, path) =>
        value === 0 ? rejectsLater(value, path) : throwsNow(value, path);

      expect(await unhandledWhile(() => array(item)([0, 0, 1]))).toEqual([]);
      expect(await unhandledWhile(() => tupleOf(item, 3)([0, 0, 1]))).toEqual([]);
      expect(await unhandledWhile(() => tuple([rejectsLater, rejectsLater, throwsNow])([0, 0, 1]))).toEqual([]);
    });
  });
});
