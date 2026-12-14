import { describe, test, expect } from 'bun:test';
import { runInNewContext } from 'node:vm';

import { costRatio } from '@tests/fixtures/cost';

import { curry } from '@/composition';
import { isErr, isOk, ok, err } from '@/result';
import { number, optional, string } from '@/schema';
import { array, oneOf, stringEnum, minItems, maxItems, notEmpty, unique } from '@/schema/array';

import type { Validator, ValidationError } from '@/schema/core';

describe('array - array validator', () => {
  // Sample item validator for testing
  const numberValidator: Validator<unknown, number> = (value) => {
    if (typeof value !== 'number') {
      const error: ValidationError = { path: [], message: 'Expected a number' };
      return err([error]);
    }
    return ok(value);
  };

  test('should pass valid arrays', () => {
    const validator = array(numberValidator);
    const result = validator([1, 2, 3]);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual([1, 2, 3]);
    }
  });

  test('should reject non-array values', () => {
    const validator = array(numberValidator);
    const invalidInputs = [null, 42, 'string', true, undefined, {}];

    for (const input of invalidInputs) {
      const result = validator(input);
      expect(isErr(result)).toBe(true);

      if (isErr(result)) {
        const error = result.error[0] || { path: [], message: '' };
        expect(error.message).toBe('Expected an array');
      }
    }
  });

  test('should validate array items and collect errors', () => {
    // Create a path-aware validator that properly uses the path parameter
    const pathAwareNumberValidator: Validator<unknown, number> = (value, path = []) => {
      if (typeof value !== 'number') {
        const error: ValidationError = { path, message: 'Expected a number' };
        return err([error]);
      }
      return ok(value);
    };

    const validator = array(pathAwareNumberValidator);
    const result = validator([1, 'two', 3, 'four']);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.length).toBe(2); // Two invalid items

      // Check that errors contain the correct paths
      const paths = result.error.map((err) => err.path);
      expect(paths).toContainEqual(['1']); // Index 1 ("two")
      expect(paths).toContainEqual(['3']); // Index 3 ("four")
    }
  });

  test('should maintain parent path in error reports', () => {
    // Create a path-aware validator that properly uses the path parameter
    const pathAwareNumberValidator: Validator<unknown, number> = (value, path = []) => {
      if (typeof value !== 'number') {
        const error: ValidationError = { path, message: 'Expected a number' };
        return err([error]);
      }
      return ok(value);
    };

    const validator = array(pathAwareNumberValidator);
    const result = validator([1, 'two'], ['items']);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.path).toEqual(['items', '1']); // Parent path + index
    }
  });

  test('should transform array items if validator transforms', () => {
    // A validator that doubles numbers
    const doubleNumberValidator: Validator<number, number> = (value) => {
      return ok(value * 2);
    };

    const validator = array(doubleNumberValidator);
    const result = validator([1, 2, 3]);

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual([2, 4, 6]);
    }
  });
});

