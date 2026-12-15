import { describe, test, expect } from 'bun:test';

import { foreignPromiseOf, laterEffect, thenableOf } from '@tests/fixtures/thenables';

import { pipe, type MaybeAsync } from '@/composition';
import {
  ok,
  err,
  type Result,
  mapWith,
  flatMapWith,
  mapErrWith,
  filterWith,
  tapWith,
  tapErrWith,
  orElse,
  orElseWith,
} from '@/result';

describe('Result curried helpers', () => {
  describe('mapWith', () => {
    test('transforms Ok value', () => {
      const double = mapWith((x: number) => x * 2);
      expect(double(ok(5))).toEqual(ok(10));
    });

    test('passes through Err', () => {
      const double = mapWith((x: number) => x * 2);
      const input: Result<number, string> = err('fail');
      expect(double(input)).toEqual(err('fail'));
    });
  });

  describe('flatMapWith (sync)', () => {
    test('chains on Ok', () => {
      const toStr = flatMapWith((x: number) => ok<string, string>(String(x)));
      expect(toStr(ok(42))).toEqual(ok('42'));
    });

    test('passes through Err', () => {
      const toStr = flatMapWith((x: number) => ok<string, string>(String(x)));
      expect(toStr(err('fail'))).toEqual(err('fail'));
    });
  });

  describe('flatMapWith (async)', () => {
    test('chains async fn on Ok', async () => {
      const asyncDouble = flatMapWith(async (x: number) => ok<number, string>(x * 2));
      const result = await asyncDouble(ok(5));
      expect(result).toEqual(ok(10));
    });

    test('passes through Err', () => {
      const asyncDouble = flatMapWith(async (x: number) => ok<number, string>(x * 2));
      const result = asyncDouble(err('fail'));
      // Err short-circuits synchronously even with async overload
      expect(result as unknown).toEqual(err('fail'));
    });
  });

  describe('mapErrWith', () => {
    test('transforms Err', () => {
      const wrap = mapErrWith((e: string) => new Error(e));
      expect(wrap(err('boom'))).toEqual(err(new Error('boom')));
    });

    test('passes through Ok', () => {
      const wrap = mapErrWith((e: string) => new Error(e));
      const input: Result<number, string> = ok(42);
      expect(wrap(input)).toEqual(ok(42));
    });
  });

  describe('filterWith', () => {
    test('keeps value matching predicate', () => {
      const positive = filterWith((x: number) => x > 0, 'not positive');
      expect(positive(ok(5))).toEqual(ok(5));
    });

    test('returns error on mismatch', () => {
      const positive = filterWith((x: number) => x > 0, 'not positive');
      expect(positive(ok(-1))).toEqual(err('not positive'));
    });

    test('passes through Err', () => {
      const positive = filterWith((x: number) => x > 0, 'not positive');
      expect(positive(err('already bad'))).toEqual(err('already bad'));
    });
  });

  describe('tapWith (sync)', () => {
    test('executes side effect on Ok', () => {
      let called = false;
      const doTap = tapWith((x: number) => {
        called = true;
        expect(x).toBe(5);
      });
      const result = doTap(ok(5));
      expect(called).toBe(true);
      expect(result).toEqual(ok(5));
    });

    test('no-ops on Err', () => {
      let called = false;
      const doTap = tapWith<number>(() => {
        called = true;
      });
      const result = doTap(err('fail'));
      expect(called).toBe(false);
      expect(result).toEqual(err('fail'));
    });
  });

  describe('tapWith (async)', () => {
    test('executes async side effect on Ok', async () => {
      let called = false;
      const doTap = tapWith(async (x: number) => {
        called = true;
        expect(x).toBe(5);
      });
      const result = await doTap(ok(5));
      expect(called).toBe(true);
      expect(result).toEqual(ok(5));
    });

    test('returns original on Err without awaiting', () => {
      const doTap = tapWith<number>(async () => {});
      const result = doTap(err('fail'));
      // Err short-circuits synchronously even with async overload
      expect(result as unknown).toEqual(err('fail'));
    });
  });

  describe('tapWith and tapErrWith with a thenable', () => {
    test('tapWith() awaits a side effect that gives a thenable or a promise of another realm, and is typed as one that may give a promise', async () => {
      const order: string[] = [];
      const tapped: MaybeAsync<Result<number, string>> = tapWith((_: number) => laterEffect(order))(ok(5));
      // @ts-expect-error the async overload: the tap may give a promise, so its type is no sync Result
      const asResult: Result<number, string> = tapped;
      expect(asResult).toBeInstanceOf(Promise);
      expect(await tapped).toEqual(ok(5));
      order.push('after');
      expect(order).toEqual(['effect', 'after']);

      const foreign: MaybeAsync<Result<number, string>> = tapWith((_: number) => foreignPromiseOf(undefined))(ok(5));
      // @ts-expect-error the async overload, for another realm's promise too
      const foreignAsResult: Result<number, string> = foreign;
      expect(foreignAsResult).toBeInstanceOf(Promise);
      expect(await foreign).toEqual(ok(5));
    });

    test('a side effect whose promise or thenable gives back a value is awaited too, and typed as one that may give a promise', async () => {
      const saved: number[] = [];
      const save = (n: number): Promise<number> => {
        saved.push(n);
        return Promise.resolve(n);
      };
      const byPromise = tapWith(save)(ok(5));
      const byThenable = tapWith((n: number) => thenableOf(Promise.resolve([n])))(ok(6));
      const onError = tapErrWith((e: string) => Promise.resolve(e.length))(err('boom'));
      // @ts-expect-error what a side effect's promise gives back doesn't make the tap sync
      const promiseAsResult: Result<number, string> = byPromise;
      // @ts-expect-error nor what a thenable gives back
      const thenableAsResult: Result<number, string> = byThenable;
      // @ts-expect-error nor for tapErrWith()
      const errorAsResult: Result<number, string> = onError;
      expect([await promiseAsResult, await thenableAsResult, await errorAsResult]).toEqual([ok(5), ok(6), err('boom')]);
      expect(saved).toEqual([5]);
    });

    test('a side effect that gives nothing stays sync, and is typed so', () => {
      const order: string[] = [];
      // The type is checked: a tap whose effect gives nothing gives the Result itself
      const same: Result<number, string> = tapWith((n: number) => {
        order.push(String(n));
      })(ok(5));
      expect(same).toEqual(ok(5));
      expect(order).toEqual(['5']);
    });

    test('tapErrWith() awaits a side effect that gives a thenable, and is typed as one that may give a promise', async () => {
      const order: string[] = [];
      const tapped: MaybeAsync<Result<number, string>> = tapErrWith((_: string) => laterEffect(order))(err('boom'));
      // @ts-expect-error the async overload: the tap may give a promise, so its type is no sync Result
      const asResult: Result<number, string> = tapped;
      expect(asResult).toBeInstanceOf(Promise);
      expect(await tapped).toEqual(err('boom'));
      order.push('after');
      expect(order).toEqual(['effect', 'after']);
    });

    test('the track a tap skips gives the Result itself, unawaited, and its type says it may be no promise', () => {
      const skipped = tapWith(async (_: number) => {})(err('fail'));
      // @ts-expect-error the async overload gives Result | Promise<Result>: on an Err it is the Err itself
      const asPromise: Promise<Result<number, string>> = skipped;
      expect(asPromise instanceof Promise).toBe(false);
      expect(skipped).toEqual(err('fail'));

      const skippedOk = tapErrWith(async (_: string) => {})(ok(1));
      // @ts-expect-error the same for tapErrWith() on an Ok
      const okAsPromise: Promise<Result<number, string>> = skippedOk;
      expect(okAsPromise instanceof Promise).toBe(false);
      expect(skippedOk).toEqual(ok(1));
    });
  });

  describe('tapErrWith', () => {
    test('executes side effect on Err', () => {
      let captured = '';
      const doTap = tapErrWith((e: string) => {
        captured = e;
      });
      const result = doTap(err('boom'));
      expect(captured).toBe('boom');
      expect(result).toEqual(err('boom'));
    });

    test('no-ops on Ok', () => {
      let called = false;
      const doTap = tapErrWith(() => {
        called = true;
      });
      const input: Result<number, string> = ok(42);
      const result = doTap(input);
      expect(called).toBe(false);
      expect(result).toEqual(ok(42));
    });
  });

  describe('tapErrWith (async)', () => {
    test('executes async side effect on Err', async () => {
      let called = false;
      const doTap = tapErrWith<string>(async (e: string) => {
        called = true;
        expect(e).toBe('boom');
      });
      const result = await doTap(err('boom'));
      expect(called).toBe(true);
      expect(result).toEqual(err('boom'));
    });

    test('returns original on Ok without awaiting', () => {
      const doTap = tapErrWith<string>(async () => {});
      const result = doTap(ok(42));
      // Ok short-circuits synchronously even with async overload
      expect(result as unknown).toEqual(ok(42));
    });
  });

  describe('orElse', () => {
    test('returns original on Ok', () => {
      expect(orElse(ok(42), () => ok(0))).toEqual(ok(42));
    });

    test('calls fn with error on Err', () => {
      expect(orElse(err('boom'), (e: string) => ok(e.length))).toEqual(ok(4));
    });
  });

  describe('orElseWith', () => {
    test('returns original on Ok', () => {
      const recover = orElseWith(() => ok(0));
      expect(recover(ok(42))).toEqual(ok(42));
    });

    test('calls fn with error on Err', () => {
      const recover = orElseWith((e: string) => ok(e.length));
      expect(recover(err('boom'))).toEqual(ok(4));
    });
  });

  describe('composition with pipe', () => {
    test('chains multiple curried helpers', () => {
      const result = pipe(
        ok<number, string>(5),
        mapWith((x: number) => x * 2),
        flatMapWith((x: number) => ok<number, string>(x + 1)),
      );
      expect(result).toEqual(ok(11));
    });

    test('short-circuits on Err', () => {
      const result = pipe(
        err('fail') as Result<number, string>,
        mapWith((x: number) => x * 2),
        flatMapWith((x: number) => ok<number, string>(x + 1)),
      );
      expect(result).toEqual(err('fail'));
    });
  });
});
