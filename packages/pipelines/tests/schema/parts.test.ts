import { describe, expect, test } from 'bun:test';

import { knownOf } from '@/internal/own';
import { pathOf, type At } from '@/internal/paths';
import { err, ok, type Result } from '@/result';
import * as S from '@/schema';
import { markFixed, markKind, markValue, markValuesAsked, TAKES_STRING } from '@/schema/parts';

const part = S.string();
// What the library keeps of what a check it made says it takes, read now: what reads it at each call, called
const describedBy = (validator: S.MaybeAsyncValidator<never, unknown>): S.SchemaParts | undefined => {
  const said = knownOf(validator)?.said;
  return typeof said === 'function' ? said() : said;
};
// The key a validator's parts are under. It is in the global registry, so a second copy of the package reads what this
// one set.
const PARTS = Symbol.for('@railway-ts/pipelines/parts');
// Parts of each kind as the types accept them, an array with a length and without one, so each member a body can
// have is read. Each call makes new parts, so a row can put a getter on them. Keyed by kind, so a kind added to or
// taken from SchemaParts fails to compile here until its parts are listed.
const byKind: { readonly [K in S.SchemaParts['kind']]: Readonly<Record<string, () => S.SchemaParts & { kind: K }>> } = {
  object: { 'object parts': () => ({ kind: 'object', fields: { a: part }, strict: true }) },
  array: {
    'array parts with a length': () => ({ kind: 'array', item: part, length: 2 }),
    'array parts without a length': () => ({ kind: 'array', item: part }),
  },
  tuple: { 'tuple parts': () => ({ kind: 'tuple', items: [part] }) },
  union: { 'union parts': () => ({ kind: 'union', members: [part] }) },
  discriminatedUnion: {
    'discriminatedUnion parts': () => ({ kind: 'discriminatedUnion', field: 'k', variants: { a: part } }),
  },
  required: { 'required parts': () => ({ kind: 'required', inner: part }) },
  optional: { 'optional parts': () => ({ kind: 'optional', inner: part }) },
  emptyAsOptional: { 'emptyAsOptional parts': () => ({ kind: 'emptyAsOptional', inner: part }) },
  wrapper: { 'wrapper parts': () => ({ kind: 'wrapper', inner: part }) },
  chain: { 'chain parts': () => ({ kind: 'chain', steps: [part] }) },
  value: { 'value parts': () => ({ kind: 'value' }) },
};
const eachKind: ReadonlyArray<readonly [string, () => S.SchemaParts]> = Object.values(byKind).flatMap((rows) =>
  Object.entries<() => S.SchemaParts>(rows),
);
// Every list or record the parts of each kind hold, by the key it is under: the copy that is recorded reads its
// entries
const eachContainer = eachKind.flatMap(([label, make]) =>
  Object.entries<unknown>(make()).flatMap(([key, value]) =>
    typeof value === 'object' && value !== null ? [[label, key, make] as const] : [],
  ),
);
/** Makes the parts `make` makes, with `change` run on the list or record under `key`. */
const changedAt = (make: () => S.SchemaParts, key: string, change: (container: object) => void) => () => {
  const parts = make();
  const container: unknown = Reflect.get(parts, key);
  if (typeof container === 'object' && container !== null) change(container);
  return parts;
};
/** The place after the one validator a list or a record of those parts holds: index 1 of a list, `b` of a record. */
const after = (container: object) => (Array.isArray(container) ? 1 : 'b');
// Each entry that is no validator
const notValidators: ReadonlyArray<readonly [string, unknown]> = [
  ['5', 5],
  ['null', null],
  ['undefined', undefined],
  ['an object', {}],
];
// Parts of each kind whose list or record holds, after its one validator, an entry that is no validator, or, in a
// list, a hole; and those whose list holds such an entry before its one validator. The third is whether the entry is
// one a record is read without, as object() and discriminatedUnion() skip it when they run: `null` or `undefined` in a
// record
const withNoValidator = eachContainer.flatMap(([label, key, make]) => {
  const isList = Array.isArray(Reflect.get(make(), key));
  return [
    ...notValidators.map(
      ([name, entry]) =>
        [
          `${name} in the ${key} of ${label}`,
          changedAt(make, key, (container) => Reflect.set(container, after(container), entry)),
          !isList && !entry,
        ] as const,
    ),
    ...(isList
      ? [
          ...notValidators.map(
            ([name, entry]) =>
              [
                `${name} first in the ${key} of ${label}`,
                changedAt(make, key, (list) => {
                  if (Array.isArray(list)) list.unshift(entry);
                }),
                false,
              ] as const,
          ),
          [
            `a hole in the ${key} of ${label}`,
            changedAt(make, key, (list) => Reflect.set(list, 'length', 2)),
            false,
          ] as const,
        ]
      : []),
  ];
});
// Parts of each kind whose list or record holds a second validator after its first
const withTwoValidators = eachContainer.map(
  ([label, key, make]) =>
    [
      `the ${key} of ${label} with two validators`,
      changedAt(make, key, (container) => Reflect.set(container, after(container), part)),
    ] as const,
);
// Each place a combinator takes a validator, the combinator, and the combinator given `given` there
const combinators: ReadonlyArray<readonly [string, string, (given: S.Validator<unknown, unknown>) => unknown]> = [
  ['a field of object()', 'object()', (given) => S.object({ a: given })],
  ['a variant of discriminatedUnion()', 'discriminatedUnion()', (given) => S.discriminatedUnion('k', { a: given })],
  ['the item of array()', 'array()', (given) => S.array(given)],
  ['the item of tupleOf()', 'tupleOf()', (given) => S.tupleOf(given, 2)],
  ['an item of tuple()', 'tuple()', (given) => S.tuple([given])],
  ['a member of union()', 'union()', (given) => S.union([given])],
  ['a step of chain()', 'chain()', (given) => S.chain(given)],
  ['a step of chainAsync()', 'chainAsync()', (given) => S.chainAsync(given)],
  ['what required() wraps', 'required()', (given) => S.required(given)],
  ['what optional() wraps', 'optional()', (given) => S.optional(given)],
  ['what emptyAsOptional() wraps', 'emptyAsOptional()', (given) => S.emptyAsOptional(given)],
];

describe('partsOf', () => {
  test('an object says its fields and whether it is strict, and each field is the validator it was given', () => {
    const name = S.required(S.string());
    const age = S.optional(S.parseNumber());
    const user = S.object({ name, age });

    const parts = S.partsOf(user);
    expect(parts?.kind).toBe('object');
    if (parts?.kind !== 'object') return;
    expect(Object.keys(parts.fields)).toEqual(['name', 'age']);
    expect(parts.fields['name']).toBe(name);
    expect(parts.strict).toBe(true);
    // so one field can be checked on its own
    expect(S.is('Ada', parts.fields['name']!)).toBe(true);
    expect(S.is(undefined, parts.fields['name']!)).toBe(false);

    const loose = S.partsOf(S.object({ name }, { strict: false }));
    expect(loose?.kind === 'object' ? loose.strict : undefined).toBe(false);
  });

  test('an object’s fields are read when it is asked, as it runs them: a field added to the map later is said from then on', () => {
    const map: Record<string, S.Validator<unknown, unknown>> = { name: S.string() };
    const user = S.object(map);
    const before = S.partsOf(user);
    map['extra'] = S.string();

    const parts = S.partsOf(user);
    expect(before?.kind === 'object' ? Object.keys(before.fields) : []).toEqual(['name']);
    expect(parts?.kind === 'object' ? Object.keys(parts.fields) : []).toEqual(['name', 'extra']);
    expect(user({ name: 'a', extra: 1 })).toEqual(err([{ path: ['extra'], message: 'Must be a string' }]));
    expect(Object.isFrozen(parts)).toBe(true);
    expect(parts?.kind === 'object' ? Object.isFrozen(parts.fields) : false).toBe(true);
  });

  test('a list says its item, a tuple its items, and tupleOf a list with a length', () => {
    const item = S.object({ label: S.required(S.string()) });
    const pair = [S.string(), S.number()] as const;

    expect(S.partsOf(S.array(item))).toEqual({ kind: 'array', item });
    const listParts = S.partsOf(S.array(item));
    expect(listParts !== undefined && 'length' in listParts).toBe(false);
    expect(S.partsOf(S.tuple(pair))).toEqual({ kind: 'tuple', items: [...pair] });
    const count = S.number();
    expect(S.partsOf(S.tupleOf(count, 3))).toEqual({ kind: 'array', item: count, length: 3 });

    const tuple = S.partsOf(S.tuple(pair));
    expect(tuple?.kind === 'tuple' && Object.isFrozen(tuple.items)).toBe(true);
  });

  test('tupleOf never throws, whatever the length: one that no array has says a length of 0', () => {
    const count = S.number();

    for (const length of [Infinity, 2 ** 32, -1, 2.5, NaN]) {
      const odd = S.tupleOf(count, length);
      expect(S.partsOf(odd)).toEqual({ kind: 'array', item: count, length: 0 });
      expect(odd([]).ok).toBe(false);
    }
    expect(S.partsOf(S.tupleOf(count, 0))).toEqual({ kind: 'array', item: count, length: 0 });
    expect(S.tupleOf(count, 0)([]).ok).toBe(true);
  });

  test('a very large valid length builds at once and says its length', () => {
    const item = S.number();
    const big = S.tupleOf(item, 1e9);

    expect(S.partsOf(big)).toEqual({ kind: 'array', item, length: 1e9 });
    expect(big([1, 2]).ok).toBe(false);
  });

  test('a union says its members, and a discriminated union its field and variants', () => {
    const text = S.string();
    const count = S.number();
    const circle = S.object({ kind: S.required(S.literal('circle')) });
    const square = S.object({ kind: S.required(S.literal('square')) });

    expect(S.partsOf(S.union([text, count]))).toEqual({ kind: 'union', members: [text, count] });
    expect(S.partsOf(S.discriminatedUnion('kind', { circle, square }))).toEqual({
      kind: 'discriminatedUnion',
      field: 'kind',
      variants: { circle, square },
    });

    const members = S.partsOf(S.union([text, count]));
    const variants = S.partsOf(S.discriminatedUnion('kind', { circle, square }));
    expect(members?.kind === 'union' && Object.isFrozen(members.members)).toBe(true);
    expect(variants?.kind === 'discriminatedUnion' && Object.isFrozen(variants.variants)).toBe(true);
  });

  test('required, optional and emptyAsOptional say which they are and the validator they wrap', () => {
    const text = S.string();

    expect(S.partsOf(S.required(text))).toEqual({ kind: 'required', inner: text });
    expect(S.partsOf(S.optional(text))).toEqual({ kind: 'optional', inner: text });
    expect(S.partsOf(S.emptyAsOptional(text))).toEqual({ kind: 'emptyAsOptional', inner: text });
  });

  test('a chain says its steps, sync or async', () => {
    const text = S.string();
    const long = S.minLength(3);
    const free = S.refineAsync<string>((value) => Promise.resolve(value !== 'admin'));

    expect(S.partsOf(S.chain(text, long))).toEqual({ kind: 'chain', steps: [text, long] });
    expect(S.partsOf(S.chainAsync(text, free))).toEqual({ kind: 'chain', steps: [text, free] });

    const steps = S.partsOf(S.chain(text, long));
    expect(steps?.kind === 'chain' && Object.isFrozen(steps.steps)).toBe(true);
  });

  test('a rule, parseJSON(), a validator of your own and anything that isn’t a function say nothing', () => {
    expect(S.partsOf(S.minLength(3))).toBeUndefined();
    expect(S.partsOf(S.refine<string>(() => true))).toBeUndefined();
    expect(S.partsOf(S.refineAt<{ a: string }>('a', () => true, 'm'))).toBeUndefined();
    expect(S.partsOf(S.parseJSON())).toBeUndefined();
    expect(S.partsOf((value: unknown) => S.number()(value))).toBeUndefined();
    expect(S.partsOf({ '~standard': {} })).toBeUndefined();
    expect(S.partsOf(undefined)).toBeUndefined();
  });

  test('something that isn’t a function says nothing, even when it carries parts under the key', () => {
    expect(S.partsOf(Object.defineProperty({}, PARTS, { value: { kind: 'value' } }))).toBeUndefined();
  });

  test('saying what it is changes nothing about how a validator runs', () => {
    const user = S.object({ name: S.required(S.string()), tags: S.array(S.string()) });

    expect(S.validate({ name: 'Ada', tags: ['a'] }, user)).toEqual(ok({ name: 'Ada', tags: ['a'] }));
    expect(S.validate({ name: 1, tags: ['a'] }, user)).toEqual(err([{ path: ['name'], message: 'Must be a string' }]));
    expect(Object.keys(user)).toEqual([]);
    // the parts are not an enumerable property: spreading the validator copies no symbol
    expect(Object.getOwnPropertySymbols({ ...user })).toEqual([]);
  });

  test('what a validator says can’t be set by hand: the key it answers under can’t be defined again', () => {
    const user = S.object({ name: S.required(S.string()) });

    expect(Reflect.get(user, PARTS)).toEqual(S.partsOf(user));
    expect(Reflect.defineProperty(user, PARTS, { value: { kind: 'value' } })).toBe(false);
    expect(Reflect.set(user, PARTS, { kind: 'value' })).toBe(false);
    expect(S.partsOf(user)?.kind).toBe('object');
  });

  test('an object’s fields and a discriminated union’s variants are frozen records with no prototype', () => {
    const circle = S.object({ kind: S.required(S.literal('circle')) });
    const object = S.partsOf(S.object({}));
    const union = S.partsOf(S.discriminatedUnion('kind', { circle }));
    const fields = object?.kind === 'object' ? object.fields : undefined;
    const variants = union?.kind === 'discriminatedUnion' ? union.variants : undefined;

    for (const record of [fields, variants]) {
      expect(record).toBeDefined();
      if (record === undefined) return;
      expect(Object.getPrototypeOf(record)).toBeNull();
      expect(record['constructor']).toBeUndefined();
      expect('toString' in record).toBe(false);
      expect(Object.isFrozen(record)).toBe(true);
    }
    expect(variants?.['circle']).toBe(circle);
  });

  /** The fields of object parts, or the variants of discriminated union parts. */
  const recordOf = (parts: S.SchemaParts | undefined) => {
    if (parts?.kind === 'object') return parts.fields;
    if (parts?.kind === 'discriminatedUnion') return parts.variants;
    return undefined;
  };

  test('the fields and the variants hold only the keys the record given holds as its own, from the combinator and from withParts', () => {
    const text = S.string();
    // A record that only inherits `a`, which object() and discriminatedUnion() skip as they run. Object.create is
    // typed to return anything.
    const inheriting: Record<string, S.Validator<unknown, string>> = Object.create({ a: text });
    const said = [
      ['object()', S.partsOf(S.object(inheriting))],
      ['discriminatedUnion()', S.partsOf(S.discriminatedUnion('k', inheriting))],
      ['withParts, of kind object', S.partsOf(S.withParts(text, { kind: 'object', fields: inheriting, strict: true }))],
      [
        'withParts, of kind discriminatedUnion',
        S.partsOf(S.withParts(text, { kind: 'discriminatedUnion', field: 'k', variants: inheriting })),
      ],
    ] as const;

    for (const [name, parts] of said) {
      const record = recordOf(parts);
      expect([name, record === undefined ? undefined : Object.keys(record)]).toEqual([name, []]);
      expect([name, record?.['a']]).toEqual([name, undefined]);
    }
  });

  test('the fields hold only the keys the record given enumerates, from the combinator and from withParts', () => {
    const text = S.string();
    // A record whose one key, `a`, is its own but not enumerable
    const hidden: Record<string, S.Validator<unknown, string>> = Object.defineProperty({}, 'a', {
      value: text,
      enumerable: false,
    });

    const said = [
      ['object()', S.partsOf(S.object(hidden))],
      ['withParts, of kind object', S.partsOf(S.withParts(text, { kind: 'object', fields: hidden, strict: true }))],
    ] as const;
    for (const [name, parts] of said) {
      const fields = parts?.kind === 'object' ? parts.fields : undefined;
      expect([name, fields === undefined ? undefined : Reflect.ownKeys(fields)]).toEqual([name, []]);
    }
  });

  test.each(['__proto__', 'constructor', 'toString'])(
    'the fields or the variants given one key named %s hold exactly that key, as an own key, and the validator given, from the combinator and from withParts',
    (key) => {
      const text = S.string();
      // A computed key, so the record given holds `__proto__` as a key of its own, not as its prototype
      const record: Record<string, S.Validator<unknown, string>> = { [key]: text };
      const said = [
        ['object()', S.partsOf(S.object(record))],
        ['discriminatedUnion()', S.partsOf(S.discriminatedUnion('k', record))],
        ['withParts, of kind object', S.partsOf(S.withParts(text, { kind: 'object', fields: record, strict: true }))],
        [
          'withParts, of kind discriminatedUnion',
          S.partsOf(S.withParts(text, { kind: 'discriminatedUnion', field: 'k', variants: record })),
        ],
      ] as const;

      for (const [name, parts] of said) {
        const held = recordOf(parts) ?? {};
        expect([name, Object.keys(held)]).toEqual([name, [key]]);
        expect([name, Object.hasOwn(held, key)]).toEqual([name, true]);
        expect([name, held[key]]).toEqual([name, text]);
      }
    },
  );

  test.each(['__proto__', 'constructor', 'toString'])(
    'a key named %s is held too in a record object() and discriminatedUnion() copy key by key: beside an entry they skip, and beside a getter',
    (key) => {
      const text = S.string();
      const skipping: Record<string, S.Validator<unknown, string>> = { [key]: text, skipped: undefined as never };
      const getting: Record<string, S.Validator<unknown, string>> = { [key]: text };
      Object.defineProperty(getting, 'got', { get: () => text, enumerable: true });
      const said = [
        ['object(), beside a skipped entry', S.partsOf(S.object(skipping)), [key]],
        ['discriminatedUnion(), beside a skipped entry', S.partsOf(S.discriminatedUnion('k', skipping)), [key]],
        ['object(), beside a getter', S.partsOf(S.object(getting)), [key, 'got']],
        ['discriminatedUnion(), beside a getter', S.partsOf(S.discriminatedUnion('k', getting)), [key, 'got']],
      ] as const;

      for (const [name, parts, keys] of said) {
        const held = recordOf(parts) ?? {};
        expect([name, Object.keys(held)]).toEqual([name, [...keys]]);
        expect([name, Object.hasOwn(held, key)]).toEqual([name, true]);
        expect([name, held[key]]).toEqual([name, text]);
      }
    },
  );

  test('every validator that checks one value and says no kind or values says one shared frozen object, and literal() of a reference says nothing', () => {
    const value = S.partsOf(S.parseNumber());
    const checksOne: ReadonlyArray<readonly [string, unknown]> = [
      ['enumValue', S.enumValue({ A: 'a' })],
      ['parseBigInt', S.parseBigInt()],
      ['parseEnum', S.parseEnum({ A: 'a' })],
      ['parseDate', S.parseDate()],
      ['parseBool', S.parseBool()],
      ['withParts of a value part', S.withParts(S.string(), { kind: 'value' })],
    ];

    expect(value).toEqual({ kind: 'value' });
    expect(Object.isFrozen(value)).toBe(true);
    for (const [name, validator] of checksOne) {
      expect([name, S.partsOf(validator) === value]).toEqual([name, true]);
    }
    expect(S.partsOf(S.literal({}))).toBeUndefined();
    expect(S.partsOf(S.literal(() => 1))).toBeUndefined();
  });

  test('what is under the key but isn’t parts this copy knows says nothing', () => {
    const carrying = (value: unknown) => Object.defineProperty((input: unknown) => input, PARTS, { value });

    expect(S.partsOf(carrying({ kind: 'from-a-later-version', inner: S.string() }))).toBeUndefined();
    expect(S.partsOf(carrying({}))).toBeUndefined();
    expect(S.partsOf(carrying('object'))).toBeUndefined();
    expect(S.partsOf(carrying(null))).toBeUndefined();
    expect(S.partsOf(carrying(undefined))).toBeUndefined();
    expect(S.partsOf(carrying({ kind: 'value' }))).toEqual({ kind: 'value' });
  });

  test.each<[string, () => unknown, S.SchemaParts]>([
    ['union([])', () => S.union([]), { kind: 'union', members: [] }],
    ['tuple([])', () => S.tuple([]), { kind: 'tuple', items: [] }],
    // chain() takes at least one step in the types
    ['chain()', () => Reflect.apply(S.chain, undefined, []), { kind: 'chain', steps: [] }],
    [
      'a discriminatedUnion with no variants',
      () => S.discriminatedUnion('k', {}),
      { kind: 'discriminatedUnion', field: 'k', variants: {} },
    ],
  ])('%s, whose list or record is empty, says its parts', (_name, build, expected) => {
    expect(S.partsOf(build())).toEqual(expected);
  });
});

