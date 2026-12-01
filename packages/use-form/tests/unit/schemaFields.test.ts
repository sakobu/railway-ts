import { describe, expect, test } from 'bun:test';

import * as S from '@railway-ts/pipelines/schema';
import { type } from 'arktype';
import * as v from 'valibot';
import { z } from 'zod';

import { schemaFieldsOf } from '../../src/schemaFields';

import type { ExtractFieldPaths } from '../../src';

const userSchema = S.object({
  username: S.required(S.string()),
  age: S.required(S.parseNumber()),
  role: S.required(S.stringEnum(['admin', 'user'])),
  address: S.optional(S.object({ street: S.optional(S.string()), city: S.required(S.string()) })),
  contacts: S.array(S.string()),
  members: S.array(S.object({ name: S.required(S.string()), email: S.optional(S.string()) })),
});
type User = S.InferSchemaType<typeof userSchema>;

/** The paths of a type, as the keys of a record: a key missing, or one too many, is a compile error. */
type TypedPaths<T> = Record<ExtractFieldPaths<T>, true>;

type Check = S.Validator<unknown, unknown>;

/** The key a validator's parts are read under. */
const PARTS = Symbol.for('@railway-ts/pipelines/parts');

/** A validator that says `parts`, and counts how often they are read: each read is one visit by a walk. */
const counted = (parts: S.SchemaParts) => {
  const count = { reads: 0 };
  const validator: Check = Object.defineProperty((value: unknown) => S.string()(value), PARTS, {
    get: () => {
      count.reads += 1;
      return parts;
    },
  });
  return { validator, count };
};

/** `depth` unions in a row, each built by `make` from the one below it, around `leaf`. */
const nest = (leaf: Check, depth: number, make: (member: Check) => Check): Check => {
  let nested = leaf;
  for (let level = 0; level < depth; level += 1) nested = make(nested);
  return nested;
};

/** A union of two members that are one validator. */
const unionTwice = (member: Check): Check => S.union([member, member]);

/** The same, as a plain union and as a discriminated one. */
const twice = [unionTwice, (member: Check): Check => S.discriminatedUnion('kind', { first: member, second: member })];

