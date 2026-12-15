import { describe, test, expect } from 'bun:test';
import { runInNewContext } from 'node:vm';

import { foreignPromiseOf, thenableOf, throwingThen } from '@tests/fixtures/thenables';
import {
  cantBeNamed,
  errorWithMessage,
  foreignDOMExceptionOf,
  foreignDOMExceptionSubclassOf,
  foreignErrorOf,
} from '@tests/fixtures/thrown';

import { err, ok } from '@/result';
import { object, required } from '@/schema/core';
import { number } from '@/schema/number';
import { toStandardSchema } from '@/schema/standard';
import { string } from '@/schema/string';

import type { AsyncValidator, Validator } from '@/schema/core';
import type { StandardSchemaV1 } from '@/schema/standard';

describe('Standard Schema', () => {
  describe('toStandardSchema', () => {
    test('returns object with ~standard property', () => {
      const validator: Validator<unknown, string> = (value, path = []) =>
        typeof value === 'string' ? ok(value) : err([{ path, message: 'Expected string' }]);

      const schema = toStandardSchema(validator);
      expect(schema['~standard']).toBeDefined();
    });

    test('~standard.version is 1', () => {
      const schema = toStandardSchema(string());
      expect(schema['~standard'].version).toBe(1);
    });

    test('~standard.vendor is railway-ts', () => {
      const schema = toStandardSchema(string());
      expect(schema['~standard'].vendor).toBe('railway-ts');
    });

    test('sync validator: valid input returns { value }', () => {
      const schema = toStandardSchema(string());
      const result = schema['~standard'].validate('hello');
      expect(result).toEqual({ value: 'hello' });
    });

    test('sync validator: invalid input returns { issues }', () => {
      const schema = toStandardSchema(string());
      const result = schema['~standard'].validate(123);
      expect(result).toEqual({
        issues: [{ message: 'Must be a string', path: [] }],
      });
    });

    test('async validator: valid input returns Promise<{ value }>', async () => {
      const asyncValidator: AsyncValidator<unknown, string> = async (value, path = []) => {
        if (typeof value !== 'string') return err([{ path, message: 'Must be a string' }]);
        return ok(value);
      };

      const schema = toStandardSchema(asyncValidator);
      const result = await schema['~standard'].validate('hello');
      expect(result).toEqual({ value: 'hello' });
    });

    test('async validator: invalid input returns Promise<{ issues }>', async () => {
      const asyncValidator: AsyncValidator<unknown, string> = async (value, path = []) => {
        if (typeof value !== 'string') return err([{ path, message: 'Must be a string' }]);
        return ok(value);
      };

      const schema = toStandardSchema(asyncValidator);
      const result = await schema['~standard'].validate(42);
      expect(result).toEqual({
        issues: [{ message: 'Must be a string', path: [] }],
      });
    });

    test('error mapping: path and message propagate correctly', () => {
      const validator: Validator<unknown, string> = (_value, path = []) =>
        err([{ path: [...path, 'field'], message: 'bad value' }]);

      const schema = toStandardSchema(validator);
      const result = schema['~standard'].validate('anything');
      expect(result).toEqual({
        issues: [{ message: 'bad value', path: ['field'] }],
      });
    });

    test('nested object schema: paths propagate through issues', () => {
      const userSchema = object({
        name: required(string()),
        age: required(number()),
      });

      const schema = toStandardSchema(userSchema);
      const result = schema['~standard'].validate({ name: 123, age: 'not a number' });

      expect('issues' in result).toBe(true);
      if ('issues' in result) {
        const paths = result.issues!.map((i) => i.path);
        expect(paths).toContainEqual(['name']);
        expect(paths).toContainEqual(['age']);
      }
    });

    test('nested object schema: valid input returns { value }', () => {
      const userSchema = object({
        name: required(string()),
        age: required(number()),
      });

      const schema = toStandardSchema(userSchema);
      const result = schema['~standard'].validate({ name: 'Alice', age: 30 });

      expect(result).toEqual({
        value: { name: 'Alice', age: 30 },
      });
    });

    test('multiple validation errors are all included in issues', () => {
      const validator: Validator<unknown, unknown> = (_value, path = []) =>
        err([
          { path: [...path, 'a'], message: 'error a' },
          { path: [...path, 'b'], message: 'error b' },
        ]);

      const schema = toStandardSchema(validator);
      const result = schema['~standard'].validate({});

      expect('issues' in result).toBe(true);
      if ('issues' in result) {
        expect(result.issues).toHaveLength(2);
        expect(result.issues![0]!.message).toBe('error a');
        expect(result.issues![1]!.message).toBe('error b');
      }
    });

    test('type inference: InferOutput resolves correctly', () => {
      const userSchema = object({
        name: required(string()),
        age: required(number()),
      });

      const schema = toStandardSchema(userSchema);

      // This is a compile-time check — if it compiles, the types work
      type Output = StandardSchemaV1.InferOutput<typeof schema>;
      const _check: Output = { name: 'Alice', age: 30 };
      expect(_check).toBeDefined();
    });

    test('sync validator that throws returns issues instead of propagating', () => {
      const throwingValidator: Validator<unknown, string> = () => {
        throw new Error('unexpected boom');
      };

      const schema = toStandardSchema(throwingValidator);
      const result = schema['~standard'].validate('anything');

      expect(result).toEqual({
        issues: [{ message: 'unexpected boom' }],
      });
    });

    test('async validator that rejects returns issues instead of propagating', async () => {
      const rejectingValidator: AsyncValidator<unknown, string> = async () => {
        throw new Error('async boom');
      };

      const schema = toStandardSchema(rejectingValidator);
      const result = await schema['~standard'].validate('anything');

      expect(result).toEqual({
        issues: [{ message: 'async boom' }],
      });
    });

    test('sync validator that throws non-Error returns stringified message', () => {
      const throwingValidator: Validator<unknown, string> = () => {
        throw 'raw string error';
      };

      const schema = toStandardSchema(throwingValidator);
      const result = schema['~standard'].validate('anything');

      expect(result).toEqual({
        issues: [{ message: 'raw string error' }],
      });
    });

    // What a validator throws, for each value whose message can't be made without a throw of its own
    const unnamed = "Validator threw a value that can't be made a string";

    test('a sync validator that throws, or an async validator that rejects with a value whose message would throw, gives one issue with a fixed message', async () => {
      for (const [label, make] of cantBeNamed) {
        const sync = toStandardSchema(() => {
          throw make();
        });
        const async = toStandardSchema(async () => {
          throw make();
        });

        expect([label, sync['~standard'].validate('anything')]).toEqual([label, { issues: [{ message: unnamed }] }]);
        expect([label, await async['~standard'].validate('anything')]).toEqual([
          label,
          { issues: [{ message: unnamed }] },
        ]);
      }
    });

    test("an Error whose message is no string gives the error as String gives it, sync and async, so the issue's message is always a string", async () => {
      const cases: ReadonlyArray<readonly [unknown, string]> = [
        [{ code: 1 }, 'Error: [object Object]'],
        [undefined, 'Error'],
        [42, 'Error: 42'],
        [Object.create(null), unnamed],
      ];

      for (const [message, said] of cases) {
        const sync = toStandardSchema(() => {
          throw errorWithMessage(message);
        });
        const async = toStandardSchema(async () => {
          throw errorWithMessage(message);
        });

        expect([said, sync['~standard'].validate('anything')]).toEqual([said, { issues: [{ message: said }] }]);
        expect([said, await async['~standard'].validate('anything')]).toEqual([said, { issues: [{ message: said }] }]);
      }
    });

    test('an Error from another realm gives its message, sync and async, as one from this realm does', async () => {
      const sync = toStandardSchema(() => {
        throw foreignErrorOf('boom');
      });
      const async = toStandardSchema(async () => {
        throw foreignErrorOf('boom');
      });
      expect(sync['~standard'].validate(1)).toEqual({ issues: [{ message: 'boom' }] });
      expect(await async['~standard'].validate(1)).toEqual({ issues: [{ message: 'boom' }] });
      // One whose message is no string is named as String gives it, as one from this realm is
      const numbered = toStandardSchema(() => {
        throw runInNewContext('Object.assign(new Error("x"), { message: 42 })');
      });
      expect(numbered['~standard'].validate(1)).toEqual({ issues: [{ message: 'Error: 42' }] });
    });

    test('a DOMException from another realm gives its message, sync and async, as one from this realm does', async () => {
      const sync = toStandardSchema(() => {
        throw foreignDOMExceptionOf('The operation timed out.', 'TimeoutError');
      });
      const async = toStandardSchema(async () => {
        throw foreignDOMExceptionOf('The operation timed out.', 'TimeoutError');
      });
      expect(sync['~standard'].validate(1)).toEqual({ issues: [{ message: 'The operation timed out.' }] });
      expect(await async['~standard'].validate(1)).toEqual({ issues: [{ message: 'The operation timed out.' }] });
    });

    test('a subclass of DOMException from another realm with a tag of its own gives its message too', () => {
      const quota = toStandardSchema(() => {
        throw foreignDOMExceptionSubclassOf('The requested length exceeds 65,536 bytes', 'QuotaExceededError');
      });
      expect(quota['~standard'].validate(1)).toEqual({
        issues: [{ message: 'The requested length exceeds 65,536 bytes' }],
      });
    });

    test('awaits an answer that is a promise of another realm or a thenable, and one that rejects gives its message', async () => {
      const answering = (answer: PromiseLike<unknown>) =>
        toStandardSchema((() => answer) as unknown as AsyncValidator<unknown, string>);
      const refused = Promise.reject(new Error('refused'));
      // Handled here, so the rejection is not reported before the adapter reads it
      refused.catch(() => {});

      expect(await answering(foreignPromiseOf(ok('x')))['~standard'].validate(1)).toEqual({ value: 'x' });
      expect(await answering(thenableOf(Promise.resolve(ok('x'))))['~standard'].validate(1)).toEqual({ value: 'x' });
      expect(await answering(thenableOf(refused))['~standard'].validate(1)).toEqual({
        issues: [{ message: 'refused' }],
      });
    });

    test("an answer that can't be read as a Result gives one issue, Validator gave no Result, sync and async", async () => {
      const noResult = { issues: [{ message: 'Validator gave no Result' }] };
      const answers: unknown[] = [
        undefined,
        null,
        42,
        {},
        { ok: 'yes', value: 1 },
        { ok: 1, value: 1 },
        { ok: false, error: 'x' },
        { ok: false, error: [null] },
        { ok: false, error: [{}] },
        { ok: false, error: [{ message: 42, path: [] }] },
        { ok: false, error: [{ message: 'm', path: 'a' }] },
        { ok: false, error: [{ message: 'm', path: [] }, { path: [] }] },
      ];
      for (const answer of answers) {
        const sync = toStandardSchema((() => answer) as unknown as Validator<unknown, string>);
        const async = toStandardSchema((async () => answer) as unknown as AsyncValidator<unknown, string>);
        expect([answer, sync['~standard'].validate(1)]).toEqual([answer, noResult]);
        expect([answer, await async['~standard'].validate(1)]).toEqual([answer, noResult]);
      }
    });

    test("an issue with no path is passed on with its message, as Standard Schema's issue may have none", async () => {
      const answer = { ok: false, error: [{ message: 'Pick one' }, { message: 'Too long', path: undefined }] };
      const sync = toStandardSchema((() => answer) as unknown as Validator<unknown, string>);
      const async = toStandardSchema((async () => answer) as unknown as AsyncValidator<unknown, string>);
      const expected = { issues: [{ message: 'Pick one' }, { message: 'Too long' }] };
      expect(sync['~standard'].validate(1)).toEqual(expected);
      expect(await async['~standard'].validate(1)).toEqual(expected);
    });

    test("a then that throws as it is read is the validator's throw, and gives its message", () => {
      const schema = toStandardSchema((() => throwingThen()) as unknown as Validator<unknown, string>);
      expect(schema['~standard'].validate(1)).toEqual({ issues: [{ message: 'then' }] });
    });

    test('type inference: InferInput resolves to unknown', () => {
      const schema = toStandardSchema(string());

      // Compile-time check: input type should be unknown
      type Input = StandardSchemaV1.InferInput<typeof schema>;
      const _check: Input = 'anything' as unknown;
      expect(_check).toBeDefined();
    });
  });
});