describe('what a validator says is frozen, for every kind', () => {
  const text = S.string();
  const circle = S.object({ kind: S.required(S.literal('circle')) });

  test.each<[string, unknown]>([
    ['object()', S.object({ a: text })],
    ['array()', S.array(text)],
    ['tupleOf()', S.tupleOf(text, 2)],
    ['tuple()', S.tuple([text])],
    ['union()', S.union([text, S.number()])],
    ['discriminatedUnion()', S.discriminatedUnion('kind', { circle })],
    ['required()', S.required(text)],
    ['optional()', S.optional(text)],
    ['emptyAsOptional()', S.emptyAsOptional(text)],
    ['chain()', S.chain(text, S.minLength(1))],
    ['chainAsync()', S.chainAsync(text)],
    ['string()', text],
  ])('built by %s', (_name, validator) => {
    const parts = S.partsOf(validator);

    expect(parts).toBeDefined();
    expect(Object.isFrozen(parts)).toBe(true);
  });

  test.each<[string, S.SchemaParts]>([
    ['object', { kind: 'object', fields: { a: text }, strict: true }],
    ['array', { kind: 'array', item: text }],
    ['array with a length', { kind: 'array', item: text, length: 2 }],
    ['tuple', { kind: 'tuple', items: [text] }],
    ['union', { kind: 'union', members: [text] }],
    ['discriminatedUnion', { kind: 'discriminatedUnion', field: 'kind', variants: { circle } }],
    ['required', { kind: 'required', inner: text }],
    ['optional', { kind: 'optional', inner: text }],
    ['emptyAsOptional', { kind: 'emptyAsOptional', inner: text }],
    ['wrapper', { kind: 'wrapper', inner: text }],
    ['chain', { kind: 'chain', steps: [text] }],
    ['value', { kind: 'value' }],
  ])('built by withParts, of kind %s', (_name, given) => {
    const parts = S.partsOf(S.withParts(text, given));

    expect(parts).toBeDefined();
    expect(Object.isFrozen(parts)).toBe(true);
  });
});

describe('saying what a validator is freezes nothing but the copy of its parts', () => {
  /** A function of the caller's: a new validator of your own each call. */
  const mine = (): S.Validator<unknown, unknown> => (value) => ok(value);
  /** A row's act: gives a new function of the caller's to `build`, and returns that function. */
  const givenTo = (build: (given: S.Validator<unknown, unknown>) => unknown) => () => {
    const given = mine();
    build(given);
    return given;
  };
  /** The parts, with `given` under `key`: as the member itself, or as the one entry of the list or record there. */
  const withGiven = (parts: S.SchemaParts, key: string, given: S.Validator<unknown, unknown>): S.SchemaParts => {
    const held: unknown = Reflect.get(parts, key);
    if (typeof held === 'function') Reflect.set(parts, key, given);
    else if (typeof held === 'object' && held !== null) Reflect.set(held, Array.isArray(held) ? 0 : 'a', given);
    return parts;
  };
  /** Gives the parts `make` makes to withParts, and returns them. */
  const partsGiven = (make: () => S.SchemaParts): S.SchemaParts => {
    const parts = make();
    S.withParts(part, parts);
    return parts;
  };

  // Each place the parts of each kind hold a validator: a member that is one, and an entry of every list or record
  const placesInParts = [
    ...eachKind.flatMap(([label, make]) =>
      Object.entries<unknown>(make()).flatMap(([key, value]) =>
        typeof value === 'function' ? [[`the ${key} of ${label}`, key, make] as const] : [],
      ),
    ),
    ...eachContainer.map(([label, key, make]) => [`an entry in the ${key} of ${label}`, key, make] as const),
  ];
  /** Each row: what it shows, and that thing, once a combinator or withParts was given it or built it. */
  const rows: ReadonlyArray<readonly [string, () => unknown]> = [
    ...combinators.map(
      ([place, _name, build]) => [`a function of the caller’s given as ${place}`, givenTo(build)] as const,
    ),
    [
      'a function of the caller’s given as a field of object(), beside an entry it skips',
      givenTo((given) => S.object({ a: given, skipped: undefined as never })),
    ],
    [
      'a function of the caller’s given as a variant of discriminatedUnion(), beside a getter that gives it',
      givenTo((given) =>
        S.discriminatedUnion('k', {
          a: given,
          get b() {
            return given;
          },
        }),
      ),
    ],
    ...placesInParts.map(
      ([place, key, make]) =>
        [
          `a function of the caller’s given to withParts as ${place}`,
          givenTo((given) => S.withParts(part, withGiven(make(), key, given))),
        ] as const,
    ),
    [
      'a function of the caller’s given to withParts as the validator to run',
      givenTo((given) => S.withParts(given, { kind: 'wrapper', inner: part })),
    ],
    [
      'a function of the caller’s given to withParts, with parts of a kind it doesn’t know, as the validator to run',
      givenTo((given) => {
        // Parts the types reject, which it can't read back, so it records nothing
        const parts: unknown = { kind: 'nope' };
        return S.withParts(given, parts as S.SchemaParts);
      }),
    ],
    ...eachKind.map(([label, make]) => [`the object given to withParts as ${label}`, () => partsGiven(make)] as const),
    ...eachContainer.map(([label, key, make]) => {
      const container = Array.isArray(Reflect.get(make(), key)) ? 'list' : 'record';
      return [
        `the ${container} given to withParts as the ${key} of ${label}`,
        () => Reflect.get(partsGiven(make), key),
      ] as const;
    }),
    ...combinators.map(([_place, name, build]) => [`the validator ${name} returns`, () => build(mine())] as const),
    ['the validator withParts returns', () => S.withParts(mine(), { kind: 'wrapper', inner: part })],
  ];

  test.each(rows)('%s is still extensible and not frozen', (_name, afterwards) => {
    const kept = afterwards();

    expect([Object.isExtensible(kept), Object.isFrozen(kept)]).toEqual([true, false]);
  });
});

describe('asking what a validator is freezes nothing', () => {
  /** A function of the caller's: a new validator of your own each call. */
  const mine = (): S.Validator<unknown, unknown> => (value) => ok(value);
  /** A row's act: asks partsOf about what `make` makes, and returns that. */
  const asked = (make: () => unknown) => () => {
    const given = make();
    S.partsOf(given);
    return given;
  };
  /**
   * A row's act: gives a new function of the caller's to `build`, asks partsOf about the validator that builds, whose
   * parts name the function, and returns the function.
   */
  const namedBy = (build: (given: S.Validator<unknown, unknown>) => unknown) => () => {
    const given = mine();
    S.partsOf(build(given));
    return given;
  };

  /** Each row: what it shows, and that thing, once partsOf was asked about it. */
  const rows: ReadonlyArray<readonly [string, () => unknown]> = [
    ['a function of the caller’s that says nothing', asked(mine)],
    // A schema from another library is one
    ['an object that is no function', asked(() => ({ '~standard': {} }))],
    // As a newer version of the package may set: partsOf says nothing for it
    [
      'a function that carries, under the key, parts of a kind this copy doesn’t know',
      asked(() => Object.defineProperty(mine(), PARTS, { value: { kind: 'from-a-later-version', inner: part } })),
    ],
    ...combinators.map(
      ([_place, name, build]) => [`the validator ${name} returns`, asked(() => build(mine()))] as const,
    ),
    ['the validator withParts returns', asked(() => S.withParts(mine(), { kind: 'wrapper', inner: part }))],
  ];

  test.each(rows)('%s is still extensible and not frozen once partsOf was asked about it', (_name, afterwards) => {
    const kept = afterwards();

    expect([Object.isExtensible(kept), Object.isFrozen(kept)]).toEqual([true, false]);
  });

  /**
   * Each row: where a function of the caller's was given, and that function, once partsOf was asked about the validator
   * built.
   */
  const named: ReadonlyArray<readonly [string, () => unknown]> = [
    ...combinators.map(
      ([place, _name, build]) => [`a function of the caller’s given as ${place}`, namedBy(build)] as const,
    ),
    [
      'a function of the caller’s given to withParts as the inner of wrapper parts',
      namedBy((given) => S.withParts(part, { kind: 'wrapper', inner: given })),
    ],
  ];

  test.each(named)(
    '%s is still extensible and not frozen once partsOf was asked about the validator built',
    (_name, afterwards) => {
      const kept = afterwards();

      expect([Object.isExtensible(kept), Object.isFrozen(kept)]).toEqual([true, false]);
    },
  );
});

describe('partsOf reads the parts only when the key is the function’s own', () => {
  test('a function whose prototype is a marked validator says nothing', () => {
    const mine = (value: unknown) => ok(value);
    Object.setPrototypeOf(mine, S.object({ a: S.string() }));

    expect(S.partsOf(mine)).toBeUndefined();
  });

  test('with the key on Function.prototype, a function of your own and parseString() say nothing', () => {
    const text = S.string();
    const user = S.object({ name: text });
    Object.defineProperty(Function.prototype, PARTS, {
      value: { kind: 'object', fields: {}, strict: true },
      configurable: true,
    });
    try {
      expect(S.partsOf((value: unknown) => ok(value))).toBeUndefined();
      expect(S.partsOf(S.parseString())).toBeUndefined();
      // a validator a combinator built says its own parts
      expect(S.partsOf(user)).toEqual({ kind: 'object', fields: { name: text }, strict: true });
      expect(S.partsOf(text)).toEqual({ kind: 'value', takes: 'string' });
      expect(S.partsOf(S.array(text))).toEqual({ kind: 'array', item: text });
    } finally {
      Reflect.deleteProperty(Function.prototype, PARTS);
    }
  });
});

