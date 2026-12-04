import { describe, expect, test } from 'bun:test';

import { err, isErr, ok } from '@/result';
import * as S from '@/schema';

type Node = { value: string; children: Node[] };
type Tree = { kind: 'leaf'; value: string } | { kind: 'branch'; children: Tree[] };

const nested: Node = { value: 'a', children: [{ value: 'b', children: [] }] };
const branched: Tree = { kind: 'branch', children: [{ kind: 'leaf', value: 'x' }] };

/** The fields an object says it has, or none when it says nothing. */
const fieldsOf = (schema: unknown) => {
  const parts = S.partsOf(schema);
  return parts?.kind === 'object' ? parts.fields : undefined;
};

/** The variants a discriminated union says it has, or none when it says nothing. */
const variantsOf = (schema: unknown) => {
  const parts = S.partsOf(schema);
  return parts?.kind === 'discriminatedUnion' ? parts.variants : undefined;
};

describe('a schema that names itself', () => {
  test('written with a field that is a getter, it builds, checks a nested value and says its fields', () => {
    const node: S.Validator<unknown, Node> = S.object({
      value: S.required(S.string()),
      get children(): S.Validator<unknown, Node[]> {
        return S.required(S.array(node));
      },
    });

    expect(node(nested)).toEqual(ok(nested));
    expect(isErr(node({ value: 'a', children: [{ value: 5, children: [] }] }))).toBe(true);

    const fields = fieldsOf(node);
    expect(Object.keys(fields ?? {})).toEqual(['value', 'children']);
    // Tried as the schema is built, the getter throws: the schema isn't there yet. So nothing is said below its key
    expect(S.partsOf(fields?.['children'])).toBeUndefined();
  });

  test('written with a field that is a function, it builds, checks a nested value and says its fields', () => {
    const node: S.Validator<unknown, Node> = S.object({
      value: S.required(S.string()),
      children: (value: unknown, path?: string[]) => S.required(S.array(node))(value, path),
    });

    expect(node(nested)).toEqual(ok(nested));
    expect(isErr(node({ value: 'a', children: [{ value: 5, children: [] }] }))).toBe(true);

    const fields = fieldsOf(node);
    expect(Object.keys(fields ?? {})).toEqual(['value', 'children']);
    // The field is a function of your own, so nothing is said below it
    expect(S.partsOf(fields?.['children'])).toBeUndefined();
  });

  test('written with a variant that is a getter, a discriminated union builds, checks a nested value and says its variants', () => {
    const leaf = S.object({ kind: S.required(S.literal('leaf' as const)), value: S.required(S.string()) });
    const tree: S.Validator<unknown, Tree> = S.discriminatedUnion('kind', {
      leaf,
      get branch(): S.Validator<unknown, { kind: 'branch'; children: Tree[] }> {
        return S.object({ kind: S.required(S.literal('branch' as const)), children: S.required(S.array(tree)) });
      },
    });

    expect(tree(branched)).toEqual(ok(branched));
    expect(isErr(tree({ kind: 'branch', children: [{ kind: 'leaf', value: 5 }] }))).toBe(true);

    const variants = variantsOf(tree);
    expect(Object.keys(variants ?? {})).toEqual(['leaf', 'branch']);
    expect(variants?.['leaf']).toBe(leaf);
    // Tried as the union is built, the getter throws: the union isn't there yet. So nothing is said below its key
    expect(S.partsOf(variants?.['branch'])).toBeUndefined();
  });

  test('written with a variant that is a function, a discriminated union builds, checks a nested value and says its variants', () => {
    const leaf = S.object({ kind: S.required(S.literal('leaf' as const)), value: S.required(S.string()) });
    const tree: S.Validator<unknown, Tree> = S.discriminatedUnion('kind', {
      leaf,
      branch: (value: unknown, path?: string[]) =>
        S.object({ kind: S.required(S.literal('branch' as const)), children: S.required(S.array(tree)) })(value, path),
    });

    expect(tree(branched)).toEqual(ok(branched));
    expect(isErr(tree({ kind: 'branch', children: [{ kind: 'leaf', value: 5 }] }))).toBe(true);

    const variants = variantsOf(tree);
    expect(Object.keys(variants ?? {})).toEqual(['leaf', 'branch']);
    // The variant is a function of your own, so nothing is said below it
    expect(S.partsOf(variants?.['branch'])).toBeUndefined();
  });

  test('a getter that gives a schema assigned afterwards is a field the schema has, though it gave nothing as the schema was built', () => {
    const later: { address?: S.Validator<unknown, { city: string }> } = {};
    const user = S.object({
      name: S.required(S.string()),
      get address(): S.Validator<unknown, { city: string }> {
        // Typed as the validator it will be: as the schema is built, it is still undefined
        return later.address as never;
      },
    });
    later.address = S.object({ city: S.required(S.string()) });

    expect(user({ name: 'Ada', address: { city: 'Paris' } })).toEqual(ok({ name: 'Ada', address: { city: 'Paris' } }));
    expect(isErr(user({ name: 'Ada', address: { city: 5 } }))).toBe(true);

    const fields = fieldsOf(user);
    expect(Object.keys(fields ?? {})).toEqual(['name', 'address']);
    expect(S.partsOf(fields?.['address'])).toBeUndefined();
  });

  test('a getter that gives a variant assigned afterwards is a variant the union has', () => {
    const later: { branch?: S.Validator<unknown, { kind: 'branch'; children: Tree[] }> } = {};
    const leaf = S.object({ kind: S.required(S.literal('leaf' as const)), value: S.required(S.string()) });
    const tree: S.Validator<unknown, Tree> = S.discriminatedUnion('kind', {
      leaf,
      get branch(): S.Validator<unknown, { kind: 'branch'; children: Tree[] }> {
        return later.branch as never;
      },
    });
    later.branch = S.object({ kind: S.required(S.literal('branch' as const)), children: S.required(S.array(tree)) });

    expect(tree(branched)).toEqual(ok(branched));
    expect(Object.keys(variantsOf(tree) ?? {})).toEqual(['leaf', 'branch']);
    expect(S.partsOf(variantsOf(tree)?.['branch'])).toBeUndefined();
  });
});

