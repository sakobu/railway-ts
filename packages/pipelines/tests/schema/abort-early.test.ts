import { describe, test, expect } from 'bun:test';

import { isErr, isOk, ok, err } from '@/result';
import { array } from '@/schema/array';
import { _getAbortEarly, _withAbortEarly, object, required } from '@/schema/core';
import { number } from '@/schema/number';
import { string } from '@/schema/string';
import { tuple, tupleOf } from '@/schema/tuple';
import { union } from '@/schema/union';
import { chain, chainAsync, validate, validateAndFormatResult, when, whenAsync } from '@/schema/utils';

import type { AsyncValidator, MaybeAsyncValidator, ValidationError, Validator } from '@/schema/core';

// Helper: async delay
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Helper: always-failing sync validator
const failWith = (msg: string): Validator<unknown, never> => {
  return (_value, path = []) => err([{ path, message: msg }]);
};

// Helper: async validator that simulates I/O
const asyncString = (): AsyncValidator<unknown, string> => {
  return async (value, path = []) => {
    await delay(1);
    if (typeof value !== 'string') {
      return err([{ path, message: 'Must be a string' }]);
    }
    return ok(value);
  };
};

// A step that passes a millisecond later, and a validator that fails a millisecond later
const settlesOk = async (value: unknown) => {
  await delay(1);
  return ok(value);
};
const failsLaterAtPath: AsyncValidator<unknown, never> = async (_value, path = []) => {
  await delay(1);
  return err([{ path, message: 'later' }]);
};