describe('partsOf checks the body of what it reads', () => {
  const carrying = (value: unknown) => Object.defineProperty((input: unknown) => input, PARTS, { value });
  const item = S.string();

  const wellFormed: Record<string, unknown> = {
    object: { kind: 'object', fields: { a: item }, strict: false },
    array: { kind: 'array', item },
    arrayOfLength: { kind: 'array', item, length: 2 },
    tuple: { kind: 'tuple', items: [item] },
    union: { kind: 'union', members: [item] },
    discriminatedUnion: { kind: 'discriminatedUnion', field: 'k', variants: { a: item } },
    required: { kind: 'required', inner: item },
    optional: { kind: 'optional', inner: item },
    emptyAsOptional: { kind: 'emptyAsOptional', inner: item },
    wrapper: { kind: 'wrapper', inner: item },
    chain: { kind: 'chain', steps: [item] },
    value: { kind: 'value' },
  };

  const malformed: Record<string, unknown> = {
    'object without fields': { kind: 'object', strict: true },
    'object with null fields': { kind: 'object', fields: null, strict: true },
    'object with fields a number': { kind: 'object', fields: 1, strict: true },
    'object without strict': { kind: 'object', fields: {} },
    'object with strict a string': { kind: 'object', fields: {}, strict: 'yes' },
    'array without item': { kind: 'array' },
    'array with item not a function': { kind: 'array', item: 'x' },
    'array with length a string': { kind: 'array', item, length: '2' },
    'array with length null': { kind: 'array', item, length: null },
    'tuple without items': { kind: 'tuple' },
    'tuple with items an object': { kind: 'tuple', items: { 0: item } },
    'union without members': { kind: 'union' },
    'union with members a string': { kind: 'union', members: 'ab' },
    'discriminatedUnion without variants': { kind: 'discriminatedUnion', field: 'k' },
    'discriminatedUnion with null variants': { kind: 'discriminatedUnion', field: 'k', variants: null },
    'discriminatedUnion with variants a number': { kind: 'discriminatedUnion', field: 'k', variants: 1 },
    'discriminatedUnion without field': { kind: 'discriminatedUnion', variants: {} },
    'discriminatedUnion with field a number': { kind: 'discriminatedUnion', field: 1, variants: {} },
    'required without inner': { kind: 'required' },
    'optional with inner not a function': { kind: 'optional', inner: {} },
    'emptyAsOptional without inner': { kind: 'emptyAsOptional' },
    'wrapper without inner': { kind: 'wrapper' },
    'chain without steps': { kind: 'chain' },
    'chain with steps a function': { kind: 'chain', steps: item },
  };

  test.each(Object.entries(wellFormed))('parts of kind %s set by hand are returned', (_name, parts) => {
    expect<unknown>(S.partsOf(carrying(parts))).toEqual(parts);
  });

  test.each(Object.entries(malformed))('%s says nothing', (_name, parts) => {
    expect(S.partsOf(carrying(parts))).toBeUndefined();
  });

  test.each(withNoValidator)('parts set by hand with %s are read as withParts reads them', (_name, make, leftOut) => {
    const said = S.partsOf(carrying(make()));

    expect(said).toEqual(S.partsOf(S.withParts(item, make())));
    // An entry a record is read without is left out, and the rest is said; any other says nothing
    expect(said !== undefined).toBe(leftOut);
  });

  test.each(withTwoValidators)(
    '%s, set by hand, are read by the rule: a new frozen answer equal to them',
    (_name, make) => {
      const parts = make();
      const said = S.partsOf(carrying(parts));

      expect(said).not.toBe(parts);
      expect(said).toEqual(parts);
      expect(Object.isFrozen(said)).toBe(true);
    },
  );

  test('a record set by hand is read as object() reads it: a symbol key is no field, and the record said has no prototype', () => {
    const said = S.partsOf(carrying({ kind: 'object', fields: { a: item, [Symbol('symbol')]: 5 }, strict: true }));

    expect(said).toEqual({ kind: 'object', fields: { a: item }, strict: true });
    expect(said?.kind === 'object' ? Object.getOwnPropertySymbols(said.fields) : undefined).toEqual([]);
    expect(said?.kind === 'object' ? Object.getPrototypeOf(said.fields) : undefined).toBeNull();
  });

  test('parts set by hand whose list throws as it is read: partsOf says nothing, and throws nothing', () => {
    const held = carrying({
      kind: 'union',
      get members(): never {
        throw new Error('not there yet');
      },
    });
    let said: unknown = 'not asked';

    expect(() => {
      said = S.partsOf(held);
    }).not.toThrow();
    expect(said).toBeUndefined();
  });

  test('a getter under the key that throws: partsOf says nothing, and throws nothing', () => {
    const held = Object.defineProperty((input: unknown) => input, PARTS, {
      get: () => {
        throw new Error('not there yet');
      },
    });
    let said: unknown = 'not asked';

    expect(() => {
      said = S.partsOf(held);
    }).not.toThrow();
    expect(said).toBeUndefined();
  });

  test.each([
    [
      'a revoked Proxy',
      () => {
        const { proxy, revoke } = Proxy.revocable(S.string(), {});
        revoke();
        return proxy;
      },
    ],
    [
      'a Proxy whose own-key check throws',
      () =>
        new Proxy(S.string(), {
          getOwnPropertyDescriptor: () => {
            throw new Error('not there yet');
          },
        }),
    ],
  ])('a validator that is %s: partsOf says nothing, and throws nothing', (_, make) => {
    const validator = make();
    let said: unknown = 'not asked';

    expect(() => {
      said = S.partsOf(validator);
    }).not.toThrow();
    expect(said).toBeUndefined();
  });

  test('partsOf checks parts set by hand each time it is asked: a list that gains an entry that is no validator says nothing, until the entry is gone', () => {
    const text = S.string();
    const members: unknown[] = [text];
    const held = Object.assign((value: unknown) => text(value), { [PARTS]: { kind: 'union', members } });

    expect(S.partsOf(held)?.kind).toBe('union');
    members.push(5);
    expect(S.partsOf(held)).toBeUndefined();
    members.pop();
    expect(S.partsOf(held)?.kind).toBe('union');
  });
});

describe('literal says value only for a primitive', () => {
  test.each<[string, unknown, S.SchemaParts]>([
    ['a string', 'a', { kind: 'value', takes: 'string', values: ['a'] }],
    ['a number', 1, { kind: 'value', takes: 'number', values: [1] }],
    ['NaN', Number.NaN, { kind: 'value', takes: 'number', values: [Number.NaN] }],
    ['a boolean', true, { kind: 'value', takes: 'boolean', values: [true] }],
    ['a bigint', 10n, { kind: 'value', takes: 'bigint', values: [10n] }],
    ['null', null, { kind: 'value', takes: 'null', values: [null] }],
    ['undefined', undefined, { kind: 'value', values: [undefined] }],
  ])('literal of %s says the kind it takes, and its value', (_name, expected, said) => {
    expect(S.partsOf(S.literal(expected))).toEqual(said);
  });

  test('literal of a symbol says its value, and no kind', () => {
    const symbol = Symbol('a');
    expect(S.partsOf(S.literal(symbol))).toEqual({ kind: 'value', values: [symbol] });
  });

  test('a literal that is an object, an array or a function says nothing, and still checks by reference', () => {
    const same = { a: 1 };
    const fn = () => 1;

    expect(S.partsOf(S.literal({ a: 1 }))).toBeUndefined();
    expect(S.partsOf(S.literal([1]))).toBeUndefined();
    expect(S.partsOf(S.literal(fn))).toBeUndefined();
    expect(S.literal(same)(same)).toEqual(ok(same));
    expect(S.literal(same)({ a: 1 }).ok).toBe(false);
  });
});

