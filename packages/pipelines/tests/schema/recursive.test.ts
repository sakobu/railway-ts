import { describe, expect, test } from 'bun:test';

import { isErr, ok } from '@/result';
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

  test('a getter that gives a schema assigned afterwards: no field while it gives nothing, and that schema once it is there', () => {
    const later: { address?: S.Validator<unknown, { city: string }> } = {};
    const user = S.object({
      name: S.required(S.string()),
      get address(): S.Validator<unknown, { city: string }> {
        // Typed as the validator it will be: until it is assigned, it is undefined
        return later.address as never;
      },
    });

    // While the getter gives nothing, the schema runs without the key and says no field for it
    expect<unknown>(user({ name: 'Ada', address: 5 })).toEqual(ok({ name: 'Ada' }));
    expect(Object.keys(fieldsOf(user) ?? {})).toEqual(['name']);

    const address = S.object({ city: S.required(S.string()) });
    later.address = address;

    expect(user({ name: 'Ada', address: { city: 'Paris' } })).toEqual(ok({ name: 'Ada', address: { city: 'Paris' } }));
    expect(isErr(user({ name: 'Ada', address: { city: 5 } }))).toBe(true);
    expect(Object.keys(fieldsOf(user) ?? {})).toEqual(['name', 'address']);
    expect(fieldsOf(user)?.['address']).toBe(address);
  });

  test('a getter that gives a variant assigned afterwards: no variant while it gives nothing, and that variant once it is there', () => {
    const later: { branch?: S.Validator<unknown, { kind: 'branch'; children: Tree[] }> } = {};
    const leaf = S.object({ kind: S.required(S.literal('leaf' as const)), value: S.required(S.string()) });
    const tree: S.Validator<unknown, Tree> = S.discriminatedUnion('kind', {
      leaf,
      get branch(): S.Validator<unknown, { kind: 'branch'; children: Tree[] }> {
        return later.branch as never;
      },
    });

    expect(Object.keys(variantsOf(tree) ?? {})).toEqual(['leaf']);

    const branch = S.object({ kind: S.required(S.literal('branch' as const)), children: S.required(S.array(tree)) });
    later.branch = branch;

    expect(tree(branched)).toEqual(ok(branched));
    expect(Object.keys(variantsOf(tree) ?? {})).toEqual(['leaf', 'branch']);
    expect(variantsOf(tree)?.['branch']).toBe(branch);
  });

  test('a module namespace read in a cycle of modules: built before its bindings are there, it says every key once they are', async () => {
    // Loaded first, the fields module runs the schema module it imports before itself, so the user is built from a
    // namespace whose bindings are not there yet
    const fields = await import('./fixtures/cycle/fields');
    const { readableAtBuild, user } = await import('./fixtures/cycle/schema');
    expect(readableAtBuild).toBe(false);

    // A module namespace lists its keys in order of their names
    expect(Object.keys(fieldsOf(user) ?? {})).toEqual(['friend', 'name']);
    expect(fieldsOf(user)?.['name']).toBe(fields.name);
    expect(innerOf(fieldsOf(user)?.['friend'])).toBe(user);
    const value = { name: 'Ada', friend: { name: 'Bob' } };
    expect(user(value)).toEqual(ok(value));
  });

  test('a getter at an index of a list that keeps what it built is first read when the schema runs or is asked, so it keeps a schema built once the one it names is there', () => {
    const made: { list?: S.Validator<unknown, unknown>; kept?: S.Validator<unknown, unknown> } = {};
    /** The schema, typed as it will be: read before it is assigned, it is undefined, as a `var` in a bundle is. */
    const list = (): S.Validator<unknown, unknown> => made.list as never;
    const members: S.Validator<unknown, unknown>[] = [S.string()];
    Object.defineProperty(members, 1, {
      get: () => (made.kept ??= S.array(list())),
      enumerable: true,
    });
    made.list = S.union(members);
    expect(made.kept).toBeUndefined();

    expect(made.list(['a', ['b']])).toEqual(ok(['a', ['b']]));
    expect(itemOf(made.kept)).toBe(made.list);
  });
});

