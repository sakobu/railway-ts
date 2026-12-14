import { describe, test, expect } from 'bun:test';
import { runInNewContext } from 'node:vm';

import { isErr, isOk, ok, err, unwrap } from '@/result';
import { array } from '@/schema/array';
import {
  object,
  required,
  optional,
  nullable,
  emptyAsOptional,
  literal,
  type AsyncValidator,
  type Validator,
  type ValidationError,
} from '@/schema/core';
import { date } from '@/schema/date';
import { number } from '@/schema/number';
import { string } from '@/schema/string';
import { validate } from '@/schema/utils';

describe('core - object validator', () => {
  const stringValidator: Validator<unknown, string> = (value) => {
    if (typeof value !== 'string') {
      return err([{ path: [], message: 'Expected a string' }]);
    }
    return ok(value);
  };

  const numberValidator: Validator<unknown, number> = (value) => {
    if (typeof value !== 'number') {
      const error: ValidationError = { path: [], message: 'Expected a number' };
      return err([error]);
    }
    return ok(value);
  };

  test('should validate a valid object', () => {
    const schema = object({
      name: stringValidator,
      age: numberValidator,
    });

    const input = { name: 'John', age: 30 };
    const result = schema(input);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual(input);
    }
  });

  test('should reject non-object values', () => {
    const schema = object({
      name: stringValidator,
    });

    const invalidInputs = [null, 42, 'string', true, undefined];

    for (const input of invalidInputs) {
      const result = schema(input);
      expect(isErr(result)).toBe(true);

      if (isErr(result)) {
        expect(result.error[0]?.message || '').toContain('Expected an object');
      }
    }
  });

  test('should reject invalid field values', () => {
    const schema = object({
      name: stringValidator,
      age: numberValidator,
    });

    const input = { name: 123, age: 'thirty' };
    const result = schema(input);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.length).toBe(2);
    }
  });

  test('should reject extra fields in strict mode', () => {
    const schema = object(
      {
        name: stringValidator,
      },
      { strict: true },
    );

    const input = { name: 'John', extra: 'field' };
    const result = schema(input);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toContain('Unexpected field');
    }
  });

  test('should allow extra fields in non-strict mode', () => {
    const schema = object(
      {
        name: stringValidator,
      },
      { strict: false },
    );

    const input = { name: 'John', extra: 'field' };
    const result = schema(input);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual({ name: 'John' });
    }
  });

  test('should use default strict=true when options not provided', () => {
    const schema = object({
      name: stringValidator,
    });

    const input = { name: 'John', extra: 'field' };
    const result = schema(input);

    expect(isErr(result)).toBe(true);
  });

  test('should maintain path information', () => {
    const nestedSchema = object({
      name: (value, path = []) => {
        if (typeof value !== 'string') {
          const error: ValidationError = { path, message: 'Expected a string' };
          return err([error]);
        }
        return ok(value);
      },
    });

    const middleSchema = object({
      details: nestedSchema,
    });

    const schema = object({
      user: middleSchema,
    });

    const input = { user: { details: { name: 123 } } };
    const result = schema(input);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.path).toEqual(['user', 'details', 'name']);
    }
  });

  // toEqual ignores undefined properties, so presence is checked with toStrictEqual, Object.keys and `in`.
  describe('key presence', () => {
    const person = object({ name: required(string()), age: optional(number()) });

    test('leaves out an optional key the input does not have', () => {
      const result = person({ name: 'a' });
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toStrictEqual({ name: 'a' });
        expect(Object.keys(result.value)).toEqual(['name']);
      }
    });

    test('keeps a key the input has as undefined', () => {
      const result = person({ name: 'a', age: undefined });
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toStrictEqual({ name: 'a', age: undefined });
        expect('age' in result.value).toBe(true);
      }
    });

    test('keeps a key the input has as null, as undefined', () => {
      const result = person({ name: 'a', age: null });
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toStrictEqual({ name: 'a', age: undefined });
      }
    });

    test('writes a missing key when its validator returns a value', () => {
      const fallback: Validator<unknown, string> = (value) => ok(typeof value === 'string' ? value : 'guest');
      const result = object({ name: fallback })({});
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toStrictEqual({ name: 'guest' });
      }
    });

    test('treats a key the input inherits as missing', () => {
      const schema = object({ age: optional(number()), nick: optional(string()) });
      const result = schema(Object.create({ age: 3, nick: undefined }));
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toStrictEqual({});
      }
    });

    test('treats a missing key named like an Object.prototype member as missing', () => {
      const schema = object({ toString: optional(string()), constructor: optional(number()) });
      const result = schema({});
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        // TypeScript types `{}` as having Object.prototype's toString, so the keys are compared instead
        expect(Object.keys(result.value)).toEqual([]);
      }
    });

    test('applies the rule to nested objects', () => {
      const schema = object({ profile: optional(object({ bio: optional(string()) })) });
      const withProfile = schema({ profile: {} });
      const withoutProfile = schema({});
      expect(isOk(withProfile) && isOk(withoutProfile)).toBe(true);
      if (isOk(withProfile) && isOk(withoutProfile)) {
        expect(withProfile.value).toStrictEqual({ profile: {} });
        expect(withoutProfile.value).toStrictEqual({});
      }
    });

    test('leaves out a missing optional key with abortEarly', () => {
      const result = validate({ name: 'a' }, person, { abortEarly: true });
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toStrictEqual({ name: 'a' });
      }
    });
  });

  describe('a value that is no record', () => {
    class Address {
      city = 'LA';
    }

    /** A class that names its own type, as a number or a date library may. */
    class Place {
      city = 'LA';

      get [Symbol.toStringTag](): string {
        return 'Place';
      }
    }

    /** As a strict config object is: reading a key it doesn't hold, its type tag among them, throws. */
    const strict = <T extends object>(target: T): T =>
      new Proxy(target, {
        get(held, key) {
          if (!Reflect.has(held, key)) throw new Error(`Unknown key: ${String(key)}`);
          return Reflect.get(held, key);
        },
      });

    /** A class whose type tag can't be read. */
    class Unreadable {
      city = 'LA';

      get [Symbol.toStringTag](): string {
        throw new Error('No tag');
      }
    }

    const allOptional = object({ city: optional(string()) });
    const loose = object({ city: optional(string()) }, { strict: false });
    const expected = (path: string[]) => err([{ path, message: 'Expected an object' }]);
    const formOf = (city: string): FormData => {
      const form = new FormData();
      form.set('city', city);
      return form;
    };

    const notRecords: [string, unknown][] = [
      ['an empty list', []],
      ['a list', [1, 2, 3]],
      ['a list behind a Proxy that throws for a key it does not hold', strict([1, 2, 3])],
      ['a list from another realm', runInNewContext('[]')],
      ['a list whose prototype was set to null', Object.setPrototypeOf([], null)],
      ['a list whose prototype was set to Object.prototype', Object.setPrototypeOf([], Object.prototype)],
      ['a Date', new Date(0)],
      ['a Map', new Map([['city', 'LA']])],
      ['a Set', new Set(['LA'])],
      ['a RegExp', /la/],
      // Its fields don't count: its tag says what it is
      ['an Error with a field of its own', Object.assign(new Error('LA'), { city: 'LA' })],
      ['an instance of a class with a tag of its own', new Place()],
      // As a server action or a request handler is given them
      ['a FormData', formOf('LA')],
      ['a URLSearchParams', new URLSearchParams('city=LA')],
    ];

    test.each(notRecords)('%s fails with Expected an object, whatever its fields allow', (_, value) => {
      expect(allOptional(value)).toEqual(expected([]));
      expect(loose(value)).toEqual(expected([]));
    });

    test.each(notRecords)('%s fails at the path of the field that holds it', (_, value) => {
      const nested = object({ address: required(allOptional) });
      expect(nested({ address: value })).toEqual(expected(['address']));
    });

    test('a row given as a list fails at its own index, and the rows after it are still validated', () => {
      const rows = array(object({ city: required(string()) }));
      expect(rows([['LA'], { city: 'NYC' }, {}])).toEqual(
        err([
          { path: ['0'], message: 'Expected an object' },
          { path: ['2', 'city'], message: 'Field is required' },
        ]),
      );
      expect(validate([['LA'], {}], rows, { abortEarly: true })).toEqual(expected(['0']));
    });

    test.each<[string, unknown, { city?: string | undefined }]>([
      ['Object.create(null)', Object.assign(Object.create(null), { city: 'LA' }), { city: 'LA' }],
      ['an object literal from another realm', runInNewContext('({ city: "LA" })'), { city: 'LA' }],
      ['what JSON.parse gives', JSON.parse('{"city":"LA"}'), { city: 'LA' }],
      ['an empty object literal', {}, {}],
      // Read by its own keys, as an object literal is
      ['an instance of a class with a field', new Address(), { city: 'LA' }],
      ['an object that inherits from an object literal', Object.create({ city: 'LA' }), {}],
      ['the entries of a FormData', Object.fromEntries(formOf('LA')), { city: 'LA' }],
      ['the entries of a URLSearchParams', Object.fromEntries(new URLSearchParams('city=LA')), { city: 'LA' }],
      // As a state library hands out: a Vue reactive object, an Immer draft
      ['a Proxy around an object literal', new Proxy({ city: 'LA' }, {}), { city: 'LA' }],
      // Its tag can't be read, so it is read by its own keys
      [
        'an object literal behind a Proxy that throws for a key it does not hold',
        strict({ city: 'LA' }),
        { city: 'LA' },
      ],
      ['an instance of a class whose tag cannot be read', new Unreadable(), { city: 'LA' }],
    ])('%s is validated', (_, value, output) => {
      const result = allOptional(value);
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toStrictEqual(output);
        expect(Object.getPrototypeOf(result.value)).toBe(Object.prototype);
      }
    });
  });

  describe('a field named __proto__', () => {
    // A computed key, so the record holds a key named __proto__ of its own, as JSON.parse gives one
    const named = object({ ['__proto__']: required(string()), name: optional(string()) });
    /** The output holds `value` under a key `__proto__` of its own, and its prototype is `Object.prototype`. */
    const expectOwnProtoKey = (output: object, value: unknown): void => {
      expect(Object.getOwnPropertyDescriptor(output, '__proto__')).toEqual({
        value,
        writable: true,
        enumerable: true,
        configurable: true,
      });
      expect(Object.getPrototypeOf(output)).toBe(Object.prototype);
    };

    test('is a key of the output like any other', () => {
      const output = unwrap(named(JSON.parse('{"__proto__":"x","name":"Ada"}')));
      expectOwnProtoKey(output, 'x');
      expect(Object.keys(output).toSorted()).toEqual(['__proto__', 'name']);
    });

    test('an object validated there is held under the key, and is not the prototype of the output', () => {
      const schema = object({ ['__proto__']: required(object({ admin: required(string()) })) });
      const output = unwrap(schema(JSON.parse('{"__proto__":{"admin":"yes"}}')));
      expectOwnProtoKey(output, { admin: 'yes' });
      expect('admin' in output).toBe(false);
    });

    test('is kept when its validator is async', async () => {
      const later: AsyncValidator<unknown, string> = (value) =>
        Promise.resolve(typeof value === 'string' ? ok(value) : err([{ path: [], message: 'Expected a string' }]));
      expectOwnProtoKey(unwrap(await object({ ['__proto__']: later })(JSON.parse('{"__proto__":"x"}'))), 'x');
    });

    test('a value that fails there is reported at its path', () => {
      expect(named(JSON.parse('{"__proto__":1}'))).toEqual(err([{ path: ['__proto__'], message: 'Must be a string' }]));
    });
  });

  describe('the fields of its record', () => {
    /** A record whose one field is `name`, beside a symbol key, a key it inherits and a key it doesn't enumerate. */
    const recordWithKeysThatDontShow = (): Record<string, Validator<unknown, unknown>> => {
      const record: Record<string | symbol, Validator<unknown, unknown>> = Object.create({ inherited: string() });
      record['name'] = required(string());
      record[Symbol('symbol')] = string();
      Object.defineProperty(record, 'hidden', { value: string(), enumerable: false });
      return record;
    };

    test('are the keys Object.keys gives: a strict object takes no other key of the value', () => {
      const schema = object(recordWithKeysThatDontShow());
      expect(schema({ name: 'Ada' })).toEqual(ok({ name: 'Ada' }));
      expect(schema({ name: 'Ada', hidden: 'x' })).toEqual(
        err([{ path: ['hidden'], message: "Unexpected field: 'hidden'" }]),
      );
      expect(schema({ name: 'Ada', inherited: 'x' })).toEqual(
        err([{ path: ['inherited'], message: "Unexpected field: 'inherited'" }]),
      );
    });

    test('are the keys Object.keys gives: an object that is not strict runs those, and drops every other key', () => {
      const schema = object(recordWithKeysThatDontShow(), { strict: false });
      expect(schema({ name: 'Ada', hidden: 1, inherited: 1 })).toEqual(ok({ name: 'Ada' }));
    });

    test('are read on every run: given null in place of its record, it lets the TypeError out for every object it validates', () => {
      expect(() => object(null as never)({})).toThrow(TypeError);
      expect(() => object(null as never)({ a: 1 })).toThrow(TypeError);
      expect(object(null as never)(5)).toEqual(err([{ path: [], message: 'Expected an object' }]));
    });
  });
});

