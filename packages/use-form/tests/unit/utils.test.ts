import { describe, test, expect } from 'bun:test';
import { createContext, runInContext, runInNewContext } from 'node:vm';

import { ROOT_ERROR_KEY } from '@railway-ts/pipelines/schema';

import {
  getValueByPath,
  setValueByPath,
  isPathAffected,
  normalizePath,
  touchedReach,
  pathsOverlap,
  collectFieldPaths,
  changedPaths,
  replacedPaths,
  outdatedBy,
  describesAny,
  deepMerge,
  deepEqual,
  errorsByPath,
  isPromiseLike,
  own,
  inputAt,
  inputsAt,
  missesItem,
} from '../../src/utils';
import { engineDomException, foreignDOMExceptions, lazyErrorClass } from '../fixtures/errors';

import type { ParentKinds } from '../../src/types';

// Shaped like a dayjs value: a date picker creates a new one on every pick
class DayjsLike {
  $d: Date;
  $y: number;
  constructor(iso: string) {
    this.$d = new Date(iso);
    this.$y = this.$d.getUTCFullYear();
  }
}

// A record built from a class, with fields the form edits
class Address {
  street = '1 Main';
  city = 'LA';
}

// Names its own type, as a number or a date library may: one value, whatever fields it holds
class Money {
  code = 1;

  get [Symbol.toStringTag](): string {
    return 'Money';
  }
}

const strings = (text: string): object => new String(text);

// Values given a type tag of their own: one value, whose fields the form doesn't read
const taggedValues = (): Record<string, unknown> =>
  Object.defineProperty({ code: 1, a: { b: 1, c: 2 } }, Symbol.toStringTag, { value: 'Money' });

const argumentsOf = function (..._: unknown[]): unknown {
  return arguments;
};

describe('getValueByPath', () => {
  test('gets top-level property', () => {
    const obj = { name: 'John', age: 30 };
    expect(getValueByPath<typeof obj, string>(obj, 'name')).toBe('John');
    expect(getValueByPath<typeof obj, number>(obj, 'age')).toBe(30);
  });

  test('gets nested property with dot notation', () => {
    const obj = { user: { name: 'John', address: { city: 'NYC' } } };
    expect(getValueByPath<typeof obj, string>(obj, 'user.name')).toBe('John');
    expect(getValueByPath<typeof obj, string>(obj, 'user.address.city')).toBe('NYC');
  });

  test('gets array element with bracket notation', () => {
    const obj = { items: ['a', 'b', 'c'] };
    expect(getValueByPath<typeof obj, string>(obj, 'items[0]')).toBe('a');
    expect(getValueByPath<typeof obj, string>(obj, 'items[2]')).toBe('c');
  });

  test('gets nested property in array element', () => {
    const obj = {
      users: [
        { name: 'John', email: 'john@example.com' },
        { name: 'Jane', email: 'jane@example.com' },
      ],
    };
    expect(getValueByPath<typeof obj, string>(obj, 'users[0].name')).toBe('John');
    expect(getValueByPath<typeof obj, string>(obj, 'users[1].email')).toBe('jane@example.com');
  });

  test('returns undefined for non-existent path', () => {
    const obj = { name: 'John' };
    expect(getValueByPath(obj, 'age')).toBeUndefined();
    expect(getValueByPath(obj, 'address.city')).toBeUndefined();
  });

  test('returns undefined for null or undefined intermediate values', () => {
    const obj = { user: null };
    expect(getValueByPath(obj, 'user.name')).toBeUndefined();
  });

  test('a path that names no field reads as a field that isn’t there: no segment, or not a string', () => {
    const obj = { name: 'John' };

    // A path that isn't a string only comes from untyped code
    for (const path of ['', '.', undefined, null, 0, {}]) expect(getValueByPath(obj, path as never)).toBeUndefined();
  });

  test.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'name.constructor', 'list.constructor'])(
    'a key the values only inherit (%s) is not read',
    (path) => {
      expect(getValueByPath({ name: 'x', list: [1] }, path)).toBeUndefined();
    },
  );

  test('an own key is read whatever kind of property it is, an own __proto__ included', () => {
    const accessor = Object.defineProperty({}, 'a', { get: () => 'got', enumerable: true });
    const parsed: Record<string, unknown> = JSON.parse('{"__proto__":{"x":1}}');

    expect(getValueByPath(accessor, 'a')).toBe('got');
    expect(getValueByPath(parsed, '__proto__.x')).toBe(1);
  });

  test('a value an object inherits reads as missing, and the value itself reads as before', () => {
    class Profile {
      first = 'Ada';

      get fullName() {
        return `${this.first} Lovelace`;
      }
    }
    const values = { p: new Profile(), when: new Date(0) };

    expect(getValueByPath(values, 'p.fullName')).toBeUndefined();
    expect(getValueByPath(values, 'when.getTime')).toBeUndefined();
    expect(getValueByPath(values, 'p.first')).toBe('Ada');
    expect(getValueByPath(values, 'p')).toBe(values.p);
    expect(getValueByPath(values, 'when')).toBe(values.when);
  });

  test('a list index and the length of a list are read as they were', () => {
    const values = { list: ['a', 'b'] };

    expect(getValueByPath(values, 'list.1')).toBe('b');
    expect(getValueByPath(values, 'list.length')).toBe(2);
  });

  test('a read lists none of the fields of a class instance, so it costs the same however many it holds', () => {
    class Model {
      city = 'NY';
      zip = '10001';
    }
    let listed = 0;
    const model = new Proxy(new Model(), {
      ownKeys: (target) => {
        listed += 1;
        return Reflect.ownKeys(target);
      },
    });
    const values = { model };

    expect(getValueByPath(values, 'model.city')).toBe('NY');
    expect(listed).toBe(0);
    expect(getValueByPath(values, 'model.street')).toBeUndefined();
    expect(listed).toBe(0);
  });

  test.each<[string, unknown, string[]]>([
    ['a string', 'abc', ['0', 'length']],
    ['a function with a field of its own', Object.assign(() => 'called', { extra: 'x' }), ['extra']],
    ['a value with a type tag of its own', new Money(), ['code']],
    ['an Error with a field of its own', Object.assign(new Error('declined'), { code: 1 }), ['code', 'message']],
    ['a Map with a field of its own', Object.assign(new Map([['a', 1]]), { code: 1 }), ['code']],
    ['a String object', strings('abc'), ['0', 'length']],
    ['a Date with a field of its own', Object.assign(new Date(0), { code: 1 }), ['code']],
  ])(
    'below %s, which the form does not look inside, nothing is read, and the value reads as it is held',
    (_, held, keys) => {
      const values = { v: held, list: [held] };

      for (const key of keys) {
        expect(getValueByPath(values, `v.${key}`)).toBeUndefined();
        expect(getValueByPath(values, `list.0.${key}`)).toBeUndefined();
        expect(inputAt(values, `v.${key}`)).toBeUndefined();
      }
      expect(getValueByPath(values, 'v')).toBe(held);
    },
  );

  test('values that are themselves a value the form does not look inside read nothing', () => {
    expect(getValueByPath(taggedValues(), 'code')).toBeUndefined();
    expect(getValueByPath(taggedValues(), 'a.b')).toBeUndefined();
  });
});

test('inputsAt reads each path, keyed by the path as given, and keeps a __proto__ path an own key', () => {
  expect(inputsAt({ address: { city: 'Oslo' }, name: 'x' }, ['address.city', 'name', 'age'])).toEqual({
    'address.city': 'Oslo',
    name: 'x',
    age: undefined,
  });
  const read = inputsAt(Object.fromEntries([['__proto__', 'x']]), ['__proto__']);
  expect(Object.entries(read)).toEqual([['__proto__', 'x']]);
  expect(Object.getPrototypeOf(read)).toBe(Object.prototype);
});

test('a field validator’s input at a path with no segment is the whole of the values, where the reader finds none', () => {
  const values = { name: 'x' };

  for (const path of ['', '.']) {
    expect(inputAt(values, path)).toBe(values);
    expect(inputsAt(values, [path])).toEqual({ [path]: values });
    expect(getValueByPath(values, path)).toBeUndefined();
  }
});

describe('missesItem', () => {
  test('a write misses an item where it goes into a list with a segment that is no index of it', () => {
    const values = { items: ['a', { tags: ['x'] }], map: { '01': 'm' } };

    expect(
      [
        ['items', '01'],
        ['items', 'name'],
        ['items', '1', 'tags', '00'],
        ['items', '00'],
      ].map((path) => missesItem(values, path)),
    ).toEqual([true, true, true, true]);
    expect(
      [['items', '1'], ['items', '9'], ['items', '1', 'tags', '0'], ['map', '01'], ['items']].map((path) =>
        missesItem(values, path),
      ),
    ).toEqual([false, false, false, false, false]);
  });

  test('values that are a list are one it goes into, and below a value the form doesn’t look inside nothing is', () => {
    expect([missesItem(['a'], ['01']), missesItem(['a'], ['0'])]).toEqual([true, false]);
    expect([missesItem({ name: 'Ada' }, ['name', '01']), missesItem({ due: new Date() }, ['due', '01'])]).toEqual([
      false,
      false,
    ]);
  });
});