describe('array - oneOf validator', () => {
  test('should pass values included in allowed list', () => {
    const validator = oneOf(['red', 'green', 'blue']);
    const result = validator('green');

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe('green');
    }
  });

  test('should reject values not in allowed list', () => {
    const validator = oneOf(['red', 'green', 'blue']);
    const result = validator('yellow');

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.message).toContain('Value must be one of');
    }
  });

  test('should accept custom error message', () => {
    const customMessage = 'Invalid color selection';
    const validator = oneOf(['red', 'green', 'blue'], customMessage);
    const result = validator('yellow');

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.message).toBe(customMessage);
    }
  });

  test('should work with non-string values', () => {
    const validator = oneOf([1, 2, 3]);

    // Valid case
    const validResult = validator(2);
    expect(isOk(validResult)).toBe(true);

    // Invalid case
    const invalidResult = validator(4);
    expect(isErr(invalidResult)).toBe(true);
  });

  test('should maintain path information', () => {
    const validator = oneOf(['red', 'green', 'blue']);
    const result = validator('yellow', ['theme', 'color']);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.path).toEqual(['theme', 'color']);
    }
  });

  test('matches NaN with NaN, and 0 with -0, as includes does', () => {
    expect(oneOf([NaN])(NaN)).toEqual(ok(NaN));
    expect(isOk(oneOf([0])(-0))).toBe(true);
    expect(isOk(oneOf([-0])(0))).toBe(true);
  });

  test('names its strings and numbers in its default message, as before', () => {
    expect(oneOf(['admin', 'user'])('x')).toEqual(err([{ path: [], message: 'Value must be one of: admin, user' }]));
    expect(oneOf([1, 2])(3)).toEqual(err([{ path: [], message: 'Value must be one of: 1, 2' }]));
  });

  test('names null, undefined and a symbol in its default message', () => {
    expect(oneOf<unknown>([null, undefined])(0)).toEqual(
      err([{ path: [], message: 'Value must be one of: null, undefined' }]),
    );
    const a = Symbol.for('a');
    const validator = oneOf([a, Symbol.for('b')]);
    expect(validator(Symbol.for('c'))).toEqual(
      err([{ path: [], message: 'Value must be one of: Symbol(a), Symbol(b)' }]),
    );
    expect(validator(a)).toEqual(ok(a));
  });

  test('names a hole in its list as undefined, since it matches undefined there', () => {
    const allowed: (number | undefined)[] = [1];
    allowed[2] = 2;
    const validator = oneOf(allowed);
    expect(validator(0)).toEqual(err([{ path: [], message: 'Value must be one of: 1, undefined, 2' }]));
    expect(isOk(validator(undefined))).toBe(true);
  });

  test("names a list, a function or an object String() can't convert as the expected one, and builds when its own code throws", () => {
    const trap = (): never => {
      throw new Error('the value’s own code ran');
    };
    const watched = new Proxy(
      {},
      { get: trap, getPrototypeOf: trap, has: trap, ownKeys: trap, getOwnPropertyDescriptor: trap },
    );
    const revocable = Proxy.revocable({}, {});
    revocable.revoke();
    const marker = Object.create(null);
    const validator = oneOf<unknown>([
      1,
      marker,
      [],
      { toString: trap },
      { [Symbol.toPrimitive]: trap },
      watched,
      revocable.proxy,
      Object.assign(() => 1, { toString: trap }),
    ]);
    const expected = 'the expected object';
    expect(validator(2)).toEqual(
      err([
        {
          path: [],
          message: `Value must be one of: 1, ${expected}, ${expected}, ${expected}, ${expected}, ${expected}, ${expected}, the expected function`,
        },
      ]),
    );
    expect(isOk(validator(marker))).toBe(true);
  });

  test('names a class instance that names itself by that name', () => {
    class Color {
      constructor(readonly name: string) {}
      toString(): string {
        return this.name;
      }
    }
    const validator = oneOf([new Color('RED'), new Color('GREEN')]);
    expect(validator(new Color('BLUE'))).toEqual(err([{ path: [], message: 'Value must be one of: RED, GREEN' }]));
  });

  test('names the values its list held when naming started, as join does, when naming one adds to the list', () => {
    const allowed: unknown[] = ['a'];
    const grows = {
      toString: () => {
        // Bounded, so a loop that reads the length each time ends, and the message shows it
        if (allowed.length < 5) allowed.push(grows);
        return 'grows';
      },
    };
    allowed.push(grows);
    expect(oneOf(allowed)('z')).toEqual(err([{ path: [], message: 'Value must be one of: a, grows' }]));
  });
});

describe('array - oneOf given no list', () => {
  test('throws a TypeError when it is built with anything but a list, with either message', () => {
    const notLists: unknown[] = ['admin', new Set(['a']), { length: 1, 0: 'a' }, null, undefined, 5];
    for (const notList of notLists) {
      const builds = [
        // @ts-expect-error oneOf() takes a list; a JavaScript caller can pass anything
        () => oneOf(notList),
        // @ts-expect-error the same, with a message of its own
        () => oneOf(notList, 'Pick one'),
      ];
      for (const build of builds) {
        expect(build).toThrow(TypeError);
        expect(build).toThrow('oneOf() takes a list of the allowed values');
      }
    }
  });

  test('builds for a list behind a Proxy or from another realm', () => {
    expect(isOk(oneOf(new Proxy(['a'], {}))('a'))).toBe(true);
    const foreign: unknown = runInNewContext("['a']");
    expect(Array.isArray(foreign) && isOk(oneOf(foreign)('a'))).toBe(true);
  });
});