describe('what a check of one value says it takes', () => {
  /** A check of one value, called here with any value. */
  type Check = S.Validator<never, unknown>;
  const day = new Date(Date.UTC(2024, 0, 15));
  // Each kind, and every check that says it, read from the code: each fails every value of another kind
  const checksByKind: ReadonlyArray<readonly [S.ValueKind, ReadonlyArray<readonly [string, Check]>]> = [
    [
      'string',
      [
        ['string()', S.string()],
        ['isoDate()', S.isoDate()],
        ['parseISODate()', S.parseISODate()],
        ['parseISODateTime()', S.parseISODateTime()],
        ['parseURL()', S.parseURL()],
      ],
    ],
    [
      'number',
      [
        ['number()', S.number()],
        ['integer()', S.integer()],
        ['finite()', S.finite()],
      ],
    ],
    ['boolean', [['boolean()', S.boolean()]]],
    ['bigint', [['bigint()', S.bigint()]]],
    ['null', [['nullable()', S.nullable()]]],
    [
      'date',
      [
        ['date()', S.date()],
        ['dateRange()', S.dateRange(new Date(0), day)],
        ['pastDate()', S.pastDate()],
        ['futureDate()', S.futureDate()],
        ['todayOrFuture()', S.todayOrFuture()],
        ['todayOrPast()', S.todayOrPast()],
        ['beforeToday()', S.beforeToday()],
        ['afterToday()', S.afterToday()],
        ['dateRange() in a time zone', S.dateRange(new Date(0), day, undefined, { timeZone: 'America/Chicago' })],
        ['todayOrPast() in a time zone', S.todayOrPast(undefined, { timeZone: 'America/Chicago' })],
      ],
    ],
  ];
  // A value of each kind, and of none: one of a kind's own test, and ones that only look like it
  const samples: ReadonlyArray<readonly [S.ValueKind | 'no kind', string, unknown]> = [
    ['string', "'2024-01-15'", '2024-01-15'],
    ['string', "'https://a.example'", 'https://a.example'],
    ['string', "''", ''],
    ['number', '1', 1],
    ['number', 'NaN', Number.NaN],
    ['boolean', 'true', true],
    ['bigint', '1n', 1n],
    ['null', 'null', null],
    ['date', 'a Date', new Date(0)],
    ['date', 'an invalid Date', new Date('nope')],
    ['no kind', 'undefined', undefined],
    ['no kind', 'a symbol', Symbol('a')],
    ['no kind', 'an object', {}],
    ['no kind', 'a list', ['2024-01-15']],
    ['no kind', 'a function', () => 1],
    // A String and a Number object, as new Object() wraps a primitive
    ['no kind', 'a String', new Object('2024-01-15')],
    ['no kind', 'a Number', new Object(1)],
    ['no kind', 'a URL', new URL('https://a.example')],
    ['no kind', 'an object made from Date.prototype', Object.create(Date.prototype)],
    ['no kind', 'an object whose valueOf gives a time', { valueOf: () => 0 }],
    ['no kind', 'an object that writes a day', { toString: () => '2024-01-15' }],
  ];

  test.each(checksByKind)('the checks that take %s say it, each the one frozen object of that kind', (kind, checks) => {
    const said = checks.map(([, check]) => S.partsOf(check));

    expect(said[0]).toEqual({ kind: 'value', takes: kind });
    expect(Object.isFrozen(said[0])).toBe(true);
    expect(checks.map(([name], index) => [name, said[index] === said[0]])).toEqual(
      checks.map(([name]) => [name, true]),
    );
  });

  // The checks that say a kind and values too: the sample loop runs them as well
  const fixedByKind: ReadonlyArray<readonly [S.ValueKind, ReadonlyArray<readonly [string, Check]>]> = [
    [
      'string',
      [
        ["stringEnum(['2024-01-15'])", S.stringEnum(['2024-01-15'])],
        ["literal('2024-01-15')", S.literal('2024-01-15')],
      ],
    ],
    [
      'number',
      [
        ['literal(0)', S.literal(0)],
        ['literal(NaN)', S.literal(Number.NaN)],
      ],
    ],
    [
      'boolean',
      [
        ['literal(true)', S.literal(true)],
        ['matches(false)', S.matches(false)],
      ],
    ],
    ['bigint', [['literal(0n)', S.literal(0n)]]],
    ['null', [['literal(null)', S.literal(null)]]],
  ];

  test.each([...checksByKind, ...fixedByKind])(
    'a value of a kind other than %s fails each check that says it, and none throws',
    (kind, checks) => {
      const passed = checks.flatMap(([name, check]) =>
        samples.flatMap(([sampleKind, sample, value]) =>
          sampleKind !== kind && check(value as never).ok ? [`${name} passes ${sample}`] : [],
        ),
      );
      expect(passed).toEqual([]);
    },
  );

  test('a literal() or a matches() says the one frozen object it made as it was built, at each ask', () => {
    for (const check of [S.literal('a'), S.literal(Number.NaN), S.literal(undefined), S.matches(true)]) {
      const said = S.partsOf(check);
      expect(Object.isFrozen(said)).toBe(true);
      expect(S.partsOf(check)).toBe(said!);
    }
    // Its value is spent from a budget, as a list of values read is
    const budget: S.PartsBudget = { left: 2 };
    expect(S.partsOf(S.literal('a'), budget)).toEqual({ kind: 'value', takes: 'string', values: ['a'] });
    expect(budget.left).toBe(0);
    expect(S.partsOf(S.literal('a'), { left: 1 })).toBeUndefined();
  });

  test('a check is registered by its marker, its own inner form with what it says, and is told by it', () => {
    let runs = 0;
    const mine = (value: unknown, at: At = []): Result<string, S.ValidationError[]> => {
      runs += 1;
      return typeof value === 'string' ? ok(value) : err([{ path: pathOf(at), message: 'Write text' }]);
    };
    // What it says is kept, and the library calls it with its path as a link
    const check = markValue(mine, TAKES_STRING);
    expect(knownOf(check)).toEqual({ inner: check, said: TAKES_STRING, handsOn: false });
    expect(knownOf(check)?.inner).toBe(check);
    expect(knownOf(check)?.said).toBe(TAKES_STRING);
    // Set aside by the kind it says, so it doesn't run, and the union says what each member expected
    expect(S.union([check, S.number()])(true)).toEqual(err([{ path: [], message: 'Expected a string or a number' }]));
    expect(runs).toBe(0);
    expect(S.object({ a: check })({ a: 1 })).toEqual(err([{ path: ['a'], message: 'Write text' }]));
    // The other two markers register theirs too
    const fixed = markFixed(
      (value: unknown, at: At = []) => (value === 'a' ? ok(value) : err([{ path: pathOf(at), message: 'Not a' }])),
      'a',
    );
    expect(knownOf(fixed)?.inner).toBe(fixed);
    expect(knownOf(fixed)?.said).toEqual({ kind: 'value', takes: 'string', values: ['a'] });
    const asked = markValuesAsked(
      (value: unknown, at: At = []) => (value === 'a' ? ok(value) : err([{ path: pathOf(at), message: 'Not a' }])),
      ['a'],
    );
    expect(knownOf(asked)?.inner).toBe(asked);
    expect(typeof knownOf(asked)?.said).toBe('function');
  });

  test('a kind check that hands every value of its kind on as it is is registered so, and no other check', () => {
    const kind = markKind(
      (value: unknown, at: At = []) =>
        typeof value === 'string' ? ok(value) : err([{ path: pathOf(at), message: 'Text' }]),
      TAKES_STRING,
    );
    expect(knownOf(kind)).toEqual({ inner: kind, said: TAKES_STRING, handsOn: true });
    expect(S.partsOf(kind)).toBe(TAKES_STRING);
    const kinds: S.Validator<unknown, unknown>[] = [S.string(), S.number(), S.boolean(), S.bigint()];
    for (const check of kinds) expect(knownOf(check)?.handsOn).toBe(true);
    // A parser that says a kind hands on another value; a check that says a kind may fail a value of it
    const others: S.Validator<unknown, unknown>[] = [
      S.parseISODate(),
      S.parseURL(),
      S.date(),
      S.nullable(),
      S.literal('a'),
    ];
    for (const check of others) expect(knownOf(check)?.handsOn).toBe(false);
    expect(knownOf(S.integer())?.handsOn).toBe(false);
  });

  test('matches() of a boolean says the kind it takes and its value, as literal() of it does', () => {
    expect(S.partsOf(S.matches(true))).toEqual({ kind: 'value', takes: 'boolean', values: [true] });
    expect(S.partsOf(S.matches(false))).toEqual(S.partsOf(S.literal(false)));
  });

  test('oneOf() of primitives says its values, read from its list at each ask as it reads it, and no kind', () => {
    const list: unknown[] = ['a', 1];
    const check = S.oneOf(list);

    expect(S.partsOf(check)).toEqual({ kind: 'value', values: ['a', 1] });
    list.push(null, undefined, 2n, Number.NaN);
    expect(S.partsOf(check)).toEqual({ kind: 'value', values: ['a', 1, null, undefined, 2n, Number.NaN] });
    // A hole is read as undefined, as includes reads it
    list.length = 8;
    expect(S.partsOf(check)).toEqual({
      kind: 'value',
      values: ['a', 1, null, undefined, 2n, Number.NaN, undefined, undefined],
    });
    expect(S.partsOf(S.oneOf([]))).toEqual({ kind: 'value', values: [] });
  });

  test('oneOf() whose list holds an object, a list or a function says nothing while it does, as literal() of one does', () => {
    const list: unknown[] = ['a'];
    const check = S.oneOf(list);

    for (const reference of [{}, [], () => 1]) {
      list.push(reference);
      expect(S.partsOf(check)).toBeUndefined();
      list.pop();
    }
    expect(S.partsOf(check)).toEqual({ kind: 'value', values: ['a'] });
  });

  test('stringEnum() says it takes strings, and its values, read from its list at each ask', () => {
    const list = ['admin', 'user'];
    const check = S.stringEnum(list);

    expect(S.partsOf(check)).toEqual({ kind: 'value', takes: 'string', values: ['admin', 'user'] });
    list.push('guest');
    expect(S.partsOf(check)).toEqual({ kind: 'value', takes: 'string', values: ['admin', 'user', 'guest'] });
  });

  test('the values said are a frozen copy, the one the last ask said while the list holds the same values', () => {
    const list: unknown[] = ['a', Number.NaN];
    const check = S.oneOf(list);
    const first = S.partsOf(check);
    const values = first?.kind === 'value' ? first.values : undefined;

    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(values)).toBe(true);
    expect(values).not.toBe(list);
    const again = S.partsOf(check);
    expect(again?.kind === 'value' ? again.values : undefined).toBe(values);
    list[1] = -0;
    const changed = S.partsOf(check);
    expect(changed?.kind === 'value' ? changed.values : undefined).toEqual(['a', -0]);
    expect(values).toEqual(['a', Number.NaN]);
  });

  test('a check whose first test is no kind says it checks one value, as before, or nothing', () => {
    const value = S.partsOf(S.parseNumber());

    expect(value).toEqual({ kind: 'value' });
    for (const check of [
      S.parseBigInt(),
      S.parseEnum({ A: 'a' }),
      S.parseDate(),
      S.parseBool(),
      S.enumValue({ A: 'a' }),
    ]) {
      expect(S.partsOf(check)).toBe(value);
    }
    for (const rule of [S.minLength(2), S.pattern(/a/), S.email(), S.url(), S.isoTime(), S.isoDateTime(), S.min(1)]) {
      expect(S.partsOf(rule)).toBeUndefined();
    }
  });

  test('the library keeps what each check it made says it takes, and nothing for any other validator', () => {
    const list: unknown[] = ['a', 1];
    const pick = S.oneOf(list);

    expect<unknown>(describedBy(S.string())).toBe(S.partsOf(S.string()));
    expect<unknown>(describedBy(S.integer())).toBe(S.partsOf(S.number()));
    expect(describedBy(S.parseNumber())).toEqual({ kind: 'value' });
    expect(describedBy(S.literal('a'))).toEqual({ kind: 'value', takes: 'string', values: ['a'] });
    expect(describedBy(pick)).toEqual({ kind: 'value', values: ['a', 1] });
    // Read from the list at each call, as the check reads it
    list.push('b');
    expect(describedBy(pick)).toEqual({ kind: 'value', values: ['a', 1, 'b'] });
    list.push({});
    expect(describedBy(pick)).toBeUndefined();
    expect(describedBy(S.stringEnum(['a']))).toEqual({ kind: 'value', takes: 'string', values: ['a'] });
    for (const other of [
      S.object({ a: S.string() }),
      S.minLength(1),
      S.literal({}),
      (value: unknown) => ok(value),
      new Proxy(S.string(), {}),
      S.string().bind(undefined),
    ]) {
      expect(describedBy(other)).toBeUndefined();
    }
  });

  test('withParts says what it is given of the kind and values taken, and the library keeps nothing for it', () => {
    const mine: S.Validator<unknown, unknown> = (value) => ok(value);
    const taking = S.withParts(mine, { kind: 'value', takes: 'string' });
    const values = ['a', 1];
    const fixed = S.withParts(mine, { kind: 'value', values });
    const listed = S.withParts(mine, { kind: 'value', takes: 'number', values: [1, 2] });

    // A kind alone is said as the library's checks of that kind say it
    expect(S.partsOf(taking)).toBe(S.partsOf(S.string()));
    expect(S.partsOf(fixed)).toEqual({ kind: 'value', values });
    expect(S.partsOf(listed)).toEqual({ kind: 'value', takes: 'number', values: [1, 2] });
    expect([describedBy(taking), describedBy(fixed), describedBy(listed)]).toEqual([undefined, undefined, undefined]);
  });

  test('withParts reads the values it is given at each ask', () => {
    const values: (string | number)[] = ['a'];
    const fixed = S.withParts((value: unknown) => ok(value), { kind: 'value', values });

    expect(S.partsOf(fixed)).toEqual({ kind: 'value', values: ['a'] });
    values.push(1);
    expect(S.partsOf(fixed)).toEqual({ kind: 'value', values: ['a', 1] });
  });

  test.each<[string, unknown]>([
    ['a kind this copy doesn’t know', { kind: 'value', takes: 'symbol' }],
    ['a kind that is no string', { kind: 'value', takes: 1 }],
    ['a kind written in capitals', { kind: 'value', takes: 'String' }],
    ['values that are no list', { kind: 'value', values: 'ab' }],
    ['values that are null', { kind: 'value', values: null }],
    ['values holding an object', { kind: 'value', values: ['a', {}] }],
    ['values holding a function', { kind: 'value', values: [() => 1] }],
  ])('parts of a check of one value with %s say nothing', (_name, parts) => {
    const said = S.withParts((value: unknown) => ok(value), parts as S.SchemaParts);
    const carried = Object.defineProperty((value: unknown) => ok(value), PARTS, { value: parts });

    expect([S.partsOf(said), S.partsOf(carried)]).toEqual([undefined, undefined]);
  });

  test('a kind or values planted on Object.prototype are said by no check that doesn’t hold them as its own', () => {
    const plain = S.withParts((value: unknown) => ok(value), { kind: 'value' });
    try {
      Reflect.defineProperty(Object.prototype, 'takes', { value: 'string', configurable: true, writable: true });
      Reflect.defineProperty(Object.prototype, 'values', { value: ['a'], configurable: true, writable: true });
      expect([S.partsOf(plain), S.partsOf(S.parseNumber())]).toEqual([{ kind: 'value' }, { kind: 'value' }]);
      expect(S.partsOf(S.string())).toEqual({ kind: 'value', takes: 'string' });
    } finally {
      Reflect.deleteProperty(Object.prototype, 'takes');
      Reflect.deleteProperty(Object.prototype, 'values');
    }
  });

  test('values cost one each from a budget, as a list’s entries do', () => {
    const budget: S.PartsBudget = { left: 10 };

    expect(S.partsOf(S.oneOf(['a', 'b', 'c']), budget)).toEqual({ kind: 'value', values: ['a', 'b', 'c'] });
    expect(budget.left).toBe(6);
    const short: S.PartsBudget = { left: 3 };
    expect(S.partsOf(S.oneOf(['a', 'b', 'c']), short)).toBeUndefined();
    expect(short.left).toBe(0);
  });
});

describe('parseString says nothing: it accepts a list or an object', () => {
  test('partsOf is undefined, and it still turns a list into a string', () => {
    expect(S.partsOf(S.parseString())).toBeUndefined();
    expect(S.parseString()(['a', 'b'])).toEqual(ok('a,b'));
  });
});

describe('a combinator given what the types reject builds and says nothing', () => {
  const text = S.string();

  // Each combinator is given what the types reject
  test.each<[string, () => unknown]>([
    ['union(5)', () => S.union(5 as never)],
    ['union(undefined)', () => S.union(undefined as never)],
    ['tuple(5)', () => S.tuple(5 as never)],
    ['tuple(undefined)', () => S.tuple(undefined as never)],
    ['object(5)', () => S.object(5 as never)],
    ['object(null)', () => S.object(null as never)],
    ["discriminatedUnion('k', 5)", () => S.discriminatedUnion('k', 5 as never)],
    ['array(5)', () => S.array(5 as never)],
    ['tupleOf(5, 2)', () => S.tupleOf(5 as never, 2)],
    ['required(5)', () => S.required(5 as never)],
    ['optional(5)', () => S.optional(5 as never)],
    ['emptyAsOptional(5)', () => S.emptyAsOptional(5 as never)],
    ["object({ a: text }, { strict: 'yes' })", () => S.object({ a: text }, { strict: 'yes' as never })],
    ['chain(5)', () => S.chain(5 as never)],
    ['chain(text, 5)', () => S.chain(text, 5 as never)],
    ['chainAsync(text, 5)', () => S.chainAsync(text, 5 as never)],
    ['union([5])', () => S.union([5 as never])],
    ['union([text, 5])', () => S.union([text, 5 as never])],
    ['tuple([5])', () => S.tuple([5 as never])],
    ['tuple([text, 5])', () => S.tuple([text, 5 as never])],
    [
      'tuple of a list with a hole',
      () => {
        const items = [text];
        items.length = 2;
        return S.tuple(items);
      },
    ],
    ['object({ a: 5 })', () => S.object({ a: 5 as never })],
    ['object({ a: text, b: 5 })', () => S.object({ a: text, b: 5 as never })],
    ['union([text, undefined])', () => S.union([text, undefined as never])],
    ['tuple([text, undefined])', () => S.tuple([text, undefined as never])],
    ['chain(text, undefined)', () => S.chain(text, undefined as never)],
    ["discriminatedUnion('k', { a: 5 })", () => S.discriminatedUnion('k', { a: 5 as never })],
    ["discriminatedUnion('k', { a: text, b: 5 })", () => S.discriminatedUnion('k', { a: text, b: 5 as never })],
  ])('%s builds and says nothing', (_name, build) => {
    let built: unknown;
    expect(() => {
      built = build();
    }).not.toThrow();

    expect(S.partsOf(built)).toBeUndefined();
  });

  test.each<[string, () => unknown]>([
    ['array(5)', () => S.array(5 as never)],
    ['tupleOf(5, 2)', () => S.tupleOf(5 as never, 2)],
    ['required(5)', () => S.required(5 as never)],
  ])('%s, which reads what it was given as it is built, holds no key of its own that is a symbol', (_name, build) => {
    const built = build();

    expect(typeof built === 'function' ? Object.getOwnPropertySymbols(built) : undefined).toEqual([]);
  });

  test('run, union(5) fails with no errors, and tuple(5) fails expecting a tuple of length undefined', () => {
    expect(S.union(5 as never)('x')).toEqual(err([]));
    expect(S.tuple(5 as never)(['a'])).toEqual(
      err([{ path: [], message: 'Expected tuple of length undefined, got 1' }]),
    );
  });

  test('object() and discriminatedUnion() that say nothing, for what else they were given, read no entry of their record', () => {
    let reads = 0;
    const record = () => ({
      get a(): never {
        reads += 1;
        throw new Error('read');
      },
    });

    expect(S.partsOf(S.object(record(), { strict: 'yes' as never }))).toBeUndefined();
    expect(S.partsOf(S.discriminatedUnion(5 as never, record()))).toBeUndefined();
    expect(reads).toBe(0);
  });

  test("run, union([5]) given 'x' and object({ a: 5 }) given { a: 'x' } each throw a TypeError", () => {
    expect(() => S.union([5 as never])('x')).toThrow(TypeError);
    expect(() => S.object({ a: 5 as never })({ a: 'x' })).toThrow(TypeError);
  });
});