describe('setValueByPath', () => {
  /** The values hold something other than the path's type says: a value of the wrong kind is the case. */
  const setLoose = (
    obj: Record<string, unknown>,
    path: string,
    value: unknown,
    parents?: ParentKinds,
  ): Record<string, unknown> => setValueByPath(obj, path, value, parents);

  test('an all-digit segment is the key of a plain object, and an index of a list', () => {
    expect(setValueByPath({ '42': '' }, '42', 'y')).toEqual({ '42': 'y' });
    expect(setValueByPath({ a: { '42': '' } }, 'a.42', 'y')).toEqual({ a: { '42': 'y' } });
    expect(setValueByPath({ '42': { qty: 1 } }, '42.qty', 2)).toEqual({ '42': { qty: 2 } });
    expect(setValueByPath({ '42': [{ q: 1 }, { q: 2 }] }, '42.1.q', 9)).toEqual({ '42': [{ q: 1 }, { q: 9 }] });
    expect(setValueByPath({ '42': { '7': ['a', 'b'] } }, '42.7[1]', 'z')).toEqual({ '42': { '7': ['a', 'z'] } });
    expect(setValueByPath({ list: ['a', 'b'] }, 'list.1', 'z')).toEqual({ list: ['a', 'z'] });
  });

  test('a write through an all-digit key leaves the original untouched', () => {
    const before = { '42': { qty: 1 } };
    const after = setValueByPath(before, '42.qty', 2);
    expect(before).toEqual({ '42': { qty: 1 } });
    expect(after['42']).not.toBe(before['42']);
  });

  test('a container that is not there yet is made from the next segment, as before', () => {
    expect(setValueByPath({}, 'a.0.name', 'x')).toEqual({ a: [{ name: 'x' }] });
    expect(setValueByPath({}, 'a.name', 'x')).toEqual({ a: { name: 'x' } });
  });

  test('a non-digit segment under a list is still dropped', () => {
    const result = setValueByPath({ list: ['a'] }, 'list.first', 'z');
    expect(result).toEqual({ list: ['a'] });
    expect(Object.keys(result.list)).toEqual(['0']);
  });

  test('below a value the form does not look inside, a write creates the container as for a missing parent', () => {
    // A list for an all-digit segment, an object for any other, whatever the value held
    expect(setLoose({ when: new Date(0) }, 'when.0', 'V')).toStrictEqual({ when: ['V'] });
    expect(setLoose({ tags: '' }, 'tags.0', 'V')).toStrictEqual({ tags: ['V'] });
    expect(setLoose({ tags: 'ab' }, 'tags.0', 'V')).toStrictEqual({ tags: ['V'] });
    expect(setLoose({ n: 5 }, 'n.0.x', 'V')).toStrictEqual({ n: [{ x: 'V' }] });
    expect(setLoose({ tags: 'ab' }, 'tags.x', 'V')).toStrictEqual({ tags: { x: 'V' } });
    expect(setLoose({ when: new Date(0) }, 'when.x', 'V')).toStrictEqual({ when: { x: 'V' } });
  });

  test.each<[string, object]>([
    ['a value with a type tag of its own', new Money()],
    ['an Error with a field of its own', Object.assign(new Error('declined'), { code: 1 })],
    ['a Map with a field of its own', Object.assign(new Map([['a', 1]]), { code: 1 })],
    ['a String object', strings('ab')],
    ['a function with a field of its own', Object.assign(() => 'called', { code: 1 })],
  ])('below %s, a write replaces it, as setValues does, and keeps nothing it held', (_, held) => {
    expect(setLoose({ v: held }, 'v.x', 'V')).toStrictEqual({ v: { x: 'V' } });
    expect(setLoose({ v: held }, 'v.x', 'V')).toStrictEqual(deepMerge({ v: held }, { v: { x: 'V' } }));
    expect(setLoose({ v: Object.assign(held, { inner: { y: 2 } }) }, 'v.inner.x', 'V')).toStrictEqual({
      v: { inner: { x: 'V' } },
    });
    expect(setLoose({ v: held }, 'v.0', 'V')).toStrictEqual({ v: ['V'] });
  });

  test('below a class instance with no fields of its own, a write creates the container as for a missing parent', () => {
    // Shaped like a date library's value: its state is out of its own fields
    class Instant {
      get epoch(): number {
        return 0;
      }
    }

    expect(setLoose({ at: new Instant() }, 'at.0', 'x')).toStrictEqual({ at: ['x'] });
    expect(setLoose({ at: new Instant() }, 'at.x', 'x')).toStrictEqual({ at: { x: 'x' } });
  });

  test('a class instance with fields is written into, as setValues merges into it, and takes no all-digit key', () => {
    expect(setValueByPath({ v: new Address() }, 'v.city', 'NY')).toStrictEqual({ v: { street: '1 Main', city: 'NY' } });
    expect(setLoose({ v: new Address() }, 'v.0', 'x')).toStrictEqual({ v: { street: '1 Main', city: 'LA' } });
    expect(setLoose({ v: new Address() }, 'v.01', 'x')).toStrictEqual({ v: { street: '1 Main', city: 'LA' } });
  });

  test('values that are themselves a value the form does not look inside are replaced by a write, as by setValues', () => {
    expect(setValueByPath(taggedValues(), 'code', 2)).toStrictEqual({ code: 2 });
    // The values are an object, so an all-digit key is a key of it
    expect(setValueByPath(taggedValues(), '0', 'x')).toStrictEqual({ '0': 'x' });
    expect(setValueByPath(taggedValues(), 'a.b', 9)).toStrictEqual({ a: { b: 9 } });
    expect(deepMerge(taggedValues(), { code: 2 })).toStrictEqual({ code: 2 });
    expect(deepMerge(taggedValues(), { a: { b: 9 } })).toStrictEqual({ a: { b: 9 } });
  });

  test.each(['__proto__', '__proto__.city', 'a.__proto__.b'])(
    '%s is written as an own key, and no prototype changes',
    (path) => {
      const given = { a: { keep: 1 } };
      const result = setValueByPath(given, path, 'Oslo');

      expect(Object.hasOwn(result, '__proto__') || Object.hasOwn(result.a, '__proto__')).toBe(true);
      expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
      expect(Object.getPrototypeOf(result.a)).toBe(Object.prototype);
      expect(Object.getPrototypeOf(given)).toBe(Object.prototype);
      expect(Object.hasOwn(Object.prototype, 'city')).toBe(false);
      expect(Object.hasOwn(Object.prototype, 'b')).toBe(false);
      expect(given).toEqual({ a: { keep: 1 } });
    },
  );

  test('a __proto__ key the values hold is read as an own key, so a write below it keeps its siblings', () => {
    const given: Record<string, unknown> = JSON.parse('{"__proto__":{"city":"Bergen","zip":"1"}}');
    const result = setValueByPath(given, '__proto__.city', 'Oslo');

    expect(Object.getOwnPropertyDescriptor(result, '__proto__')?.value).toEqual({ city: 'Oslo', zip: '1' });
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
  });

  test('a key that is only inherited is not read: the container is made anew, from the next segment', () => {
    const result = setValueByPath({}, 'constructor.0', 'x');

    expect(Object.getOwnPropertyDescriptor(result, 'constructor')?.value).toEqual(['x']);
  });

  test('an own accessor is read, so a write next to it keeps its siblings', () => {
    const given = Object.defineProperty({ name: 'x' }, 'address', {
      get: () => ({ city: 'Oslo', zip: '0150' }),
      enumerable: true,
      configurable: true,
    });
    const result = setLoose(given, 'address.city', 'Bergen');

    expect(result).toEqual({ name: 'x', address: { city: 'Bergen', zip: '0150' } });
  });

  test('a segment under a list is its index only as JavaScript writes one: list.007 names no item, and writes nothing', () => {
    expect([setLoose({ list: ['a'] }, 'list.007', 'x'), setLoose({ list: ['a'] }, 'list.00', 'x')]).toEqual([
      { list: ['a'] },
      { list: ['a'] },
    ]);
    expect(setLoose({ list: ['a'] }, 'list.0', 'x')).toEqual({ list: ['x'] });
  });

  test('a segment with a leading zero is a key of a plain object, and a missing parent it follows is created as one', () => {
    expect([setLoose({ map: {} }, 'map.01', 'x'), setLoose({}, 'map.01', 'x')]).toEqual([
      { map: { '01': 'x' } },
      { map: { '01': 'x' } },
    ]);
  });

  test('sets top-level property', () => {
    const obj = { name: 'John', age: 30 };
    const result = setValueByPath(obj, 'name', 'Jane');
    expect(result.name).toBe('Jane');
    expect(result.age).toBe(30);
    // Original unchanged (immutability)
    expect(obj.name).toBe('John');
  });

  test('sets nested property with dot notation', () => {
    const obj = { user: { name: 'John', age: 30 } };
    const result = setValueByPath(obj, 'user.name', 'Jane');
    expect(result.user.name).toBe('Jane');
    expect(result.user.age).toBe(30);
    // Original unchanged
    expect(obj.user.name).toBe('John');
  });

  test('sets array element with bracket notation', () => {
    const obj = { items: ['a', 'b', 'c'] };
    const result = setValueByPath(obj, 'items[1]', 'x');
    expect(result.items).toEqual(['a', 'x', 'c']);
    // Original unchanged
    expect(obj.items).toEqual(['a', 'b', 'c']);
  });

  test('sets nested property in array element', () => {
    const obj = { users: [{ name: 'John' }, { name: 'Jane' }] };
    const result = setValueByPath(obj, 'users[0].name', 'Bob');
    expect(result.users[0]?.name).toBe('Bob');
    expect(result.users[1]?.name).toBe('Jane');
    // Original unchanged
    expect(obj.users[0]?.name).toBe('John');
  });

  test('creates missing intermediate objects', () => {
    const obj = {};
    const result = setValueByPath(obj, 'user.address.city', 'NYC');
    expect(result).toEqual({
      user: {
        address: {
          city: 'NYC',
        },
      },
    });
  });

  test('creates missing intermediate arrays', () => {
    const obj = {};
    const result = setValueByPath(obj, 'items[0]', 'first');
    expect(result).toEqual({
      items: ['first'],
    });
  });

  test('creates deeply nested structure', () => {
    const obj = {};
    const result = setValueByPath(obj, 'users[0].address.city', 'NYC');
    expect(result).toEqual({
      users: [{ address: { city: 'NYC' } }],
    });
  });

  test.each(['', '.'])('an empty path (%p) writes nothing and gives the object back', (path) => {
    const obj = { name: 'John' };

    expect(setValueByPath(obj, path, { age: 30 })).toBe(obj);
    expect(obj).toEqual({ name: 'John' });
  });

  test('maintains immutability at all levels', () => {
    const obj = {
      level1: {
        level2: {
          level3: 'value',
        },
      },
    };
    const result = setValueByPath(obj, 'level1.level2.level3', 'new value');

    // Check that all levels are new objects
    expect(result).not.toBe(obj);
    expect(result.level1).not.toBe(obj.level1);
    expect(result.level1.level2).not.toBe(obj.level1.level2);
    expect(obj.level1.level2.level3).toBe('value');
    expect(result.level1.level2.level3).toBe('new value');
  });

  describe('with what the schema says each parent is', () => {
    type Priced = { name?: string; prices?: Record<string, number> | null };
    type Listed = { name?: string; items?: Array<{ name: string }> };
    type Nested = { a?: unknown };

    test('a missing parent it says is an object is created as one, and an all-digit segment is its key', () => {
      const given: Priced = { name: 'x' };

      const result = setValueByPath(given, 'prices.101', 5, ['object']);

      expect(result).toEqual({ name: 'x', prices: { '101': 5 } });
      expect(Array.isArray(result.prices)).toBe(false);
    });

    test('a parent that is null is created the same way', () => {
      const priced: Priced = { prices: null };
      const listed: { items?: Array<{ name: string }> | null } = { items: null };

      const object = setValueByPath(priced, 'prices.101', 5, ['object']);
      // A null that were copied would give an object here: it is created as the list it is said to be
      const list = setValueByPath(listed, 'items.0.name', 'x', ['list', 'object']);
      // Where nothing is said, it is created from the next segment, as a missing parent is
      const unsaid = setValueByPath(listed, 'items.0.name', 'x');

      expect(object).toEqual({ prices: { '101': 5 } });
      expect(Array.isArray(object.prices)).toBe(false);
      expect(list).toEqual({ items: [{ name: 'x' }] });
      expect(Array.isArray(list.items)).toBe(true);
      expect(Array.isArray(unsaid.items)).toBe(true);
    });

    test('a missing parent it says is a list is a list, as before', () => {
      const given: Listed = {};

      const result = setValueByPath(given, 'items.0.name', 'x', ['list', 'object']);

      expect(result).toEqual({ items: [{ name: 'x' }] });
      expect(Array.isArray(result.items)).toBe(true);
    });

    test('a missing parent it says is a list, with a segment that is no index, gets nothing below it', () => {
      const given: Listed = Object.freeze({ name: 'x' });

      const result = setValueByPath(given, 'items.name', 'y', ['list']);

      expect(result).toEqual({ name: 'x', items: [] });
      expect(Object.keys(result.items ?? { missing: true })).toEqual([]);
      expect(given).toEqual({ name: 'x' });
    });

    test('where it doesn’t say, the parent comes from the next segment, as before', () => {
      const given: Nested = {};

      expect(setValueByPath(given, 'a.0.name', 'x', [undefined, undefined])).toEqual({ a: [{ name: 'x' }] });
      expect(setValueByPath(given, 'a.name', 'x', [undefined])).toEqual({ a: { name: 'x' } });
      expect(setValueByPath(given, 'a.1', 'x', [])).toEqual({ a: [undefined, 'x'] });
      // It says what the first parent is and not the second: the second comes from its next segment
      expect(setValueByPath(given, 'a.5.1', 'x', ['object'])).toEqual({ a: { '5': [undefined, 'x'] } });
    });

    test('a list or an object the form looks inside, in the values, is left as it is, whatever it says', () => {
      const tagged: { tags: Record<string, string> } = { tags: { '0': 'a' } };

      expect(setValueByPath({ prices: [1] }, 'prices.1', 5, ['object'])).toEqual({ prices: [1, 5] });
      expect(setValueByPath(tagged, 'tags.0', 'b', ['list'])).toEqual({ tags: { '0': 'b' } });
      expect(setValueByPath(tagged, 'tags.x', 'b', ['list'])).toEqual({ tags: { '0': 'a', x: 'b' } });
    });

    test('a parent that holds a value the form does not look inside is created as it says, as a missing one is', () => {
      expect(setLoose({ prices: new Money() }, 'prices.101', 5, ['object'])).toStrictEqual({ prices: { '101': 5 } });
      expect(setLoose({ items: new Set([1]) }, 'items.0', 5, ['list'])).toStrictEqual({ items: [5] });
      expect(setLoose({ items: 'ab' }, 'items.x', 5, ['list'])).toStrictEqual({ items: [] });
    });

    test('two missing parents in a row are each created as it says', () => {
      const given: Nested = {};

      expect(setValueByPath(given, 'a.5.7', 'x', ['object', 'object'])).toEqual({ a: { '5': { '7': 'x' } } });
      expect(setValueByPath(given, 'a.5.0', 'x', ['object', 'list'])).toEqual({ a: { '5': ['x'] } });
    });
  });
});