describe('array - oneOf and stringEnum name their list as it is when a value fails', () => {
  test('a value added to the list after the build passes and is named, and one taken out is neither', () => {
    const statuses = ['pending', 'approved'];
    const status = oneOf(statuses);
    statuses.push('rejected');
    expect(status('rejected')).toEqual(ok('rejected'));
    expect(status('other')).toEqual(err([{ path: [], message: 'Value must be one of: pending, approved, rejected' }]));
    statuses.shift();
    expect(isErr(status('pending'))).toBe(true);
    expect(status('other')).toEqual(err([{ path: [], message: 'Value must be one of: approved, rejected' }]));

    const roles = ['admin', 'user'];
    const role = stringEnum(roles);
    roles.push('guest');
    expect(role('guest')).toEqual(ok('guest'));
    expect(role('other')).toEqual(err([{ path: [], message: 'Value must be one of: admin, user, guest' }]));
  });

  test('names each value once, as includes matches them, and says no value is allowed for an empty list', () => {
    const none = err([{ path: [], message: 'No value is allowed' }]);
    expect(oneOf<string>([])('x')).toEqual(none);
    expect(stringEnum([])('x')).toEqual(none);
    expect(oneOf(['a', 'a', 'b'])('x')).toEqual(err([{ path: [], message: 'Value must be one of: a, b' }]));
    expect(stringEnum(['a', 'a', 'b'])('x')).toEqual(err([{ path: [], message: 'Value must be one of: a, b' }]));
    // NaN once, and 0 and -0 as one value, named as the first of them
    expect(oneOf([NaN, Number.NaN, 0, -0, 1])(2)).toEqual(
      err([{ path: [], message: 'Value must be one of: NaN, 0, 1' }]),
    );
    // Two objects are two values, though both are named the expected object
    expect(oneOf<unknown>([[], []])(1)).toEqual(
      err([{ path: [], message: 'Value must be one of: the expected object, the expected object' }]),
    );
    // A list emptied after the build allows nothing, and says so
    const emptied = ['a'];
    const validator = oneOf(emptied);
    emptied.length = 0;
    expect(validator('a')).toEqual(none);
  });

  test("runs a value's own toString only when a value fails, never as it is built or when a value passes", () => {
    let reads = 0;
    const red = {
      toString: () => {
        reads += 1;
        return 'RED';
      },
    };
    const validator = oneOf([red]);
    expect(reads).toBe(0);
    expect(isOk(validator(red))).toBe(true);
    expect(reads).toBe(0);
    expect(validator('RED')).toEqual(err([{ path: [], message: 'Value must be one of: RED' }]));
    expect(reads).toBe(1);
    oneOf([red], 'Pick red')('RED');
    expect(reads).toBe(1);
  });
});

describe('array - oneOf and stringEnum make a message once while their list holds the same values', () => {
  test('a failing value costs about a pass through the list, not a new message, while the list holds the same values', () => {
    const list = Array.from({ length: 2000 }, (_, i) => `value-${i}`);
    const validators: readonly (readonly [string, (value: unknown) => unknown])[] = [
      ['oneOf', oneOf<unknown>(list)],
      ['stringEnum', stringEnum(list)],
    ];
    for (const [name, validator] of validators) {
      const ratio = costRatio(
        () => validator('zzz'),
        () => validator('value-1999'),
        40,
      );
      // Naming 2,000 values at each failure cost at least 18 passes through the list; a kept message 1.4 to 3.8, under
      // Bun and Node, with coverage or not
      expect([name, ratio < 6]).toEqual([name, true]);
    }
  });

  test('a list changed at an index, in its length, or holding an object, is named as it is then', () => {
    const list: unknown[] = ['a', 'b'];
    const validator = oneOf(list);
    const said = () => {
      const result = validator('z');
      return isErr(result) ? result.error[0]?.message : undefined;
    };
    expect(said()).toBe('Value must be one of: a, b');
    list[1] = 'c';
    expect(said()).toBe('Value must be one of: a, c');
    list.push('d');
    expect(said()).toBe('Value must be one of: a, c, d');
    list.length = 1;
    expect(said()).toBe('Value must be one of: a');
    // An object's name is read at each failure, so one whose name changes is named as it is then
    const color = { name: 'RED', toString: (): string => color.name };
    list.push(color);
    expect(said()).toBe('Value must be one of: a, RED');
    color.name = 'CRIMSON';
    expect(said()).toBe('Value must be one of: a, CRIMSON');
    // NaN, and 0 and -0, are the same values as includes matches them
    const numbers = [Number.NaN, 0];
    const byNumber = oneOf(numbers);
    expect(byNumber(1)).toEqual(err([{ path: [], message: 'Value must be one of: NaN, 0' }]));
    numbers[1] = -0;
    expect(byNumber(1)).toEqual(err([{ path: [], message: 'Value must be one of: NaN, 0' }]));
  });
});