describe('what a schema says of a path', () => {
  const fields = schemaFieldsOf(userSchema);

  test('a railway schema can be asked: it says what it is, and which keys it has none at', () => {
    expect(fields.holds([])).toBe('object');
    expect(fields.knows('nmae')).toBe('none');
  });

  test('every path of the schema’s type is a field the schema has', () => {
    const typed: TypedPaths<User> = {
      username: true,
      age: true,
      role: true,
      address: true,
      'address.street': true,
      'address.city': true,
      contacts: true,
      members: true,
    };

    for (const path of Object.keys(typed)) expect([path, fields.knows(path)]).toEqual([path, 'field']);
  });

  test('an object has the keys it lists, started or not, and no others', () => {
    expect(fields.knows('username')).toBe('field');
    expect(fields.knows('address')).toBe('field');
    expect(fields.knows('address.city')).toBe('field');
    expect(fields.knows('addres.city')).toBe('none');
    expect(fields.knows('address.cty')).toBe('none');
    expect(fields.knows('nmae')).toBe('none');
    // a key of Object.prototype isn't a field
    expect(fields.knows('constructor')).toBe('none');
    expect(fields.knows('__proto__')).toBe('none');
  });

  test('nothing is below a field that holds one value', () => {
    expect(fields.knows('username.first')).toBe('none');
    expect(fields.knows('age.0')).toBe('none');
    expect(fields.knows('role.x')).toBe('none');
  });

  test('a path with no segment ends at the schema itself, a field there with every schema: the form doesn’t ask', () => {
    // The form refuses a write with no path segment before it asks the schema, so no answer here decides a write
    expect(fields.knows('')).toBe('field');
    expect(fields.knows('.')).toBe('field');
    expect(schemaFieldsOf((value: unknown) => value).knows('')).toBe('field');
  });

  test('empty segments of a path are dropped, so a stray dot names the same field', () => {
    expect(fields.knows('username.')).toBe('field');
    expect(fields.knows('.address.city')).toBe('field');
    expect(fields.knows('contacts[0].')).toBe('field');
    expect(fields.knows('members.[0].name')).toBe('field');
  });

  test('a list has items at any index, in dot or bracket notation, and nothing else', () => {
    expect(fields.knows('contacts')).toBe('field');
    expect(fields.knows('contacts.0')).toBe('field');
    expect(fields.knows('contacts[12]')).toBe('field');
    expect(fields.knows('contacts.length')).toBe('none');
    expect(fields.knows('contacts.-1')).toBe('none');
    expect(fields.knows('contacts.1.5')).toBe('none');
    expect(fields.knows('contacts.0.kind')).toBe('none');
  });

  test('a field inside a list item is a field the schema has', () => {
    expect(fields.knows('members.0.name')).toBe('field');
    expect(fields.knows('members[3].email')).toBe('field');
    expect(fields.knows('members.0.nope')).toBe('none');
    expect(fields.knows('members.first.name')).toBe('none');
  });

  test('a tuple has the items it lists', () => {
    const route = schemaFieldsOf(
      S.object({
        point: S.tuple([S.number(), S.object({ label: S.required(S.string()) })] as const),
        trio: S.tupleOf(S.number(), 3),
      }),
    );

    expect(route.knows('point.0')).toBe('field');
    expect(route.knows('point.1.label')).toBe('field');
    expect(route.knows('point.2')).toBe('none');
    expect(route.knows('point.x')).toBe('none');
    // an index is digits only: these read as numbers 1 and 0 but aren't indexes
    expect(route.knows('point.1e0')).toBe('none');
    expect(route.knows('point.-0')).toBe('none');
    expect(route.knows('trio.2')).toBe('field');
    expect(route.knows('trio.3')).toBe('none');

    // A tupleOf of no valid length says a length of 0
    const odd = schemaFieldsOf(S.object({ odd: S.tupleOf(S.number(), 2.5) }));
    expect(odd.knows('odd')).toBe('field');
    expect(odd.knows('odd.0')).toBe('none');
  });

  test('a field is one the schema has when any shape of a union has it', () => {
    const circle = S.object({ kind: S.required(S.literal('circle')), radius: S.required(S.parseNumber()) });
    const square = S.object({ kind: S.required(S.literal('square')), side: S.required(S.parseNumber()) });
    const tagged = schemaFieldsOf(S.object({ shape: S.discriminatedUnion('kind', { circle, square }) }));
    const plain = schemaFieldsOf(S.object({ shape: S.union([circle, square]) }));

    for (const shaped of [tagged, plain]) {
      expect(shaped.knows('shape.kind')).toBe('field');
      expect(shaped.knows('shape.radius')).toBe('field');
      expect(shaped.knows('shape.side')).toBe('field');
      expect(shaped.knows('shape.depth')).toBe('none');
    }
    expect(schemaFieldsOf(S.object({ never: S.union([]) })).knows('never.x')).toBe('none');
  });

  test('an empty tuple has no field at any index, and a chain with no steps doesn’t say; asking never throws', () => {
    const empty = schemaFieldsOf(
      S.object({
        none: S.tuple([] as const),
        steps: S.withParts((value: unknown) => S.string()(value), { kind: 'chain', steps: [] }),
      }),
    );

    expect(empty.knows('none')).toBe('field');
    expect(empty.knows('none.0')).toBe('none');
    expect(empty.knows('steps')).toBe('field');
    expect(empty.knows('steps.x')).toBe('unknown');
  });

  test('a field of a union is found in the first member that has it, whatever the others say', () => {
    const own = (value: unknown) => S.string()(value);
    const withField = S.object({ a: S.required(S.string()) });
    const circle = S.object({ kind: S.required(S.literal('circle')), a: S.required(S.string()) });

    expect(schemaFieldsOf(S.union([withField, own])).knows('a')).toBe('field');
    expect(schemaFieldsOf(S.union([own, withField])).knows('a')).toBe('field');
    expect(schemaFieldsOf(S.discriminatedUnion('kind', { circle, own })).knows('a')).toBe('field');
    // no member has it, and every member says so
    expect(schemaFieldsOf(S.union([withField, withField])).knows('b')).toBe('none');
  });

  test('a member that doesn’t say makes the answer unknown wherever it sits among members with no such field', () => {
    const own = (value: unknown) => S.string()(value);
    const withField = S.object({ a: S.required(S.string()) });

    expect(schemaFieldsOf(S.union([own, withField])).knows('b')).toBe('unknown');
    expect(schemaFieldsOf(S.union([withField, own])).knows('b')).toBe('unknown');
  });

  test('a variant that doesn’t say makes the answer unknown wherever it sits among variants with no such field', () => {
    const own = (value: unknown) => S.string()(value);
    const withField = S.object({ a: S.required(S.string()) });
    const silentFirst = S.discriminatedUnion('kind', { own, withField });

    // The walk visits the variants in the order the union's parts list them: the silent one must be first
    const parts = S.partsOf(silentFirst);
    if (parts?.kind !== 'discriminatedUnion') throw new Error('expected the parts of a discriminated union');
    expect(Object.keys(parts.variants)[0]).toBe('own');

    expect(schemaFieldsOf(silentFirst).knows('b')).toBe('unknown');
    expect(schemaFieldsOf(S.discriminatedUnion('kind', { withField, own })).knows('b')).toBe('unknown');
  });

  test('nested unions stop at the first member that has the field', () => {
    for (const make of twice) {
      const leaf = counted({ kind: 'object', fields: { a: S.string() }, strict: true });

      expect(schemaFieldsOf(nest(leaf.validator, 12, make)).knows('a')).toBe('field');
      // Each union asks its first member, which has the field, and no other: one visit to the leaf. Without the stop
      // every member is asked, and the leaf is visited 2 ** 12 times.
      expect(leaf.count.reads).toBeLessThanOrEqual(1);
    }
  });

  test('a validator met again with a different part of the path left is walked again', () => {
    const v = S.object({ a: S.optional(S.string()), q: S.optional(S.number()) });
    const fields = schemaFieldsOf(S.object({ p: S.optional(S.union([v, S.object({ q: v })])) }));

    // The first member meets `v` with `q.a` left, where `q` holds one value; the second meets it again with `a` left
    expect(fields.knows('p.q.a')).toBe('field');
    expect(fields.knows('p.q.q')).toBe('field');
    expect(fields.knows('p.q.z')).toBe('none');
  });

  test('a path no member of nested unions has visits a validator the unions name twice once', () => {
    for (const make of twice) {
      const leaf = counted({ kind: 'object', fields: { a: S.string() }, strict: true });

      expect(schemaFieldsOf(nest(leaf.validator, 12, make)).knows('zz')).toBe('none');
      // Every member is asked, since none has the field, but the second member of each union is the first one, met
      // already with as much of the path left: one visit to the leaf. Without that, it is visited 2 ** 12 times.
      expect(leaf.count.reads).toBe(1);
    }
  });

  test('an object that may be null, a union with nullable(), keeps its fields', () => {
    // nullable() wraps nothing: it accepts null alone, so it holds one value, and the union has the object's fields
    const nullableAddress = schemaFieldsOf(
      S.object({ address: S.union([S.nullable(), S.object({ city: S.required(S.string()) })]) }),
    );

    expect(nullableAddress.knows('address')).toBe('field');
    expect(nullableAddress.knows('address.city')).toBe('field');
    expect(nullableAddress.knows('address.cty')).toBe('none');
  });

  test('required, optional, emptyAsOptional and a chain hold what is inside them', () => {
    const inner = S.object({ city: S.required(S.string()) });
    const wrapped = schemaFieldsOf(
      S.object({
        a: S.required(inner),
        b: S.optional(inner),
        c: S.emptyAsOptional(inner),
        d: S.chain(
          inner,
          S.refineAt<S.InferSchemaType<typeof inner>>('city', (value) => value.city !== '', 'm'),
        ),
      }),
    );

    for (const key of ['a', 'b', 'c', 'd']) {
      expect(wrapped.knows(`${key}.city`)).toBe('field');
      expect(wrapped.knows(`${key}.town`)).toBe('none');
    }
  });
});