describe('touchedReach', () => {
  const touchedPaths = ['r2', 'items[0].label', 'a..b', '', '.', '__proto__', 'constructor.name', 'x.y.z', 'n.0'];
  const asked = [
    ...touchedPaths,
    'r20',
    'r',
    'items',
    'items.0',
    'items[0]',
    'items.0.label',
    'items.1',
    'a',
    'a.',
    'a..b.c',
    'x',
    'x.y',
    'x.y.z.w',
    'x.yz',
    'n',
    'n[0]',
    'constructor',
    'toString',
    'zz',
  ];

  test('has a path exactly when a touched path is at or below it, as isPathAffected says', () => {
    for (const touchedPath of touchedPaths) {
      const touched = Object.fromEntries([
        [touchedPath, true],
        ['untouched.path', false],
      ]);
      const reach = touchedReach(touched);
      for (const path of asked) {
        const affected = Object.entries(touched).some(([key, isTouched]) => isTouched && isPathAffected(key, path));
        expect([touchedPath, path, reach.has(normalizePath(path))]).toEqual([touchedPath, path, affected]);
      }
    }
  });

  test('counts only true entries', () => {
    expect([...touchedReach({ 'a.b': false, c: true })]).toEqual(['c']);
  });
});

describe('isPathAffected', () => {
  test('returns true for exact match', () => {
    expect(isPathAffected('name', 'name')).toBe(true);
    expect(isPathAffected('user.name', 'user.name')).toBe(true);
  });

  test('returns true when changePath is parent', () => {
    expect(isPathAffected('user.name', 'user')).toBe(true);
    expect(isPathAffected('user.address.city', 'user')).toBe(true);
    expect(isPathAffected('user.address.city', 'user.address')).toBe(true);
  });

  test('returns false for unrelated paths', () => {
    expect(isPathAffected('name', 'email')).toBe(false);
    expect(isPathAffected('user.name', 'user.email')).toBe(false);
    expect(isPathAffected('address.city', 'user.city')).toBe(false);
  });

  test('handles bracket notation', () => {
    expect(isPathAffected('contacts[0].email', 'contacts')).toBe(true);
    expect(isPathAffected('contacts[0].email', 'contacts[0]')).toBe(true);
    expect(isPathAffected('contacts[0].email', 'contacts[0].email')).toBe(true);
    expect(isPathAffected('contacts[0].email', 'contacts[1]')).toBe(false);
  });

  test('does not consider child as affecting parent', () => {
    expect(isPathAffected('user', 'user.name')).toBe(false);
    expect(isPathAffected('address', 'address.city')).toBe(false);
  });
});

describe('pathsOverlap', () => {
  test.each([
    ['name', 'name', true],
    ['address.city', 'address', true],
    ['address', 'address.city', true],
    ['items.0.name', 'items', true],
    ['items', 'items[0].name', true],
    ['email', 'name', false],
    ['address.city', 'address.zip', false],
    ['r2', 'r20.0', false],
  ])('pathsOverlap(%p, %p) is %p', (a, b, expected) => {
    expect(pathsOverlap(a, b)).toBe(expected);
  });
});