describe('an entry that object() and discriminatedUnion() skip when they run is left out of what they say', () => {
  const name = S.required(S.string());
  const circle = S.object({ kind: S.required(S.literal('circle')) });
  // What a record's entry can be that the types reject and `if (!validator)` skips
  const skipped: [string, unknown][] = [
    ['undefined', undefined],
    ['null', null],
    ['false', false],
    ['0', 0],
    ['an empty string', ''],
    ['NaN', Number.NaN],
  ];

  test.each(skipped)('object() with a field that is %s says its other fields, and runs as before', (_name, entry) => {
    const user = S.object({ name, nickname: entry as never });

    const parts = S.partsOf(user);
    const fields = parts?.kind === 'object' ? parts.fields : undefined;
    expect(Object.keys(fields ?? { none: name })).toEqual(['name']);
    expect(fields?.['name']).toBe(name);
    expect(fields === undefined || 'nickname' in fields).toBe(false);

    expect(user({ name: 'Ada' })).toEqual(ok({ name: 'Ada' }));
    // The key is the record's own, so strict mode takes it, and the entry is skipped
    expect(user({ name: 'Ada', nickname: 'A' })).toEqual(ok({ name: 'Ada' }));
  });

  test.each(skipped)(
    'discriminatedUnion() with a variant that is %s says its other variants, and runs as before',
    (_name, entry) => {
      const shape = S.discriminatedUnion('kind', { circle, square: entry as never });

      const parts = S.partsOf(shape);
      const variants = parts?.kind === 'discriminatedUnion' ? parts.variants : undefined;
      expect(Object.keys(variants ?? { none: circle })).toEqual(['circle']);
      expect(variants?.['circle']).toBe(circle);
      expect(variants === undefined || 'square' in variants).toBe(false);

      expect(shape({ kind: 'circle' })).toEqual(ok({ kind: 'circle' }));
      // Its message names the variants it says
      expect(shape({ kind: 'square' })).toEqual(err([{ path: ['kind'], message: 'Value must be one of: circle' }]));
    },
  );

  test('an object whose every field is skipped says it has no fields', () => {
    const parts = S.partsOf(S.object({ nickname: undefined as never }));

    expect(parts).toEqual({ kind: 'object', fields: {}, strict: true });
  });

  test('an entry that is neither a validator nor skipped still makes the schema say nothing', () => {
    expect(S.partsOf(S.object({ name, nickname: undefined as never, age: 5 as never }))).toBeUndefined();
    expect(
      S.partsOf(S.discriminatedUnion('kind', { circle, square: undefined as never, oval: {} as never })),
    ).toBeUndefined();
  });

  test('the record given is left as it was: the skipped entry is still its own', () => {
    const record = { name, nickname: undefined as never };
    S.object(record);

    expect(Object.keys(record)).toEqual(['name', 'nickname']);
    expect(Object.isFrozen(record)).toBe(false);
  });

  test('withParts given a record with such an entry leaves it out too, as it reads a record as the two do', () => {
    const run = (value: unknown) => name(value);

    expect(
      S.partsOf(S.withParts(run, { kind: 'object', fields: { name, nickname: undefined as never }, strict: true })),
    ).toEqual({ kind: 'object', fields: { name }, strict: true });
  });
});