describe('a getter in the record given to object() or discriminatedUnion() is tried once as the schema is built', () => {
  const city = S.required(S.string());

  test('it is read once as the schema is built, not when the schema is asked what it says, and once each time the schema runs', () => {
    let reads = 0;
    const address = S.object({
      get city() {
        reads += 1;
        return city;
      },
    });

    expect(reads).toBe(1);
    expect(Object.keys(fieldsOf(address) ?? {})).toEqual(['city']);
    expect(reads).toBe(1);

    expect(address({ city: 'Paris' })).toEqual(ok({ city: 'Paris' }));
    expect(reads).toBe(2);
    expect(address({ city: 'Rome' })).toEqual(ok({ city: 'Rome' }));
    expect(reads).toBe(3);
  });

  test('a getter of a discriminated union’s map is read once as the union is built, and when its variant is checked', () => {
    let reads = 0;
    const circle = S.object({ kind: S.required(S.literal('circle' as const)) });
    const shape = S.discriminatedUnion('kind', {
      get circle() {
        reads += 1;
        return circle;
      },
    });

    expect(reads).toBe(1);
    expect(variantsOf(shape)?.['circle']).toBe(circle);
    expect(reads).toBe(1);

    expect(shape({ kind: 'circle' })).toEqual(ok({ kind: 'circle' }));
    expect(reads).toBe(2);
  });

  test('a validator it gives is said as for any key: a record whose keys are all getters says what the plain record says', () => {
    // What a bundler makes of `import * as fields`: an object whose keys are getters
    const plain = { name: S.required(S.string()), address: S.object({ city }) };
    const bundled = {
      get name() {
        return plain.name;
      },
      get address() {
        return plain.address;
      },
    };

    const fields = fieldsOf(S.object(bundled));

    expect(Object.keys(fields ?? {})).toEqual(['name', 'address']);
    expect(fields?.['name']).toBe(plain.name);
    expect(fields?.['address']).toBe(plain.address);
    expect(fieldsOf(fields?.['address'])?.['city']).toBe(city);
  });

  test('it sees the record as `this`, as the schema is built and when the validator said for it is called', () => {
    const seen: unknown[] = [];
    let ready = false;
    const record = {
      get nickname(): S.Validator<unknown, string> {
        seen.push(this);
        return (ready ? S.string() : undefined) as never;
      },
    };
    const said = fieldsOf(S.object(record))?.['nickname'];
    ready = true;

    expect(said?.('Ada')).toEqual(ok('Ada'));
    expect(seen).toHaveLength(2);
    expect(seen.every((receiver) => receiver === record)).toBe(true);
  });

  describe('when it gives no validator then, its key is said with a validator that says nothing', () => {
    /** An object whose one field is a getter that gives `first`, or nothing, until `later.nickname` is set. */
    const withLater = (first?: unknown) => {
      const later: { nickname?: unknown; reads: number } = { nickname: first, reads: 0 };
      const user = S.object({
        get nickname(): S.Validator<unknown, string> {
          later.reads += 1;
          return later.nickname as never;
        },
      });
      return { later, user, said: fieldsOf(user)?.['nickname'] };
    };

    test('it runs what the getter gives when it is called, with the path it is given, and reads the getter at each call', () => {
      const { later, said } = withLater();
      later.nickname = city;
      expect(later.reads).toBe(1);

      // It is a validator of its own, which says nothing, though the getter now gives one that says it is required
      expect(said).not.toBe(city);
      expect(S.partsOf(said)).toBeUndefined();

      expect(said?.('Paris')).toEqual(ok('Paris'));
      expect(later.reads).toBe(2);
      expect(said?.(undefined, ['address', 'city'])).toEqual(
        err([{ path: ['address', 'city'], message: 'Field is required' }]),
      );
      expect(later.reads).toBe(3);

      // What the getter gives is read each time: another validator is run the next time
      later.nickname = S.number();
      expect(said?.(5)).toEqual(ok(5));
    });

    test('it gives what an async validator gives: a promise', async () => {
      const { later, said } = withLater();
      later.nickname = S.chainAsync(
        S.string(),
        S.refineAsync<string>((name) => Promise.resolve(name !== 'admin'), 'Taken'),
      );

      const answer = said?.('admin', ['name']);

      expect(answer).toBeInstanceOf(Promise);
      expect(await answer).toEqual(err([{ path: ['name'], message: 'Taken' }]));
    });

    test.each([
      ['undefined', undefined],
      ['null', null],
      ['a number', 5],
      ['an object', {}],
      ['a string', 'text'],
    ])('called while the getter gives %s, it throws a TypeError that names the key', (_name, given) => {
      const { later, said } = withLater();
      later.nickname = given;

      expect(said).toBeInstanceOf(Function);
      expect(() => said?.('Ada')).toThrow(TypeError);
      expect(() => said?.('Ada')).toThrow('The getter of nickname gives no validator');
    });

    test.each([
      ['null', null],
      ['a number', 5],
      ['an object', {}],
      ['a string', 'text'],
    ])(
      'a getter that gives %s as the schema is built is said that way too, and the schema says its fields',
      (_name, given) => {
        const { later, user, said } = withLater(given);

        expect(Object.keys(fieldsOf(user) ?? {})).toEqual(['nickname']);
        expect(said).toBeInstanceOf(Function);
        expect(S.partsOf(said)).toBeUndefined();

        later.nickname = city;
        expect(said?.('Paris')).toEqual(ok('Paris'));
      },
    );

    test('its key is said whatever it gives: also an entry the schema skips when it runs', () => {
      const { later, user } = withLater();

      expect(Object.keys(fieldsOf(user) ?? {})).toEqual(['nickname']);
      // Run, the schema reads the getter and skips what it gives
      expect<unknown>(user({ nickname: 'A' })).toEqual(ok({}));
      expect(later.reads).toBe(2);
    });
  });

  test('when it throws then, the schema is built all the same, and its error reaches whoever runs the schema', () => {
    const boom = new Error('boom');
    const name = S.required(S.string());
    const broken = S.object({
      name,
      get city(): never {
        throw boom;
      },
    });

    const fields = fieldsOf(broken);
    // The other fields are said as ever, and the getter's key with a validator that says nothing
    expect(Object.keys(fields ?? {})).toEqual(['name', 'city']);
    expect(fields?.['name']).toBe(name);
    expect(S.partsOf(fields?.['city'])).toBeUndefined();

    expect(() => broken({ name: 'Ada', city: 'Paris' })).toThrow(boom);
    expect(() => fields?.['city']?.('Paris')).toThrow(boom);
  });

  test('a getter the record doesn’t enumerate is not run, and one under a symbol is tried as any other', () => {
    const reads = { symbol: 0, unlisted: 0 };
    const hidden = Symbol('hidden');
    const record = { city };
    Object.defineProperty(record, hidden, {
      get() {
        reads.symbol += 1;
        return city;
      },
      enumerable: true,
    });
    Object.defineProperty(record, 'unlisted', {
      get() {
        reads.unlisted += 1;
        return city;
      },
      enumerable: false,
    });

    const fields = fieldsOf(S.object(record));

    expect(reads).toEqual({ symbol: 1, unlisted: 0 });
    expect(Object.keys(fields ?? {})).toEqual(['city']);
    expect(fields?.['city']).toBe(city);
  });

  test('a getter under a symbol that throws or gives no validator as the schema is built costs the schema nothing: its fields are said', () => {
    const hidden = Symbol('hidden');
    const throwing = { city };
    Object.defineProperty(throwing, hidden, {
      get() {
        throw new Error('boom');
      },
      enumerable: true,
    });
    const empty = { city };
    Object.defineProperty(empty, hidden, { get: () => undefined, enumerable: true });

    for (const record of [throwing, empty]) {
      const fields = fieldsOf(S.object(record));

      expect(Object.keys(fields ?? {})).toEqual(['city']);
      expect(fields?.['city']).toBe(city);
      // The symbol holds a validator that says nothing, as the key of any getter that gave none
      expect(typeof Reflect.get(fields ?? {}, hidden)).toBe('function');
    }
  });

  test('a key with a setter and no getter holds nothing, so it is left out as an entry the schema skips', () => {
    const record = { city };
    Object.defineProperty(record, 'nickname', { set() {}, enumerable: true });

    const address = S.object(record);

    expect(Object.keys(fieldsOf(address) ?? {})).toEqual(['city']);
    expect(address({ city: 'Paris' })).toEqual(ok({ city: 'Paris' }));
  });

  test('the fields said beside a getter are a frozen record with no prototype, as without one', () => {
    const record = {
      get nickname() {
        return city;
      },
    };
    Object.defineProperty(record, '__proto__', { value: city, enumerable: true });
    const fields = fieldsOf(S.object(record));

    expect(fields === undefined ? 'unread' : Object.getPrototypeOf(fields)).toBeNull();
    expect(Object.isFrozen(fields)).toBe(true);
    expect(Object.keys(fields ?? {})).toEqual(['nickname', '__proto__']);
    expect(fields?.['__proto__']).toBe(city);
  });

  test('a key that is a symbol is no field: what it holds is kept as it is, beside a getter as without one', () => {
    const five = Symbol('five');
    const nothing = Symbol('nothing');
    const hidden = { [five]: 5, [nothing]: undefined };
    const alone = fieldsOf(S.object({ city, ...hidden } as never));
    const beside = fieldsOf(
      S.object({
        city,
        ...hidden,
        get nickname() {
          return city;
        },
      } as never),
    );

    expect(Object.keys(alone ?? {})).toEqual(['city']);
    expect(Object.keys(beside ?? {})).toEqual(['city', 'nickname']);
    for (const fields of [alone, beside]) {
      expect(Object.getOwnPropertySymbols(fields ?? {})).toEqual([five, nothing]);
      expect(Reflect.get(fields ?? {}, five)).toBe(5);
    }
  });

  test('the record given keeps its getter: it is not replaced by what it gives', () => {
    const record = {
      get city() {
        return city;
      },
    };
    S.object(record);

    expect(typeof Object.getOwnPropertyDescriptor(record, 'city')?.get).toBe('function');
    expect(Object.isFrozen(record)).toBe(false);
  });
});