describe('collectFieldPaths', () => {
  test('collects top-level fields', () => {
    const obj = { name: 'John', age: 30, email: 'john@example.com' };
    const paths = collectFieldPaths(obj);
    expect(paths).toContain('name');
    expect(paths).toContain('age');
    expect(paths).toContain('email');
  });

  test('collects nested object paths', () => {
    const obj = {
      user: {
        name: 'John',
        address: {
          city: 'NYC',
          zip: '10001',
        },
      },
    };
    const paths = collectFieldPaths(obj);
    expect(paths).toContain('user');
    expect(paths).toContain('user.name');
    expect(paths).toContain('user.address');
    expect(paths).toContain('user.address.city');
    expect(paths).toContain('user.address.zip');
  });

  test('collects array paths with indices', () => {
    const obj = {
      items: ['a', 'b', 'c'],
    };
    const paths = collectFieldPaths(obj);
    expect(paths).toContain('items');
    expect(paths).toContain('items.0');
    expect(paths).toContain('items.1');
    expect(paths).toContain('items.2');
  });

  test('collects nested paths in arrays', () => {
    const obj = {
      users: [
        { name: 'John', email: 'john@example.com' },
        { name: 'Jane', email: 'jane@example.com' },
      ],
    };
    const paths = collectFieldPaths(obj);
    expect(paths).toContain('users');
    expect(paths).toContain('users.0');
    expect(paths).toContain('users.0.name');
    expect(paths).toContain('users.0.email');
    expect(paths).toContain('users.1');
    expect(paths).toContain('users.1.name');
    expect(paths).toContain('users.1.email');
  });

  test('handles empty objects', () => {
    const obj = {};
    const paths = collectFieldPaths(obj);
    expect(paths).toEqual([]);
  });

  test('handles null and undefined values', () => {
    const obj = { name: 'John', address: null, phone: undefined };
    const paths = collectFieldPaths(obj);
    expect(paths).toContain('name');
    expect(paths).toContain('address');
    expect(paths).toContain('phone');
  });

  test('stops at Date objects (treats as leaf)', () => {
    const obj = { createdAt: new Date('2024-01-01') };
    const paths = collectFieldPaths(obj);
    expect(paths).toContain('createdAt');
    expect(paths.length).toBe(1);
  });

  test('stops at a File, Map or Set, and walks the fields of a class instance', () => {
    const obj = {
      avatar: new File(['a'], 'a.txt'),
      tags: new Map([['a', 1]]),
      ids: new Set([1]),
      address: new Address(),
    };
    expect(collectFieldPaths(obj)).toEqual(['avatar', 'tags', 'ids', 'address', 'address.street', 'address.city']);
  });

  test('stops at a typed array instead of listing every byte', () => {
    expect(collectFieldPaths({ bytes: new Uint8Array(3) })).toEqual(['bytes']);
  });

  test.each<[string, unknown]>([
    ['an Error', Object.assign(new Error('x'), { code: 1 })],
    ['an instance of a class with a tag of its own', new Money()],
    ['a String object', strings('ab')],
    ['an arguments object', argumentsOf('a')],
    ['an object literal with a tag of its own', { [Symbol.toStringTag]: 'Money', code: 1 }],
    ['a Date from another realm', runInNewContext('Object.assign(new Date(0), { code: 1 })')],
  ])('stops at %s with fields of its own: its type tag says it is one value', (_, value) => {
    expect(collectFieldPaths({ value })).toEqual(['value']);
  });

  test('walks the fields of a value whose own tag says Object', () => {
    const value = Object.assign(new Date(0), { [Symbol.toStringTag]: 'Object', code: 1 });
    expect(collectFieldPaths({ value })).toEqual(['value', 'value.code']);
  });

  test('lists a value that contains itself once, and a value shared by two fields under both', () => {
    const root: Record<string, unknown> = { name: 'a' };
    root.self = root;
    const shared = { x: 1 };

    expect(collectFieldPaths(root)).toEqual(['name', 'self']);
    expect(collectFieldPaths({ p: shared, q: shared })).toEqual(['p', 'p.x', 'q', 'q.x']);
  });

  test('handles complex nested structures', () => {
    const obj = {
      user: {
        name: 'John',
        contacts: [
          { type: 'email', value: 'john@example.com' },
          { type: 'phone', value: '555-1234' },
        ],
      },
    };
    const paths = collectFieldPaths(obj);
    expect(paths).toContain('user');
    expect(paths).toContain('user.name');
    expect(paths).toContain('user.contacts');
    expect(paths).toContain('user.contacts.0');
    expect(paths).toContain('user.contacts.0.type');
    expect(paths).toContain('user.contacts.0.value');
    expect(paths).toContain('user.contacts.1');
    expect(paths).toContain('user.contacts.1.type');
    expect(paths).toContain('user.contacts.1.value');
  });

  test('walks a value 50,000 levels deep without running the stack out (#101)', () => {
    let value: Record<string, unknown> = { leaf: 1 };
    for (let level = 0; level < 50_000; level += 1) value = { a: value };
    const paths = collectFieldPaths(value);
    expect(paths).toHaveLength(50_001);
    expect(paths[0]).toBe('a');
    expect(paths.at(-1)).toBe(`${'a.'.repeat(50_000)}leaf`);
  });

  test("reads a branch's entries as it meets it, before it goes into any of them", () => {
    const reads: string[] = [];
    const value = {
      get x() {
        reads.push('x');
        return {
          get y() {
            reads.push('y');
            return 1;
          },
        };
      },
      get z() {
        reads.push('z');
        return 2;
      },
    };
    expect(collectFieldPaths(value)).toEqual(['x', 'x.y', 'z']);
    expect(reads).toEqual(['x', 'z', 'y']);
  });

  test('lets the error of a getter that throws out, having read the entries before it', () => {
    const reads: string[] = [];
    const value = {
      a: {
        get b() {
          reads.push('b');
          throw new Error('getter');
        },
      },
      get c() {
        reads.push('c');
        return 1;
      },
    };
    expect(() => collectFieldPaths(value)).toThrow('getter');
    expect(reads).toEqual(['c', 'b']);
  });
});

describe('deepMerge', () => {
  test('values that are themselves a list, as fetched JSON may be, stay a list, merged into by index', () => {
    const rows: Record<string, unknown> = JSON.parse('[{"a":1,"b":2},{"c":3}]');

    expect<unknown>(deepMerge(rows, { 0: { a: 9 }, 2: 'new' })).toStrictEqual([{ a: 9, b: 2 }, { c: 3 }, 'new']);
  });

  test('into values that are a list, a key that is no index names no item, and a merge of only such keys keeps them', () => {
    const rows: Record<string, unknown> = JSON.parse('["a","b"]');

    expect<unknown>(deepMerge(rows, { '01': 'x', name: 'y', 1: 'z' })).toStrictEqual(['a', 'z']);
    expect(deepMerge(rows, { '01': 'x', name: 'y' })).toBe(rows);
  });

  test('a merge that applies no key leaves the values as they are, whatever they are', () => {
    const tagged = taggedValues();
    const plain = { a: { b: 1 } };

    expect(deepMerge(tagged, {})).toBe(tagged);
    expect(deepMerge(plain, {})).toBe(plain);
  });

  test('merges into what the target holds as its own key only, as setValueByPath writes', () => {
    class Profile {
      name = 'a';

      get meta() {
        return { inherited: true };
      }
    }

    expect<unknown>(deepMerge({ p: new Profile() }, { p: { meta: { x: 1 } } })).toEqual({
      p: { name: 'a', meta: { x: 1 } },
    });
  });

  test('shallow keys merge normally', () => {
    const target: Record<string, unknown> = { a: 1, b: 2 };
    const source = { b: 3, c: 4 };
    expect(deepMerge(target, source)).toEqual({ a: 1, b: 3, c: 4 });
  });

  test('nested objects merge recursively (partial nested update preserves sibling keys)', () => {
    const target = {
      address: { street: '123 Main', city: 'LA', zip: '10001' },
    };
    const source = { address: { city: 'NYC' } };
    const result = deepMerge(target, source);
    expect(result).toEqual({
      address: { street: '123 Main', city: 'NYC', zip: '10001' },
    });
  });

  test('arrays replace entirely', () => {
    const target = { tags: ['a', 'b', 'c'] };
    const source = { tags: ['x'] };
    expect(deepMerge(target, source)).toEqual({ tags: ['x'] });
  });

  test('Date values replace entirely', () => {
    const d1 = new Date('2024-01-01');
    const d2 = new Date('2025-06-15');
    const target = { createdAt: d1 };
    const source = { createdAt: d2 };
    expect(deepMerge(target, source)).toEqual({ createdAt: d2 });
  });

  test('null replaces an existing object', () => {
    const target = { address: { city: 'LA' } } as Record<string, unknown>;
    const source = { address: null } as Record<string, unknown>;
    expect(deepMerge(target, source)).toEqual({ address: null });
  });

  test('keys not in source are preserved', () => {
    const target = { a: 1, b: 2, c: 3 };
    const source = { b: 20 };
    expect(deepMerge(target, source)).toEqual({ a: 1, b: 20, c: 3 });
  });

  test('deeply nested merge', () => {
    const target = {
      user: {
        name: 'John',
        address: { street: '123 Main', city: 'LA', zip: '90001' },
        settings: { theme: 'dark', lang: 'en' },
      },
    };
    const source = {
      user: {
        address: { city: 'NYC' },
        settings: { theme: 'light' },
      },
    };
    expect(deepMerge(target, source)).toEqual({
      user: {
        name: 'John',
        address: { street: '123 Main', city: 'NYC', zip: '90001' },
        settings: { theme: 'light', lang: 'en' },
      },
    });
  });

  test('does not mutate target', () => {
    const target = { address: { city: 'LA' } };
    const source = { address: { city: 'NYC' } };
    deepMerge(target, source);
    expect(target.address.city).toBe('LA');
  });

  test('a File replaces the File before it', () => {
    const next = new File(['b'], 'b.txt');
    const result = deepMerge({ avatar: new File(['a'], 'a.txt') }, { avatar: next });
    expect(result.avatar).toBe(next);
  });

  test('a Map, Set or class instance replaces the value before it', () => {
    const tags = new Map([['b', 2]]);
    const ids = new Set([2]);
    const when = new DayjsLike('2025-01-01');
    const target = { tags: new Map([['a', 1]]), ids: new Set([1]), when: new DayjsLike('2024-01-01') };
    const result = deepMerge(target, { tags, ids, when });
    expect(result.tags).toBe(tags);
    expect(result.ids).toBe(ids);
    expect(result.when).toBe(when);
  });

  test('a plain object merges into the fields of a class instance, as setFieldValue on each key would', () => {
    const result = deepMerge({ address: new Address() }, { address: { city: 'NYC' } });
    expect(result).toEqual({ address: { street: '1 Main', city: 'NYC' } });
  });

  test('a plain object replaces a value the form does not look inside', () => {
    const tags = { a: 2 };
    const target: Record<string, unknown> = { tags: new Map([['a', 1]]) };
    expect(deepMerge(target, { tags }).tags).toBe(tags);
  });

  test('a plain object from another realm merges like any plain object', () => {
    // As from an iframe, node:vm, or a test runner reading JSON from Node's own fetch
    const source = runInNewContext('({ address: { city: "NYC" } })') as Record<string, unknown>;
    const result = deepMerge({ address: { street: '1 Main', city: 'LA' } }, source);
    expect(result).toEqual({ address: { street: '1 Main', city: 'NYC' } });
  });

  test('a __proto__ key in the data is skipped, so the values keep their prototype', () => {
    const source = JSON.parse('{ "name": "Ann", "__proto__": { "isAdmin": true } }') as Record<string, unknown>;
    const result: Record<string, unknown> = deepMerge({ name: '' }, source);

    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(result.isAdmin).toBeUndefined();
    expect(result).toEqual({ name: 'Ann' });
  });

  test('a class instance replaces a plain object instead of being merged into', () => {
    const when = new DayjsLike('2025-01-01');
    const target: Record<string, unknown> = { when: { $d: new Date('2024-01-01'), note: 'x' } };
    const result = deepMerge(target, { when });
    expect(result.when).toBe(when);
  });

  test('null-prototype objects merge like plain objects', () => {
    const address = Object.assign(Object.create(null) as Record<string, unknown>, { city: 'NYC' });
    const result = deepMerge({ address: { street: '1 Main', city: 'LA' } }, { address });
    expect(result).toEqual({ address: { street: '1 Main', city: 'NYC' } });
  });

  test.each<[string, object | null]>([
    ['null', null],
    ['Object.prototype', Object.prototype],
  ])('a list whose prototype was set to %s is a list: it replaces the object before it', (_, proto) => {
    const tags: unknown = Object.setPrototypeOf(['x'], proto);
    const result: Record<string, unknown> = deepMerge({ tags: { a: 1 } }, { tags });
    expect(result.tags).toBe(tags);
  });

  test('merges values 100,000 levels deep without running the stack out (#101)', () => {
    let target: Record<string, unknown> = { leaf: 1, kept: true };
    let source: Record<string, unknown> = { leaf: 2 };
    for (let level = 0; level < 100_000; level += 1) {
      target = { a: target };
      source = { a: source };
    }
    let merged: unknown = deepMerge(target, source);
    for (let level = 0; level < 100_000; level += 1) merged = (merged as Record<string, unknown>)['a'];
    expect(merged).toEqual({ leaf: 2, kept: true });
  });

  test('a value that contains itself, merged into values that do, is written as given where its merge would begin again', () => {
    const target: Record<string, unknown> = { v: 1 };
    target['self'] = target;
    const source: Record<string, unknown> = { v: 2 };
    source['self'] = source;
    const merged = deepMerge(target, source);
    expect(merged['v']).toBe(2);
    expect(merged['self']).toBe(source);
  });

  test('a source met again over a different value before it merges into each, as before', () => {
    const source: Record<string, unknown> = { x: 9 };
    source['a'] = source;
    const target: Record<string, unknown> = { a: { a: { x: 1 } } };
    const merged = deepMerge(target, source);
    expect(merged).toEqual({ x: 9, a: { x: 9, a: { x: 9, a: source } } });
  });

  test('reads each key of source, then the value before it, and merges a plain object into it before the next key', () => {
    const reads: string[] = [];
    const source = {
      get a() {
        reads.push('source.a');
        return {
          get x() {
            reads.push('source.a.x');
            return 1;
          },
        };
      },
      get b() {
        reads.push('source.b');
        return 2;
      },
    };
    const target: Record<string, unknown> = {
      get a() {
        reads.push('target.a');
        return { x: 0, y: 0 };
      },
    };
    expect(deepMerge(target, source)).toEqual({ a: { x: 1, y: 0 }, b: 2 });
    expect(reads).toEqual(['target.a', 'source.a', 'target.a', 'source.a.x', 'source.b']);
  });
});