describe('a list is said by its indexes, and no method of it is called', () => {
  const text = S.string();
  const count = S.number();
  /** A list of the two validators, typed as `union` takes it. */
  const both = (): S.Validator<unknown, string | number>[] => [text, count];
  /** The members a union says it has. */
  const membersOf = (schema: unknown) => {
    const parts = S.partsOf(schema);
    return parts?.kind === 'union' ? parts.members : undefined;
  };

  test('a list whose own iterator gives fewer entries says every member', () => {
    const members = both();
    Object.defineProperty(members, Symbol.iterator, { value: () => [text][Symbol.iterator]() });
    expect([...members]).toEqual([text]);

    const either = S.union(members);

    expect(either(5)).toEqual(ok(5));
    expect(membersOf(either)).toEqual([text, count]);
  });

  test('a list whose own entries() gives fewer entries says every member', () => {
    const members = both();
    Object.defineProperty(members, 'entries', { value: () => [text].entries() });
    expect([...members.entries()]).toEqual([[0, text]]);

    const either = S.union(members);

    expect(either(5)).toEqual(ok(5));
    expect(membersOf(either)).toEqual([text, count]);
  });

  test('a list with a key named entries that is no function builds, and says every member', () => {
    const members = Object.assign(both(), { entries: 1 });
    const steps = Object.assign([text], { entries: 'note' });

    const either = S.union(members);
    expect(either(5)).toEqual(ok(5));
    expect(membersOf(either)).toEqual([text, count]);

    const pair = S.partsOf(S.tuple(members as never));
    expect(pair?.kind === 'tuple' ? pair.items : undefined).toEqual([text, count]);

    const chained = S.partsOf(S.withParts(text, { kind: 'chain', steps: steps as never }));
    expect(chained?.kind === 'chain' ? chained.steps : undefined).toEqual([text]);
  });

  test('a list with no prototype, which has no method at all, builds, runs and says every member', () => {
    const members = both();
    Object.setPrototypeOf(members, null);

    const either = S.union(members);

    expect(either(5)).toEqual(ok(5));
    expect(membersOf(either)).toEqual([text, count]);
  });

  /** A list that notes each of its keys that is read, in order. */
  const noting = <T>(list: T[]) => {
    const read: string[] = [];
    const noted = new Proxy(list, {
      get(target, key, receiver) {
        if (typeof key === 'string') read.push(key);
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    return { noted, read };
  };

  test('each index is read once from 0 up, and the length before each, as union reads them when it runs, at each ask', () => {
    const { noted, read } = noting(both());

    const either = S.union(noted);
    expect(read).toEqual([]);

    expect(membersOf(either)).toEqual([text, count]);
    expect(read).toEqual(['length', '0', 'length', '1', 'length']);
    expect(membersOf(either)).toEqual([text, count]);
    expect(read).toEqual(['length', '0', 'length', '1', 'length', 'length', '0', 'length', '1', 'length']);
  });

  test('a list that grows as an index of it is read is said to its end, as union runs it', () => {
    const members = both();
    const growing = new Proxy(members, {
      get(target, key, receiver) {
        if (key === '0' && target.length === 2) target.push(text);
        return Reflect.get(target, key, receiver) as unknown;
      },
    });

    expect(membersOf(S.union(growing))).toEqual([text, count, text]);
  });

  test("a tuple's list is read as tuple runs it: its length once as the ask starts, then each index once from 0 up, at each ask", () => {
    const { noted, read } = noting(both());

    const pair = S.tuple(noted);
    expect(read).toEqual([]);

    expect(S.partsOf(pair)).toEqual({ kind: 'tuple', items: [text, count] });
    expect(read).toEqual(['length', '0', '1']);
    expect(S.partsOf(pair)).toEqual({ kind: 'tuple', items: [text, count] });
    expect(read).toEqual(['length', '0', '1', 'length', '0', '1']);
  });

  test('a tuple whose list grows as an index of it is read says the items it had as the ask started, as a run checks them', () => {
    const grown = () =>
      new Proxy(both(), {
        get(target, key, receiver) {
          if (key === '0' && target.length === 2) target.push(text);
          return Reflect.get(target, key, receiver) as unknown;
        },
      });

    expect(S.partsOf(S.tuple(grown()))).toEqual({ kind: 'tuple', items: [text, count] });
    expect(S.tuple(grown())(['a', 1]).ok).toBe(true);
  });

  test('a tuple whose list loses an entry before the ask reaches it says nothing, as a run throws there', () => {
    const shrunk = () =>
      new Proxy(both(), {
        get(target, key, receiver) {
          if (key === '0') target.length = 1;
          return Reflect.get(target, key, receiver) as unknown;
        },
      });

    expect(S.partsOf(S.tuple(shrunk()))).toBeUndefined();
    expect(() => S.tuple(shrunk())(['a', 1])).toThrow(TypeError);
  });

  test('the copy stops at the first entry that is no validator: no index after it is read, and the list says nothing', () => {
    const { noted, read } = noting<unknown>([text, 5, count]);

    expect(S.partsOf(S.union(noted as never))).toBeUndefined();
    expect(read).toEqual(['length', '0', 'length', '1']);

    // So a list of holes says nothing however long it is
    const holes: S.Validator<unknown, string>[] = [];
    holes.length = 10_000_000;
    const noticed = noting(holes);
    expect(S.partsOf(S.union(noticed.noted))).toBeUndefined();
    expect(noticed.read).toEqual(['length', '0']);
  });

  test('the items of a tuple, their length read once, and the steps of a chain, their length read before each index, are read up to that entry, and no index twice', () => {
    const items = noting<unknown>([text, 5, count]);
    expect(S.partsOf(S.tuple(items.noted as never))).toBeUndefined();
    expect(items.read).toEqual(['length', '0', '1']);

    // chain() makes a list of its own, so the steps are given through withParts
    const steps = noting<unknown>([text, 5, count]);
    const run = (value: unknown) => text(value);
    expect(S.partsOf(S.withParts(run, { kind: 'chain', steps: steps.noted as never }))).toBeUndefined();
    expect(steps.read).toEqual(['length', '0', 'length', '1']);
  });
});

describe('a combinator reads nothing of what it was given as it is built, and says nothing while reading it throws', () => {
  const text = S.string();
  const boom = new Error('boom');
  /** A trap that throws. */
  const throwing = (): never => {
    throw boom;
  };

  test('union() of a list whose getter at an index names the union builds, runs, and says what the getter gives when asked', () => {
    let reads = 0;
    const members: S.Validator<unknown, unknown>[] = [text];
    Object.defineProperty(members, 1, {
      get: () => {
        reads += 1;
        return S.array(either);
      },
      enumerable: true,
    });
    const either: S.Validator<unknown, unknown> = S.union(members);
    expect(reads).toBe(0);

    const parts = S.partsOf(either);
    const member = parts?.kind === 'union' ? parts.members[1] : undefined;
    expect(S.partsOf(member)).toEqual({ kind: 'array', item: either });
    expect(reads).toBe(1);
    expect(either('a')).toEqual(ok('a'));
    expect(either(['a', ['b']])).toEqual(ok(['a', ['b']]));
  });

  test('tuple() of a list whose getter at an index names the tuple builds, runs, and says what the getter gives when asked', () => {
    let reads = 0;
    const items: S.Validator<unknown, unknown>[] = [text];
    Object.defineProperty(items, 1, {
      get: () => {
        reads += 1;
        return S.optional(pair);
      },
      enumerable: true,
    });
    const pair: S.Validator<unknown, unknown> = S.tuple(items as never);
    expect(reads).toBe(0);

    const parts = S.partsOf(pair);
    const item = parts?.kind === 'tuple' ? parts.items[1] : undefined;
    expect(S.partsOf(item)).toEqual({ kind: 'optional', inner: pair });
    expect(reads).toBe(1);
    expect(pair(['a', ['b', undefined]])).toEqual(ok(['a', ['b', undefined]]));
  });

  test('a list whose getter throws says nothing while it throws, and its members once it gives them', () => {
    let ready = false;
    const members: S.Validator<unknown, unknown>[] = [text];
    Object.defineProperty(members, 1, {
      get: () => {
        if (!ready) throw new Error('not there yet');
        return text;
      },
      enumerable: true,
    });
    const either = S.union(members);

    expect(S.partsOf(either)).toBeUndefined();
    ready = true;
    expect(S.partsOf(either)).toEqual({ kind: 'union', members: [text, text] });
  });

  test.each([
    ['its keys are listed', { ownKeys: throwing }],
    ['a key is described', { getOwnPropertyDescriptor: throwing }],
    ['a key is read', { get: throwing }],
  ])('object() and discriminatedUnion() of a record that throws when %s', (_name, traps) => {
    const user = S.object(new Proxy({ name: text }, traps));
    const shape = S.discriminatedUnion('kind', new Proxy({ circle: S.object({ kind: S.literal('circle') }) }, traps));

    expect(S.partsOf(user)).toBeUndefined();
    expect(S.partsOf(shape)).toBeUndefined();
    // The error comes when the schema runs and reads its record again, which object() does in each of these ways
    expect(() => user({ name: 'Ada' })).toThrow(boom);
  });

  test.each([
    ['its length is read', (key: PropertyKey) => key === 'length'],
    ['an index is read', (key: PropertyKey) => key === '0'],
  ])('union() and tuple() of a list that throws when %s', (_name, isRefused) => {
    const list = (): S.Validator<unknown, string>[] =>
      new Proxy([text], {
        get(target, key, receiver) {
          if (isRefused(key)) throw boom;
          return Reflect.get(target, key, receiver) as unknown;
        },
      });

    const either = S.union(list());
    expect(S.partsOf(either)).toBeUndefined();
    expect(S.partsOf(S.tuple(list() as never))).toBeUndefined();
    expect(() => either('a')).toThrow(boom);
  });

  test('withParts throws nothing either: it reads what you gave it when it is asked', () => {
    const run = (value: unknown) => text(value);
    const fields = new Proxy({ name: text }, { ownKeys: throwing });
    const members = new Proxy([text], { get: throwing });

    const object = S.withParts(run, { kind: 'object', fields, strict: true });
    const union = S.withParts(run, { kind: 'union', members });

    expect(S.partsOf(object)).toBeUndefined();
    expect(S.partsOf(union)).toBeUndefined();
  });
});

describe('withParts', () => {
  /** The parts, with the one entry of the list or record under `key` made a getter that runs `get` on its value. */
  const withEntryGetter = (parts: S.SchemaParts, key: string, get: (value: unknown) => unknown): S.SchemaParts => {
    const container: unknown = Reflect.get(parts, key);
    if (typeof container === 'object' && container !== null) {
      const entry = Array.isArray(container) ? 0 : 'a';
      const value: unknown = Reflect.get(container, entry);
      Object.defineProperty(container, entry, { get: () => get(value), enumerable: true });
    }
    return parts;
  };

  test('returns a new validator that runs the one it was given and says the parts', () => {
    const user = S.object({ name: S.required(S.string()) });
    const calls: [unknown, string[] | undefined][] = [];
    const around = (value: unknown, path?: string[]) => {
      calls.push([value, path]);
      return user(value, path);
    };

    const said = S.withParts(around, { kind: 'wrapper', inner: user });

    expect(said).not.toBe(around);
    expect(S.partsOf(said)).toEqual({ kind: 'wrapper', inner: user });
    // the function it was given is left as it was
    expect(S.partsOf(around)).toBeUndefined();
    expect(said({ name: 'Ada' }).ok).toBe(true);
    expect(said({ name: 1 }, ['user'])).toEqual(user({ name: 1 }, ['user']));
    expect(calls).toEqual([
      [{ name: 'Ada' }, undefined],
      [{ name: 1 }, ['user']],
    ]);
  });

  test('the validator it returns has a length of 1, as every validator has', () => {
    const around = (value: unknown, path?: string[]) => part(value, path);

    const said = S.withParts(around, { kind: 'wrapper', inner: part });

    // whatever the length of the function it was given
    expect(around).toHaveLength(2);
    expect(said).toHaveLength(1);
  });

  test('the function it was given is called with the value and the path, and with nothing else', () => {
    const calls: unknown[][] = [];
    const around = (...given: unknown[]) => {
      calls.push(given);
      return ok(given[0]);
    };
    const said = S.withParts(around, { kind: 'value' });

    said('x');
    said('x', ['a']);
    // What comes after the path is not handed on
    Reflect.apply(said, undefined, ['x', ['a'], 'more']);
    // As ['p', 'q'].map(said) calls it, with the index and the list: the index, which is no path, is handed on as the
    // root path [], as the library's own take it, and the list is not
    Reflect.apply(said, undefined, ['p', 0, ['p', 'q']]);

    expect(calls).toStrictEqual([
      ['x', undefined],
      ['x', ['a']],
      ['x', ['a']],
      ['p', []],
    ]);
  });

  test('the function it was given keeps its own members: one with a cancel of its own still has exactly that key, and the same cancel', () => {
    const cancel = (): void => undefined;
    // A debounced schema has one, as in the docs
    const debounced = Object.assign((value: unknown) => ok(value), { cancel });

    S.withParts(debounced, { kind: 'wrapper', inner: part });

    expect(Object.keys(debounced)).toEqual(['cancel']);
    expect(debounced.cancel).toBe(cancel);
  });

  test('the validator it returns passes on a throw from the one it was given', () => {
    const boom = new Error('boom');
    const throws = (): never => {
      throw boom;
    };

    expect(() => S.withParts(throws, { kind: 'value' })('a')).toThrow(boom);
  });

  test('throws nothing of its own: any validator can be given, any number of times, and each result says its own parts', () => {
    const user = S.object({ name: S.required(S.string()) });

    const value = S.withParts(user, { kind: 'value' });
    const wrapper = S.withParts(user, { kind: 'wrapper', inner: user });
    const again = S.withParts(value, { kind: 'wrapper', inner: user });

    expect(S.partsOf(value)).toEqual({ kind: 'value' });
    expect(S.partsOf(wrapper)).toEqual({ kind: 'wrapper', inner: user });
    expect(S.partsOf(again)).toEqual({ kind: 'wrapper', inner: user });
    expect(new Set([user, value, wrapper, again]).size).toBe(4);
    // what the validator it was given says is unchanged
    expect(S.partsOf(user)?.kind).toBe('object');
  });

  describe('a getter of the parts it is given that throws, wherever it runs, makes it say nothing, and withParts throws nothing', () => {
    const boom = new Error('boom');
    /** The target, with a getter that throws `boom` at `key`. */
    const throwingAt = <T extends object>(target: T, key: PropertyKey): T =>
      Object.defineProperty(target, key, {
        get() {
          throw boom;
        },
        enumerable: true,
      });

    // Every member the body of each kind has, the kind included
    const members = eachKind.flatMap(([label, make]) =>
      Object.keys(make()).map((key): [string, () => S.SchemaParts] => [
        `the ${key} of ${label}`,
        () => throwingAt(make(), key),
      ]),
    );
    // An entry of every list or record the parts hold
    const entries = eachContainer.map(([label, key, make]): [string, () => S.SchemaParts] => [
      `an entry in the ${key} of ${label}`,
      () =>
        withEntryGetter(make(), key, () => {
          throw boom;
        }),
    ]);
    // The same, with parts that inherit every member from the object that has the getter, or the list or record whose
    // entry is one
    const inherited = [...members, ...entries].map(([name, parts]): [string, () => S.SchemaParts] => [
      `${name}, which the parts inherit from their prototype`,
      // Object.create is typed to return anything
      () => Object.create(parts()),
    ]);
    // And a class instance, which has its getter on its prototype
    class Broken {
      readonly kind = 'array';
      readonly item = part;
      get length(): number {
        throw boom;
      }
    }
    const classInstance: [string, () => S.SchemaParts] = [
      'the length of array parts that are a class instance',
      () => new Broken(),
    ];

    test.each([...members, ...entries, ...inherited, classInstance])('a getter of %s', (_name, parts) => {
      const given = parts();

      let said: unknown;
      expect(() => {
        said = S.withParts(part, given);
      }).not.toThrow();

      expect(S.partsOf(said)).toBeUndefined();
    });
  });

  test('an async validator stays async', async () => {
    const notTaken = S.chainAsync(
      S.string(),
      S.refineAsync<string>((name) => Promise.resolve(name !== 'admin')),
    );

    const said = S.withParts(notTaken, { kind: 'value' });

    const pending = said('admin');
    expect(pending).toBeInstanceOf(Promise);
    const taken = await pending;
    const free = await said('ada');
    expect(taken.ok).toBe(false);
    expect(free.ok).toBe(true);
  });

  test('the parts are read when it is asked: a list changed later is said as it is then, as a frozen copy', () => {
    const steps: S.Validator<unknown, unknown>[] = [S.string()];
    const said = S.withParts(S.string(), { kind: 'chain', steps });
    steps.push(S.number());

    const parts = S.partsOf(said);
    expect(parts?.kind === 'chain' ? parts.steps.length : 0).toBe(2);
    expect(parts?.kind === 'chain' && Object.isFrozen(parts.steps)).toBe(true);
    expect(Object.isFrozen(parts)).toBe(true);
  });

  test('parts whose kind is changed later are said as their kind is at each ask', () => {
    const text = S.string();
    const count = S.number();
    const parts: {
      kind: 'array' | 'optional';
      item: S.Validator<unknown, unknown>;
      inner: S.Validator<unknown, unknown>;
    } = { kind: 'array', item: text, inner: count };
    const said = S.withParts(text, parts);
    expect(S.partsOf(said)).toEqual({ kind: 'array', item: text });
    parts.kind = 'optional';
    expect(S.partsOf(said)).toEqual({ kind: 'optional', inner: count });
  });

  test('the items, members and steps it records are the list’s entries: a key the list has that is no index isn’t copied', () => {
    const text = S.string();
    /** A list of the one validator, with a key of its own that is no index. */
    const noted = () => Object.assign([text], { note: 1 });
    const tuple = S.partsOf(S.withParts(text, { kind: 'tuple', items: noted() }));
    const union = S.partsOf(S.withParts(text, { kind: 'union', members: noted() }));
    const chain = S.partsOf(S.withParts(text, { kind: 'chain', steps: noted() }));
    const lists = [
      ['items', tuple?.kind === 'tuple' ? tuple.items : undefined],
      ['members', union?.kind === 'union' ? union.members : undefined],
      ['steps', chain?.kind === 'chain' ? chain.steps : undefined],
    ] as const;

    for (const [name, list] of lists) {
      expect([name, list === undefined ? undefined : Object.keys(list)]).toEqual([name, ['0']]);
    }
  });

  test.each([
    ['null', null],
    ['undefined', undefined],
    ['a union whose members are a number', { kind: 'union', members: 5 }],
    ['a string', 'value'],
    ['an unknown kind', { kind: 'nope' }],
    ['an object without its fields', { kind: 'object' }],
    ['a wrapper without what it wraps', { kind: 'wrapper' }],
  ])('given %s as parts, it returns a validator that runs the one it was given and says nothing', (_name, parts) => {
    const calls: [unknown, string[] | undefined][] = [];
    const mine = (value: unknown, path?: string[]) => {
      calls.push([value, path]);
      return ok(value);
    };

    // parts the types reject
    const said = S.withParts(mine, parts as S.SchemaParts);

    expect(said).not.toBe(mine);
    expect(S.partsOf(said)).toBeUndefined();
    expect(said(1, ['a'])).toEqual(ok(1));
    expect(calls).toEqual([[1, ['a']]]);
  });

  // An entry of a record that is null or undefined is left out instead, as object() leaves it out (above)
  test.each(withNoValidator.filter((row) => !row[2]))(
    'given parts with %s, it returns a validator that runs the one it was given and says nothing',
    (_name, make) => {
      const text = S.string();

      const said = S.withParts(text, make());

      expect(S.partsOf(said)).toBeUndefined();
      expect(said('a')).toEqual(ok('a'));
      expect(said(1, ['a'])).toEqual(text(1, ['a']));
    },
  );

  test('given parts whose kind is an object with a toString that throws, it says nothing and throws nothing, and partsOf of such parts set by hand says nothing', () => {
    const boom = new Error('boom');
    // Parts the types reject: the kind is no string
    const parts: unknown = {
      kind: {
        toString(): string {
          throw boom;
        },
      },
    };
    const mine = (value: unknown) => ok(value);

    let said: unknown;
    expect(() => {
      said = S.withParts(mine, parts as S.SchemaParts);
    }).not.toThrow();
    expect(typeof said).toBe('function');
    expect(S.partsOf(said)).toBeUndefined();

    const carrying = Object.defineProperty((input: unknown) => input, PARTS, { value: parts });
    let read: unknown = 'not read';
    expect(() => {
      read = S.partsOf(carrying);
    }).not.toThrow();
    expect(read).toBeUndefined();
  });

  test('given parts with fields or variants, the records it says have no prototype', () => {
    const text = S.string();
    const object = S.partsOf(S.withParts(text, { kind: 'object', fields: { a: text }, strict: true }));
    const union = S.partsOf(S.withParts(text, { kind: 'discriminatedUnion', field: 'k', variants: { a: text } }));

    expect(object?.kind === 'object' ? Object.getPrototypeOf(object.fields) : undefined).toBeNull();
    expect(union?.kind === 'discriminatedUnion' ? Object.getPrototypeOf(union.variants) : undefined).toBeNull();
  });

  describe('what it says is what partsOf reads back: the kind and its members, read wherever they live, at each ask', () => {
    const item = S.string();

    test('a member a class instance has through a getter is recorded', () => {
      class Triple {
        readonly kind = 'array';
        readonly item = item;
        get length() {
          return 3;
        }
      }
      const parts: S.SchemaParts = new Triple();

      expect(S.partsOf(S.withParts(item, parts))).toEqual({ kind: 'array', item, length: 3 });
    });

    test('while a length is planted on Object.prototype, an array says only a length its parts hold as their own, and with none planted, one they inherit too', () => {
      class Triple {
        readonly kind = 'array';
        readonly item = item;
        get length() {
          return 3;
        }
      }
      // Object.create is typed to return anything
      const inherited: S.SchemaParts = Object.create({ kind: 'array', item, length: 5 });
      const ownGetter: S.SchemaParts = {
        kind: 'array',
        item,
        get length() {
          return 6;
        },
      };
      const said = () =>
        [
          S.array(item),
          S.withParts(item, { kind: 'array', item }),
          S.tupleOf(item, 4),
          S.withParts(item, new Triple()),
          S.withParts(item, inherited),
          S.withParts(item, ownGetter),
        ].map((validator) => S.partsOf(validator));
      let planted: unknown;
      try {
        Reflect.defineProperty(Object.prototype, 'length', { value: 2, configurable: true, writable: true });
        planted = said();
      } finally {
        Reflect.deleteProperty(Object.prototype, 'length');
      }

      expect(planted).toEqual([
        { kind: 'array', item },
        { kind: 'array', item },
        { kind: 'array', item, length: 4 },
        { kind: 'array', item },
        { kind: 'array', item },
        { kind: 'array', item, length: 6 },
      ]);
      expect(said()).toEqual([
        { kind: 'array', item },
        { kind: 'array', item },
        { kind: 'array', item, length: 4 },
        { kind: 'array', item, length: 3 },
        { kind: 'array', item, length: 5 },
        { kind: 'array', item, length: 6 },
      ]);
    });

    test('a length getter planted on Object.prototype never runs: an array says its parts, with no length', () => {
      let runs = 0;
      let said: unknown;
      try {
        Reflect.defineProperty(Object.prototype, 'length', {
          get: () => {
            runs += 1;
            throw new Error('planted');
          },
          configurable: true,
        });
        said = S.partsOf(S.array(item));
      } finally {
        Reflect.deleteProperty(Object.prototype, 'length');
      }

      expect(said).toEqual({ kind: 'array', item });
      expect(runs).toBe(0);
    });

    test('while a length is planted on Object.prototype, parts whose prototypes go on without end are read, and their prototypes are never looked at', () => {
      let looked = 0;
      /** A prototype whose own prototype is a new one, each time it is looked at. */
      const endless = (): object =>
        new Proxy(
          {},
          {
            getPrototypeOf: () => {
              looked += 1;
              if (looked > 1000) throw new Error('endless');
              return endless();
            },
          },
        );
      // Object.setPrototypeOf is typed to return anything
      const parts: S.SchemaParts = Object.setPrototypeOf({ kind: 'array', item }, endless());
      let said: unknown;
      try {
        Reflect.defineProperty(Object.prototype, 'length', { value: 2, configurable: true, writable: true });
        said = S.partsOf(S.withParts(item, parts));
      } finally {
        Reflect.deleteProperty(Object.prototype, 'length');
      }

      expect(said).toEqual({ kind: 'array', item });
      expect(looked).toBe(0);
    });

    test('members an object inherits from its prototype are recorded', () => {
      const fields = { a: item };
      // Object.create is typed to return anything
      const inherited: S.SchemaParts = Object.create({ kind: 'object', fields, strict: true });

      const said = S.partsOf(S.withParts(item, inherited));
      expect(said).toEqual({ kind: 'object', fields: { a: item }, strict: true });
      expect(said?.kind === 'object' ? said.fields['a'] : undefined).toBe(item);
    });

    test('each member is read once at each ask, so what is checked is what is said', () => {
      let reads = 0;
      const parts = {
        kind: 'wrapper',
        // Reads as a validator the first time only
        get inner() {
          reads += 1;
          return reads === 1 ? item : undefined;
        },
      };

      // The getter's type allows undefined, which the types reject
      const wrapped = S.withParts(item, parts as S.SchemaParts);
      expect(reads).toBe(0);
      expect(S.partsOf(wrapped)).toEqual({ kind: 'wrapper', inner: item });
      expect(reads).toBe(1);
      // read again at the next ask, when it gives no validator
      expect(S.partsOf(wrapped)).toBeUndefined();
      expect(reads).toBe(2);
    });

    /**
     * Parts of a row's kind whose every member is a getter that counts its reads and always answers the same, the reads
     * so far, and the reads that are each member's once.
     */
    const counted = (make: () => S.SchemaParts) => {
      const given = make();
      const keys = Object.keys(given);
      const reads: Record<string, number> = {};
      for (const key of keys) {
        const value: unknown = Reflect.get(given, key);
        Object.defineProperty(given, key, {
          get() {
            reads[key] = (reads[key] ?? 0) + 1;
            return value;
          },
          enumerable: true,
        });
      }
      return { given, reads, once: Object.fromEntries(keys.map((key) => [key, 1])) };
    };

    test.each(eachKind)(
      '%s: it reads nothing as it is built, and the kind and each member once at each ask',
      (_label, make) => {
        const { given, reads, once } = counted(make);

        const said = S.withParts(part, given);
        expect(reads).toEqual({});

        S.partsOf(said);
        expect(reads).toEqual(once);
      },
    );

    test.each(eachKind)('%s set by hand under the key: partsOf reads the kind and each member once', (_label, make) => {
      const { given, reads, once } = counted(make);
      const held = Object.assign((value: unknown) => part(value), { [PARTS]: given });

      expect(S.partsOf(held)).toEqual(make());

      expect(reads).toEqual(once);
    });

    test.each(eachKind)(
      '%s that inherit every member from their prototype: it reads the kind and each member once',
      (_label, make) => {
        const { given, reads, once } = counted(make);
        // Object.create is typed to return anything
        const inherited: S.SchemaParts = Object.create(given);

        S.partsOf(S.withParts(part, inherited));

        expect(reads).toEqual(once);
      },
    );

    test('array parts that are a class instance, with each member a getter on its prototype: it reads the kind and each member once', () => {
      const reads = { kind: 0, item: 0, length: 0 };
      class Counted {
        get kind(): 'array' {
          reads.kind += 1;
          return 'array';
        }
        get item() {
          reads.item += 1;
          return part;
        }
        get length() {
          reads.length += 1;
          return 2;
        }
      }

      S.partsOf(S.withParts(part, new Counted()));

      expect(reads).toEqual({ kind: 1, item: 1, length: 1 });
    });

    test.each(eachContainer)('%s: an ask reads each entry of the %s once', (_label, key, make) => {
      let reads = 0;
      // The entry becomes a getter that counts its reads and always answers the same
      const given = withEntryGetter(make(), key, (value) => {
        reads += 1;
        return value;
      });

      S.partsOf(S.withParts(part, given));

      expect(reads).toBe(1);
    });

    test.each(eachContainer)(
      '%s: an entry of the %s whose getter throws makes that ask say nothing, and the next ask reads it again',
      (_label, key, make) => {
        let reads = 0;
        // The entry becomes a getter that throws the first time it is read, and answers from then on
        const given = withEntryGetter(make(), key, (value) => {
          reads += 1;
          if (reads === 1) throw new Error('boom');
          return value;
        });
        const said = S.withParts(part, given);

        expect(S.partsOf(said)).toBeUndefined();
        expect(reads).toBe(1);
        expect(S.partsOf(said)?.kind).toBe(make().kind);
        expect(reads).toBe(2);
      },
    );

    test('a getter is run on the parts it was given, so one that reads them through this reads its own', () => {
      class Sized {
        readonly kind = 'array';
        readonly item = item;
        readonly #length = 3;
        get length() {
          return this.#length;
        }
      }

      expect(S.partsOf(S.withParts(item, new Sized()))).toEqual({ kind: 'array', item, length: 3 });
    });

    test.each<[string, S.SchemaParts, readonly string[]]>([
      ['object', { kind: 'object', fields: { a: item }, strict: true }, ['kind', 'fields', 'strict']],
      [
        'object that isn’t strict',
        { kind: 'object', fields: { a: item }, strict: false },
        ['kind', 'fields', 'strict'],
      ],
      ['array', { kind: 'array', item }, ['kind', 'item']],
      ['array with a length', { kind: 'array', item, length: 2 }, ['kind', 'item', 'length']],
      ['array with a length that is no whole number', { kind: 'array', item, length: 2.5 }, ['kind', 'item', 'length']],
      ['tuple', { kind: 'tuple', items: [item] }, ['kind', 'items']],
      ['union', { kind: 'union', members: [item] }, ['kind', 'members']],
      [
        'discriminatedUnion',
        { kind: 'discriminatedUnion', field: 'k', variants: { a: item } },
        ['kind', 'field', 'variants'],
      ],
      ['required', { kind: 'required', inner: item }, ['kind', 'inner']],
      ['optional', { kind: 'optional', inner: item }, ['kind', 'inner']],
      ['emptyAsOptional', { kind: 'emptyAsOptional', inner: item }, ['kind', 'inner']],
      ['wrapper', { kind: 'wrapper', inner: item }, ['kind', 'inner']],
      ['chain', { kind: 'chain', steps: [item] }, ['kind', 'steps']],
      ['value', { kind: 'value' }, ['kind']],
    ])('%s: each member is recorded as given, and a key that is no part of the kind isn’t', (_name, parts, keys) => {
      const withNote = { ...parts, note: 1 };

      const said = S.partsOf(S.withParts(item, withNote));
      expect(said).toEqual(parts);
      expect(said === undefined ? undefined : Object.keys(said)).toEqual([...keys]);
    });
  });

  test('a combinator of your own, built from chain, says its own parts', () => {
    const slug = () => S.withParts(S.chain(S.string(), S.minLength(1)), { kind: 'value' });

    expect(S.partsOf(slug())).toEqual({ kind: 'value' });
    expect(S.is('a', slug())).toBe(true);
    expect(S.is('', slug())).toBe(false);
  });
});

describe('an ask that runs other code while it reads', () => {
  test('a getter of a record that asks another validator: each ask says its own parts', () => {
    const inner = S.object({ x: S.string() });
    const count = S.number();
    let innerSaid: S.SchemaParts | undefined;
    const outer = S.object({
      get a() {
        innerSaid = S.partsOf(inner);
        return count;
      },
    });
    expect(S.partsOf(outer)).toEqual({ kind: 'object', fields: { a: count }, strict: true });
    expect(innerSaid?.kind === 'object' ? Object.keys(innerSaid.fields) : undefined).toEqual(['x']);
  });

  test('a function whose own getter under the key asks a validator and gives back what it says: partsOf returns that', () => {
    const asked = S.object({ x: S.string() });
    const foreign = Object.defineProperty(() => ok(1), PARTS, { get: () => Reflect.get(asked, PARTS) });
    const said = S.partsOf(foreign);
    expect(said?.kind === 'object' ? Object.keys(said.fields) : undefined).toEqual(['x']);
  });

  test('a function whose own getter under the key asks a validator and gives back something else: partsOf checks what it gives', () => {
    const asked = S.object({ x: S.string() });
    const notParts = Object.defineProperty(() => ok(1), PARTS, {
      get: () => {
        Reflect.get(asked, PARTS);
        return { kind: 'tuple', items: [1] };
      },
    });
    expect(S.partsOf(notParts)).toBeUndefined();
  });

  test('a getter that changes its record while it is read: the ask and the run each go over the keys Object.keys gave as they began, skipping one deleted by then', () => {
    const count = S.number();
    const changing = (): Record<string, S.Validator<unknown, unknown>> => {
      const record: Record<string, S.Validator<unknown, unknown>> = {
        get a() {
          Reflect.deleteProperty(record, 'b');
          record['c'] = S.string();
          return count;
        },
        b: S.string(),
      };
      return record;
    };
    expect(S.partsOf(S.object(changing()))).toEqual({ kind: 'object', fields: { a: count }, strict: true });
    expect(S.object(changing())({ a: 1, b: 'x' })).toEqual(ok({ a: 1 }));
  });

  test("a getter that deletes a later key its record's prototype also holds: the ask and the run each read that key through the prototype", () => {
    const count = S.number();
    const inherited = S.number();
    const changing = (): Record<string, S.Validator<unknown, unknown>> => {
      const record: Record<string, S.Validator<unknown, unknown>> = Object.create({ b: inherited });
      Object.defineProperty(record, 'a', {
        enumerable: true,
        get: () => {
          Reflect.deleteProperty(record, 'b');
          return count;
        },
      });
      record['b'] = S.string();
      return record;
    };
    expect(S.partsOf(S.object(changing()))).toEqual({
      kind: 'object',
      fields: { a: count, b: inherited },
      strict: true,
    });
    expect(S.object(changing())({ a: 1, b: 2 })).toEqual(ok({ a: 1, b: 2 }));
    expect(S.object(changing())({ a: 1, b: 'x' })).toEqual(err([{ path: ['b'], message: 'Must be a number' }]));
  });

  test('a getter that throws in a record nested in another: the outer schema says its fields, and only the inner one says nothing', () => {
    const inner = S.object({
      get x(): S.Validator<unknown, unknown> {
        throw new Error('not there yet');
      },
    });
    expect(S.partsOf(S.object({ inner }))).toEqual({ kind: 'object', fields: { inner }, strict: true });
    expect(S.partsOf(inner)).toBeUndefined();
  });
});

describe('an ask returns the list or the record the last ask said, while what it reads there is the same', () => {
  const text = S.string();
  const count = S.number();
  /** The list or the record an answer holds, or undefined for one that holds none. */
  const heldBy = (said: S.SchemaParts | undefined): unknown => {
    switch (said?.kind) {
      case 'object': {
        return said.fields;
      }
      case 'discriminatedUnion': {
        return said.variants;
      }
      case 'union': {
        return said.members;
      }
      case 'tuple': {
        return said.items;
      }
      case 'chain': {
        return said.steps;
      }
      default: {
        return undefined;
      }
    }
  };

  test.each<[string, () => unknown]>([
    ['union()', () => S.union([text, count])],
    ['tuple()', () => S.tuple([text, count])],
    [
      'chain()',
      () =>
        S.chain(
          text,
          S.refine(() => true),
        ),
    ],
    ['object()', () => S.object({ a: text, b: count })],
    ['discriminatedUnion()', () => S.discriminatedUnion('k', { a: S.object({ k: S.literal('a') }) })],
    ['withParts()', () => S.withParts(text, { kind: 'union', members: [text, count] })],
    [
      'parts set by hand, with a list',
      () =>
        Object.defineProperty((input: unknown) => input, PARTS, { value: { kind: 'union', members: [text, count] } }),
    ],
    [
      'parts set by hand, with a record',
      () =>
        Object.defineProperty((input: unknown) => input, PARTS, {
          value: { kind: 'object', fields: { a: text, b: count }, strict: true },
        }),
    ],
  ])('%s: each ask returns a new answer, which holds the list or the record the last ask said', (_name, build) => {
    const validator = build();
    const first = S.partsOf(validator);
    const second = S.partsOf(validator);

    expect(heldBy(first)).toBeDefined();
    expect(second).not.toBe(first);
    expect(second).toEqual(first);
    expect(heldBy(second)).toBe(heldBy(first));
  });

  test.each<[string, () => unknown]>([
    ['union()', () => S.union([text])],
    ['tuple()', () => S.tuple([text])],
    ['object()', () => S.object({ a: text })],
    ['discriminatedUnion()', () => S.discriminatedUnion('k', { a: S.object({ k: S.literal('a') }) })],
    ['chain()', () => S.chain(text)],
    ['chainAsync()', () => S.chainAsync(text)],
    ['withParts()', () => S.withParts(text, { kind: 'union', members: [text] })],
  ])(
    '%s, whose parts hold a list or a record, reads them each time it is asked: its key holds a getter',
    (_name, build) => {
      const built = build();

      expect(typeof Object.getOwnPropertyDescriptor(built, PARTS)?.get).toBe('function');
    },
  );

  test('keys planted on Object.prototype are no copy a validator kept: an empty list or record is said as it is, frozen', () => {
    const planted = { list: [], record: { entries: [], copy: { planted: text } } };
    try {
      for (const [key, value] of Object.entries(planted)) {
        Reflect.defineProperty(Object.prototype, key, { value, configurable: true, writable: true });
      }
      for (const validator of [S.union([]), S.tuple([])]) {
        const said = heldBy(S.partsOf(validator));
        expect(said).toEqual([]);
        expect(said).not.toBe(planted.list);
        expect(Object.isFrozen(said)).toBe(true);
      }
      for (const validator of [S.object({}), S.object({ a: undefined as never })]) {
        const said = heldBy(S.partsOf(validator));
        expect(said).not.toBe(planted.record.copy);
        expect(Object.keys(said as never)).toEqual([]);
        expect(Object.getPrototypeOf(said)).toBeNull();
        expect(Object.isFrozen(said)).toBe(true);
      }
    } finally {
      for (const key of Object.keys(planted)) Reflect.deleteProperty(Object.prototype, key);
    }
  });

  test('an index planted on Object.prototype is no entry the last ask read: a list or a record that grew is said in full', () => {
    /** Runs `check` while Object.prototype holds `value` at index 1, past the end of what the last ask read. */
    const planted = (value: unknown, check: () => void) => {
      try {
        Reflect.defineProperty(Object.prototype, 1, { value, configurable: true, writable: true });
        check();
      } finally {
        Reflect.deleteProperty(Object.prototype, 1);
      }
    };
    const byHand = (parts: unknown) => Object.defineProperty((input: unknown) => input, PARTS, { value: parts });

    const members: S.Validator<unknown, unknown>[] = [text];
    const lists = [S.union(members), byHand({ kind: 'union', members })];
    for (const validator of lists) S.partsOf(validator);
    members.push(count);
    planted(count, () => {
      for (const validator of lists) expect(heldBy(S.partsOf(validator))).toEqual([text, count]);
    });

    const fields: Record<string, S.Validator<unknown, unknown>> = { a: text };
    const records = [S.object(fields), byHand({ kind: 'object', fields, strict: true })];
    for (const validator of records) S.partsOf(validator);
    fields['b'] = count;
    planted(['b', count], () => {
      for (const validator of records) expect(Object.keys(heldBy(S.partsOf(validator)) as never)).toEqual(['a', 'b']);
    });
  });

  test('what an ask said belongs to the validator that asked: two built over one list, or over one record, each say a copy of their own', () => {
    const members: S.Validator<unknown, unknown>[] = [text, count];
    const fields: Record<string, S.Validator<unknown, unknown>> = { a: text, b: count };
    const pairs: [unknown, unknown][] = [
      [S.union(members), S.union(members)],
      [S.union(members), S.tuple(members)],
      [S.object(fields), S.object(fields)],
      [S.object(fields), S.discriminatedUnion('k', fields as never)],
    ];

    for (const [one, other] of pairs) {
      const said = heldBy(S.partsOf(one));
      const otherSaid = heldBy(S.partsOf(other));

      expect(otherSaid).not.toBe(said);
      expect(otherSaid).toEqual(said);
      expect(heldBy(S.partsOf(one))).toBe(said);
      expect(heldBy(S.partsOf(other))).toBe(otherSaid);
    }
  });

  test('a validator that checks one value says the one object at each ask, and one that wraps another a new answer, equal to the last', () => {
    const wrapped = S.required(text);

    expect(S.partsOf(text)).toBe(S.partsOf(text));
    expect(S.partsOf(wrapped)).not.toBe(S.partsOf(wrapped));
    expect(S.partsOf(wrapped)).toEqual({ kind: 'required', inner: text });
  });

  test('a list changed between asks: the next ask says a new list, as it is then, and the list said before stays as it was', () => {
    const members: S.Validator<unknown, unknown>[] = [text, count];
    const either = S.union(members);
    const before = heldBy(S.partsOf(either));

    members[1] = text;
    expect(heldBy(S.partsOf(either))).toEqual([text, text]);
    members.pop();
    expect(heldBy(S.partsOf(either))).toEqual([text]);
    members.push(count, text);
    expect(heldBy(S.partsOf(either))).toEqual([text, count, text]);
    expect(before).toEqual([text, count]);
  });

  test('a record changed between asks: the next ask says a new record, with the keys Object.keys gives then, in that order', () => {
    const fields: Record<string, S.Validator<unknown, unknown>> = { a: text, b: count };
    const user = S.object(fields);
    const keysSaid = () => {
      const said = heldBy(S.partsOf(user));
      return typeof said === 'object' && said !== null ? Object.entries(said) : undefined;
    };
    const before = keysSaid();

    fields['b'] = text;
    expect(keysSaid()).toEqual([
      ['a', text],
      ['b', text],
    ]);
    Reflect.deleteProperty(fields, 'a');
    fields['a'] = text;
    expect(keysSaid()).toEqual([
      ['b', text],
      ['a', text],
    ]);
    Reflect.set(fields, 'b', undefined);
    expect(keysSaid()).toEqual([['a', text]]);
    fields['c'] = count;
    expect(keysSaid()).toEqual([
      ['a', text],
      ['c', count],
    ]);
    expect(before).toEqual([
      ['a', text],
      ['b', count],
    ]);
  });
  test('a record that loses its last key between asks says the keys left, whether the key is gone or its entry is falsy', () => {
    const fields: Record<string, S.Validator<unknown, unknown>> = { a: text, b: count };
    const user = S.object(fields);
    const keysSaid = () => {
      const said = heldBy(S.partsOf(user));
      return typeof said === 'object' && said !== null ? Object.entries(said) : undefined;
    };
    keysSaid();

    Reflect.deleteProperty(fields, 'b');
    expect(keysSaid()).toEqual([['a', text]]);
    fields['b'] = count;
    expect(keysSaid()).toEqual([
      ['a', text],
      ['b', count],
    ]);
    Reflect.set(fields, 'b', undefined);
    expect(keysSaid()).toEqual([['a', text]]);
  });
});

describe('a budget bounds what partsOf reads', () => {
  const text = S.string();
  const count = S.number();
  /** A budget with `left` to spend. */
  const budget = (left: number): S.PartsBudget => ({ left });
  /** A list of `size` getters, each giving `text` and counting its reads in `reads.count`. */
  const gettersList = (size: number, reads: { count: number }): S.Validator<unknown, unknown>[] => {
    const list: S.Validator<unknown, unknown>[] = [];
    for (let index = 0; index < size; index += 1) {
      Object.defineProperty(list, index, {
        enumerable: true,
        get: () => {
          reads.count += 1;
          return text;
        },
      });
    }
    return list;
  };

  test('a call spends one for the validator, and one for each entry of a list or a record it reads', () => {
    const rows: [string, unknown, number][] = [
      ['something that is no validator', 'text', 1],
      ['a validator that checks one value', text, 1],
      ['required(), whose one validator is no entry', S.required(text), 1],
      ['a validator that says nothing', S.minLength(1), 1],
      ['union() of 3', S.union([text, count, text]), 4],
      ['tuple() of 2', S.tuple([text, count]), 3],
      ['object() of 2 fields', S.object({ a: text, b: count }), 3],
      ['discriminatedUnion() of 2 variants', S.discriminatedUnion('k', { a: S.object({}), b: S.object({}) }), 3],
      ['chain() of 2 steps', S.chain(text, S.minLength(1)), 3],
    ];
    for (const [name, validator, cost] of rows) {
      const given = budget(10);
      const said = S.partsOf(validator, given);
      expect([name, given.left, said]).toEqual([name, 10 - cost, S.partsOf(validator)]);
    }
  });

  test('an entry read and left out costs as one kept: a falsy entry, and the entry that ends the read', () => {
    const skipping = budget(10);
    expect(S.partsOf(S.object({ a: text, b: undefined as never, c: null as never }), skipping)).toEqual({
      kind: 'object',
      fields: { a: text },
      strict: true,
    });
    expect(skipping.left).toBe(6);

    const ending = budget(10);
    expect(S.partsOf(S.union([text, 5 as never, count]), ending)).toBeUndefined();
    expect(ending.left).toBe(7);
  });

  test('a read that would spend more than is left stops there, says nothing, sets left to 0, and keeps no part of a copy', () => {
    const reads = { count: 0 };
    const members = gettersList(5, reads);
    const either = S.union(members);
    const short = budget(4);

    expect(S.partsOf(either, short)).toBeUndefined();
    expect(short.left).toBe(0);
    expect(reads.count).toBe(3);
    expect(S.partsOf(either, budget(6))).toEqual({ kind: 'union', members: [text, text, text, text, text] });
  });

  test('a record with more keys than are left is not read: no getter in it runs', () => {
    const reads = { count: 0 };
    const fields: Record<string, S.Validator<unknown, unknown>> = {};
    for (const key of ['a', 'b', 'c']) {
      Object.defineProperty(fields, key, {
        enumerable: true,
        get: () => {
          reads.count += 1;
          return text;
        },
      });
    }
    const short = budget(3);

    expect(S.partsOf(S.object(fields), short)).toBeUndefined();
    expect(short.left).toBe(0);
    expect(reads.count).toBe(0);
  });

  test.each([0, -1, Number.NaN])('a call with %p left reads nothing, and says nothing', (left) => {
    const reads = { count: 0 };
    const given = budget(left);

    expect(S.partsOf(S.union(gettersList(2, reads)), given)).toBeUndefined();
    expect(S.partsOf(text, given)).toBeUndefined();
    expect(reads.count).toBe(0);
    expect(given.left).toBe(0);
  });

  test('the copy an earlier ask kept still costs what the ask reads to compare', () => {
    const either = S.union([text, count]);
    const first = budget(10);
    const said = S.partsOf(either, first);
    const again = budget(10);

    expect(S.partsOf(either, again)).toEqual(said);
    expect([first.left, again.left]).toEqual([7, 7]);
  });

  test('one budget is spent across the calls that share it', () => {
    const shared = budget(7);

    expect(S.partsOf(S.union([text, count]), shared)).toBeDefined();
    expect(S.partsOf(S.tuple([text, count]), shared)).toBeDefined();
    expect(shared.left).toBe(1);
    expect(S.partsOf(S.union([text]), shared)).toBeUndefined();
    expect(shared.left).toBe(0);
  });

  test('parts found under the key as a value are counted as they are read', () => {
    const byHand = Object.defineProperty((input: unknown) => input, PARTS, {
      value: { kind: 'union', members: [text, count, text] },
    });
    const given = budget(10);

    expect(S.partsOf(byHand, given)).toEqual({ kind: 'union', members: [text, count, text] });
    expect(given.left).toBe(6);
  });

  test('a partsOf called from a getter in a list reads with its own budget, and the outer call keeps its own', () => {
    const inner = budget(100);
    const members: S.Validator<unknown, unknown>[] = [text];
    Object.defineProperty(members, 1, {
      enumerable: true,
      get: () => {
        S.partsOf(S.union([text, count, text]), inner);
        S.partsOf(S.union([text, count, text]));
        return count;
      },
    });
    const outer = budget(10);

    expect(S.partsOf(S.union(members), outer)).toEqual({ kind: 'union', members: [text, count] });
    expect([outer.left, inner.left]).toEqual([7, 96]);
  });

  test("a validator's key read directly spends the budget of the call under way, after a call the getter made too, and none once the call has returned", () => {
    const nested = S.union([text, count, text]);
    const members: S.Validator<unknown, unknown>[] = [text];
    Object.defineProperty(members, 1, {
      enumerable: true,
      get: () => {
        S.partsOf(S.union([text]));
        Reflect.get(nested, PARTS);
        return count;
      },
    });
    const given = budget(10);

    // The call, 1; its list, 2; the list of the union whose key the getter reads, 3. The call the getter makes first,
    // with no budget, spends none of it
    expect(S.partsOf(S.union(members), given)).toEqual({ kind: 'union', members: [text, count] });
    expect(given.left).toBe(4);
    expect(Reflect.get(nested, PARTS)).toEqual({ kind: 'union', members: [text, count, text] });
    expect(given.left).toBe(4);
  });

  test.each<[string, (members: S.Validator<unknown, unknown>[]) => unknown]>([
    ['union()', (members) => S.union(members)],
    [
      'parts found under the key as a value',
      (members) => Object.defineProperty((input: unknown) => input, PARTS, { value: { kind: 'union', members } }),
    ],
  ])(
    "a validator's key read directly from a getter in the list of %s spends the budget of the call under way",
    (_, asked) => {
      const nested = S.union([text, count, text]);
      const members: S.Validator<unknown, unknown>[] = [text];
      Object.defineProperty(members, 1, {
        enumerable: true,
        get: () => {
          Reflect.get(nested, PARTS);
          return count;
        },
      });
      const given = budget(10);

      // The call, 1; its list, 2; the list of the union whose key the getter reads, 3
      expect(S.partsOf(asked(members), given)).toEqual({ kind: 'union', members: [text, count] });
      expect(given.left).toBe(4);
    },
  );

  test('a call made from a getter with the budget its caller reads with spends from it, so together they read no more than was left', () => {
    const nested = S.union([text, count, text]);
    /** A union whose second member is a getter that asks `nested` on `shared`. */
    const sharing = (shared: S.PartsBudget) => {
      const members: S.Validator<unknown, unknown>[] = [text];
      Object.defineProperty(members, 1, {
        enumerable: true,
        get: () => {
          S.partsOf(nested, shared);
          return count;
        },
      });
      members.push(text);
      return S.union(members);
    };

    // The call, 1; its list, 3; the call from the getter, 1, and its list, 3
    const enough = budget(8);
    expect(S.partsOf(sharing(enough), enough)).toEqual({ kind: 'union', members: [text, count, text] });
    expect(enough.left).toBe(0);
    const short = budget(7);
    expect(S.partsOf(sharing(short), short)).toBeUndefined();
    expect(short.left).toBe(0);
  });

  test("a call's budget is put back as the call ends: a validator's key read afterwards spends none of it, whether the call said its parts, said nothing, or threw", () => {
    const given = budget(10);
    const frozen = Object.freeze(budget(10));
    const later = S.union([text, count]);

    expect(S.partsOf(S.union([text, count]), given)).toEqual({ kind: 'union', members: [text, count] });
    expect(S.partsOf(() => undefined, given)).toBeUndefined();
    expect(() => S.partsOf(S.union([text]), frozen)).toThrow(TypeError);
    expect(given.left).toBe(6);
    expect(Reflect.get(later, PARTS)).toEqual({ kind: 'union', members: [text, count] });
    expect(given.left).toBe(6);
  });

  test.each<[string, (spending: PropertyDescriptor) => unknown, boolean]>([
    ['at the last index of its list', (spending) => S.union(Object.defineProperty([text], 1, spending)), true],
    ['at the last key of its record', (spending) => S.object(Object.defineProperty({ a: text }, 'b', spending)), true],
    [
      'before a key of its record, whose keys are paid for before its first entry is read',
      (spending) => S.object(Object.assign(Object.defineProperty({}, 'a', spending), { b: text })),
      true,
    ],
    ['before an index of its list', (spending) => S.union(Object.defineProperty([text, text], 0, spending)), false],
  ])(
    'a call whose getter spends the budget it shares %s says what it read only when it has nothing more of its own to pay for',
    (_, asked, says) => {
      const shared = budget(4);
      const validator = asked({
        enumerable: true,
        get: () => {
          S.partsOf(S.union([text, count, text]), shared);
          return count;
        },
      });

      // The call, 1; its two entries, 2; the call from the getter, 1, which can't pay for its list and spends the rest
      expect(S.partsOf(validator, shared) !== undefined).toBe(says);
      expect(shared.left).toBe(0);
    },
  );

  test('an array method passes its index where the budget goes, so a map of partsOf itself throws a TypeError, and one through a function of one argument reads each member', () => {
    expect(() => [text, count].map(S.partsOf as never)).toThrow(TypeError);
    expect([text, count].map((member) => S.partsOf(member))).toEqual([S.partsOf(text), S.partsOf(count)]);
  });

  test('a budget partsOf cannot write lets the TypeError out as the call starts, before anything is read', () => {
    const reads = { count: 0 };
    const frozen = Object.freeze(budget(10));

    expect(() => S.partsOf(S.union(gettersList(2, reads)), frozen)).toThrow(TypeError);
    expect(reads.count).toBe(0);
    expect(frozen.left).toBe(10);
  });

  test.each<[string, S.PartsBudget | undefined]>([
    ['no budget', undefined],
    ['a budget of Infinity', { left: Number.POSITIVE_INFINITY }],
  ])('with %s, partsOf reads every entry, however many', (_, given) => {
    const reads = { count: 0 };

    const said = S.partsOf(S.union(gettersList(200_000, reads)), given);
    expect(said?.kind === 'union' ? said.members.length : 0).toBe(200_000);
    expect(reads.count).toBe(200_000);
    expect(given?.left).toBe(given === undefined ? undefined : Number.POSITIVE_INFINITY);
  });
});

describe("a budget lists a record's keys once (#102)", () => {
  /** A record of validators. */
  type Fields = Record<string, S.Validator<unknown, unknown>>;
  /** A record of `fields` whose keys are counted in `lists.count` each time they are listed. */
  const counted = (fields: Fields, lists: { count: number }): Fields =>
    new Proxy(fields, {
      ownKeys(target) {
        lists.count += 1;
        return Reflect.ownKeys(target);
      },
    });
  /** The field names the parts of an object say. */
  const fieldsOf = (parts: S.SchemaParts | undefined): string[] =>
    parts?.kind === 'object' ? Object.keys(parts.fields) : [];

  test('a record read again on the same budget is listed once, as a walk reads one many members share', () => {
    const lists = { count: 0 };
    const record = counted({ a: S.string() }, lists);
    const members = [S.object(record), S.object(record), S.object(record)];
    const budget: S.PartsBudget = { left: 100 };
    for (const member of members) expect(fieldsOf(S.partsOf(member, budget))).toEqual(['a']);
    expect(lists.count).toBe(1);
    // Each read still spends one for the validator and one for each key
    expect(budget.left).toBe(94);
  });

  test('each read on the budget still reads every entry: a getter in the shared record runs on each', () => {
    const runs = { count: 0 };
    const record = {
      get a() {
        runs.count += 1;
        return S.string();
      },
    };
    const members = [S.object(record), S.object(record)];
    const budget: S.PartsBudget = { left: 100 };
    for (const member of members) S.partsOf(member, budget);
    expect(runs.count).toBe(2);
  });

  test('the keys Object.keys steps over cost one listing a budget, however many members share the record', () => {
    const lists = { count: 0 };
    const fields: Fields = { a: S.string() };
    for (let i = 0; i < 1000; i += 1) Object.defineProperty(fields, `hidden${i}`, { value: S.string() });
    const record = counted(fields, lists);
    const budget: S.PartsBudget = { left: 100_000 };
    for (let i = 0; i < 500; i += 1) S.partsOf(S.object(record), budget);
    expect(lists.count).toBe(1);
  });

  test('a new budget lists the record again, and sees a key added since', () => {
    const fields: Fields = { a: S.string() };
    const schema = S.object(fields);
    expect(fieldsOf(S.partsOf(schema, { left: 100 }))).toEqual(['a']);
    fields['b'] = S.number();
    expect(fieldsOf(S.partsOf(schema, { left: 100 }))).toEqual(['a', 'b']);
  });

  test('a budget kept after its walk does not see a key added to a record it listed', () => {
    const fields: Fields = { a: S.string() };
    const schema = S.object(fields);
    const kept: S.PartsBudget = { left: 100 };
    expect(fieldsOf(S.partsOf(schema, kept))).toEqual(['a']);
    fields['b'] = S.number();
    expect(fieldsOf(S.partsOf(schema, kept))).toEqual(['a']);
  });

  test('with no budget, or one of Infinity, the keys are listed on every read, and a key added is seen', () => {
    for (const budget of [undefined, { left: Infinity }]) {
      const lists = { count: 0 };
      const fields: Fields = { a: S.string() };
      const schema = S.object(counted(fields, lists));
      expect(fieldsOf(S.partsOf(schema, budget))).toEqual(['a']);
      fields['b'] = S.number();
      expect(fieldsOf(S.partsOf(schema, budget))).toEqual(['a', 'b']);
      expect(lists.count).toBe(2);
    }
  });
});