describe('where a schema doesn’t say', () => {
  const own = (value: unknown) => S.string()(value);

  test('below a validator of your own, parsed JSON, or a union with such a member, a path is unknown', () => {
    const mixed = schemaFieldsOf(
      S.object({
        name: S.required(S.string()),
        meta: own,
        payload: S.parseJSON(),
        either: S.union([S.number(), own]),
      }),
    );

    expect(mixed.knows('meta')).toBe('field');
    expect(mixed.knows('meta.anything')).toBe('unknown');
    expect(mixed.knows('payload.a.b')).toBe('unknown');
    expect(mixed.knows('either.x')).toBe('unknown');
    expect(mixed.knows('nmae')).toBe('none');
  });

  test('an object that isn’t strict lets other keys through, so they are unknown', () => {
    const loose = schemaFieldsOf(S.object({ name: S.required(S.string()) }, { strict: false }));

    expect(loose.knows('name')).toBe('field');
    expect(loose.knows('extra')).toBe('unknown');
    expect(loose.knows('extra.deep')).toBe('unknown');
    expect(loose.knows('name.first')).toBe('none');
  });

  test('a schema from another library, or a validator of your own, can’t be asked', () => {
    const silent = [
      schemaFieldsOf(z.object({ name: z.string() })),
      schemaFieldsOf(v.object({ name: v.string() })),
      schemaFieldsOf(type({ name: 'string' })),
      schemaFieldsOf(own),
    ];

    for (const said of silent) {
      expect(said.holds([])).toBeUndefined();
      expect(said.knows('name')).toBe('unknown');
    }
  });

  test('a schema that holds one value can be asked, and has no field', () => {
    const text = schemaFieldsOf(S.chain(S.string(), S.minLength(1)));

    expect(text.knows('name')).toBe('none');
  });

  test('a function around a schema says nothing, and withParts builds one that says it wraps the schema', () => {
    // As a debounce helper returns: a new function that calls the schema
    const around = (value: unknown, path?: string[]) => userSchema(value, path);
    expect(schemaFieldsOf(around).holds([])).toBeUndefined();
    expect(schemaFieldsOf(around).knows('nmae')).toBe('unknown');

    const said = schemaFieldsOf(S.withParts(around, { kind: 'wrapper', inner: userSchema }));
    expect(said.holds([])).toBe('object');
    expect(said.knows('address.city')).toBe('field');
    expect(said.knows('nmae')).toBe('none');
    // the function itself is as it was
    expect(schemaFieldsOf(around).knows('nmae')).toBe('unknown');
  });

  test('parts set by hand with no body can’t be asked, and asking never throws', () => {
    const key = Symbol.for('@railway-ts/pipelines/parts');
    const bodiless = [{ kind: 'object' }, { kind: 'tuple' }, { kind: 'union' }, { kind: 'chain' }];

    for (const parts of bodiless) {
      const broken = Object.assign((value: unknown) => S.string()(value), { [key]: parts });

      const alone = schemaFieldsOf(broken);
      expect(alone.holds([])).toBeUndefined();
      expect(alone.knows('x')).toBe('unknown');

      const inside = schemaFieldsOf(S.object({ inside: broken }));
      expect(inside.knows('inside')).toBe('field');
      expect(inside.knows('inside.x')).toBe('unknown');
    }
  });

  test('a discriminated union with a variant that doesn’t say is unknown below it', () => {
    const own = (value: unknown) => S.string()(value);
    const circle = S.object({ kind: S.required(S.literal('circle')), radius: S.required(S.parseNumber()) });
    const fields = schemaFieldsOf(S.discriminatedUnion('kind', { circle, own }));

    expect(fields.knows('radius')).toBe('field');
    expect(fields.knows('depth')).toBe('unknown');
  });

  test('a railway schema turned into a Standard Schema object says nothing', () => {
    // toStandardSchema() returns an object around the schema, for other libraries: the form can't ask it
    const converted = schemaFieldsOf(S.toStandardSchema(userSchema));

    expect(converted.holds([])).toBeUndefined();
    expect(converted.knows('nmae')).toBe('unknown');
  });
});