describe('each entry of the record given to object() or discriminatedUnion() is read once as the schema is built', () => {
  const name = S.required(S.string());

  /** A record that counts how often each of its keys is read. */
  const counting = <R extends object>(record: R) => {
    const reads: Record<string, number> = {};
    const counted = new Proxy(record, {
      get(target, key, receiver) {
        if (typeof key === 'string') reads[key] = (reads[key] ?? 0) + 1;
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    return { counted, reads };
  };

  test('a record said as it is given', () => {
    const { counted, reads } = counting({ name, email: name });

    expect(Object.keys(fieldsOf(S.object(counted)) ?? {})).toEqual(['name', 'email']);
    expect(reads).toEqual({ name: 1, email: 1 });

    const circle = counting({ circle: S.object({ kind: S.required(S.literal('circle' as const)) }) });
    expect(Object.keys(variantsOf(S.discriminatedUnion('kind', circle.counted)) ?? {})).toEqual(['circle']);
    expect(circle.reads).toEqual({ circle: 1 });
  });

  test('a record with an entry the schema skips, and one with a getter', () => {
    const skipping = counting({ name, nickname: undefined as never });
    expect(Object.keys(fieldsOf(S.object(skipping.counted)) ?? {})).toEqual(['name']);
    expect(skipping.reads).toEqual({ name: 1, nickname: 1 });

    const getting = counting({
      name,
      get email() {
        return name;
      },
    });
    expect(Object.keys(fieldsOf(S.object(getting.counted)) ?? {})).toEqual(['name', 'email']);
    expect(getting.reads).toEqual({ name: 1, email: 1 });
  });
});

describe('a schema reads its record each time it runs, and says what the record held when it was built', () => {
  test('a field added to the record after the schema was built is checked when it runs, and is not among what it says', () => {
    const record: Record<string, S.Validator<unknown, string>> = { name: S.required(S.string()) };
    const schema = S.object(record);
    record['email'] = S.required(S.string());

    expect(schema({ name: 'Ada', email: 'ada@example.com' })).toEqual(ok({ name: 'Ada', email: 'ada@example.com' }));
    expect(isErr(schema({ name: 'Ada' }))).toBe(true);

    expect(Object.keys(fieldsOf(schema) ?? {})).toEqual(['name']);
  });

  test('a field that is replaced after the schema was built is run as it is then, and said as it was', () => {
    const name = S.required(S.string());
    const record: Record<string, S.Validator<unknown, unknown>> = { name };
    const schema = S.object(record);
    record['name'] = S.required(S.number());

    expect(schema({ name: 5 })).toEqual(ok({ name: 5 }));
    expect(fieldsOf(schema)?.['name']).toBe(name);
  });

  test('a getter that gives another validator each time is said as it gave the first, and run as it gives then', () => {
    const first = S.required(S.string());
    let given: S.Validator<unknown, unknown> = first;
    const schema = S.object({
      get name() {
        return given;
      },
    });
    given = S.required(S.number());

    expect(schema({ name: 5 })).toEqual(ok({ name: 5 }));
    expect(fieldsOf(schema)?.['name']).toBe(first);
  });
});