describe('core - required validator', () => {
  const stringValidator: Validator<unknown, string> = (value) => {
    if (typeof value !== 'string') {
      const error: ValidationError = { path: [], message: 'Expected a string' };
      return err([error]);
    }
    return ok(value);
  };

  test('should pass through valid values', () => {
    const validator = required(stringValidator);
    const result = validator('test');

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe('test');
    }
  });

  test('should reject undefined values', () => {
    const validator = required(stringValidator);
    const result = validator(undefined);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe('Field is required');
    }
  });

  test('should reject null values', () => {
    const validator = required(stringValidator);
    const result = validator(null);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe('Field is required');
    }
  });

  test('should use custom error message', () => {
    const customMessage = 'This field cannot be empty';
    const validator = required(stringValidator, customMessage);
    const result = validator(undefined);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe(customMessage);
    }
  });

  test('should maintain path information', () => {
    const validator = required(stringValidator);
    const result = validator(undefined, ['user', 'name']);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.path).toEqual(['user', 'name']);
    }
  });
});

describe('core - optional validator', () => {
  const stringValidator: Validator<unknown, string> = (value) => {
    if (typeof value !== 'string') {
      const error: ValidationError = { path: [], message: 'Expected a string' };
      return err([error]);
    }
    return ok(value);
  };

  test('should pass through valid values', () => {
    const validator = optional(stringValidator);
    const result = validator('test');

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe('test');
    }
  });

  test('should return undefined for undefined values', () => {
    const validator = optional(stringValidator);
    const result = validator(undefined);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBeUndefined();
    }
  });

  test('should return undefined for null values', () => {
    const validator = optional(stringValidator);
    const result = validator(null);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBeUndefined();
    }
  });

  test('should validate non-null/undefined values', () => {
    const validator = optional(stringValidator);
    const result = validator(123);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.message).toBe('Expected a string');
    }
  });

  test('should maintain path information', () => {
    // Define a validator that properly handles path parameter
    const pathAwareValidator: Validator<unknown, string> = (value, path = []) => {
      if (typeof value !== 'string') {
        const error: ValidationError = { path, message: 'Expected a string' };
        return err([error]);
      }
      return ok(value);
    };

    const validator = optional(pathAwareValidator);
    const result = validator(123, ['user', 'name']);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.path).toEqual(['user', 'name']);
    }
  });
});