describe('changedPaths', () => {
  const before = { name: 'a', address: { city: 'x', zip: '1' }, tags: ['a'] };

  test('lists each path where two values differ, as deepEqual compares them', () => {
    expect(changedPaths(before, { ...before, address: { city: 'y', zip: '1' } })).toEqual(['address.city']);
    expect(changedPaths(before, { ...before, tags: ['a', 'b'] })).toEqual(['tags.1']);
    expect(changedPaths(before, { ...before, tags: [] })).toEqual(['tags.0']);
    expect(changedPaths(before, structuredClone(before))).toEqual([]);
    expect(changedPaths({ when: new Date(0) }, { when: new Date(1) })).toEqual(['when']);
    expect(changedPaths({ when: new Date(0) }, { when: new Date(0) })).toEqual([]);
    expect(changedPaths({ match: /a/ }, { match: /b/ })).toEqual(['match']);
    expect(changedPaths({ list: [1] }, { list: { 0: 1 } })).toEqual(['list']);
  });

  test('a key or item only one side has is a change at each leaf inside it, even a leaf holding undefined', () => {
    expect(changedPaths({ a: 1 }, { a: 1, address: { city: 'x', zip: '1' } })).toEqual(['address.city', 'address.zip']);
    expect(changedPaths({ address: { city: 'x' } }, {})).toEqual(['address.city']);
    expect(changedPaths({ address: { city: 'x' } }, { address: { city: 'x', zip: undefined } })).toEqual([
      'address.zip',
    ]);
    expect(changedPaths({ a: 1 }, { a: 1, list: [] })).toEqual(['list']);
    expect(changedPaths({ tags: ['a'] }, { tags: ['a', { v: 1 }] })).toEqual(['tags.1.v']);
  });

  test('an object where the other side holds a leaf is a change at each leaf inside it, as a missing key is', () => {
    expect(changedPaths({ address: undefined }, { address: { city: 'Oslo' } })).toEqual(['address.city']);
    expect(changedPaths({ address: { city: 'x', zip: '1' } }, { address: undefined })).toEqual([
      'address.city',
      'address.zip',
    ]);
    expect(changedPaths({ address: null }, { address: { city: 'Oslo' } })).toEqual(['address.city']);
    expect(changedPaths({ address: undefined }, { address: {} })).toEqual(['address']);
  });

  test('a value compared by its fields that differ is a change at its own path, whole', () => {
    const priced = Object.assign(new Money(), { code: 2 });

    expect(changedPaths({ v: new Money() }, { v: priced })).toEqual(['v']);
    expect(replacedPaths({ v: new Money() }, { v: priced })).toEqual(['v']);
    expect(changedPaths({ v: new Money() }, { v: new Money() })).toEqual([]);
  });

  test('a value that contains itself is walked once', () => {
    const a: Record<string, unknown> = { name: 'a' };
    a.self = a;
    const b: Record<string, unknown> = { name: 'b' };
    b.self = b;
    expect(changedPaths(a, b)).toEqual(['name']);
    expect(changedPaths({}, { added: a })).toEqual(['added.name', 'added.self']);
  });

  test('finds no path exactly when deepEqual calls the values equal', () => {
    const pairs: [unknown, unknown][] = [
      [{ a: undefined }, {}],
      [
        [1, 2],
        [1, 2],
      ],
      [[1], [1, 2]],
      [{ d: new Date(5) }, { d: new Date(5) }],
      [{ nested: { deep: [1, { x: 1 }] } }, { nested: { deep: [1, { x: 2 }] } }],
      [{ a: undefined }, { a: { b: 1 } }],
      [Number.NaN, Number.NaN],
    ];
    for (const [a, b] of pairs) expect(changedPaths(a, b).length === 0).toBe(deepEqual(a, b));
  });
});

describe('replacedPaths', () => {
  test('replaces whole, at its own path, an error or a tagged instance whose causes or fields differ', () => {
    class Tagged {
      get [Symbol.toStringTag]() {
        return 'Tagged';
      }
      constructor(readonly inner: unknown) {}
    }
    expect(replacedPaths({ at: new Tagged({ v: 1 }) }, { at: new Tagged({ v: 2 }) })).toEqual(['at']);
    expect(replacedPaths({ at: new Tagged({ v: 1 }) }, { at: new Tagged({ v: 1 }) })).toEqual([]);
    const failure = (cause: unknown) => new Error('m', { cause });
    expect(replacedPaths({ e: failure({ code: 1 }) }, { e: failure({ code: 2 }) })).toEqual(['e']);
    expect(replacedPaths({ e: failure({ code: 1 }) }, { e: failure({ code: 1 }) })).toEqual([]);
  });

  test('lists each path where the two values part: the key itself where a value was replaced whole', () => {
    const before = { name: 'a', address: { city: 'x', zip: '1' }, tags: ['a'] };
    expect(replacedPaths(before, { ...before, address: { city: 'y', zip: '1' } })).toEqual(['address.city']);
    expect(replacedPaths(before, structuredClone(before))).toEqual([]);
    // A key or item only one side has
    expect(replacedPaths({ a: 1 }, { a: 1, address: { city: 'x', zip: '1' } })).toEqual(['address']);
    expect(replacedPaths({ address: { city: 'x' } }, {})).toEqual(['address']);
    expect(replacedPaths({ address: { city: 'x' } }, { address: { city: 'x', zip: undefined } })).toEqual([
      'address.zip',
    ]);
    expect(replacedPaths({ tags: ['a', { v: 1 }] }, { tags: ['a'] })).toEqual(['tags.1']);
    expect(replacedPaths({ tags: ['a'] }, { tags: ['a', { v: 1 }] })).toEqual(['tags.1']);
    // An object or array against a value the form doesn't look inside
    expect(replacedPaths({ address: { city: 'x' } }, { address: undefined })).toEqual(['address']);
    expect(replacedPaths({ address: undefined }, { address: { city: 'Oslo' } })).toEqual(['address']);
    expect(replacedPaths({ address: null }, { address: { city: 'Oslo' } })).toEqual(['address']);
    // An array against an object, and two other values that differ
    expect(replacedPaths({ list: [1] }, { list: { 0: 1 } })).toEqual(['list']);
    expect(replacedPaths({ when: new Date(0) }, { when: new Date(1) })).toEqual(['when']);
    expect(replacedPaths({ match: /a/ }, { match: /b/ })).toEqual(['match']);
  });

  test('finds no path exactly when deepEqual calls the values equal, and each changed path sits at or inside one', () => {
    const pairs: [unknown, unknown][] = [
      [{ a: undefined }, {}],
      [{ a: 1 }, { a: 1 }],
      [[1], [1, 2]],
      [{ d: new Date(5) }, { d: new Date(5) }],
      [{ nested: { deep: [1, { x: 1 }] } }, { nested: { deep: [1, { x: 2 }] } }],
      [{ a: undefined }, { a: { b: 1, c: [2] } }],
      [{ address: { city: 'x', zip: '1' } }, {}],
      [Number.NaN, Number.NaN],
    ];
    for (const [a, b] of pairs) {
      const replaced = replacedPaths(a, b);
      expect(replaced.length === 0).toBe(deepEqual(a, b));
      for (const changed of changedPaths(a, b)) {
        expect(replaced.some((path) => isPathAffected(changed, path))).toBe(true);
      }
    }
  });
});

describe('outdatedBy', () => {
  test('outdates the errors at, inside and above each path where the values part, at keys a cleared object lacked too', () => {
    const outdated = outdatedBy({ name: 'a', address: { city: 'Oslo' } }, { name: 'a', address: undefined });
    expect(outdated?.('address')).toBe(true);
    expect(outdated?.('address.city')).toBe(true);
    expect(outdated?.('address.zip')).toBe(true);
    expect(outdated?.('name')).toBe(false);

    const edited = outdatedBy({ address: { city: 'Oslo', zip: '1' } }, { address: { city: 'Bergen', zip: '1' } });
    expect(edited?.('address')).toBe(true);
    expect(edited?.('address.zip')).toBe(false);
  });

  test('is undefined for values equal by content, so it outdates no error', () => {
    expect(outdatedBy({ tags: ['a'] }, { tags: ['a'] })).toBeUndefined();
    expect(outdatedBy({ when: new Date(5) }, { when: new Date(5) })).toBeUndefined();
  });

  test('outdates a whole-form error with any change', () => {
    expect(outdatedBy({ name: 'a', email: 'b' }, { name: 'a', email: 'c' })?.(ROOT_ERROR_KEY)).toBe(true);
  });
});

