import { describe, expect, test } from 'bun:test';

import { curry } from '@/composition';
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

/** The validator a required() or an optional() says it wraps, or none. */
const innerOf = (schema: unknown) => {
  const parts = S.partsOf(schema);
  return parts?.kind === 'required' || parts?.kind === 'optional' ? parts.inner : undefined;
};

/** The item an array says it has, or none. */
const itemOf = (schema: unknown) => {
  const parts = S.partsOf(schema);
  return parts?.kind === 'array' ? parts.item : undefined;
};

describe('a schema that names itself', () => {
  test('written with a field that is a getter, it builds, checks a nested value, and says fields that lead back to it', () => {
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
    // Asked, the key says what the getter gives then: a required array of the schema itself
    expect(itemOf(innerOf(fields?.['children']))).toBe(node);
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

  test('written with a variant that is a getter, a discriminated union builds, checks a nested value, and says variants that lead back to it', () => {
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
    // Asked, the key says the object the getter builds then, whose children are a required array of the union itself
    expect(Object.keys(fieldsOf(variants?.['branch']) ?? {})).toEqual(['kind', 'children']);
    expect(itemOf(innerOf(fieldsOf(variants?.['branch'])?.['children']))).toBe(tree);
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

  test('a getter that gives a schema assigned afterwards is a field the schema has, and says that schema’s parts once it is there', () => {
    const later: { address?: S.Validator<unknown, { city: string }> } = {};
    const user = S.object({
      name: S.required(S.string()),
      get address(): S.Validator<unknown, { city: string }> {
        // Typed as the validator it will be: until it is assigned, it is undefined
        return later.address as never;
      },
    });

    const fields = fieldsOf(user);
    expect(Object.keys(fields ?? {})).toEqual(['name', 'address']);
    expect(S.partsOf(fields?.['address'])).toBeUndefined();

    const address = S.object({ city: S.required(S.string()) });
    later.address = address;

    expect(user({ name: 'Ada', address: { city: 'Paris' } })).toEqual(ok({ name: 'Ada', address: { city: 'Paris' } }));
    expect(isErr(user({ name: 'Ada', address: { city: 5 } }))).toBe(true);
    // The same key, asked again, says what the schema assigned says
    expect(S.partsOf(fields?.['address'])).toBe(S.partsOf(address));
  });

  test('a getter that gives a variant assigned afterwards is a variant the union has, and says that variant’s parts once it is there', () => {
    const later: { branch?: S.Validator<unknown, { kind: 'branch'; children: Tree[] }> } = {};
    const leaf = S.object({ kind: S.required(S.literal('leaf' as const)), value: S.required(S.string()) });
    const tree: S.Validator<unknown, Tree> = S.discriminatedUnion('kind', {
      leaf,
      get branch(): S.Validator<unknown, { kind: 'branch'; children: Tree[] }> {
        return later.branch as never;
      },
    });

    const variants = variantsOf(tree);
    expect(Object.keys(variants ?? {})).toEqual(['leaf', 'branch']);
    expect(S.partsOf(variants?.['branch'])).toBeUndefined();

    const branch = S.object({ kind: S.required(S.literal('branch' as const)), children: S.required(S.array(tree)) });
    later.branch = branch;

    expect(tree(branched)).toEqual(ok(branched));
    expect(S.partsOf(variants?.['branch'])).toBe(S.partsOf(branch));
  });
});

describe('a getter in the record given to object() or discriminatedUnion() is not run as the schema is built', () => {
  const city = S.required(S.string());

  test('it is read once each time the schema runs and once each time its key is asked what it says, and at no other time', () => {
    let reads = 0;
    const address = S.object({
      get city() {
        reads += 1;
        return city;
      },
    });

    expect(reads).toBe(0);
    const said = fieldsOf(address)?.['city'];
    expect(Object.keys(fieldsOf(address) ?? {})).toEqual(['city']);
    expect(reads).toBe(0);

    expect(S.partsOf(said)).toBe(S.partsOf(city));
    expect(reads).toBe(1);
    expect(S.partsOf(said)).toBe(S.partsOf(city));
    expect(reads).toBe(2);

    expect(address({ city: 'Paris' })).toEqual(ok({ city: 'Paris' }));
    expect(reads).toBe(3);
    expect(address({ city: 'Rome' })).toEqual(ok({ city: 'Rome' }));
    expect(reads).toBe(4);
  });

  test('a getter of a discriminated union’s map is read when its variant is checked and when its key is asked, and at no other time', () => {
    let reads = 0;
    const circle = S.object({ kind: S.required(S.literal('circle' as const)) });
    const shape = S.discriminatedUnion('kind', {
      get circle() {
        reads += 1;
        return circle;
      },
    });

    expect(reads).toBe(0);
    const said = variantsOf(shape)?.['circle'];
    expect(reads).toBe(0);

    expect(S.partsOf(said)).toBe(S.partsOf(circle));
    expect(reads).toBe(1);

    expect(shape({ kind: 'circle' })).toEqual(ok({ kind: 'circle' }));
    expect(reads).toBe(2);
  });

  test('a record whose keys are all getters says, key by key, what the plain record says', () => {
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
    // Each key holds a validator that stands for its getter, and says what the validator the getter gives says
    expect(fields?.['name']).not.toBe(plain.name);
    expect(S.partsOf(fields?.['name'])).toBe(S.partsOf(plain.name));
    expect(S.partsOf(fields?.['address'])).toBe(S.partsOf(plain.address));
    expect(fieldsOf(fields?.['address'])?.['city']).toBe(city);
  });

  test('it sees the record as `this`, when the validator said for it is called and when it is asked', () => {
    const seen: unknown[] = [];
    const record = {
      get nickname(): S.Validator<unknown, string> {
        seen.push(this);
        return S.string();
      },
    };
    const said = fieldsOf(S.object(record))?.['nickname'];
    expect(seen).toEqual([]);

    expect(said?.('Ada')).toEqual(ok('Ada'));
    expect(seen).toEqual([record]);
    expect(S.partsOf(said)).toEqual({ kind: 'value' });
    expect(seen).toEqual([record, record]);
  });

  describe('the validator said for its key stands for whatever the getter gives', () => {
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

    test('called, it runs what the getter gives then, with the path it is given, and reads the getter at each call', () => {
      const { later, said } = withLater();
      later.nickname = city;
      expect(later.reads).toBe(0);

      // It is a validator of its own, not the one the getter gives
      expect(said).not.toBe(city);

      expect(said?.('Paris')).toEqual(ok('Paris'));
      expect(later.reads).toBe(1);
      expect(said?.(undefined, ['address', 'city'])).toEqual(
        err([{ path: ['address', 'city'], message: 'Field is required' }]),
      );
      expect(later.reads).toBe(2);

      // What the getter gives is read each time: another validator is run the next time
      later.nickname = S.number();
      expect(said?.(5)).toEqual(ok(5));
    });

    test('it has a length of 1, as every validator has, so curry() runs it on one argument', () => {
      const { said } = withLater(city);
      const variant = variantsOf(
        S.discriminatedUnion('kind', {
          get leaf() {
            return S.object({ kind: S.required(S.literal('leaf')) });
          },
        }),
      )?.['leaf'];

      expect(said).toHaveLength(1);
      expect(variant).toHaveLength(1);
      // curry() reads the length: at 1 it runs the validator on its first argument, whatever its types say
      const curried: unknown = said && curry(said)('Paris');
      expect(curried).toEqual(ok('Paris'));
    });

    test('called, the validator the getter gives is called with the value and the path, and with nothing else', () => {
      const calls: unknown[][] = [];
      const { said } = withLater((...given: unknown[]) => {
        calls.push(given);
        return ok(given[0]);
      });

      said?.('x');
      said?.('x', ['a']);
      // What comes after the path is not handed on
      if (said) Reflect.apply(said, undefined, ['x', ['a'], 'more']);
      // As ['p', 'q'].map(said) calls it, with the index and the list: the index is handed on as it came, and the
      // list is not
      if (said) Reflect.apply(said, undefined, ['p', 0, ['p', 'q']]);

      expect(calls).toStrictEqual([
        ['x', undefined],
        ['x', ['a']],
        ['x', ['a']],
        ['p', 0],
      ]);
    });

    test('called, it gives what an async validator gives: a promise', async () => {
      const { later, said } = withLater();
      later.nickname = S.chainAsync(
        S.string(),
        S.refineAsync<string>((name) => Promise.resolve(name !== 'admin'), 'Taken'),
      );

      const answer = said?.('admin', ['name']);

      expect(answer).toBeInstanceOf(Promise);
      expect(await answer).toEqual(err([{ path: ['name'], message: 'Taken' }]));
    });

    test('asked, it says what the validator the getter gives then says: the same parts, and others once the getter gives another', () => {
      const { later, said } = withLater();
      expect(S.partsOf(said)).toBeUndefined();

      later.nickname = city;
      expect(S.partsOf(said)).toBe(S.partsOf(city));
      expect(later.reads).toBe(2);

      const address = S.object({ city });
      later.nickname = address;
      expect(S.partsOf(said)).toBe(S.partsOf(address));

      // A validator of your own says nothing, so it says nothing while the getter gives one
      later.nickname = (value: unknown) => ok(value);
      expect(S.partsOf(said)).toBeUndefined();
    });

    test('asked, it asks as partsOf does: a function that only inherits what it says, and an object that is no function, say nothing', () => {
      const { later, said } = withLater();

      later.nickname = Object.setPrototypeOf((value: unknown) => ok(value), city);
      expect(S.partsOf(said)).toBeUndefined();

      later.nickname = { [Symbol.for('@railway-ts/pipelines/parts')]: S.partsOf(city) };
      expect(S.partsOf(said)).toBeUndefined();
    });

    test('what it says is under no key that shows: it has no key of its own to list, and a spread copies none', () => {
      const { said } = withLater(city);

      expect(Object.keys(said ?? {})).toEqual([]);
      expect(JSON.stringify({ ...said })).toBe('{}');
      expect(Object.getOwnPropertySymbols({ ...said })).toEqual([]);
    });

    test('what it says can’t be set by hand: the key it answers under can’t be defined again', () => {
      const { said } = withLater(city);
      const key = Symbol.for('@railway-ts/pipelines/parts');

      expect(Reflect.defineProperty(said ?? {}, key, { value: { kind: 'value' } })).toBe(false);
      expect(Reflect.set(said ?? {}, key, { kind: 'value' })).toBe(false);
      expect(S.partsOf(said)).toBe(S.partsOf(city));
    });

    test.each([
      ['undefined', undefined],
      ['null', null],
      ['a number', 5],
      ['an object', {}],
      ['a string', 'text'],
    ])(
      'while the getter gives %s: called, it throws a TypeError that names the key, and asked, it says nothing',
      (_name, given) => {
        const { later, said } = withLater();
        later.nickname = given;

        expect(said).toBeInstanceOf(Function);
        expect(() => said?.('Ada')).toThrow(TypeError);
        expect(() => said?.('Ada')).toThrow('The getter of nickname gives no validator');
        expect(S.partsOf(said)).toBeUndefined();
      },
    );

    test.each([
      ['null', null],
      ['a number', 5],
      ['an object', {}],
      ['a string', 'text'],
    ])(
      'a getter that gives %s as the schema is built has its key said all the same, and the schema says its fields',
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
      expect(later.reads).toBe(1);
    });
  });

  test('a getter that throws: the schema is built all the same, its error reaches whoever runs the schema, and asking throws nothing', () => {
    const boom = new Error('boom');
    const name = S.required(S.string());
    let reads = 0;
    const broken = S.object({
      name,
      get city(): never {
        reads += 1;
        throw boom;
      },
    });
    expect(reads).toBe(0);

    const fields = fieldsOf(broken);
    expect(Object.keys(fields ?? {})).toEqual(['name', 'city']);
    expect(fields?.['name']).toBe(name);
    // Asked, the key reads the getter, and says nothing while it throws
    expect(S.partsOf(fields?.['city'])).toBeUndefined();
    expect(reads).toBe(1);

    expect(() => broken({ name: 'Ada', city: 'Paris' })).toThrow(boom);
    expect(() => fields?.['city']?.('Paris')).toThrow(boom);
  });

  test('no getter of the record is run as the schema is built: not one under a symbol, nor one the record doesn’t enumerate', () => {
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

    expect(reads).toEqual({ symbol: 0, unlisted: 0 });
    expect(Object.keys(fields ?? {})).toEqual(['city']);
    expect(fields?.['city']).toBe(city);
    // The symbol holds a validator that stands for its getter, as a key that is a string does; the key the record
    // doesn't enumerate is not held at all
    expect(typeof Reflect.get(fields ?? {}, hidden)).toBe('function');
    expect(Object.hasOwn(fields ?? {}, 'unlisted')).toBe(false);
  });

  test('a getter under a symbol that throws or gives no validator is not read either: the fields are said, and the symbol holds a validator', () => {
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

describe('a getter is read when the schema is used, so a schema that builds as it is read is built as on a run', () => {
  type Comment = { body: string; replies?: Comment[] | undefined };
  type Pair = { left: Branch; right: Branch };
  type Branch = { value: string; children?: Pair | undefined };

  test('a function that builds a schema whose getter calls the function: one call builds it, and each read of the getter is one more', () => {
    let calls = 0;
    const comment = (): S.Validator<unknown, Comment> => {
      calls += 1;
      return S.object({
        body: S.required(S.string()),
        get replies(): S.Validator<unknown, Comment[] | undefined> {
          return S.optional(S.array(comment()));
        },
      });
    };

    const schema = comment();
    expect(calls).toBe(1);

    // Run, each of the four comments reads the getter once
    const thread: Comment = { body: 'a', replies: [{ body: 'b' }, { body: 'c', replies: [{ body: 'd' }] }] };
    expect(schema(thread)).toEqual(ok(thread));
    expect(calls).toBe(5);

    // Asked, the key reads it once, and says the schema built then
    expect(S.partsOf(fieldsOf(schema)?.['replies'])?.kind).toBe('optional');
    expect(calls).toBe(6);
  });

  test('a getter that keeps what it built is first read when the schema runs, so it keeps a schema built once the one it names is there', () => {
    const made: { branch?: S.Validator<unknown, Branch>; kept?: S.Validator<unknown, Pair | undefined> } = {};
    /** The schema, typed as it will be: read before it is assigned, it is undefined, as a `var` in a bundle is. */
    const branch = (): S.Validator<unknown, Branch> => made.branch as never;
    made.branch = S.object({
      value: S.required(S.string()),
      get children(): S.Validator<unknown, Pair | undefined> {
        return (made.kept ??= S.optional(S.object({ left: branch(), right: branch() })));
      },
    });
    expect(made.kept).toBeUndefined();

    const value: Branch = { value: 'a', children: { left: { value: 'b' }, right: { value: 'c' } } };
    expect(made.branch(value)).toEqual(ok(value));
  });
});

describe('each entry of the record given to object() or discriminatedUnion() is read once as the schema is built, and a getter not at all', () => {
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
    expect(getting.reads).toEqual({ name: 1 });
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

  test('a getter is the exception: its key is the one validator all along, which says what the getter gives when it is asked', () => {
    const first = S.required(S.string());
    let given: S.Validator<unknown, unknown> = first;
    const schema = S.object({
      get name() {
        return given;
      },
    });
    const said = fieldsOf(schema)?.['name'];
    expect(S.partsOf(said)).toBe(S.partsOf(first));

    const second = S.required(S.number());
    given = second;

    expect(schema({ name: 5 })).toEqual(ok({ name: 5 }));
    expect(fieldsOf(schema)?.['name']).toBe(said);
    expect(S.partsOf(said)).toBe(S.partsOf(second));
  });
});