describe('core - nullable validator', () => {
  test('should accept null values', () => {
    const validator = nullable();
    const result = validator(null);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBeNull();
    }
  });

  test('should reject non-null values', () => {
    const validator = nullable();
    const invalidInputs = [undefined, 42, 'string', true, [], {}, 0, false, ''];

    for (const input of invalidInputs) {
      const result = validator(input);
      expect(isErr(result)).toBe(true);

      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe('Must be null');
      }
    }
  });

  test('should use custom error message', () => {
    const customMessage = 'Value must be explicitly null';
    const validator = nullable(customMessage);
    const result = validator('not null');

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe(customMessage);
    }
  });

  test('should maintain path information', () => {
    const validator = nullable();
    const result = validator('not null', ['config', 'resetToken']);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.path).toEqual(['config', 'resetToken']);
    }
  });

  test('should work in object schemas', () => {
    const schema = object({
      deletedAt: nullable(),
      resetToken: nullable('Reset token must be null when not in use'),
    });

    const validInput = { deletedAt: null, resetToken: null };
    const result = schema(validInput);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.deletedAt).toBeNull();
      expect(result.value.resetToken).toBeNull();
    }

    const invalidInput = { deletedAt: undefined, resetToken: 'some-token' };
    const invalidResult = schema(invalidInput);

    expect(isErr(invalidResult)).toBe(true);
    if (isErr(invalidResult)) {
      expect(invalidResult.error.length).toBe(2);
    }
  });
});

