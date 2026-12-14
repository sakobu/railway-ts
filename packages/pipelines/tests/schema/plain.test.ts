import { describe, expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';

import * as S from '@/schema';
import { rememberedMessage } from '@/schema/plain';

class User {
  name = 'Ada';
}

class Sealed {
  #secret = 1;

  get secret(): number {
    return this.#secret;
  }
}

/** A class that names its own type, as a number or a date library may. */
class Decimal {
  digits = '1.5';

  get [Symbol.toStringTag](): string {
    return 'Decimal';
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
  name = 'Ada';

  get [Symbol.toStringTag](): string {
    throw new Error('No tag');
  }
}

const argumentsOf = function (..._: unknown[]): unknown {
  // eslint-disable-next-line prefer-rest-params -- the value under test is an arguments object
  return arguments;
};

/** Plain, and so records too. */
const plain: [string, unknown][] = [
  ['an object literal', {}],
  ['an object literal with keys', { name: 'Ada' }],
  ['Object.create(null)', Object.create(null)],
  ['what JSON.parse gives for an object', JSON.parse('{"name":"Ada"}')],
  // As from an iframe, node:vm, or a test runner reading JSON from Node's own fetch
  ['an object literal from another realm', runInNewContext('({ name: "Ada" })')],
  ['Object.create(null) from another realm', runInNewContext('Object.create(null)')],
  // A root prototype is what another realm's Object.prototype is, so the two can't be told apart
  ['an object whose prototype is itself a root object', Object.create(Object.create(null))],
  // As a state library hands out: a Vue reactive object, an Immer draft
  ['a Proxy around an object literal', new Proxy({ name: 'Ada' }, {})],
  // Its tag can't be read, so it is read by its own keys
  ['an object literal behind a Proxy that throws for a key it does not hold', strict({ name: 'Ada' })],
];

/** Records that are not plain. */
const recordsOnly: [string, unknown][] = [
  ['an instance of a class with a field', new User()],
  ['an instance of a class with private fields only', new Sealed()],
  ['an object that inherits from an object literal', Object.create({ name: 'Ada' })],
  ['an object that inherits from a class instance', Object.create(new User())],
  // Its tag is the whole test: a value can say it is an Object
  ['a Date whose own tag says Object', Object.assign(new Date(0), { [Symbol.toStringTag]: 'Object' })],
  ['an instance of a class whose tag cannot be read', new Unreadable()],
];

/** Neither. */
const neither: [string, unknown][] = [
  ['null', null],
  ['undefined', undefined],
  ['a string', 'Ada'],
  ['a number', 0],
  ['a boolean', true],
  ['a bigint', 1n],
  ['a symbol', Symbol('s')],
  ['a function', () => ({})],
  ['an empty list', []],
  ['a list', ['a', 'b']],
  ['a list from another realm', runInNewContext('[]')],
  // A list is a list whatever its prototype was set to
  ['a list whose prototype was set to null', Object.setPrototypeOf(['a'], null)],
  ['a list whose prototype was set to Object.prototype', Object.setPrototypeOf(['a'], Object.prototype)],
  ['a list whose own tag says Object', Object.assign(['a'], { [Symbol.toStringTag]: 'Object' })],
  ['a Proxy around a list', new Proxy(['a'], {})],
  ['a list behind a Proxy that throws for a key it does not hold', strict(['a'])],
  ['a Date', new Date(0)],
  ['a Date from another realm', runInNewContext('new Date(0)')],
  ['a Map', new Map([['name', 'Ada']])],
  ['a Set', new Set(['Ada'])],
  ['a RegExp', /ada/],
  ['an Error', new Error('ada')],
  ['a URL', new URL('https://example.com')],
  ['a Blob', new Blob(['ada'])],
  ['a typed array', new Uint8Array(1)],
  ['a promise', Promise.resolve({})],
  ['a FormData', new FormData()],
  ['a URLSearchParams', new URLSearchParams('name=Ada')],
  // eslint-disable-next-line unicorn/new-for-builtins -- the value under test is a String object
  ['a String object', new String('Ada')],
  ['Math', Math],
  ['JSON', JSON],
  ['an arguments object', argumentsOf('Ada')],
  ['a module namespace', S],
  ['an instance of a class with a tag of its own', new Decimal()],
  ['an object literal with a tag of its own', { [Symbol.toStringTag]: 'Name', name: 'Ada' }],
  // As a DOM library such as happy-dom builds them: with no tag of their own
  [
    'a Blob whose own tag says Object',
    Object.defineProperty(new Blob(['ada']), Symbol.toStringTag, { value: 'Object' }),
  ],
  [
    'a File whose own tag says Object',
    Object.defineProperty(new File(['ada'], 'ada.txt'), Symbol.toStringTag, { value: 'Object' }),
  ],
];

describe('isObjectRecord', () => {
  test.each([...plain, ...recordsOnly])('%s is a record', (_, value) => {
    expect(S.isObjectRecord(value)).toBe(true);
  });

  test.each(neither)('%s is not a record', (_, value) => {
    expect(S.isObjectRecord(value)).toBe(false);
  });

  test('narrows the value to a record read by key', () => {
    const value: unknown = new User();
    const name: unknown = S.isObjectRecord(value) ? value['name'] : undefined;
    expect(name).toBe('Ada');
  });
});

describe('isPlainObject', () => {
  test.each(plain)('%s is plain', (_, value) => {
    expect(S.isPlainObject(value)).toBe(true);
  });

  test.each([...recordsOnly, ...neither])('%s is not plain', (_, value) => {
    expect(S.isPlainObject(value)).toBe(false);
  });

  test('narrows the value to a record read by key', () => {
    const value: unknown = JSON.parse('{"name":"Ada"}');
    const name: unknown = S.isPlainObject(value) ? value['name'] : undefined;
    expect(name).toBe('Ada');
  });
});

describe('rememberedMessage', () => {
  test('makes the message once while the list holds the same primitives, and again when it changes or holds an object', () => {
    let made = 0;
    const messageOf = rememberedMessage((values) => {
      made += 1;
      return values.map(String).join(', ');
    });
    const list: unknown[] = ['a', 'b'];
    expect([messageOf(list), messageOf(list), made]).toEqual(['a, b', 'a, b', 1]);
    // Another list that holds the same values gives the same message, made once
    expect([messageOf(['a', 'b']), made]).toEqual(['a, b', 1]);
    list[1] = 'c';
    expect([messageOf(list), messageOf(list), made]).toEqual(['a, c', 'a, c', 2]);
    // NaN matches NaN, and 0 matches -0, as includes matches them
    list.push(Number.NaN, 0);
    expect([messageOf(list), made]).toEqual(['a, c, NaN, 0', 3]);
    list[3] = -0;
    expect([messageOf(list), made]).toEqual(['a, c, NaN, 0', 3]);
    // A list that holds an object is named at each failure, since its own code names it
    list.push({ toString: () => 'R' });
    expect([messageOf(list), messageOf(list), made]).toEqual(['a, c, NaN, 0, R', 'a, c, NaN, 0, R', 5]);
  });
});