describe('array - the message kept is the one made from the values it names', () => {
  test('a value whose own code changes the list while it is named is named as it was read, and the list read again', () => {
    const list: unknown[] = ['a', 'placeholder'];
    list[1] = {
      toString: () => {
        list[1] = 'b';
        return 'X';
      },
    };
    const validator = oneOf(list);
    expect(validator('z')).toEqual(err([{ path: [], message: 'Value must be one of: a, X' }]));
    expect(validator('z')).toEqual(err([{ path: [], message: 'Value must be one of: a, b' }]));
  });
});

describe('array - stringEnum given no list', () => {
  test('throws a TypeError when it is built with anything but a list, with either message, as oneOf() does', () => {
    const notLists: unknown[] = ['admin', new Set(['a']), { length: 1, 0: 'a' }, null, undefined, 5];
    for (const notList of notLists) {
      const builds = [
        // @ts-expect-error stringEnum() takes a list; a JavaScript caller can pass anything
        () => stringEnum(notList),
        // @ts-expect-error the same, with a message of its own
        () => stringEnum(notList, 'Pick a role'),
      ];
      for (const build of builds) {
        expect(build).toThrow(TypeError);
        expect(build).toThrow('stringEnum() takes a list of the allowed values');
      }
    }
  });

  test('builds for a list behind a Proxy or from another realm', () => {
    expect(isOk(stringEnum(new Proxy(['a'], {}))('a'))).toBe(true);
    const foreign: unknown = runInNewContext("['a']");
    expect(Array.isArray(foreign) && isOk(stringEnum(foreign)('a'))).toBe(true);
  });
});

describe('array - stringEnum validator', () => {
  test('has a length of 1, as every validator has, so curry() runs it on one argument', () => {
    const validator = stringEnum(['admin', 'user', 'guest']);

    expect(validator).toHaveLength(1);
    // curry() reads the length: at 1 it runs the validator on its first argument, whatever its types say
    const curried: unknown = curry(validator)('admin');
    expect(curried).toEqual(ok('admin'));
  });

  test('should pass string values in enum', () => {
    const validator = stringEnum(['admin', 'user', 'guest']);
    const result = validator('admin');

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toBe('admin');
    }
  });

  test('should reject non-string values', () => {
    const validator = stringEnum(['admin', 'user', 'guest']);
    const result = validator(123);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.message).toBe('Value must be a string');
    }
  });

  test('should reject string values not in enum', () => {
    const validator = stringEnum(['admin', 'user', 'guest']);
    const result = validator('moderator');

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.message).toContain('Value must be one of');
    }
  });

  test('should accept custom error message', () => {
    const customMessage = 'Invalid role';
    const validator = stringEnum(['admin', 'user', 'guest'], customMessage);
    const result = validator('moderator');

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.message).toBe(customMessage);
    }
  });

  test('uses a message given for every failure, a value that is no string included, and with none keeps each default', () => {
    const role = stringEnum(['admin', 'user'], 'Pick a role');
    for (const value of [42, null, undefined, {}, 'other']) {
      expect([value, role(value, ['role'])]).toEqual([value, err([{ path: ['role'], message: 'Pick a role' }])]);
    }
    expect(stringEnum(['admin', 'user'])(42)).toEqual(err([{ path: [], message: 'Value must be a string' }]));
    expect(stringEnum(['admin', 'user'])('other')).toEqual(
      err([{ path: [], message: 'Value must be one of: admin, user' }]),
    );
    expect(stringEnum(['admin', 'user'], undefined)(42)).toEqual(
      err([{ path: [], message: 'Value must be a string' }]),
    );
    // curry() reads the length: the message stays a parameter with a default
    expect(stringEnum).toHaveLength(1);
  });

  test('should maintain path information', () => {
    const validator = stringEnum(['admin', 'user', 'guest']);
    const result = validator('moderator', ['user', 'role']);

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      const error = result.error[0] || { path: [], message: '' };
      expect(error.path).toEqual(['user', 'role']);
    }
  });
});