describe('core - emptyAsOptional validator', () => {
  test('should treat empty string as undefined', () => {
    const validator = emptyAsOptional(string());
    const result = validator('');

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBeUndefined();
    }
  });

  test('should treat empty array as undefined', () => {
    const validator = emptyAsOptional(array(string()));
    const result = validator([]);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBeUndefined();
    }
  });

  test('should treat empty object as undefined', () => {
    const addressSchema = object({
      street: required(string()),
      city: required(string()),
    });

    const validator = emptyAsOptional(addressSchema);
    const result = validator({});

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBeUndefined();
    }
  });

  test('should pass through non-empty values', () => {
    const validator = emptyAsOptional(string());

    const result1 = validator('hello');
    expect(isOk(result1)).toBe(true);
    if (isOk(result1)) {
      expect(result1.value).toBe('hello');
    }

    const arrayValidator = emptyAsOptional(array(string()));
    const result2 = arrayValidator(['item1', 'item2']);
    expect(isOk(result2)).toBe(true);
    if (isOk(result2)) {
      expect(result2.value).toEqual(['item1', 'item2']);
    }

    const objValidator = emptyAsOptional(object({ name: required(string()) }));
    const result3 = objValidator({ name: 'John' });
    expect(isOk(result3)).toBe(true);
    if (isOk(result3)) {
      expect(result3.value).toEqual({ name: 'John' });
    }
  });

  test('should treat null as undefined', () => {
    const validator = emptyAsOptional(string());
    const result = validator(null);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBeUndefined();
    }
  });

  test('should treat undefined as undefined', () => {
    const validator = emptyAsOptional(string());
    const result = validator(undefined);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBeUndefined();
    }
  });

  test('should validate non-empty values according to underlying validator', () => {
    const validator = emptyAsOptional(string());
    const result = validator(123); // Invalid: not a string

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe('Must be a string');
    }
  });

  test('should maintain path information', () => {
    const validator = emptyAsOptional(string());
    const result = validator(123, ['user', 'bio']);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.path).toEqual(['user', 'bio']);
    }
  });

  test('should work in object schemas', () => {
    const schema = object({
      username: required(string()),
      bio: emptyAsOptional(string()),
      tags: emptyAsOptional(array(string())),
      address: emptyAsOptional(
        object({
          street: required(string()),
          city: required(string()),
        }),
      ),
    });

    // Test with all empty values
    const input1 = {
      username: 'john',
      bio: '',
      tags: [],
      address: {},
    };
    const result1 = schema(input1);

    expect(isOk(result1)).toBe(true);
    if (isOk(result1)) {
      expect(result1.value).toStrictEqual({
        username: 'john',
        bio: undefined,
        tags: undefined,
        address: undefined,
      });
    }

    // Test with non-empty values
    const input2 = {
      username: 'jane',
      bio: 'My bio',
      tags: ['tag1', 'tag2'],
      address: { street: '123 Main St', city: 'NYC' },
    };
    const result2 = schema(input2);

    expect(isOk(result2)).toBe(true);
    if (isOk(result2)) {
      expect(result2.value).toEqual({
        username: 'jane',
        bio: 'My bio',
        tags: ['tag1', 'tag2'],
        address: { street: '123 Main St', city: 'NYC' },
      });
    }
  });

  test('should distinguish between empty object and object with whitespace-only values', () => {
    const schema = object({
      data: emptyAsOptional(
        object({
          value: required(string()),
        }),
      ),
    });

    // Empty object should become undefined
    const result1 = schema({ data: {} });
    expect(isOk(result1)).toBe(true);
    if (isOk(result1)) {
      expect(result1.value.data).toBeUndefined();
    }

    // Object with properties should be validated normally
    const result2 = schema({ data: { value: '   ' } }); // Whitespace is not empty for the field itself
    expect(isOk(result2)).toBe(true);
    if (isOk(result2)) {
      expect(result2.value.data).toEqual({ value: '   ' });
    }
  });

  describe('a value that holds something', () => {
    class Sealed {
      #secret = 1;

      get secret(): number {
        return this.#secret;
      }
    }

    class Marker {}

    /** A `File` as another realm builds it: no `File` of this realm, with a type tag that says `File`. */
    const fileOfAnotherRealm = (name: string, size: number): unknown =>
      runInNewContext(
        `new (class File {
          get [Symbol.toStringTag]() { return 'File'; }
          get name() { return name; }
          get size() { return size; }
        })()`,
        { name, size },
      );

    /** A `FileList` as a browser builds one: its type tag says `FileList`, and its files are at its indexes. */
    class FileListLike {
      readonly length: number;

      constructor(files: File[]) {
        this.length = files.length;
        Object.assign(this, files);
      }

      get [Symbol.toStringTag](): string {
        return 'FileList';
      }
    }

    /** A class whose type tag can't be read. */
    class Unreadable {
      name = 'Ada';

      get [Symbol.toStringTag](): string {
        throw new Error('No tag');
      }
    }

    /** A validator that accepts anything and records what it was called with. */
    const counting = () => {
      const seen: unknown[] = [];
      const validator: Validator<unknown, unknown> = (value) => {
        seen.push(value);
        return ok(value);
      };
      return { seen, validator };
    };

    test('a blank file input, read from a FormData, is empty inside object()', () => {
      const form = new FormData();
      form.set('avatar', new File([], ''));
      const { seen, validator } = counting();
      expect(object({ avatar: emptyAsOptional(validator) })(Object.fromEntries(form))).toEqual(
        ok({ avatar: undefined }),
      );
      expect(seen).toEqual([]);
    });

    test('a Date reaches date(), and is kept', () => {
      const born = new Date(0);
      expect(emptyAsOptional(date())(born)).toEqual(ok(born));
      expect(object({ born: emptyAsOptional(date()) })({ born })).toEqual(ok({ born }));
    });

    test.each<[string, unknown]>([
      ['a Date', new Date(0)],
      ['a File', new File(['x'], 'a.txt')],
      ['a File with a name and no bytes', new File([], 'empty.txt')],
      ['a File with bytes and no name', new File(['x'], '')],
      ['a File from another realm', fileOfAnotherRealm('a.txt', 1)],
      ['a Blob', new Blob(['x'])],
      ['an empty Blob', new Blob([])],
      ['a Map', new Map()],
      ['a Set', new Set()],
      ['a URL', new URL('https://example.com')],
      ['a RegExp', /x/],
      ['an instance of a class with private fields only', new Sealed()],
      ['an instance of a class with no fields', new Marker()],
      ['a FileList with a file in it', new FileListLike([new File(['x'], 'a.txt')])],
      ['an instance of a class whose type tag cannot be read', new Unreadable()],
    ])('%s is not empty: the validator runs on it', (_, value) => {
      const { seen, validator } = counting();
      expect(emptyAsOptional(validator)(value)).toEqual(ok(value));
      expect(seen).toEqual([value]);
    });

    test.each<[string, unknown]>([
      ['an empty string', ''],
      ['an empty list', []],
      ['an empty object literal', {}],
      ['an empty object with no prototype', Object.create(null)],
      ['an empty object literal from another realm', runInNewContext('({})')],
      ['a File with no name and no bytes, as a blank file input sends', new File([], '')],
      ['a File from another realm with no name and no bytes', fileOfAnotherRealm('', 0)],
      ['an empty FileList, as input.files gives for a blank file input', new FileListLike([])],
    ])('%s is empty: the validator does not run', (_, value) => {
      const { seen, validator } = counting();
      expect(emptyAsOptional(validator)(value)).toEqual(ok(undefined));
      expect(seen).toEqual([]);
    });
  });
});