describe('what a schema says of a list of keys', () => {
  const fields = schemaFieldsOf(
    S.object({
      'a.b': S.required(S.string()),
      address: S.optional(S.object({ city: S.required(S.string()) })),
    }),
  );

  test('a key is taken as one key, and a path as the keys its notation spells', () => {
    expect(fields.knowsKeys(['a.b'])).toBe('field');
    expect(fields.knows('a.b')).toBe('none');
    expect(fields.knowsKeys(['address.city'])).toBe('none');
    expect(fields.knows('address.city')).toBe('field');
    expect(fields.knowsKeys(['address', 'city'])).toBe('field');
  });

  test('an empty key is a key like any other: no object lists it', () => {
    expect(fields.knowsKeys(['address', ''])).toBe('none');
  });

  test('no keys end at the schema itself, as the empty path does: a field there, with every schema', () => {
    expect(fields.knowsKeys([])).toBe('field');
    expect(schemaFieldsOf((value: unknown) => value).knowsKeys([])).toBe('field');
  });
});

describe('what a schema says a value is', () => {
  const own = (value: unknown) => S.string()(value);
  const city = S.object({ city: S.required(S.string()) });
  const fields = schemaFieldsOf(
    S.object({
      name: S.required(S.string()),
      meta: own,
      list: S.array(S.string()),
      pair: S.tuple([S.number(), S.string()] as const),
      trio: S.tupleOf(S.number(), 3),
      strict: city,
      loose: S.object({ city: S.required(S.string()) }, { strict: false }),
      tagged: S.discriminatedUnion('kind', { home: S.object({ kind: S.required(S.literal('home')) }) }),
      required: S.required(city),
      optional: S.optional(city),
      emptyAsOptional: S.emptyAsOptional(city),
      wrapper: S.withParts((value: unknown) => city(value), { kind: 'wrapper', inner: city }),
      chained: S.chain(
        city,
        S.refineAt<S.InferSchemaType<typeof city>>('city', (value) => value.city !== '', 'm'),
      ),
      text: S.chain(S.string(), S.minLength(1)),
      orders: S.array(S.object({ lines: S.optional(S.array(city)) })),
    }),
  );

  test('a list, a tuple and a tupleOf list are lists', () => {
    expect(fields.holds(['list'])).toBe('list');
    expect(fields.holds(['pair'])).toBe('list');
    expect(fields.holds(['trio'])).toBe('list');
  });

  test('an object, strict or not, and a discriminated union are objects', () => {
    expect(fields.holds(['strict'])).toBe('object');
    expect(fields.holds(['loose'])).toBe('object');
    expect(fields.holds(['tagged'])).toBe('object');
  });

  test('required, optional, emptyAsOptional and a wrapper say what they wrap, and a chain what its first step says', () => {
    for (const key of ['required', 'optional', 'emptyAsOptional', 'wrapper', 'chained']) {
      expect([key, fields.holds([key])]).toEqual([key, 'object']);
    }
    expect(fields.holds(['text'])).toBeUndefined();
  });

  test('a validator that holds one value, or says nothing, doesn’t say', () => {
    expect(fields.holds(['name'])).toBeUndefined();
    expect(fields.holds(['meta'])).toBeUndefined();
  });

  test('a key the walk has no field for doesn’t say', () => {
    expect(fields.holds(['nope'])).toBeUndefined();
    expect(fields.holds(['strict', 'town'])).toBeUndefined();
    expect(fields.holds(['loose', 'extra'])).toBeUndefined();
    expect(fields.holds(['list', 'first'])).toBeUndefined();
    expect(fields.holds(['pair', '2'])).toBeUndefined();
    expect(fields.holds(['trio', '3'])).toBeUndefined();
    expect(fields.holds(['name', 'first'])).toBeUndefined();
    expect(fields.holds(['meta', 'x'])).toBeUndefined();
  });

  test('a nested path is walked through objects and lists', () => {
    expect(fields.holds(['orders', '0'])).toBe('object');
    expect(fields.holds(['orders', '3', 'lines'])).toBe('list');
    expect(fields.holds(['orders', '3', 'lines', '12'])).toBe('object');
    expect(fields.holds(['orders', '3', 'lines', '12', 'city'])).toBeUndefined();
  });

  test('no keys: what the schema itself is', () => {
    expect(fields.holds([])).toBe('object');
    expect(schemaFieldsOf(S.array(S.string())).holds([])).toBe('list');
    expect(schemaFieldsOf(S.string()).holds([])).toBeUndefined();
    expect(schemaFieldsOf(own).holds([])).toBeUndefined();
  });

  test('nested unions are walked, and asked what they hold, once for each validator, above the path and where it ends', () => {
    for (const make of twice) {
      // Above the path: the leaf has the field, below unions of it
      const above = counted({ kind: 'object', fields: { a: S.optional(city) }, strict: true });

      expect(schemaFieldsOf(nest(above.validator, 12, make)).holds(['a'])).toBe('object');
      // Every member is walked, since every field found counts, but the second member of each union is the first one,
      // met already with as much of the path left: one visit to the leaf. Without that, it is visited 2 ** 12 times.
      expect(above.count.reads).toBe(1);
    }

    // Where the path ends: the field holds unions of the leaf, which says it is an object
    const at = counted({ kind: 'object', fields: {}, strict: true });

    expect(schemaFieldsOf(S.object({ f: nest(at.validator, 12, unionTwice) })).holds(['f'])).toBe('object');
    // Each union asks what its members hold, and its two members are one: one visit to the leaf. Without that, it is
    // visited 2 ** 12 times.
    expect(at.count.reads).toBe(1);

    // Where the path ends, members that differ but hold the same one below: the union below, and it made optional
    const shared = counted({ kind: 'object', fields: {}, strict: true });
    const differing = nest(shared.validator, 12, (member) => S.union([member, S.optional(member)]));

    expect(schemaFieldsOf(S.object({ f: differing })).holds(['f'])).toBe('object');
    // What each validator holds is asked once per call: the leaf is read as a member, and once more through the
    // optional() around it. Without that, each union asks both members all the way down: 2 ** 12 reads.
    expect(shared.count.reads).toBe(2);
  });

  test('a key is taken as one key, whatever characters it holds', () => {
    const dotted = schemaFieldsOf(S.object({ 'a.b': S.optional(city), '42': S.array(S.string()) }));

    expect(dotted.holds(['a.b'])).toBe('object');
    expect(dotted.holds(['a', 'b'])).toBeUndefined();
    expect(dotted.holds(['42'])).toBe('list');
  });

  test('a schema from another library, or a validator of your own, doesn’t say', () => {
    expect(schemaFieldsOf(z.object({ prices: z.object({ 101: z.number() }) })).holds(['prices'])).toBeUndefined();
    expect(schemaFieldsOf((value: unknown, path?: string[]) => city(value, path)).holds([])).toBeUndefined();
  });

  describe('a union says what its members agree on, leaving out those that hold one value', () => {
    const list = S.array(S.string());
    const zip = S.object({ zip: S.required(S.string()) });
    const unions = schemaFieldsOf(
      S.object({
        nullableObject: S.union([city, S.nullable()]),
        nullableList: S.union([list, S.nullable()]),
        nullFirst: S.union([S.nullable(), city]),
        twoObjects: S.union([city, zip]),
        objectOrList: S.union([city, list]),
        withSilent: S.union([city, own]),
        silentFirst: S.union([own, city]),
        onlyValues: S.union([S.string(), S.nullable()]),
        empty: S.union([]),
        nested: S.union([S.union([city, S.nullable()]), S.union([S.string(), S.number()])]),
        nestedSilent: S.union([S.union([city, own]), S.nullable()]),
      }),
    );

    test('an object or a list that may be null is an object or a list', () => {
      expect(unions.holds(['nullableObject'])).toBe('object');
      expect(unions.holds(['nullableList'])).toBe('list');
      expect(unions.holds(['nullFirst'])).toBe('object');
    });

    test('two objects are an object', () => {
      expect(unions.holds(['twoObjects'])).toBe('object');
    });

    test('an object and a list, a member that says nothing, or no member left, don’t say', () => {
      expect(unions.holds(['objectOrList'])).toBeUndefined();
      expect(unions.holds(['withSilent'])).toBeUndefined();
      expect(unions.holds(['silentFirst'])).toBeUndefined();
      expect(unions.holds(['onlyValues'])).toBeUndefined();
      expect(unions.holds(['empty'])).toBeUndefined();
    });

    test('a member that is a union says what its own members agree on', () => {
      expect(unions.holds(['nested'])).toBe('object');
      expect(unions.holds(['nestedSilent'])).toBeUndefined();
    });
  });

  describe('below a union, the members with a field there say what it is', () => {
    const point = S.object({ x: S.required(S.number()) });
    const circle = S.object({ kind: S.required(S.literal('circle')), center: S.optional(point) });
    const square = S.object({ kind: S.required(S.literal('square')), corners: S.optional(S.array(point)) });

    test('a member that has no field there is left out', () => {
      for (const shapes of [
        schemaFieldsOf(S.object({ shape: S.discriminatedUnion('kind', { circle, square }) })),
        schemaFieldsOf(S.object({ shape: S.union([circle, square, S.nullable()]) })),
      ]) {
        expect(shapes.holds(['shape', 'center'])).toBe('object');
        expect(shapes.holds(['shape', 'corners'])).toBe('list');
        expect(shapes.holds(['shape', 'kind'])).toBeUndefined();
      }
    });

    test('members that disagree, or one that doesn’t say what is below it, don’t say', () => {
      const listed = S.object({ center: S.optional(S.array(S.number())) });
      const loose = S.object({ kind: S.required(S.string()) }, { strict: false });

      expect(schemaFieldsOf(S.union([circle, listed])).holds(['center'])).toBeUndefined();
      expect(schemaFieldsOf(S.union([circle, own])).holds(['center'])).toBeUndefined();
      expect(schemaFieldsOf(S.union([circle, loose])).holds(['center'])).toBeUndefined();
    });
  });
});
