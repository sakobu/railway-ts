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
    // The getter isn't run as the schema is built, so nothing is said below its key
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
    // The getter isn't run as the union is built, so nothing is said below its key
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
  });
});

describe('a getter in the record given to object() or discriminatedUnion()', () => {
  const city = S.required(S.string());

  test('is not run as the schema is built or asked what it says, and is run once each time the schema runs', () => {
    let reads = 0;
    const address = S.object({
      get city() {
        reads += 1;
        return city;
      },
    });

    expect(reads).toBe(0);
    expect(Object.keys(fieldsOf(address) ?? {})).toEqual(['city']);
    expect(reads).toBe(0);

    expect(address({ city: 'Paris' })).toEqual(ok({ city: 'Paris' }));
    expect(reads).toBe(1);
    expect(address({ city: 'Rome' })).toEqual(ok({ city: 'Rome' }));
    expect(reads).toBe(2);
  });

  test('a getter of a discriminated union’s map is not run as the union is built, and is run when its variant is checked', () => {
    let reads = 0;
    const circle = S.object({ kind: S.required(S.literal('circle' as const)) });
    const shape = S.discriminatedUnion('kind', {
      get circle() {
        reads += 1;
        return circle;
      },
    });

    expect(reads).toBe(0);
    expect(Object.keys(variantsOf(shape) ?? {})).toEqual(['circle']);
    expect(reads).toBe(0);

    expect(shape({ kind: 'circle' })).toEqual(ok({ kind: 'circle' }));
    expect(reads).toBe(1);
  });

  test('its key is said with a validator that runs what the getter gives when it is called, with the path it is given', () => {
    let reads = 0;
    const address = S.object({
      get city() {
        reads += 1;
        return city;
      },
    });
    const said = fieldsOf(address)?.['city'];

    // It is a validator of its own, which says nothing, though the getter gives one that says it is required
    expect(said).not.toBe(city);
    expect(S.partsOf(said)).toBeUndefined();
    expect(S.partsOf(city)?.kind).toBe('required');

    expect(said?.('Paris')).toEqual(ok('Paris'));
    expect(reads).toBe(1);
    expect(said?.(undefined, ['address', 'city'])).toEqual(
      err([{ path: ['address', 'city'], message: 'Field is required' }]),
    );
    expect(reads).toBe(2);
  });

  test('the validator said for a getter gives what an async validator gives: a promise', async () => {
    const free = S.chainAsync(
      S.string(),
      S.refineAsync<string>((name) => Promise.resolve(name !== 'admin'), 'Taken'),
    );
    const account = S.object({
      get name() {
        return free;
      },
    });

    const answer = fieldsOf(account)?.['name']?.('admin', ['name']);

    expect(answer).toBeInstanceOf(Promise);
    expect(await answer).toEqual(err([{ path: ['name'], message: 'Taken' }]));
  });

  test('called while the getter gives no validator, the validator said for it throws a TypeError', () => {
    const later: { nickname?: S.Validator<unknown, string> } = {};
    const user = S.object({
      get nickname(): S.Validator<unknown, string> {
        return later.nickname as never;
      },
    });
    const said = fieldsOf(user)?.['nickname'];

    expect(() => said?.('Ada')).toThrow(new TypeError('The getter of nickname gives no validator'));

    later.nickname = S.string();
    expect(said?.('Ada')).toEqual(ok('Ada'));
  });

  test('a getter is never left out: its key is said even when it gives an entry the schema skips', () => {
    let reads = 0;
    const user = S.object({
      name: city,
      get nickname(): never {
        reads += 1;
        return undefined as never;
      },
    });

    expect(Object.keys(fieldsOf(user) ?? {})).toEqual(['name', 'nickname']);
    expect(reads).toBe(0);
    // Run, the schema reads the getter and skips what it gives
    expect(user({ name: 'Ada', nickname: 'A' })).toEqual(ok({ name: 'Ada' }));
    expect(reads).toBe(1);
  });

  test('a getter that throws doesn’t stop the schema being built: its error reaches whoever runs the schema', () => {
    const boom = new Error('boom');
    const broken = S.object({
      get city(): never {
        throw boom;
      },
    });

    expect(Object.keys(fieldsOf(broken) ?? {})).toEqual(['city']);
    expect(() => broken({ city: 'Paris' })).toThrow(boom);
  });

  test('a getter under a symbol, or one the record doesn’t enumerate, is not run as the schema is built', () => {
    let reads = 0;
    const counted = {
      get() {
        reads += 1;
        return city;
      },
    };
    const record = { city };
    Object.defineProperty(record, Symbol('hidden'), { ...counted, enumerable: true });
    Object.defineProperty(record, 'unlisted', { ...counted, enumerable: false });

    const address = S.object(record);

    expect(reads).toBe(0);
    expect(Object.keys(fieldsOf(address) ?? {})).toEqual(['city']);
    expect(fieldsOf(address)?.['city']).toBe(city);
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
});