describe('a getter in the record given to object() or discriminatedUnion() is read when the schema runs and when it is asked, and not as it is built', () => {
  const city = S.required(S.string());

  test('it is read once each time the schema runs and once each time the schema is asked what it says, and at no other time', () => {
    let reads = 0;
    const address = S.object({
      get city() {
        reads += 1;
        return city;
      },
    });
    expect(reads).toBe(0);

    expect(fieldsOf(address)?.['city']).toBe(city);
    expect(reads).toBe(1);
    expect(Object.keys(fieldsOf(address) ?? {})).toEqual(['city']);
    expect(reads).toBe(2);

    expect(address({ city: 'Paris' })).toEqual(ok({ city: 'Paris' }));
    expect(reads).toBe(3);
  });

  test('a getter of a discriminated union’s map is read when a value is checked and when the union is asked, and at no other time', () => {
    let reads = 0;
    const circle = S.object({ kind: S.required(S.literal('circle' as const)) });
    const shape = S.discriminatedUnion('kind', {
      get circle() {
        reads += 1;
        return circle;
      },
    });
    expect(reads).toBe(0);

    expect(variantsOf(shape)?.['circle']).toBe(circle);
    expect(reads).toBe(1);
    expect(shape({ kind: 'circle' })).toEqual(ok({ kind: 'circle' }));
    expect(reads).toBe(2);
  });

  test('a record whose keys are all getters says what the plain record says', () => {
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

    expect(fields).toEqual(fieldsOf(S.object(plain)));
    expect(fields?.['name']).toBe(plain.name);
    expect(fields?.['address']).toBe(plain.address);
  });

  test('it sees the record as `this`, when the schema runs and when it is asked', () => {
    const seen: unknown[] = [];
    const record = {
      get nickname(): S.Validator<unknown, string> {
        seen.push(this);
        return S.string();
      },
    };
    const user = S.object(record);
    expect(seen).toEqual([]);

    expect(S.partsOf(fieldsOf(user)?.['nickname'])).toEqual({ kind: 'value', takes: 'string' });
    expect(seen).toEqual([record]);
    expect(user({ nickname: 'Ada' })).toEqual(ok({ nickname: 'Ada' }));
    expect(seen).toEqual([record, record]);
  });

  describe('what the getter gives when the schema is asked decides what its key is, as it decides what the schema runs', () => {
    /** An object with a field `name`, and a field `nickname` whose getter gives `later.nickname`. */
    const withLater = (first: unknown) => {
      const later = { nickname: first, reads: 0 };
      const user = S.object({
        name: S.required(S.string()),
        get nickname(): S.Validator<unknown, string> {
          later.reads += 1;
          return later.nickname as never;
        },
      });
      return { later, user };
    };

    test('a validator: its key is a field holding the validator the getter gives at that ask', () => {
      const { later, user } = withLater(city);
      expect(fieldsOf(user)?.['nickname']).toBe(city);

      const other = S.optional(S.string());
      later.nickname = other;
      expect(fieldsOf(user)?.['nickname']).toBe(other);
      expect(later.reads).toBe(2);
    });

    test.each([
      ['undefined', undefined],
      ['null', null],
      ['false', false],
      ['0', 0],
      ['an empty string', ''],
      ['NaN', Number.NaN],
    ])('%s: its key is no field, as the schema skips it when it runs', (_name, given) => {
      const { user } = withLater(given);

      expect(Object.keys(fieldsOf(user) ?? {})).toEqual(['name']);
      expect<unknown>(user({ name: 'Ada', nickname: 5 })).toEqual(ok({ name: 'Ada' }));
    });

    test.each([
      ['a number', 5],
      ['an object', {}],
      ['a string', 'text'],
    ])('%s: the schema says nothing while it does, as it throws when it runs', (_name, given) => {
      const { later, user } = withLater(given);

      expect(S.partsOf(user)).toBeUndefined();
      expect(() => user({ name: 'Ada', nickname: 'A' })).toThrow(TypeError);

      later.nickname = city;
      expect(Object.keys(fieldsOf(user) ?? {})).toEqual(['name', 'nickname']);
    });
  });

  test('a getter that throws: the schema is built all the same, its error reaches whoever runs the schema, and the schema says nothing while it throws', () => {
    const boom = new Error('boom');
    const name = S.required(S.string());
    let reads = 0;
    let broken = true;
    const user = S.object({
      name,
      get city() {
        reads += 1;
        if (broken) throw boom;
        return city;
      },
    });
    expect(reads).toBe(0);

    let said: unknown = 'not asked';
    expect(() => {
      said = S.partsOf(user);
    }).not.toThrow();
    expect(said).toBeUndefined();
    expect(reads).toBe(1);
    expect(() => user({ name: 'Ada', city: 'Paris' })).toThrow(boom);

    broken = false;
    expect(Object.keys(fieldsOf(user) ?? {})).toEqual(['name', 'city']);
  });

  test('an ask reads the getters under the keys Object.keys gives, and no other', () => {
    const reads = { symbol: 0, unlisted: 0 };
    const hidden = Symbol('hidden');
    const record = { city };
    // Each would make the schema say nothing, were it read
    Object.defineProperty(record, hidden, {
      get() {
        reads.symbol += 1;
        throw new Error('read');
      },
      enumerable: true,
    });
    Object.defineProperty(record, 'unlisted', {
      get() {
        reads.unlisted += 1;
        throw new Error('read');
      },
      enumerable: false,
    });

    const fields = fieldsOf(S.object(record));

    expect(reads).toEqual({ symbol: 0, unlisted: 0 });
    expect(Reflect.ownKeys(fields ?? {})).toEqual(['city']);
    expect(fields?.['city']).toBe(city);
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

  test('a key that is a symbol is no field, and is not in what the schema says, beside a getter as without one', () => {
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

    expect(Reflect.ownKeys(alone ?? {})).toEqual(['city']);
    expect(Reflect.ownKeys(beside ?? {})).toEqual(['city', 'nickname']);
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

    // Asked, the schema reads it once, and says the schema built then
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

describe('each entry of the record given to object() or discriminatedUnion() is read once at each ask, and not as the schema is built', () => {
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
    const user = S.object(counted);
    expect(reads).toEqual({});

    expect(Object.keys(fieldsOf(user) ?? {})).toEqual(['name', 'email']);
    expect(reads).toEqual({ name: 1, email: 1 });

    const circle = counting({ circle: S.object({ kind: S.required(S.literal('circle' as const)) }) });
    const shape = S.discriminatedUnion('kind', circle.counted);
    expect(circle.reads).toEqual({});
    expect(Object.keys(variantsOf(shape) ?? {})).toEqual(['circle']);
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

describe('a schema reads its record each time it runs and each time it is asked: what it says follows the record, as what it runs does', () => {
  test('a field added to the record after the schema was built is checked when it runs, and said when it is asked', () => {
    const record: Record<string, S.Validator<unknown, string>> = { name: S.required(S.string()) };
    const schema = S.object(record);
    const email = S.required(S.string());
    record['email'] = email;

    expect(schema({ name: 'Ada', email: 'ada@example.com' })).toEqual(ok({ name: 'Ada', email: 'ada@example.com' }));
    expect(isErr(schema({ name: 'Ada' }))).toBe(true);

    expect(Object.keys(fieldsOf(schema) ?? {})).toEqual(['name', 'email']);
    expect(fieldsOf(schema)?.['email']).toBe(email);
  });

  test('a field that is replaced after the schema was built is run and said as it is then', () => {
    const record: Record<string, S.Validator<unknown, unknown>> = { name: S.required(S.string()) };
    const schema = S.object(record);
    const name = S.required(S.number());
    record['name'] = name;

    expect(schema({ name: 5 })).toEqual(ok({ name: 5 }));
    expect(fieldsOf(schema)?.['name']).toBe(name);
  });

  test('a getter follows the same rule: its key holds what the getter gives at each ask', () => {
    const first = S.required(S.string());
    let given: S.Validator<unknown, unknown> = first;
    const schema = S.object({
      get name() {
        return given;
      },
    });
    expect(fieldsOf(schema)?.['name']).toBe(first);

    const second = S.required(S.number());
    given = second;

    expect(schema({ name: 5 })).toEqual(ok({ name: 5 }));
    expect(fieldsOf(schema)?.['name']).toBe(second);
  });
});

describe('a record or list that is a Proxy is said as it is run', () => {
  const text = S.string();
  const count = S.number();

  test('a record whose get trap gives nothing for a key its descriptor shows: no field, and the run skips it', () => {
    const user = S.object(
      new Proxy(
        { name: text, hidden: count },
        {
          get: (target, key, receiver): unknown => (key === 'hidden' ? undefined : Reflect.get(target, key, receiver)),
        },
      ),
    );

    expect(Object.keys(fieldsOf(user) ?? {})).toEqual(['name']);
    expect<unknown>(user({ name: 'Ada', hidden: 'x' })).toEqual(ok({ name: 'Ada' }));
  });

  test.each<[string, number, S.Validator<unknown, unknown>[]]>([
    ['NaN', Number.NaN, []],
    ['1.5', 1.5, [text, count]],
  ])('a list whose length is %s is said by the indexes the run reads', (_name, length, said) => {
    const members = new Proxy<S.Validator<unknown, unknown>[]>([text, count], {
      get: (target, key, receiver): unknown => (key === 'length' ? length : Reflect.get(target, key, receiver)),
    });
    const either = S.union(members);

    const parts = S.partsOf(either);
    expect(parts?.kind === 'union' ? parts.members : undefined).toEqual(said);
    expect(isErr(either(5))).toBe(said.length === 0);
  });

  test('a list that never ends is not read as the schema is built', () => {
    let reads = 0;
    const endless = new Proxy([text], {
      get: (target, key, receiver): unknown => {
        reads += 1;
        return key === 'length' ? Number.POSITIVE_INFINITY : Reflect.get(target, key, receiver);
      },
    });

    S.union(endless);
    S.tuple(endless as never);

    expect(reads).toBe(0);
  });
});