describe('minItems', () => {
  test('should pass when array has minimum items', () => {
    const validator = minItems(2);
    const result = validator([1, 2, 3]);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual([1, 2, 3]);
    }
  });

  test('should pass when array has exactly minimum items', () => {
    const validator = minItems(3);
    const result = validator([1, 2, 3]);
    expect(isOk(result)).toBe(true);
  });

  test('should fail when array has fewer than minimum items', () => {
    const validator = minItems(3);
    const result = validator([1, 2]);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe('Array must have at least 3 items');
    }
  });

  test('should use custom error message', () => {
    const customMessage = 'Need at least 2 items';
    const validator = minItems(2, customMessage);
    const result = validator([1]);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe(customMessage);
    }
  });

  test('should include path in error', () => {
    const validator = minItems(2);
    const path = ['data', 'items'];
    const result = validator([1], path);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.path || []).toEqual(path);
    }
  });
});

describe('maxItems', () => {
  test('should pass when array has maximum items or fewer', () => {
    const validator = maxItems(3);
    const result = validator([1, 2]);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual([1, 2]);
    }
  });

  test('should pass when array has exactly maximum items', () => {
    const validator = maxItems(3);
    const result = validator([1, 2, 3]);
    expect(isOk(result)).toBe(true);
  });

  test('should fail when array has more than maximum items', () => {
    const validator = maxItems(2);
    const result = validator([1, 2, 3]);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe('Array must have at most 2 items');
    }
  });

  test('should use custom error message', () => {
    const customMessage = 'Cannot exceed 3 items';
    const validator = maxItems(3, customMessage);
    const result = validator([1, 2, 3, 4]);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe(customMessage);
    }
  });

  test('should include path in error', () => {
    const validator = maxItems(2);
    const path = ['data', 'items'];
    const result = validator([1, 2, 3], path);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.path || []).toEqual(path);
    }
  });
});

describe('notEmpty', () => {
  test('should pass when array is not empty', () => {
    const validator = notEmpty();
    const result = validator([1]);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual([1]);
    }
  });

  test('should pass with multiple items', () => {
    const validator = notEmpty();
    const result = validator([1, 2, 3]);
    expect(isOk(result)).toBe(true);
  });

  test('should fail when array is empty', () => {
    const validator = notEmpty();
    const result = validator([]);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe('Array must not be empty');
    }
  });

  test('should use custom error message', () => {
    const customMessage = 'Please provide at least one item';
    const validator = notEmpty(customMessage);
    const result = validator([]);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe(customMessage);
    }
  });

  test('should include path in error', () => {
    const validator = notEmpty();
    const path = ['data', 'items'];
    const result = validator([], path);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.path || []).toEqual(path);
    }
  });
});