describe('abortEarly', () => {
  describe('object + abortEarly', () => {
    test('stops on first field error', () => {
      const schema = object({
        a: failWith('a failed'),
        b: failWith('b failed'),
        c: failWith('c failed'),
      });

      const result = validate({}, schema, { abortEarly: true });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(1);
        expect(result.error[0]!.message).toBe('a failed');
      }
    });

    test('collects all errors without abortEarly', () => {
      const schema = object({
        a: failWith('a failed'),
        b: failWith('b failed'),
        c: failWith('c failed'),
      });

      const result = validate({}, schema);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(3);
      }
    });

    test('strict mode reports only first extra key with abortEarly', () => {
      const schema = object({ name: required(string()) });

      const result = validate({ name: 'ok', extra1: 1, extra2: 2 }, schema, { abortEarly: true });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(1);
        expect(result.error[0]!.message).toMatch(/Unexpected field/);
      }
    });

    test('strict mode reports all extra keys without abortEarly', () => {
      const schema = object({ name: required(string()) });

      const result = validate({ name: 'ok', extra1: 1, extra2: 2 }, schema);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(2);
      }
    });

    test('happy path unaffected by abortEarly', () => {
      const schema = object({
        name: required(string()),
        age: required(number()),
      });

      const result = validate({ name: 'John', age: 30 }, schema, { abortEarly: true });
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toEqual({ name: 'John', age: 30 });
      }
    });

    test('nested objects propagate abortEarly', () => {
      const inner = object({
        x: failWith('x failed'),
        y: failWith('y failed'),
      });
      const outer = object({ nested: inner });

      const result = validate({ nested: {} }, outer, { abortEarly: true });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(1);
        expect(result.error[0]!.path).toEqual(['nested', 'x']);
      }
    });
  });

  describe('array + abortEarly', () => {
    test('stops on first item error', () => {
      const schema = array(number());

      const result = validate(['a', 'b', 'c'], schema, { abortEarly: true });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(1);
        expect(result.error[0]!.path).toEqual(['0']);
      }
    });

    test('collects all item errors without abortEarly', () => {
      const schema = array(number());

      const result = validate(['a', 'b', 'c'], schema);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(3);
      }
    });

    test('happy path unaffected by abortEarly', () => {
      const schema = array(number());

      const result = validate([1, 2, 3], schema, { abortEarly: true });
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toEqual([1, 2, 3]);
      }
    });
  });

  describe('tuple + abortEarly', () => {
    test('stops on first position error', () => {
      const schema = tuple([failWith('pos0'), failWith('pos1'), failWith('pos2')]);

      const result = validate([1, 2, 3], schema, { abortEarly: true });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(1);
        expect(result.error[0]!.message).toBe('pos0');
      }
    });

    test('collects all errors without abortEarly', () => {
      const schema = tuple([failWith('pos0'), failWith('pos1'), failWith('pos2')]);

      const result = validate([1, 2, 3], schema);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(3);
      }
    });
  });

  describe('tupleOf + abortEarly', () => {
    test('stops on first element error', () => {
      const schema = tupleOf(number(), 3);

      const result = validate(['a', 'b', 'c'], schema, { abortEarly: true });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(1);
        expect(result.error[0]!.path).toEqual(['0']);
      }
    });

    test('collects all errors without abortEarly', () => {
      const schema = tupleOf(number(), 3);

      const result = validate(['a', 'b', 'c'], schema);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(3);
      }
    });
  });

  describe('async + abortEarly', () => {
    test('sync error prevents launching new async fields', async () => {
      let asyncCalled = false;
      const asyncValidator: AsyncValidator<unknown, string> = async (value) => {
        asyncCalled = true;
        await delay(1);
        return ok(String(value));
      };

      const schema = object({
        a: failWith('sync fail'),
        b: asyncValidator,
      });

      const result = await validate({}, schema, { abortEarly: true });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(1);
        expect(result.error[0]!.message).toBe('sync fail');
      }
      expect(asyncCalled).toBe(false);
    });

    test('all-async fields launched in parallel (no sync trigger to break)', async () => {
      const schema = object({
        a: asyncString(),
        b: asyncString(),
      });

      const result = await validate({ a: 123, b: 456 }, schema, { abortEarly: true });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        // Both were launched, since no field failed now; the first in schema order is the one given
        expect(result.error.map((error) => error.path)).toEqual([['a']]);
      }
    });

    test('nested async objects propagate abortEarly', async () => {
      const inner = object({
        x: asyncString(),
        y: asyncString(),
      });
      const outer = object({ nested: inner });

      const result = await validate({ nested: { x: 123, y: 456 } }, outer, { abortEarly: true });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error.map((error) => error.path)).toEqual([['nested', 'x']]);
      }
    });
  });

  describe('validate() overloads', () => {
    test('validate(value, validator, options)', () => {
      const schema = object({ a: failWith('fail'), b: failWith('fail') });
      const result = validate({}, schema, { abortEarly: true });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(1);
      }
    });

    test('validate(value, validator, path, options)', () => {
      const schema = object({ a: failWith('fail') });
      const result = validate({}, schema, ['root'], { abortEarly: true });
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(1);
        expect(result.error[0]!.path).toEqual(['root', 'a']);
      }
    });

    test('backward compat: validate(value, validator)', () => {
      const schema = object({ a: failWith('fail'), b: failWith('fail') });
      const result = validate({}, schema);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error).toHaveLength(2);
      }
    });

    test('backward compat: validate(value, validator, path)', () => {
      const schema = object({ a: failWith('fail') });
      const result = validate({}, schema, ['root']);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]!.path).toEqual(['root', 'a']);
      }
    });
  });

  describe('validateAndFormatResult + abortEarly', () => {
    test('returns only first error with abortEarly', () => {
      const schema = object({
        a: failWith('a failed'),
        b: failWith('b failed'),
      });

      const result = validateAndFormatResult({}, schema, { abortEarly: true });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(Object.keys(result.errors)).toHaveLength(1);
      }
    });

    test('returns all errors without abortEarly', () => {
      const schema = object({
        a: failWith('a failed'),
        b: failWith('b failed'),
      });

      const result = validateAndFormatResult({}, schema);
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(Object.keys(result.errors)).toHaveLength(2);
      }
    });

    test('happy path unaffected', () => {
      const schema = object({ name: required(string()) });

      const result = validateAndFormatResult({ name: 'test' }, schema, { abortEarly: true });
      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.data).toEqual({ name: 'test' });
      }
    });

    test('async + abortEarly', async () => {
      const schema = object({
        a: asyncString(),
        b: asyncString(),
      });

      const result = await validateAndFormatResult({ a: 123, b: 456 }, schema, { abortEarly: true });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(Object.keys(result.errors)).toEqual(['a']);
      }
    });
  });

  describe('the first error of a full validation, whatever is sync or async', () => {
    const ab = object({ a: string(), b: string() });
    const failsLater: AsyncValidator<unknown, never> = async (_value, path = []) => {
      await delay(1);
      return err([{ path, message: 'later' }]);
    };
    const messages = (errors: ValidationError[]) => errors.map((error) => `${error.path.join('.')}: ${error.message}`);
    const firstErrorOf = async (value: unknown, schema: MaybeAsyncValidator<unknown, unknown>) => {
      const result = await validate(value, schema, { abortEarly: true });
      return isErr(result) ? messages(result.error) : [];
    };

    test('a union whose first member answers later gives that member’s error alone (#52)', async () => {
      expect(await firstErrorOf({}, union([failsLater, ab]))).toEqual([': later']);
      expect(await firstErrorOf({}, union([failWith('now'), ab]))).toEqual([': now']);
    });

    test('a chainAsync whose object runs after an await gives one error (#52)', async () => {
      expect(
        await firstErrorOf(
          {},
          chainAsync(async (value: unknown) => ok(value), ab),
        ),
      ).toEqual(['a: Must be a string']);
    });

    test('a union gives the first error of the first member the value fits (#53)', async () => {
      expect(await firstErrorOf({}, union([object({ n: number() }), ab]))).toEqual(['n: Must be a number']);
      expect(await firstErrorOf({}, union([ab, number()]))).toEqual(['a: Must be a string']);
      // number() is set aside for an object
      expect(await firstErrorOf({}, union([number(), ab]))).toEqual(['a: Must be a string']);
    });

    test('an object, a list or a tuple whose children answer later gives the first in schema order', async () => {
      expect(await firstErrorOf({}, object({ a: failsLater, b: failsLater }))).toEqual(['a: later']);
      expect(await firstErrorOf({}, object({ a: failsLater, b: string() }))).toEqual(['a: later']);
      expect(await firstErrorOf([1, 2, 3], array(failsLater))).toEqual(['0: later']);
      expect(await firstErrorOf([1, 2], tuple([failsLater, string()]))).toEqual(['0: later']);
      expect(await firstErrorOf([1, 2], tupleOf(failsLater, 2))).toEqual(['0: later']);
    });

    test('a validator that gives two errors at once gives the first', () => {
      const twoErrors: Validator<unknown, never> = (_value, path = []) =>
        err([
          { path, message: 'one' },
          { path, message: 'two' },
        ]);

      const result = validate('x', twoErrors, { abortEarly: true });

      expect(isErr(result) && messages(result.error)).toEqual([': one']);
    });

    test('the first error keeps its cause', () => {
      const cause = [{ path: ['inner'], message: 'why' }];
      const withCause: Validator<unknown, never> = (_value, path = []) =>
        err([
          { path, message: 'one', cause },
          { path, message: 'two' },
        ]);

      const result = validate('x', withCause, { abortEarly: true });

      expect(isErr(result) && result.error).toEqual([{ path: [], message: 'one', cause }]);
    });

    test('an app’s own validator around another, sync or after an await, gives one error', async () => {
      const around: Validator<unknown, unknown> = (value, path) => ab(value, path);
      const afterAwait: AsyncValidator<unknown, unknown> = async (value, path) => {
        await delay(1);
        return ab(value, path);
      };

      expect(await firstErrorOf({ x: {} }, object({ x: around }))).toEqual(['x.a: Must be a string']);
      expect(await firstErrorOf({ x: {} }, object({ x: afterAwait }))).toEqual(['x.a: Must be a string']);
    });

    test('is the first error a full validation lists, for each schema here', async () => {
      // Each input fails in several places, so the full validation lists more than one error
      const cases: [MaybeAsyncValidator<unknown, unknown>, unknown][] = [
        [union([failsLater, ab]), {}],
        [chainAsync(async (value: unknown) => ok(value), ab), {}],
        [union([number(), ab]), {}],
        [object({ a: failsLater, b: string(), c: ab }), {}],
        [array(union([failsLater, number()])), [{}, {}]],
      ];

      for (const [schema, input] of cases) {
        const full = await validate(input, schema);
        const first = await validate(input, schema, { abortEarly: true });
        expect(isErr(full) ? full.error.length : 0).toBeGreaterThan(1);
        expect(isErr(first) && first.error).toEqual(isErr(full) && [full.error[0]!]);
      }
    });

    test('keeps the base path given, with the options fourth', async () => {
      const result = await validate({}, union([failsLater, ab]), ['form'], { abortEarly: true });

      expect(isErr(result) && messages(result.error)).toEqual(['form: later']);
    });

    test('validateAndFormatResult gives the first error too, sync or async', async () => {
      expect(await validateAndFormatResult({}, union([failsLater, ab]), { abortEarly: true })).toEqual({
        valid: false,
        errors: { _root: 'later' },
      });
      // number() is set aside for an object
      expect(validateAndFormatResult({}, union([number(), ab]), { abortEarly: true })).toEqual({
        valid: false,
        errors: { a: 'Must be a string' },
      });
    });
  });

  describe('after an await, the built-in combinators stop early as they do before one', () => {
    // b fails now, so with abortEarly a never starts; if it started, its lookup would reject
    let lookups = 0;
    const lookupDown: AsyncValidator<unknown, never> = async () => {
      lookups += 1;
      await delay(1);
      throw new Error('lookup down');
    };
    const form: MaybeAsyncValidator<unknown, unknown> = object({ b: string(), a: lookupDown });
    const firstOf = async (schema: MaybeAsyncValidator<unknown, unknown>) => {
      lookups = 0;
      const result = await validate({ b: 1 }, schema, { abortEarly: true });
      return { errors: isErr(result) ? result.error.map((error) => error.path.join('.')) : [], lookups };
    };

    test('chainAsync() runs a step after an await with abortEarly still set', async () => {
      expect(await firstOf(chainAsync(settlesOk, form))).toEqual({ errors: ['b'], lookups: 0 });
    });

    test('chain() runs a step after one that answers later with abortEarly still set', async () => {
      expect(await firstOf(chain(settlesOk, form))).toEqual({ errors: ['b'], lookups: 0 });
    });

    test('union() runs a member after one that answers later with abortEarly still set', async () => {
      expect(await firstOf(union([failsLaterAtPath, form]))).toEqual({ errors: [''], lookups: 0 });
    });

    test('when() and whenAsync() run the branch an async predicate picks with abortEarly still set', async () => {
      expect(await firstOf(when(async () => true, form))).toEqual({ errors: ['b'], lookups: 0 });
      expect(await firstOf(whenAsync(async () => true, form))).toEqual({ errors: ['b'], lookups: 0 });
    });

    test('a validator of your own that calls another after an await does its full work', async () => {
      const yours: AsyncValidator<unknown, unknown> = async (value, path) => {
        await delay(1);
        return form(value, path);
      };

      expect(firstOf(yours)).rejects.toThrow('lookup down');
    });
  });

  describe('without abortEarly, the combinators that go on after an await run every validator', () => {
    const ab: MaybeAsyncValidator<unknown, unknown> = object({ a: string(), b: string() });
    const pathsOf = async (schema: MaybeAsyncValidator<unknown, unknown>) => {
      const result = await validate({}, schema);
      return isErr(result) ? result.error.map((error) => error.path.join('.') || error.message) : [];
    };

    test('after an abortEarly run, each gives every error of the object it runs after an await', async () => {
      await validate({}, chainAsync(settlesOk, ab), { abortEarly: true });

      expect(await pathsOf(chainAsync(settlesOk, ab))).toEqual(['a', 'b']);
      expect(await pathsOf(chain(settlesOk, ab))).toEqual(['a', 'b']);
      expect(await pathsOf(union([failsLaterAtPath, ab]))).toEqual(['later', 'a', 'b']);
      expect(await pathsOf(when(async () => true, ab))).toEqual(['a', 'b']);
      expect(await pathsOf(whenAsync(async () => true, ab))).toEqual(['a', 'b']);
    });
  });

  test('the schema entry’s _getAbortEarly() reads what _withAbortEarly() sets, and the setting is put back after', () => {
    expect(_getAbortEarly()).toBe(false);
    expect(_withAbortEarly(true, () => _getAbortEarly())).toBe(true);
    expect(_withAbortEarly(true, () => _withAbortEarly(false, () => _getAbortEarly()))).toBe(false);
    expect(_getAbortEarly()).toBe(false);
  });
});