describe('core - literal validator', () => {
  const expectedObject = err([{ path: [], message: 'Value must be the expected object' }]);
  const expectedFunction = err([{ path: [], message: 'Value must be the expected function' }]);

  // Under Bun this sees a function written with a name, or bound to a const and used twice as 0.7.0 had literal(), and
  // can miss one bound and used once: tests/package/runtime.mjs says why, and its table, which runs under Node, sees
  // that one too.
  test('has no name, for a primitive and for an object', () => {
    expect(literal('active').name).toBe('');
    expect(literal({ id: 1 }).name).toBe('');
  });

  test('should validate exact string matches', () => {
    const validator = literal('active');

    // Valid case
    const validResult = validator('active');
    expect(isOk(validResult)).toBe(true);
    if (isOk(validResult)) {
      expect(validResult.value).toBe('active');
    }

    // Invalid cases
    const invalidInputs = ['Active', 'ACTIVE', 'inactive', '', ' active', 'active ', 123, true, null, undefined];
    for (const input of invalidInputs) {
      const result = validator(input);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe("Value must be 'active'");
      }
    }
  });

  test('should validate exact number matches', () => {
    const validator = literal(42);

    // Valid case
    const validResult = validator(42);
    expect(isOk(validResult)).toBe(true);
    if (isOk(validResult)) {
      expect(validResult.value).toBe(42);
    }

    // Invalid cases
    const invalidInputs = [41, 43, '42', 42.0001, -42, null, undefined];
    for (const input of invalidInputs) {
      const result = validator(input);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe("Value must be '42'");
      }
    }
  });

  test('should validate exact boolean matches', () => {
    const validator = literal(true);

    // Valid case
    const validResult = validator(true);
    expect(isOk(validResult)).toBe(true);
    if (isOk(validResult)) {
      expect(validResult.value).toBe(true);
    }

    // Invalid cases
    const invalidInputs = [false, 'true', 1, 0, null, undefined];
    for (const input of invalidInputs) {
      const result = validator(input);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe("Value must be 'true'");
      }
    }
  });

  test('should validate null literal', () => {
    const validator = literal(null);

    // Valid case
    const validResult = validator(null);
    expect(isOk(validResult)).toBe(true);
    if (isOk(validResult)) {
      expect(validResult.value).toBeNull();
    }

    // Invalid cases
    const invalidInputs = [undefined, 'null', 0, false, ''];
    for (const input of invalidInputs) {
      const result = validator(input);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe("Value must be 'null'");
      }
    }
  });

  test('should validate undefined literal', () => {
    const validator = literal(undefined);

    // Valid case
    const validResult = validator(undefined);
    expect(isOk(validResult)).toBe(true);
    if (isOk(validResult)) {
      expect(validResult.value).toBeUndefined();
    }

    // Invalid cases
    const invalidInputs = [null, 'undefined', 0, false, ''];
    for (const input of invalidInputs) {
      const result = validator(input);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe("Value must be 'undefined'");
      }
    }
  });

  test('should allow custom error message', () => {
    const customMessage = "Status must be 'pending'";
    const validator = literal('pending', customMessage);

    const result = validator('completed');
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe(customMessage);
    }
  });

  test('should include path in error', () => {
    const validator = literal('admin');
    const path = ['user', 'role'];

    const result = validator('user', path);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.path || []).toEqual(path);
    }
  });

  test('should work with discriminated unions', () => {
    // Simulating discriminated union usage
    const typeValidators = {
      text: literal('text'),
      image: literal('image'),
      video: literal('video'),
    };

    // Test each type
    expect(isOk(typeValidators.text('text'))).toBe(true);
    expect(isOk(typeValidators.image('image'))).toBe(true);
    expect(isOk(typeValidators.video('video'))).toBe(true);

    // Cross-check that they reject other values
    expect(isErr(typeValidators.text('image'))).toBe(true);
    expect(isErr(typeValidators.image('video'))).toBe(true);
    expect(isErr(typeValidators.video('text'))).toBe(true);
  });

  test('should handle empty string literal', () => {
    const validator = literal('');

    // Valid case
    const validResult = validator('');
    expect(isOk(validResult)).toBe(true);
    if (isOk(validResult)) {
      expect(validResult.value).toBe('');
    }

    // Invalid cases
    const invalidInputs = [' ', '  ', null, undefined, 0];
    for (const input of invalidInputs) {
      const result = validator(input);
      expect(isErr(result)).toBe(true);
    }
  });

  test('should handle zero literal', () => {
    const validator = literal(0);

    // Valid case
    const validResult = validator(0);
    expect(isOk(validResult)).toBe(true);
    if (isOk(validResult)) {
      expect(validResult.value).toBe(0);
    }

    // Invalid cases
    const invalidInputs = [false, '0', null, undefined, ''];
    for (const input of invalidInputs) {
      const result = validator(input);
      expect(isErr(result)).toBe(true);
    }
  });

  test('literal(NaN) accepts NaN, as oneOf([NaN]) does', () => {
    const result = literal(NaN)(NaN);
    expect(isOk(result) && Number.isNaN(result.value)).toBe(true);
  });

  test('literal(NaN) rejects a value that is no NaN, without turning it into a number', () => {
    for (const input of [1, 0, 'NaN', 'abc', undefined, null, {}, Number.POSITIVE_INFINITY]) {
      expect(literal(NaN)(input)).toEqual(err([{ path: [], message: "Value must be 'NaN'" }]));
    }
  });

  test('a literal of anything but NaN rejects NaN', () => {
    for (const expected of [1, 0, 'NaN', undefined, null, Number.POSITIVE_INFINITY]) {
      expect(isErr(literal(expected)(NaN))).toBe(true);
    }
  });

  test("0 and -0 still match each other, as they do in oneOf, and give the literal's own value", () => {
    const zero = literal(0)(-0);
    expect(isOk(zero) && Object.is(zero.value, 0)).toBe(true);
    const negativeZero = literal(-0)(0);
    expect(isOk(negativeZero) && Object.is(negativeZero.value, -0)).toBe(true);
  });

  test('literal() of a list, a function, a record with no name or any other object says the value must be the expected one', () => {
    const marker = Object.create(null);
    expect(literal(marker)({})).toEqual(expectedObject);
    expect(literal({ id: 1 })({ id: 1 })).toEqual(expectedObject);
    expect(literal([])([])).toEqual(expectedObject);
    expect(literal(new Date(0))(new Date(0))).toEqual(expectedObject);
    expect(literal(() => 1)(1)).toEqual(expectedFunction);
    expect(isOk(literal(marker)(marker))).toBe(true);
    // A boxed string is an object: it matches by reference, so the string it holds doesn't pass
    expect(literal(new Object('a'))('a')).toEqual(expectedObject);
    const foreignObject: unknown = runInNewContext('Object.create(null)');
    const foreignFunction: unknown = runInNewContext('() => 1');
    expect(literal(foreignObject)({})).toEqual(expectedObject);
    expect(literal(foreignFunction)(1)).toEqual(expectedFunction);
  });

  test('literal() of -0, false, a bigint or a symbol names it in its message, as before', () => {
    const message = (expected: unknown) => {
      const result = literal(expected)({ other: true });
      return isErr(result) ? result.error[0]?.message : undefined;
    };
    expect(message(-0)).toBe("Value must be '0'");
    expect(message(false)).toBe("Value must be 'false'");
    expect(message(1n)).toBe("Value must be '1'");
    expect(message(Symbol('s'))).toBe("Value must be 'Symbol(s)'");
  });

  test('literal() builds for an object whose own code throws, and names it the expected object', () => {
    let ran = 0;
    const trap = (): never => {
      ran += 1;
      throw new Error('the value’s own code ran');
    };
    const watched = new Proxy(
      {},
      { get: trap, getPrototypeOf: trap, has: trap, ownKeys: trap, getOwnPropertyDescriptor: trap },
    );
    const revocable = Proxy.revocable({}, {});
    revocable.revoke();
    const objects = [
      Object.create(null),
      { __proto__: null, id: 1 },
      { toString: trap },
      { [Symbol.toPrimitive]: trap },
      Object.defineProperty({}, Symbol.toStringTag, { get: trap }),
      watched,
      revocable.proxy,
    ];
    for (const expected of objects) {
      const validator = literal(expected);
      expect(validator({})).toEqual(expectedObject);
      expect(isOk(validator(expected))).toBe(true);
    }
    // A function is named by its type alone: its own toString never runs
    ran = 0;
    const fn = Object.assign(() => 1, { toString: trap });
    expect(literal(fn)(1)).toEqual(expectedFunction);
    expect(ran).toBe(0);
  });

  test('literal() of a class instance that names itself puts its name in the message', () => {
    class Color {
      constructor(readonly name: string) {}
      toString(): string {
        return this.name;
      }
    }
    const red = new Color('RED');
    expect(literal(red)('RED')).toEqual(err([{ path: [], message: "Value must be 'RED'" }]));
    expect(isOk(literal(red)(red))).toBe(true);
  });

  test('literal() names a record when a value fails, by the string it gives then, and not with a message of its own', () => {
    let reads = 0;
    const color = {
      name: 'RED',
      toString(): string {
        reads += 1;
        return this.name;
      },
    };
    const validator = literal(color);
    expect(reads).toBe(0);
    expect(isOk(validator(color))).toBe(true);
    expect(reads).toBe(0);
    expect(validator('RED')).toEqual(err([{ path: [], message: "Value must be 'RED'" }]));
    expect(reads).toBe(1);
    color.name = 'CRIMSON';
    expect(validator({})).toEqual(err([{ path: [], message: "Value must be 'CRIMSON'" }]));
    expect(reads).toBe(2);
    literal(color, 'Must be red')('RED');
    expect(reads).toBe(2);
  });

  test('literal() has a length of 1, as curry() reads it, with its message made when a value fails', () => {
    expect(literal).toHaveLength(1);
  });

  test('literal() names a record by the string String() gives it, Symbol.toPrimitive included', () => {
    const red = { [Symbol.toPrimitive]: (hint: string) => (hint === 'string' ? 'RED' : 'other') };
    expect(literal(red)('RED')).toEqual(err([{ path: [], message: "Value must be 'RED'" }]));
    // String() asks for a string, so a record's toString() goes before its valueOf()
    const five = { valueOf: () => 5, toString: () => 'FIVE' };
    expect(literal(five)(5)).toEqual(err([{ path: [], message: "Value must be 'FIVE'" }]));
  });

  test('literal() of a record that gives no name of its own, or of a URL, says the expected object', () => {
    expect(literal({ toString: () => '' })({})).toEqual(expectedObject);
    expect(literal({ toString: () => '[object Thing]' })({})).toEqual(expectedObject);
    expect(literal(new URL('https://a.example/'))({})).toEqual(expectedObject);
  });
});