describe('unique', () => {
  test('should pass when array has unique primitive values', () => {
    const validator = unique();
    const result = validator([1, 2, 3]);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual([1, 2, 3]);
    }
  });

  test('should pass with strings', () => {
    const validator = unique<string>();
    const result = validator(['a', 'b', 'c']);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual(['a', 'b', 'c']);
    }
  });

  test('should fail when array has duplicate primitive values', () => {
    const validator = unique<number>();
    const result = validator([1, 2, 2, 3]);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe('Array must contain unique values');
      expect(result.error[0]?.path || []).toEqual(['2']); // Third element (index 2) is the duplicate
    }
  });

  test('should fail with duplicate strings', () => {
    const validator = unique<string>();
    const result = validator(['apple', 'banana', 'apple']);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.path || []).toEqual(['2']);
    }
  });

  test('should work with custom key extractor for objects', () => {
    const validator = unique<{ id: number; name: string }>('Duplicate ID found', (item) => item.id);

    const validResult = validator([
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
    ]);
    expect(isOk(validResult)).toBe(true);

    const invalidResult = validator([
      { id: 1, name: 'Alice' },
      { id: 1, name: 'Charlie' }, // Same ID
    ]);
    expect(isErr(invalidResult)).toBe(true);
    if (isErr(invalidResult)) {
      expect(invalidResult.error[0]?.message || '').toBe('Duplicate ID found');
      expect(invalidResult.error[0]?.path || []).toEqual(['1']);
    }
  });

  test('should use custom error message', () => {
    const customMessage = 'Values must be unique';
    const validator = unique(customMessage);
    const result = validator([1, 1]);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.message || '').toBe(customMessage);
    }
  });

  test('should include parent path in error', () => {
    const validator = unique<number>();
    const path = ['data', 'values'];
    const result = validator([1, 2, 1], path);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error[0]?.path || []).toEqual(['data', 'values', '2']);
    }
  });

  test('should handle empty arrays', () => {
    const validator = unique();
    const result = validator([]);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual([]);
    }
  });

  test('should handle single-element arrays', () => {
    const validator = unique();
    const result = validator([42]);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual([42]);
    }
  });

  test('should detect first duplicate occurrence', () => {
    const validator = unique<number>();
    const result = validator([1, 2, 3, 2, 3]);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      // Should report index 3 (second occurrence of 2) as the first duplicate
      expect(result.error[0]?.path || []).toEqual(['3']);
    }
  });
});

describe('array - a list is read by its indexes', () => {
  // Numbers at the indexes, and methods of its own that give strings: the list is validated by what its indexes read
  const numbers = (): unknown =>
    Object.assign([1, 2], {
      entries: () =>
        [
          [0, 'a'],
          [1, 'b'],
        ].values(),
      at: () => 'a',
    });
  const notStrings = err([
    { path: ['0'], message: 'Must be a string' },
    { path: ['1'], message: 'Must be a string' },
  ]);

  test('array() validates what the indexes hold, not what an entries() of the list gives', () => {
    expect(array(string())(numbers())).toEqual(notStrings);
    expect(array(number())(numbers())).toEqual(ok([1, 2]));
  });

  test('array() does the same when its item validator is async', async () => {
    const later: Validator<unknown, unknown> = (value) => (typeof value === 'number' ? ok(value) : err([]));
    const slow = array((value: unknown, path?: string[]) => Promise.resolve(later(value, path)));
    expect(await slow(numbers())).toEqual(ok([1, 2]));
  });

  test('unique() compares what the indexes hold', () => {
    const repeated = Object.assign([1, 1], {
      entries: () =>
        [
          [0, 1],
          [1, 2],
        ].values(),
    });
    expect(unique()(repeated)).toEqual(err([{ path: ['1'], message: 'Array must contain unique values' }]));

    const distinct = Object.assign([1, 2], {
      entries: () =>
        [
          [0, 1],
          [1, 1],
        ].values(),
    });
    expect(unique()(distinct)).toEqual(ok(distinct));
  });

  // A list with no prototype has no method at all: any method read from it throws
  const bare = (first: number, second: number): number[] => {
    const list = [first, second];
    Object.setPrototypeOf(list, null);
    return list;
  };

  test('array() validates a list with no prototype', () => {
    expect(array(number())(bare(1, 2))).toEqual(ok([1, 2]));
    expect(array(string())(bare(1, 2))).toEqual(notStrings);
  });

  test('unique() compares the items of a list with no prototype', () => {
    const distinct = bare(1, 2);
    expect(unique()(distinct)).toEqual(ok(distinct));
    expect(unique()(bare(1, 1))).toEqual(err([{ path: ['1'], message: 'Array must contain unique values' }]));
  });

  test('a hole reads as undefined', () => {
    const sparse: unknown[] = [];
    sparse[1] = 'a';
    expect(array(optional(string()))(sparse)).toEqual(ok([undefined, 'a']));
  });
});