describe('describesAny', () => {
  test('matches an error at, inside or above a path, and a whole-form error to every path', () => {
    expect(describesAny('address', ['address.city'])).toBe(true);
    expect(describesAny('address.city', ['address'])).toBe(true);
    expect(describesAny(ROOT_ERROR_KEY, ['name'])).toBe(true);
    expect(describesAny('email', ['name'])).toBe(false);
    expect(describesAny('email', [])).toBe(false);
  });
});

describe('deepEqual', () => {
  test('primitives: equal and unequal', () => {
    expect(deepEqual(1, 1)).toBe(true);
    expect(deepEqual('hello', 'hello')).toBe(true);
    expect(deepEqual(true, true)).toBe(true);
    expect(deepEqual(1, 2)).toBe(false);
    expect(deepEqual('a', 'b')).toBe(false);
    expect(deepEqual(true, false)).toBe(false);
  });

  test('Date comparison: same time and different times', () => {
    expect(deepEqual(new Date('2024-01-01'), new Date('2024-01-01'))).toBe(true);
    expect(deepEqual(new Date('2024-01-01'), new Date('2024-06-15'))).toBe(false);
  });

  test('two Dates compare by time, from another realm, under a clock fake, or with a getTime of their own', () => {
    const foreign = (iso: string): unknown => runInNewContext(`new Date(${JSON.stringify(iso)})`);
    class Odd extends Date {
      override getTime(): number {
        throw new Error('boom');
      }
    }
    const RealDate = Date;
    const a = new Date('2024-01-01');
    const sameTime = new Date('2024-01-01');
    const later = new Date('2024-06-15');

    expect(deepEqual({ when: foreign('2024-01-01') }, { when: foreign('2024-01-01') })).toBe(true);
    expect(deepEqual({ when: foreign('2024-01-01') }, { when: a })).toBe(true);
    expect(deepEqual({ when: foreign('2024-01-01') }, { when: foreign('2024-06-15') })).toBe(false);
    expect(deepEqual({ when: new Odd(0) }, { when: new Date(0) })).toBe(true);
    expect(deepEqual({ when: new Odd(0) }, { when: new Date(1) })).toBe(false);
    globalThis.Date = function FakeDate() {
      return new RealDate('2030-01-01T12:00:00.000Z');
    } as never;
    try {
      expect(deepEqual({ when: a }, { when: sameTime })).toBe(true);
      expect(deepEqual({ when: a }, { when: later })).toBe(false);
    } finally {
      globalThis.Date = RealDate;
    }
  });

  test('RegExp comparison', () => {
    expect(deepEqual(/abc/gi, /abc/gi)).toBe(true);
    expect(deepEqual(/abc/, /def/)).toBe(false);
  });

  test('nested objects', () => {
    expect(deepEqual({ a: { b: 1 } }, { a: { b: 1 } })).toBe(true);
    expect(deepEqual({ a: { b: 1 } }, { a: { b: 2 } })).toBe(false);
    expect(deepEqual({ a: { b: 1 } }, { a: { c: 1 } })).toBe(false);
  });

  test('arrays', () => {
    expect(deepEqual([1, 2, 3], [1, 2, 3])).toBe(true);
    expect(deepEqual([1, 2, 3], [1, 2, 4])).toBe(false);
    expect(deepEqual([1, 2], [1, 2, 3])).toBe(false);
  });

  test('mixed nesting', () => {
    const a = { users: [{ name: 'Alice', tags: ['admin'] }] };
    const b = { users: [{ name: 'Alice', tags: ['admin'] }] };
    const c = { users: [{ name: 'Alice', tags: ['user'] }] };
    expect(deepEqual(a, b)).toBe(true);
    expect(deepEqual(a, c)).toBe(false);
  });

  test('edge cases: null and undefined', () => {
    expect(deepEqual(null, null)).toBe(true);
    expect(deepEqual(undefined, undefined)).toBe(true);
    expect(deepEqual(null, undefined)).toBe(false);
    expect(deepEqual(null, { a: 1 })).toBe(false);
    expect(deepEqual({ a: 1 }, null)).toBe(false);
  });

  test('different types', () => {
    expect(deepEqual(1, '1')).toBe(false);
    expect(deepEqual([], {})).toBe(false);
    expect(deepEqual(0, false)).toBe(false);
    expect(deepEqual('', false)).toBe(false);
  });

  test('objects with different key counts', () => {
    expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(deepEqual({ a: 1, b: 2 }, { a: 1 })).toBe(false);
  });

  test('a non-enumerable own property counts as missing, as Object.keys lists keys', () => {
    const hidden = Object.defineProperty({ a: 1 }, 'b', { value: 2, enumerable: false });
    expect(deepEqual({ a: 1, b: 2 }, hidden)).toBe(false);
    expect(deepEqual(hidden, { a: 1, b: 2 })).toBe(false);
    expect(deepEqual(hidden, { a: 1 })).toBe(true);
  });

  test('same reference returns true', () => {
    const obj = { a: 1 };
    expect(deepEqual(obj, obj)).toBe(true);
  });

  test('Files and Blobs compare by identity', () => {
    const file = new File(['a'], 'a.txt');
    expect(deepEqual(new File(['a'], 'a.txt'), new File(['a'], 'a.txt'))).toBe(false);
    expect(deepEqual(file, file)).toBe(true);
    expect(deepEqual(new Blob(['a']), new Blob(['a']))).toBe(false);
  });

  test('objects that hide their state compare by identity', () => {
    expect(deepEqual(new Map(), new Map())).toBe(false);
    expect(deepEqual(Temporal.PlainDate.from('2024-01-01'), Temporal.PlainDate.from('2024-01-02'))).toBe(false);
  });

  test('class instances with own fields compare by content', () => {
    expect(deepEqual(new DayjsLike('2024-01-01'), new DayjsLike('2024-01-01'))).toBe(true);
    expect(deepEqual(new DayjsLike('2024-01-01'), new DayjsLike('2024-06-15'))).toBe(false);
  });

  test('null-prototype objects compare by content', () => {
    const withName = (name: string) => Object.assign(Object.create(null) as Record<string, unknown>, { name });

    expect(deepEqual(withName('a'), withName('a'))).toBe(true);
    expect(deepEqual(withName('a'), withName('b'))).toBe(false);
    expect(deepEqual(Object.create(null), Object.create(null))).toBe(true);
  });

  test('a null-prototype object equals a plain object with the same content', () => {
    const bare = Object.assign(Object.create(null) as Record<string, unknown>, { name: 'a' });

    expect(deepEqual(bare, { name: 'a' })).toBe(true);
    expect(deepEqual({ name: 'a' }, bare)).toBe(true);
  });

  test('an array never equals an object with the same keys', () => {
    expect(deepEqual({ 0: 'x' }, ['x'])).toBe(false);
    expect(deepEqual(['x'], { 0: 'x' })).toBe(false);
    expect(deepEqual({ tags: { 0: 'x' } }, { tags: ['x'] })).toBe(false);
  });

  test("an object's class doesn't count: a class instance equals a plain copy of its fields", () => {
    // setFieldValue rebuilds the objects on a field's path as plain objects
    const address = new Address();
    const copy = { ...address };

    expect(deepEqual(copy, address)).toBe(true);
    expect(deepEqual(address, copy)).toBe(true);
  });

  test('two invalid Dates are equal', () => {
    expect(deepEqual(new Date(''), new Date(''))).toBe(true);
    expect(deepEqual(new Date(''), new Date('2024-01-01'))).toBe(false);
  });

  test('an object from another realm compares by content', () => {
    expect(deepEqual(runInNewContext('({})'), {})).toBe(true);
    expect(deepEqual(runInNewContext('({ name: "a" })'), { name: 'a' })).toBe(true);
  });

  test('a Map or Set compares by identity, even with fields of its own', () => {
    class Registry extends Map<string, number> {
      label = 'x';
    }
    class Tags extends Set<string> {
      label = 'x';
    }

    expect(deepEqual(new Registry([['a', 1]]), new Registry([['b', 2]]))).toBe(false);
    expect(deepEqual(new Tags(['a']), new Tags(['b']))).toBe(false);
  });

  test('a class instance with only private fields compares by identity: it has no fields of its own to compare', () => {
    class Sealed {
      #amount: number;
      constructor(amount: number) {
        this.#amount = amount;
      }
      get amount(): number {
        return this.#amount;
      }
    }
    const one = new Sealed(1);

    expect(deepEqual(one, one)).toBe(true);
    expect(deepEqual(new Sealed(1), new Sealed(2))).toBe(false);
  });

  test('a value with a type tag of its own compares by its fields with one of its own class', () => {
    const failure = (code: number) => Object.assign(new Error('x'), { code });
    const priced = (code: number) => Object.assign(new Money(), { code });

    expect(deepEqual(failure(1), failure(1))).toBe(true);
    expect(deepEqual(failure(1), failure(2))).toBe(false);
    expect(deepEqual(new Money(), new Money())).toBe(true);
    expect(deepEqual(new Money(), priced(2))).toBe(false);
    expect(deepEqual(strings('ab'), strings('ab'))).toBe(true);
    expect(deepEqual(strings('ab'), strings('ac'))).toBe(false);
  });

  test('a value with a type tag of its own differs from a value of another class with the same fields', () => {
    class Coins {
      code = 1;
      get [Symbol.toStringTag](): string {
        return 'Money';
      }
    }

    expect(deepEqual(new Money(), new Coins())).toBe(false);
    expect(deepEqual(new Money(), { code: 1 })).toBe(false);
    expect(deepEqual({ code: 1 }, new Money())).toBe(false);
  });

  test('a value with a type tag of its own that contains itself compares without overflowing the stack', () => {
    const looped = (code: number) => {
      const money = Object.assign(new Money(), { code });
      return Object.assign(money, { self: money });
    };

    expect(deepEqual(looped(1), looped(1))).toBe(true);
    expect(deepEqual(looped(1), looped(2))).toBe(false);
  });

  test('a value with a type tag of its own and no fields of its own compares by identity', () => {
    class Instant {
      get [Symbol.toStringTag](): string {
        return 'Instant';
      }
    }
    const one = new Instant();

    expect(deepEqual(one, one)).toBe(true);
    expect(deepEqual(new Instant(), new Instant())).toBe(false);
  });

  test('typed arrays compare by identity', () => {
    const bytes = new Uint8Array([1, 2]);

    expect(deepEqual(bytes, bytes)).toBe(true);
    expect(deepEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(false);
  });

  test('values that contain themselves compare without overflowing the stack', () => {
    type TreeNode = { name: string; parent?: TreeNode; child?: TreeNode };
    const tree = (name: string): TreeNode => {
      const root: TreeNode = { name };
      root.child = { name: 'leaf', parent: root };
      return root;
    };

    expect(deepEqual(tree('a'), tree('a'))).toBe(true);
    expect(deepEqual(tree('a'), tree('b'))).toBe(false);
  });

  test('two Errors of one class compare by their messages and their own fields; their stack doesn’t count', () => {
    const coded = (message: string, code: number) => Object.assign(new Error(message), { code });

    expect(deepEqual(new Error('a'), new Error('a'))).toBe(true);
    expect(deepEqual(new Error(), new Error())).toBe(true);
    expect(deepEqual(coded('Card declined', 402), coded('Card declined', 402))).toBe(true);
    expect(deepEqual(coded('Card declined', 402), coded('Card expired', 402))).toBe(false);
    expect(deepEqual(coded('Card declined', 402), coded('Card declined', 500))).toBe(false);
    expect(deepEqual(new Error('a'), new Error('b'))).toBe(false);
    expect(deepEqual(new TypeError('a'), new Error('a'))).toBe(false);
  });

  test('two Errors compare by the cause they carry, by the same rules, one with a cause differing from one without', () => {
    expect([
      deepEqual(new Error('a', { cause: 1 }), new Error('a', { cause: 1 })),
      deepEqual(new Error('a', { cause: 1 }), new Error('a', { cause: 2 })),
      deepEqual(new Error('a', { cause: new Error('b') }), new Error('a', { cause: new Error('b') })),
      deepEqual(new Error('a', { cause: new Error('b') }), new Error('a', { cause: new Error('c') })),
      deepEqual(new Error('a', { cause: { code: 1 } }), new Error('a', { cause: { code: 1 } })),
      deepEqual(new Error('a', { cause: 1 }), new Error('a')),
      deepEqual(new Error('a'), new Error('a', { cause: undefined })),
    ]).toEqual([true, false, true, false, true, false, false]);
  });

  test('an AggregateError compares by the errors it carries, and a SuppressedError by its error and suppressed', () => {
    expect([
      deepEqual(new AggregateError([1], 'm'), new AggregateError([1], 'm')),
      deepEqual(new AggregateError([1], 'm'), new AggregateError([2], 'm')),
      deepEqual(new AggregateError([new Error('a')], 'm'), new AggregateError([new Error('a')], 'm')),
      deepEqual(new AggregateError([new Error('a')], 'm'), new AggregateError([new Error('b')], 'm')),
      deepEqual(new SuppressedError(1, 2, 'm'), new SuppressedError(1, 2, 'm')),
      deepEqual(new SuppressedError(1, 2, 'm'), new SuppressedError(3, 2, 'm')),
      deepEqual(new SuppressedError(1, 2, 'm'), new SuppressedError(1, 4, 'm')),
    ]).toEqual([true, false, true, false, true, false, false]);
  });

  test('an Error that carries itself compares without looping, and one carried by a getter differs, unread', () => {
    let reads = 0;
    const looped = (): Error => {
      const error = new Error('a');
      Object.defineProperty(error, 'cause', { value: error, writable: true, configurable: true });
      return error;
    };
    const lazyCause = (): Error =>
      Object.defineProperty(new Error('a'), 'cause', {
        get: () => {
          reads += 1;
          return 1;
        },
      });

    expect([deepEqual(looped(), looped()), deepEqual(lazyCause(), lazyCause())]).toEqual([true, false]);
    expect(reads).toBe(0);
  });

  test('two different functions compare by identity, whatever fields of their own they hold', () => {
    const add = Object.assign((x: number) => x + 1, { label: 'Currency' });
    const scale = Object.assign((x: number) => x * 100, { label: 'Currency' });

    expect([deepEqual(add, scale), deepEqual({ format: add }, { format: scale }), deepEqual(add, add)]).toEqual([
      false,
      false,
      true,
    ]);
  });

  test('an Error whose message is a getter on its prototype, as a DOMException’s is, compares by identity, and the getter doesn’t run', () => {
    let reads = 0;
    const Lazy = lazyErrorClass(() => {
      reads += 1;
      return 'lazy';
    });
    const abort = engineDomException('Aborted', 'AbortError');

    expect([
      deepEqual(abort, engineDomException('Timed out', 'TimeoutError')),
      deepEqual(abort, engineDomException('Aborted', 'AbortError')),
      deepEqual(abort, abort),
      deepEqual(new Lazy(), new Lazy()),
    ]).toEqual([false, false, true, false]);
    expect(reads).toBe(0);
  });

  test('an Error whose message is a getter but which has fields of its own compares by those fields, as in 0.19.0', () => {
    class HttpError extends Error {
      constructor(readonly status: number) {
        super();
      }
      override get message(): string {
        return `HTTP ${this.status}`;
      }
    }

    expect([
      deepEqual(new HttpError(404), new HttpError(404)),
      deepEqual(new HttpError(404), new HttpError(500)),
    ]).toEqual([true, false]);
  });

  test('two Errors whose messages are getters, their own or their prototype’s, with no fields, compare by identity, either way round', () => {
    const Lazy = lazyErrorClass(() => 'from the prototype');
    const ownGetter = (): Error => Object.defineProperty(new Lazy(), 'message', { get: () => 'own' });

    expect([
      deepEqual(ownGetter(), ownGetter()),
      deepEqual(ownGetter(), new Lazy()),
      deepEqual(new Lazy(), ownGetter()),
    ]).toEqual([false, false, false]);
  });

  test('an Error whose message is a field differs from one of its class whose message is a getter, either way round', () => {
    const Lazy = lazyErrorClass();
    // Both hold the same field of their own, so only how each holds its message tells them apart
    const lazy = Object.assign(new Lazy(), { code: 1 });
    const held = Object.assign(new Lazy(), { code: 1 });
    Object.defineProperty(held, 'message', { value: 'lazy', writable: true, configurable: true });

    expect([deepEqual(held, lazy), deepEqual(lazy, held)]).toEqual([false, false]);
  });

  test('an Error that holds its message as a field over a getter on its prototype compares by that message', () => {
    const Lazy = lazyErrorClass();
    const holding = (message: string): Error =>
      Object.defineProperty(new Lazy(), 'message', { value: message, writable: true, configurable: true });

    expect([deepEqual(holding('a'), holding('a')), deepEqual(holding('a'), holding('b'))]).toEqual([true, false]);
  });

  test('a DOMException of another realm is an Error: two that hold one message as a field compare by it', () => {
    const realm = foreignDOMExceptions();

    expect([
      deepEqual(realm.domException('a'), realm.domException('a')),
      deepEqual(realm.domException('a'), realm.domException('b')),
    ]).toEqual([true, false]);
  });

  test('a subclass of DOMException of another realm with a tag of its own is an Error; another class with a tag of its own is none', () => {
    // Each holds its message as a field: compared as Errors, two with one message are the same
    const realm = foreignDOMExceptions();

    expect([deepEqual(realm.quota('a'), realm.quota('a')), deepEqual(realm.quota('a'), realm.quota('b'))]).toEqual([
      true,
      false,
    ]);
    // Forty classes below DOMException, each with a tag of its own: it is looked for up the whole chain
    expect(Object.prototype.toString.call(realm.deepest('a'))).toBe('[object QuotaExceededError, layer 40]');
    expect([
      deepEqual(realm.deepest('a'), realm.deepest('a')),
      deepEqual(realm.deepest('a'), realm.deepest('b')),
    ]).toEqual([true, false]);
    // No DOMException on its chain: it compares as any value with a type tag of its own, here with no fields
    expect(deepEqual(realm.payment('a'), realm.payment('a'))).toBe(false);
  });

  test('a value whose own type tag is DOMException, with no DOMException on its chain, is an Error by its tag', () => {
    // It holds its message as an Error holds one, so it compares by that message only as an Error
    const tagged = (message: string): unknown =>
      Object.defineProperties(Object.create(null) as object, {
        [Symbol.toStringTag]: { value: 'DOMException' },
        message: { value: message },
      });

    expect([deepEqual(tagged('a'), tagged('a')), deepEqual(tagged('a'), tagged('b'))]).toEqual([true, false]);
  });

  test('a value tagged an Error with no message anywhere on its chain compares by its own fields', () => {
    const tagged = (code: number): unknown =>
      Object.assign(Object.create(null) as object, { [Symbol.toStringTag]: 'Error', code });

    expect([deepEqual(tagged(1), tagged(1)), deepEqual(tagged(1), tagged(2))]).toEqual([true, false]);
  });

  test('an Error subclass with a type tag of its own compares as an Error: by its message and its own fields', () => {
    class PaymentError extends Error {
      get [Symbol.toStringTag](): string {
        return 'PaymentError';
      }
    }

    expect([
      deepEqual(new PaymentError('declined'), new PaymentError('declined')),
      deepEqual(new PaymentError('declined'), new PaymentError('expired')),
    ]).toEqual([true, false]);
  });

  test('Errors of one other realm compare as Errors of this one do, and Errors of two realms differ by class', () => {
    const foreign = (code: string): unknown => runInNewContext(code);

    expect(
      deepEqual(
        foreign("Object.assign(new Error('a'), { code: 1 })"),
        foreign("Object.assign(new Error('a'), { code: 1 })"),
      ),
    ).toBe(false);
    const realm = runInNewContext('({ make: (message, code) => Object.assign(new Error(message), { code }) })') as {
      make: (message: string, code: number) => unknown;
    };
    expect(deepEqual(realm.make('a', 1), realm.make('a', 1))).toBe(true);
    expect(deepEqual(realm.make('a', 1), realm.make('b', 1))).toBe(false);
    expect(deepEqual(realm.make('a', 1), Object.assign(new Error('a'), { code: 1 }))).toBe(false);
  });

  test('an Error whose message is a getter compares by its fields only, and the getter doesn’t run', () => {
    let reads = 0;
    const withGetter = (code: number): Error =>
      Object.defineProperty(Object.assign(new Error(), { code }), 'message', {
        get: () => {
          reads += 1;
          return 'read';
        },
      });

    expect(deepEqual(withGetter(1), withGetter(1))).toBe(true);
    expect(deepEqual(withGetter(1), withGetter(2))).toBe(false);
    expect(reads).toBe(0);
  });

  test('a value with no fields whose type tag throws as it is read compares by identity, and nothing throws', () => {
    class Unreadable {
      get [Symbol.toStringTag](): string {
        throw new Error('tag');
      }
    }
    const one = new Unreadable();

    expect(deepEqual(one, new Unreadable())).toBe(false);
    expect(deepEqual(one, one)).toBe(true);
  });

  test('a value that only says it is a RegExp is none, and one that only says it is a Map compares by its fields', () => {
    class Pretends {
      constructor(
        readonly tag: string,
        readonly label = 'p',
      ) {}
      get [Symbol.toStringTag](): string {
        return this.tag;
      }
    }

    expect(deepEqual(new Pretends('RegExp'), new Pretends('RegExp'))).toBe(false);
    expect(deepEqual(new Pretends('Map'), new Pretends('Map'))).toBe(true);
    expect(deepEqual(/a/, new Pretends('RegExp'))).toBe(false);
  });

  test('two RegExps compare by source and flags, of any realm, and a subclass’s own toString doesn’t run', () => {
    let calls = 0;
    class Loud extends RegExp {
      override toString(): string {
        calls += 1;
        return super.toString();
      }
    }

    expect(deepEqual(runInNewContext('/a/g'), runInNewContext('/a/g'))).toBe(true);
    expect(deepEqual(/a/g, runInNewContext('/a/g'))).toBe(true);
    expect(deepEqual(runInNewContext('/a/g'), runInNewContext('/a/i'))).toBe(false);
    expect(deepEqual(/a/g, /b/g)).toBe(false);
    expect(deepEqual(/a/dgimsuy, /a/dgimsuy)).toBe(true);
    expect(deepEqual(/a/v, /a/u)).toBe(false);
    expect(deepEqual(new Loud('a'), new Loud('a'))).toBe(true);
    expect(calls).toBe(0);
    expect(deepEqual(/a/, new Date(0))).toBe(false);
    expect(deepEqual(new Date(0), /a/)).toBe(false);
  });

  test('a Map, a Set, a WeakMap and a WeakSet of another realm compare by identity, whatever fields they hold', () => {
    // Both made in one other realm, so they share a class there
    const realm = createContext({});
    const labelled = (made: string): unknown => runInContext(`Object.assign(${made}, { label: 'p' })`, realm);

    for (const [one, other] of [
      ['new Map([["a", 1]])', 'new Map([["a", 2]])'],
      ['new Set([1])', 'new Set([2])'],
      ['new WeakMap()', 'new WeakMap()'],
      ['new WeakSet()', 'new WeakSet()'],
    ] as const) {
      const first = labelled(one);
      expect([one, deepEqual(first, labelled(other)), deepEqual(first, first)]).toEqual([one, false, true]);
    }
  });

  describe('two values nested deep, compared without running the stack out (#101)', () => {
    /** Two separate chains `levels` deep, built by `wrap`, around `leaf`. */
    const chain = (levels: number, leaf: unknown, wrap: (inner: unknown) => unknown): unknown => {
      let value = leaf;
      for (let level = 0; level < levels; level += 1) value = wrap(value);
      return value;
    };

    test('objects and lists 50,000 levels deep are equal, and differ at their deepest leaf', () => {
      const wrap = (inner: unknown) => ({ a: [inner] });
      expect(deepEqual(chain(50_000, 1, wrap), chain(50_000, 1, wrap))).toBe(true);
      expect(deepEqual(chain(50_000, 1, wrap), chain(50_000, 2, wrap))).toBe(false);
    });

    test('errors whose causes chain 50,000 deep are equal, and differ at the last cause', () => {
      const wrap = (inner: unknown) => new Error('m', { cause: inner });
      expect(deepEqual(chain(50_000, 'end', wrap), chain(50_000, 'end', wrap))).toBe(true);
      expect(deepEqual(chain(50_000, 'end', wrap), chain(50_000, 'other', wrap))).toBe(false);
    });

    test('class instances compared by their fields, chained 50,000 deep, are equal, and differ at the last', () => {
      class Link {
        constructor(readonly next: unknown) {}
      }
      const wrap = (inner: unknown) => new Link(inner);
      expect(deepEqual(chain(50_000, 1, wrap), chain(50_000, 1, wrap))).toBe(true);
      expect(deepEqual(chain(50_000, 1, wrap), chain(50_000, 2, wrap))).toBe(false);
    });

    test('replacedPaths, changedPaths and outdatedBy find the deepest leaf of values 50,000 levels deep', () => {
      const wrap = (inner: unknown) => ({ a: inner });
      const deepest = `${'a.'.repeat(50_000)}leaf`;
      const before = chain(50_000, { leaf: 1 }, wrap);
      const after = chain(50_000, { leaf: 2 }, wrap);
      expect(replacedPaths(before, after)).toEqual([deepest]);
      expect(changedPaths(before, after)).toEqual([deepest]);
      expect(outdatedBy(before, after)?.(deepest)).toBe(true);
    });
  });

  test("reads each side's getter as it compares the field, again as it walks into it, and stops at the first difference", () => {
    const reads: string[] = [];
    const side = (name: string) => ({
      get x() {
        reads.push(`${name}.x`);
        return { v: name };
      },
      get y() {
        reads.push(`${name}.y`);
        return 1;
      },
    });
    expect(deepEqual(side('a'), side('b'))).toBe(false);
    expect(reads).toEqual(['a.x', 'b.x', 'a.x', 'b.x']);
  });
});

describe('tuple field paths (runtime)', () => {
  test('getValueByPath reads tuple element by dot notation', () => {
    const obj = { position: [10, 20, 30] as [number, number, number] };
    expect(getValueByPath<typeof obj, number>(obj, 'position.0')).toBe(10);
    expect(getValueByPath<typeof obj, number>(obj, 'position.1')).toBe(20);
    expect(getValueByPath<typeof obj, number>(obj, 'position.2')).toBe(30);
  });

  test('setValueByPath sets tuple element immutably', () => {
    const obj = { position: [10, 20, 30] as [number, number, number] };
    const updated = setValueByPath(obj, 'position.1', 99);
    expect(updated.position[1]).toBe(99);
    expect(obj.position[1]).toBe(20); // original untouched
  });
});

describe('own', () => {
  test("reads the record's own entry, never an inherited member", () => {
    const record: Record<string, string> = { name: 'a' };

    expect(own(record, 'name')).toBe('a');
    expect(own(record, 'constructor')).toBeUndefined();
    expect(own({ constructor: 'b' }, 'constructor')).toBe('b');
  });
});

describe('isPromiseLike', () => {
  test('takes a native promise, a promise from another realm and any other thenable', () => {
    expect(isPromiseLike(Promise.resolve('a'))).toBe(true);
    expect(isPromiseLike(runInNewContext('Promise.resolve("a")'))).toBe(true);
    expect(isPromiseLike({ then: () => {} })).toBe(true);
  });

  test('takes no other value', () => {
    expect(isPromiseLike('a')).toBe(false);
    expect(isPromiseLike(undefined)).toBe(false);
    expect(isPromiseLike(null)).toBe(false);
    expect(isPromiseLike({ ok: true, value: 'a' })).toBe(false);
    expect(isPromiseLike({ then: 'a' })).toBe(false);
  });
});

describe('errorsByPath', () => {
  test('keys an error by its path joined with dots', () => {
    expect(
      errorsByPath([
        { path: ['name'], message: 'A' },
        { path: ['address', 'city'], message: 'B' },
        { path: ['items', '0', 'label'], message: 'C' },
      ]),
    ).toEqual({ name: 'A', 'address.city': 'B', 'items.0.label': 'C' });
  });

  test('normalizes bracket notation inside a segment, as every path is', () => {
    expect(
      errorsByPath([
        { path: ['addresses[0]', 'city'], message: 'A' },
        { path: ['items[0].name'], message: 'B' },
        { path: ['r1[0]'], message: 'C' },
      ]),
    ).toEqual({ 'addresses.0.city': 'A', 'items.0.name': 'B', 'r1.0': 'C' });
  });

  test('an error at path [] goes to the root key', () => {
    expect(errorsByPath([{ path: [], message: 'Whole form' }])).toEqual({ [ROOT_ERROR_KEY]: 'Whole form' });
  });

  test('a top-level key that is all digits gets no leading dot', () => {
    expect(errorsByPath([{ path: ['42', 'qty'], message: 'A' }])).toEqual({ '42.qty': 'A' });
    expect(errorsByPath([{ path: ['42'], message: 'B' }])).toEqual({ '42': 'B' });
  });

  test('the later of two errors at one path wins', () => {
    expect(
      errorsByPath([
        { path: ['name'], message: 'First' },
        { path: ['name'], message: 'Second' },
      ]),
    ).toEqual({ name: 'Second' });
  });

  test('a path named __proto__ stays an own key', () => {
    const errors = errorsByPath([{ path: ['__proto__'], message: 'A' }]);

    expect(Object.hasOwn(errors, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(errors)).toBe(Object.prototype);
  });

  test('no errors give an empty record', () => {
    expect(errorsByPath([])).toEqual({});
  });
});
