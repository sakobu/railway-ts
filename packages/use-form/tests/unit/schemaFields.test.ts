import { describe, expect, test } from 'bun:test';

import * as S from '@railway-ts/pipelines/schema';
import { type } from 'arktype';
import * as v from 'valibot';
import { z } from 'zod';

import { schemaFieldsOf, type Known, type SchemaFields } from '../../src/schemaFields';
import { pathSegments } from '../../src/utils';
import { own } from '../fixtures/validators';

import type { ExtractFieldPaths } from '../../src';
import type { ContainerKind } from '../../src/types';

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

/**
 * What a schema says of a path in dot or bracket notation: what it says of a write there. setValues's check of each key
 * (`knowsKeys`) walks the schema its own way, depth first, and says the same wherever the write's walk reads all it
 * needs: so each call asks both questions. Where the write's walk runs out of its 100,000 first, the check can still
 * find a field below an early member, as a test below shows.
 */
const knows = (fields: SchemaFields, path: string): Known => {
  const keys = pathSegments(path);
  const known = fields.forWrite(keys).known;
  expect([path, fields.knowsKeys(keys)]).toEqual([path, known]);
  return known;
};

/** What a schema says the value at these keys is: what it says of that parent to a write one key below it. */
const holds = (fields: SchemaFields, keys: readonly string[]): ContainerKind | undefined =>
  fields.forWrite([...keys, 'x']).parents[keys.length - 1];

/**
 * What a schema that is a function says it is itself: what it says of the one field of a strict object around it. The
 * object's parts are set by hand, so a function of any library can be its field. Parts name validators only, so a
 * schema that is no function can't be asked this way.
 */
const holdsItself = (schema: (...args: never[]) => unknown): ContainerKind | undefined => {
  const around = Object.defineProperty(() => undefined, PARTS, {
    value: { kind: 'object', fields: { itself: schema }, strict: true },
  });
  const fields = schemaFieldsOf(around);
  // The one field is one the reader finds, so an answer that doesn't say comes from the schema, not from the object
  expect(fields.forWrite(['itself']).known).toBe('field');
  return holds(fields, ['itself']);
};

/** A union of two members that are one validator. */
const unionTwice = (member: Check): Check => S.union([member, member]);

/** A discriminated union of two variants that are one validator. */
const tagTwice = (member: Check): Check => S.discriminatedUnion('kind', { first: member, second: member });

/** The same, as a plain union and as a discriminated one. */
const twice = [unionTwice, tagTwice];

describe('what a schema says of a path', () => {
  const fields = schemaFieldsOf(userSchema);

  test('a railway schema can be asked: it says what it is, and which keys it has none at', () => {
    expect(holdsItself(userSchema)).toBe('object');
    expect(knows(fields, 'nmae')).toBe('none');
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

    for (const path of Object.keys(typed)) expect([path, knows(fields, path)]).toEqual([path, 'field']);
  });

  test('an object has the keys it lists, started or not, and no others', () => {
    expect(knows(fields, 'username')).toBe('field');
    expect(knows(fields, 'address')).toBe('field');
    expect(knows(fields, 'address.city')).toBe('field');
    expect(knows(fields, 'addres.city')).toBe('none');
    expect(knows(fields, 'address.cty')).toBe('none');
    expect(knows(fields, 'nmae')).toBe('none');
    // a key of Object.prototype isn't a field
    expect(knows(fields, 'constructor')).toBe('none');
    expect(knows(fields, '__proto__')).toBe('none');
  });

  test('nothing is below a field that holds one value', () => {
    expect(knows(fields, 'username.first')).toBe('none');
    expect(knows(fields, 'age.0')).toBe('none');
    expect(knows(fields, 'role.x')).toBe('none');
  });

  test('a field of a check that says the kind it takes, or its values, is read as one that says only that it holds one value', () => {
    /** A strict object of one field, set by hand, so any check can be its field. */
    const around = (check: unknown) =>
      schemaFieldsOf(
        Object.defineProperty(() => undefined, PARTS, {
          value: { kind: 'object', fields: { a: check }, strict: true },
        }),
      );
    const plain = around(S.withParts((value: unknown) => S.string()(value), { kind: 'value' }));
    const checks = [S.string(), S.integer(), S.literal('a'), S.oneOf(['a', 1]), S.stringEnum(['a']), S.matches(true)];

    for (const check of checks) {
      const said = around(check);
      for (const path of ['a', 'a.b', 'a.0', 'b']) {
        const keys = pathSegments(path);
        expect([path, said.forWrite(keys), said.knowsKeys(keys)]).toEqual([
          path,
          plain.forWrite(keys),
          plain.knowsKeys(keys),
        ]);
      }
    }
    expect(knows(around(S.string()), 'a.b')).toBe('none');
  });

  test('a path with no segment ends at the schema itself, a field there with every schema: the form doesn’t ask', () => {
    // The form refuses a write with no path segment before it asks the schema, so no answer here decides a write
    expect(knows(fields, '')).toBe('field');
    expect(knows(fields, '.')).toBe('field');
    expect(
      knows(
        schemaFieldsOf((value: unknown) => value),
        '',
      ),
    ).toBe('field');
  });

  test('empty segments of a path are dropped, so a stray dot names the same field', () => {
    expect(knows(fields, 'username.')).toBe('field');
    expect(knows(fields, '.address.city')).toBe('field');
    expect(knows(fields, 'contacts[0].')).toBe('field');
    expect(knows(fields, 'members.[0].name')).toBe('field');
  });

  test('a list has items at any index, in dot or bracket notation, and nothing else', () => {
    expect(knows(fields, 'contacts')).toBe('field');
    expect(knows(fields, 'contacts.0')).toBe('field');
    expect(knows(fields, 'contacts[12]')).toBe('field');
    expect(knows(fields, 'contacts.length')).toBe('none');
    expect(knows(fields, 'contacts.-1')).toBe('none');
    expect(knows(fields, 'contacts.1.5')).toBe('none');
    expect(knows(fields, 'contacts.0.kind')).toBe('none');
  });

  test('an index is written as JavaScript writes one: with a leading zero, it names no item of a list or a tuple', () => {
    const route = schemaFieldsOf(
      S.object({ tags: S.array(S.string()), trio: S.tupleOf(S.number(), 3), pair: S.tuple([S.number(), S.string()]) }),
    );

    expect(['tags.0', 'tags.10', 'trio.2', 'pair.1'].map((path) => knows(route, path))).toEqual([
      'field',
      'field',
      'field',
      'field',
    ]);
    expect(['tags.01', 'tags.00', 'trio.01', 'pair.01', 'tags[01]'].map((path) => knows(route, path))).toEqual([
      'none',
      'none',
      'none',
      'none',
      'none',
    ]);
  });

  test('a field inside a list item is a field the schema has', () => {
    expect(knows(fields, 'members.0.name')).toBe('field');
    expect(knows(fields, 'members[3].email')).toBe('field');
    expect(knows(fields, 'members.0.nope')).toBe('none');
    expect(knows(fields, 'members.first.name')).toBe('none');
  });

  test('a tuple has the items it lists', () => {
    const route = schemaFieldsOf(
      S.object({
        point: S.tuple([S.number(), S.object({ label: S.required(S.string()) })] as const),
        trio: S.tupleOf(S.number(), 3),
      }),
    );

    expect(knows(route, 'point.0')).toBe('field');
    expect(knows(route, 'point.1.label')).toBe('field');
    expect(knows(route, 'point.2')).toBe('none');
    expect(knows(route, 'point.x')).toBe('none');
    // an index is digits only: these read as numbers 1 and 0 but aren't indexes
    expect(knows(route, 'point.1e0')).toBe('none');
    expect(knows(route, 'point.-0')).toBe('none');
    expect(knows(route, 'trio.2')).toBe('field');
    expect(knows(route, 'trio.3')).toBe('none');

    // A tupleOf of no valid length says a length of 0
    const odd = schemaFieldsOf(S.object({ odd: S.tupleOf(S.number(), 2.5) }));
    expect(knows(odd, 'odd')).toBe('field');
    expect(knows(odd, 'odd.0')).toBe('none');
  });

  test.each<[string, unknown]>([
    ['a key', 'zz'],
    ['a list', 'list'],
    ['a spent budget', { left: 0 }],
    ['a Map', new Map()],
  ])('a value planted on Object.prototype at an index, such as %s, changes nothing the walk says', (_, planted) => {
    const route = schemaFieldsOf(S.object({ a: S.object({ b: S.string() }) }));
    const said = route.forWrite(['a', 'b']);
    try {
      for (const index of [0, 1, 2, 3]) {
        Reflect.defineProperty(Object.prototype, index, { value: planted, configurable: true, writable: true });
      }
      expect(route.forWrite(['a', 'b'])).toEqual(said);
      expect(route.knowsKeys(['a', 'b'])).toBe('field');
    } finally {
      for (const index of [0, 1, 2, 3]) Reflect.deleteProperty(Object.prototype, index);
    }
  });

  test('a length planted on Object.prototype is said by no array(): every index of it is a field', () => {
    const route = schemaFieldsOf(S.object({ tags: S.array(S.string()) }));
    try {
      Reflect.defineProperty(Object.prototype, 'length', { value: 2, configurable: true, writable: true });
      expect(knows(route, 'tags.5')).toBe('field');
    } finally {
      Reflect.deleteProperty(Object.prototype, 'length');
    }
  });

  test('a chain with no steps says nothing below it, whatever Object.prototype holds at index 0', () => {
    const route = schemaFieldsOf(S.object({ a: S.withParts(S.string(), { kind: 'chain', steps: [] }) }));
    let planted: unknown;
    try {
      Reflect.defineProperty(Object.prototype, 0, {
        value: S.object({ x: S.string() }),
        configurable: true,
        writable: true,
      });
      planted = route.forWrite(['a', 'x']);
    } finally {
      Reflect.deleteProperty(Object.prototype, 0);
    }

    expect(planted).toEqual({ known: 'unknown', parents: [undefined] });
    expect(route.forWrite(['a', 'x'])).toEqual({ known: 'unknown', parents: [undefined] });
  });

  test('an index past the end of a tuple is no item, whatever Object.prototype holds there', () => {
    const route = schemaFieldsOf(S.object({ pair: S.tuple([S.number(), S.number()] as const) }));
    try {
      Reflect.defineProperty(Object.prototype, 2, {
        value: S.object({ name: S.string() }),
        configurable: true,
        writable: true,
      });
      expect(knows(route, 'pair.2.name')).toBe('none');
    } finally {
      Reflect.deleteProperty(Object.prototype, 2);
    }
  });

  test('a field is one the schema has when any shape of a union has it', () => {
    const circle = S.object({ kind: S.required(S.literal('circle')), radius: S.required(S.parseNumber()) });
    const square = S.object({ kind: S.required(S.literal('square')), side: S.required(S.parseNumber()) });
    const tagged = schemaFieldsOf(S.object({ shape: S.discriminatedUnion('kind', { circle, square }) }));
    const plain = schemaFieldsOf(S.object({ shape: S.union([circle, square]) }));

    for (const shaped of [tagged, plain]) {
      expect(knows(shaped, 'shape.kind')).toBe('field');
      expect(knows(shaped, 'shape.radius')).toBe('field');
      expect(knows(shaped, 'shape.side')).toBe('field');
      expect(knows(shaped, 'shape.depth')).toBe('none');
    }
    expect(knows(schemaFieldsOf(S.object({ never: S.union([]) })), 'never.x')).toBe('none');
  });

  test('a key whose entry is undefined, which the schema skips when it runs, is no field or shape of it', () => {
    const circle = S.object({ kind: S.required(S.literal('circle')), radius: S.required(S.parseNumber()) });
    const skipping = schemaFieldsOf(
      S.object({
        name: S.required(S.string()),
        nickname: undefined as never,
        shape: S.discriminatedUnion('kind', { circle, square: undefined as never }),
      }),
    );

    expect(knows(skipping, 'name')).toBe('field');
    expect(knows(skipping, 'nmae')).toBe('none');
    expect(knows(skipping, 'nickname')).toBe('none');
    expect(knows(skipping, 'shape.radius')).toBe('field');
    expect(knows(skipping, 'shape.side')).toBe('none');
  });

  test('an empty tuple has no field at any index, and a chain with no steps doesn’t say; asking never throws', () => {
    const empty = schemaFieldsOf(
      S.object({
        none: S.tuple([] as const),
        steps: S.withParts((value: unknown) => S.string()(value), { kind: 'chain', steps: [] }),
      }),
    );

    expect(knows(empty, 'none')).toBe('field');
    expect(knows(empty, 'none.0')).toBe('none');
    expect(knows(empty, 'steps')).toBe('field');
    expect(knows(empty, 'steps.x')).toBe('unknown');
  });

  test('a field of a union is found in the first member that has it, whatever the others say', () => {
    const withField = S.object({ a: S.required(S.string()) });
    const circle = S.object({ kind: S.required(S.literal('circle')), a: S.required(S.string()) });

    expect(knows(schemaFieldsOf(S.union([withField, own])), 'a')).toBe('field');
    expect(knows(schemaFieldsOf(S.union([own, withField])), 'a')).toBe('field');
    expect(knows(schemaFieldsOf(S.discriminatedUnion('kind', { circle, own })), 'a')).toBe('field');
    // no member has it, and every member says so
    expect(knows(schemaFieldsOf(S.union([withField, withField])), 'b')).toBe('none');
  });

  test('a member that doesn’t say makes the answer unknown wherever it sits among members with no such field', () => {
    const withField = S.object({ a: S.required(S.string()) });

    expect(knows(schemaFieldsOf(S.union([own, withField])), 'b')).toBe('unknown');
    expect(knows(schemaFieldsOf(S.union([withField, own])), 'b')).toBe('unknown');
  });

  test('a variant that doesn’t say makes the answer unknown wherever it sits among variants with no such field', () => {
    const withField = S.object({ a: S.required(S.string()) });
    const silentFirst = S.discriminatedUnion('kind', { own, withField });

    // The walk visits the variants in the order the union's parts list them: the silent one must be first
    const parts = S.partsOf(silentFirst);
    if (parts?.kind !== 'discriminatedUnion') throw new Error('expected the parts of a discriminated union');
    expect(Object.keys(parts.variants)[0]).toBe('own');

    expect(knows(schemaFieldsOf(silentFirst), 'b')).toBe('unknown');
    expect(knows(schemaFieldsOf(S.discriminatedUnion('kind', { withField, own })), 'b')).toBe('unknown');
  });

  test('the question that stops at the first field reads no member after one that has it, in a union of either kind', () => {
    const hasA = S.object({ a: S.string() });
    const unions = [
      (first: Check, second: Check): Check => S.union([first, second]),
      (first: Check, second: Check): Check => S.discriminatedUnion('kind', { first, second }),
    ];

    for (const make of unions) {
      const after = counted({ kind: 'object', fields: { a: S.string() }, strict: true });

      expect(schemaFieldsOf(make(hasA, after.validator)).knowsKeys(['a'])).toBe('field');
      // Nested: the first member of each union is the union below it, which has the field
      expect(schemaFieldsOf(nest(hasA, 12, (member) => make(member, after.validator))).knowsKeys(['a'])).toBe('field');
      // A member after the first that has the field is never read
      expect(after.count.reads).toBe(0);
    }
  });

  test('the question that stops at the first field goes depth first: a member that leads to it below a key is followed before the members after it are read', () => {
    const below = S.object({ details: S.object({ x: S.string() }) });
    const unions = [
      (first: Check, second: Check): Check => S.union([first, second]),
      (first: Check, second: Check): Check => S.discriminatedUnion('kind', { first, second }),
    ];

    for (const make of unions) {
      const after = counted({ kind: 'object', fields: { details: S.object({ x: S.string() }) }, strict: true });
      const fields = schemaFieldsOf(S.object({ event: make(below, after.validator) }));

      expect(fields.knowsKeys(['event', 'details', 'x'])).toBe('field');
      // The first member leads to `x` below `details`, so the member after it is never read
      expect(after.count.reads).toBe(0);
      // A write's walk takes every member at each key, so it reads the one after too
      expect(fields.forWrite(['event', 'details', 'x']).known).toBe('field');
      expect(after.count.reads).toBeGreaterThan(0);
    }
  });

  test('a validator met again with a different part of the path left is walked again', () => {
    const v = S.object({ a: S.optional(S.string()), q: S.optional(S.number()) });
    const fields = schemaFieldsOf(S.object({ p: S.optional(S.union([v, S.object({ q: v })])) }));

    // The first member meets `v` with `q.a` left, where `q` holds one value; the second meets it again with `a` left
    expect(knows(fields, 'p.q.a')).toBe('field');
    expect(knows(fields, 'p.q.q')).toBe('field');
    expect(knows(fields, 'p.q.z')).toBe('none');
  });

  test('a path no member of nested unions has visits a validator the unions name twice once', () => {
    for (const make of twice) {
      const leaf = counted({ kind: 'object', fields: { a: S.string() }, strict: true });

      expect(knows(schemaFieldsOf(nest(leaf.validator, 12, make)), 'zz')).toBe('none');
      // Every member is asked, since none has the field, but the second member of each union is the first one, met
      // already with as much of the path left: one visit to the leaf by each question. Without that, it is visited
      // 2 ** 12 times.
      expect(leaf.count.reads).toBe(2);
    }
  });

  test('an object that may be null, a union with nullable(), keeps its fields', () => {
    // nullable() wraps nothing: it accepts null alone, so it holds one value, and the union has the object's fields
    const nullableAddress = schemaFieldsOf(
      S.object({ address: S.union([S.nullable(), S.object({ city: S.required(S.string()) })]) }),
    );

    expect(knows(nullableAddress, 'address')).toBe('field');
    expect(knows(nullableAddress, 'address.city')).toBe('field');
    expect(knows(nullableAddress, 'address.cty')).toBe('none');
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
      expect(knows(wrapped, `${key}.city`)).toBe('field');
      expect(knows(wrapped, `${key}.town`)).toBe('none');
    }
  });
});

describe('where a schema doesn’t say', () => {
  test('below a validator of your own, parsed JSON, or a union with such a member, a path is unknown', () => {
    const mixed = schemaFieldsOf(
      S.object({
        name: S.required(S.string()),
        meta: own,
        payload: S.parseJSON(),
        either: S.union([S.number(), own]),
      }),
    );

    expect(knows(mixed, 'meta')).toBe('field');
    expect(knows(mixed, 'meta.anything')).toBe('unknown');
    expect(knows(mixed, 'payload.a.b')).toBe('unknown');
    expect(knows(mixed, 'either.x')).toBe('unknown');
    expect(knows(mixed, 'nmae')).toBe('none');
  });

  test('an object that isn’t strict lets other keys through, so they are unknown', () => {
    const loose = schemaFieldsOf(S.object({ name: S.required(S.string()) }, { strict: false }));

    expect(knows(loose, 'name')).toBe('field');
    expect(knows(loose, 'extra')).toBe('unknown');
    expect(knows(loose, 'extra.deep')).toBe('unknown');
    expect(knows(loose, 'name.first')).toBe('none');
  });

  test('a schema from another library, or a validator of your own, can’t be asked', () => {
    const silent = [z.object({ name: z.string() }), v.object({ name: v.string() }), type({ name: 'string' }), own];

    for (const schema of silent) {
      expect(knows(schemaFieldsOf(schema), 'name')).toBe('unknown');
      expect(holds(schemaFieldsOf(schema), ['name'])).toBeUndefined();
    }
    // One that is a function can be a field of a railway object, and doesn't say what it is there either
    expect(holdsItself(type({ name: 'string' }))).toBeUndefined();
    expect(holdsItself(own)).toBeUndefined();
  });

  test('a schema that holds one value can be asked, and has no field', () => {
    const text = schemaFieldsOf(S.chain(S.string(), S.minLength(1)));

    expect(knows(text, 'name')).toBe('none');
  });

  test('a function around a schema says nothing, and withParts builds one that says it wraps the schema', () => {
    // As a debounce helper returns: a new function that calls the schema
    const around = (value: unknown, path?: string[]) => userSchema(value, path);
    expect(holdsItself(around)).toBeUndefined();
    expect(knows(schemaFieldsOf(around), 'nmae')).toBe('unknown');

    const saying = S.withParts(around, { kind: 'wrapper', inner: userSchema });
    const said = schemaFieldsOf(saying);
    expect(holdsItself(saying)).toBe('object');
    expect(knows(said, 'address.city')).toBe('field');
    expect(knows(said, 'nmae')).toBe('none');
    // the function itself is as it was
    expect(knows(schemaFieldsOf(around), 'nmae')).toBe('unknown');
  });

  test('parts set by hand with no body can’t be asked, and asking never throws', () => {
    const bodiless = [{ kind: 'object' }, { kind: 'tuple' }, { kind: 'union' }, { kind: 'chain' }];

    for (const parts of bodiless) {
      const broken = Object.assign((value: unknown) => S.string()(value), { [PARTS]: parts });

      const alone = schemaFieldsOf(broken);
      expect(holdsItself(broken)).toBeUndefined();
      expect(knows(alone, 'x')).toBe('unknown');

      const inside = schemaFieldsOf(S.object({ inside: broken }));
      expect(knows(inside, 'inside')).toBe('field');
      expect(knows(inside, 'inside.x')).toBe('unknown');
    }
  });

  test('a discriminated union with a variant that doesn’t say is unknown below it', () => {
    const circle = S.object({ kind: S.required(S.literal('circle')), radius: S.required(S.parseNumber()) });
    const fields = schemaFieldsOf(S.discriminatedUnion('kind', { circle, own }));

    expect(knows(fields, 'radius')).toBe('field');
    expect(knows(fields, 'depth')).toBe('unknown');
  });

  test('a railway schema turned into a Standard Schema object says nothing', () => {
    // toStandardSchema() returns an object around the schema, for other libraries: the form can't ask it
    const standard = S.toStandardSchema(userSchema);
    const converted = schemaFieldsOf(standard);

    expect(knows(converted, 'nmae')).toBe('unknown');
    expect(holds(converted, ['name'])).toBeUndefined();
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
    expect(knows(fields, 'a.b')).toBe('none');
    expect(fields.knowsKeys(['address.city'])).toBe('none');
    expect(knows(fields, 'address.city')).toBe('field');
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
  const city = S.object({ city: S.required(S.string()) });
  const schema = S.object({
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
  });
  const fields = schemaFieldsOf(schema);

  test('a list, a tuple and a tupleOf list are lists', () => {
    expect(holds(fields, ['list'])).toBe('list');
    expect(holds(fields, ['pair'])).toBe('list');
    expect(holds(fields, ['trio'])).toBe('list');
  });

  test('an object, strict or not, and a discriminated union are objects', () => {
    expect(holds(fields, ['strict'])).toBe('object');
    expect(holds(fields, ['loose'])).toBe('object');
    expect(holds(fields, ['tagged'])).toBe('object');
  });

  test('required, optional, emptyAsOptional and a wrapper say what they wrap, and a chain what its first step says', () => {
    for (const key of ['required', 'optional', 'emptyAsOptional', 'wrapper', 'chained']) {
      expect([key, holds(fields, [key])]).toEqual([key, 'object']);
    }
    expect(holds(fields, ['text'])).toBeUndefined();
  });

  test('a validator that holds one value, or says nothing, doesn’t say', () => {
    expect(holds(fields, ['name'])).toBeUndefined();
    expect(holds(fields, ['meta'])).toBeUndefined();
  });

  test('a key the walk has no field for doesn’t say', () => {
    expect(holds(fields, ['nope'])).toBeUndefined();
    expect(holds(fields, ['strict', 'town'])).toBeUndefined();
    expect(holds(fields, ['loose', 'extra'])).toBeUndefined();
    expect(holds(fields, ['list', 'first'])).toBeUndefined();
    expect(holds(fields, ['pair', '2'])).toBeUndefined();
    expect(holds(fields, ['trio', '3'])).toBeUndefined();
    expect(holds(fields, ['name', 'first'])).toBeUndefined();
    expect(holds(fields, ['meta', 'x'])).toBeUndefined();
  });

  test('a nested path is walked through objects and lists', () => {
    expect(holds(fields, ['orders', '0'])).toBe('object');
    expect(holds(fields, ['orders', '3', 'lines'])).toBe('list');
    expect(holds(fields, ['orders', '3', 'lines', '12'])).toBe('object');
    expect(holds(fields, ['orders', '3', 'lines', '12', 'city'])).toBeUndefined();
  });

  test('no keys: what the schema itself is', () => {
    expect(holdsItself(schema)).toBe('object');
    expect(holdsItself(S.array(S.string()))).toBe('list');
    expect(holdsItself(S.string())).toBeUndefined();
    expect(holdsItself(own)).toBeUndefined();
  });

  test('nested unions are walked, and asked what they hold, once for each validator, above the path and where it ends', () => {
    for (const make of twice) {
      // Above the path: the leaf has the field, below unions of it
      const above = counted({ kind: 'object', fields: { a: S.optional(city) }, strict: true });

      expect(holds(schemaFieldsOf(nest(above.validator, 12, make)), ['a'])).toBe('object');
      // Every member is walked, since every field found counts, but the second member of each union is the first one,
      // met already with as much of the path left: one visit to the leaf. Without that, it is visited 2 ** 12 times.
      expect(above.count.reads).toBe(1);
    }

    // Where the path ends: the field holds unions of the leaf, which says it is an object
    const at = counted({ kind: 'object', fields: {}, strict: true });

    expect(holds(schemaFieldsOf(S.object({ f: nest(at.validator, 12, unionTwice) })), ['f'])).toBe('object');
    // Each union asks what its members hold, and its two members are one: one visit to the leaf. Without that, it is
    // visited 2 ** 12 times.
    expect(at.count.reads).toBe(1);

    // Where the path ends, members that differ but hold the same one below: the union below, and it made optional
    const shared = counted({ kind: 'object', fields: {}, strict: true });
    const differing = nest(shared.validator, 12, (member) => S.union([member, S.optional(member)]));

    expect(holds(schemaFieldsOf(S.object({ f: differing })), ['f'])).toBe('object');
    // What each validator holds is asked once per call, whether it is reached as a member or through the optional()
    // around it. Without that, each union asks both members all the way down: 2 ** 12 reads.
    expect(shared.count.reads).toBe(1);
  });

  test('a key is taken as one key, whatever characters it holds', () => {
    const dotted = schemaFieldsOf(S.object({ 'a.b': S.optional(city), '42': S.array(S.string()) }));

    expect(holds(dotted, ['a.b'])).toBe('object');
    expect(holds(dotted, ['a', 'b'])).toBeUndefined();
    expect(holds(dotted, ['42'])).toBe('list');
  });

  test('a schema from another library, or a validator of your own, doesn’t say', () => {
    expect(holds(schemaFieldsOf(z.object({ prices: z.object({ 101: z.number() }) })), ['prices'])).toBeUndefined();
    expect(holdsItself((value: unknown, path?: string[]) => city(value, path))).toBeUndefined();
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
      expect(holds(unions, ['nullableObject'])).toBe('object');
      expect(holds(unions, ['nullableList'])).toBe('list');
      expect(holds(unions, ['nullFirst'])).toBe('object');
    });

    test('two objects are an object', () => {
      expect(holds(unions, ['twoObjects'])).toBe('object');
    });

    test('an object and a list, a member that says nothing, or no member left, don’t say', () => {
      expect(holds(unions, ['objectOrList'])).toBeUndefined();
      expect(holds(unions, ['withSilent'])).toBeUndefined();
      expect(holds(unions, ['silentFirst'])).toBeUndefined();
      expect(holds(unions, ['onlyValues'])).toBeUndefined();
      expect(holds(unions, ['empty'])).toBeUndefined();
    });

    test('a member that is a union says what its own members agree on', () => {
      expect(holds(unions, ['nested'])).toBe('object');
      expect(holds(unions, ['nestedSilent'])).toBeUndefined();
    });

    test('a discriminated union is an object, whatever its variants agree on', () => {
      const variant = S.union([S.object({ kind: S.required(S.literal('a')) }), own]);
      const tagged = S.discriminatedUnion('kind', { a: variant as never });

      expect(holds(schemaFieldsOf(S.object({ tagged })), ['tagged'])).toBe('object');
    });

    test('a union met again at the same depth says what it said when it was walked, though a discriminated union above it dropped that', () => {
      const variant = S.union([S.object({ kind: S.required(S.literal('a')) }), own]);
      const tagged = S.discriminatedUnion('kind', { a: variant as never });

      expect(holds(schemaFieldsOf(S.object({ either: S.union([tagged, variant]) })), ['either'])).toBeUndefined();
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
        expect(holds(shapes, ['shape', 'center'])).toBe('object');
        expect(holds(shapes, ['shape', 'corners'])).toBe('list');
        expect(holds(shapes, ['shape', 'kind'])).toBeUndefined();
      }
    });

    test('members that disagree, or one that doesn’t say what is below it, don’t say', () => {
      const listed = S.object({ center: S.optional(S.array(S.number())) });
      const loose = S.object({ kind: S.required(S.string()) }, { strict: false });

      expect(holds(schemaFieldsOf(S.union([circle, listed])), ['center'])).toBeUndefined();
      expect(holds(schemaFieldsOf(S.union([circle, own])), ['center'])).toBeUndefined();
      expect(holds(schemaFieldsOf(S.union([circle, loose])), ['center'])).toBeUndefined();
    });
  });
});

describe('what a write asks: the field the keys lead to, and each parent on the way', () => {
  const city = S.object({ city: S.required(S.string()) });
  const circle = S.object({ kind: S.required(S.literal('circle')), radius: S.required(S.parseNumber()) });
  const square = S.object({ kind: S.required(S.literal('square')), side: S.required(S.parseNumber()) });
  const withField = S.object({ a: S.required(S.string()) });
  const circleWithA = S.object({ kind: S.required(S.literal('circle')), a: S.required(S.string()) });
  const revisited = S.object({ a: S.optional(S.string()), q: S.optional(S.number()) });
  const point = S.object({ x: S.required(S.number()) });
  const centered = S.object({ kind: S.required(S.literal('circle')), center: S.optional(point) });
  const cornered = S.object({ kind: S.required(S.literal('square')), corners: S.optional(S.array(point)) });
  const list = S.array(S.string());
  const zip = S.object({ zip: S.required(S.string()) });
  const broken = (parts: object) => Object.assign((value: unknown) => S.string()(value), { [PARTS]: parts });
  const around = (value: unknown, path?: string[]) => userSchema(value, path);

  const schemas: Readonly<Record<string, unknown>> = {
    user: userSchema,
    route: S.object({
      point: S.tuple([S.number(), S.object({ label: S.required(S.string()) })] as const),
      trio: S.tupleOf(S.number(), 3),
    }),
    odd: S.object({ odd: S.tupleOf(S.number(), 2.5) }),
    tagged: S.object({ shape: S.discriminatedUnion('kind', { circle, square }) }),
    plain: S.object({ shape: S.union([circle, square]) }),
    never: S.object({ never: S.union([]) }),
    empty: S.object({
      none: S.tuple([] as const),
      steps: S.withParts((value: unknown) => S.string()(value), { kind: 'chain', steps: [] }),
    }),
    fieldThenOwn: S.union([withField, own]),
    ownThenField: S.union([own, withField]),
    taggedOwnWithA: S.discriminatedUnion('kind', { circle: circleWithA, own }),
    twoWithField: S.union([withField, withField]),
    silentVariantFirst: S.discriminatedUnion('kind', { own, withField }),
    silentVariantLast: S.discriminatedUnion('kind', { withField, own }),
    nestedUnions: nest(S.object({ a: S.string() }), 12, unionTwice),
    nestedTagged: nest(S.object({ a: S.string() }), 12, tagTwice),
    revisit: S.object({ p: S.optional(S.union([revisited, S.object({ q: revisited })])) }),
    nullableAddress: S.object({ address: S.union([S.nullable(), S.object({ city: S.required(S.string()) })]) }),
    wrapped: S.object({
      a: S.required(city),
      b: S.optional(city),
      c: S.emptyAsOptional(city),
      d: S.chain(
        city,
        S.refineAt<S.InferSchemaType<typeof city>>('city', (value) => value.city !== '', 'm'),
      ),
    }),
    own,
    identity: (value: unknown) => value,
    mixed: S.object({
      name: S.required(S.string()),
      meta: own,
      payload: S.parseJSON(),
      either: S.union([S.number(), own]),
    }),
    loose: S.object({ name: S.required(S.string()) }, { strict: false }),
    zod: z.object({ name: z.string() }),
    valibot: v.object({ name: v.string() }),
    arktype: type({ name: 'string' }),
    text: S.chain(S.string(), S.minLength(1)),
    around,
    aroundSaid: S.withParts(around, { kind: 'wrapper', inner: userSchema }),
    brokenObject: broken({ kind: 'object' }),
    brokenTuple: broken({ kind: 'tuple' }),
    brokenUnion: broken({ kind: 'union' }),
    brokenChain: broken({ kind: 'chain' }),
    insideBrokenObject: S.object({ inside: broken({ kind: 'object' }) }),
    insideBrokenTuple: S.object({ inside: broken({ kind: 'tuple' }) }),
    insideBrokenUnion: S.object({ inside: broken({ kind: 'union' }) }),
    insideBrokenChain: S.object({ inside: broken({ kind: 'chain' }) }),
    taggedSilent: S.discriminatedUnion('kind', { circle, own }),
    converted: S.toStandardSchema(userSchema),
    dottedKeys: S.object({
      'a.b': S.required(S.string()),
      address: S.optional(S.object({ city: S.required(S.string()) })),
    }),
    values: S.object({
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
    list,
    string: S.string(),
    aboveNested: nest(S.object({ a: S.optional(city) }), 12, unionTwice),
    aboveNestedTagged: nest(S.object({ a: S.optional(city) }), 12, tagTwice),
    atNested: S.object({ f: nest(S.object({}), 12, unionTwice) }),
    atDiffering: S.object({ f: nest(S.object({}), 12, (member) => S.union([member, S.optional(member)])) }),
    dotted: S.object({ 'a.b': S.optional(city), '42': S.array(S.string()) }),
    zodPrices: z.object({ prices: z.object({ 101: z.number() }) }),
    aroundCity: (value: unknown, path?: string[]) => city(value, path),
    unions: S.object({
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
    shapesTagged: S.object({ shape: S.discriminatedUnion('kind', { circle: centered, square: cornered }) }),
    shapesPlain: S.object({ shape: S.union([centered, cornered, S.nullable()]) }),
    centerDisagrees: S.union([centered, S.object({ center: S.optional(S.array(S.number())) })]),
    centerSilent: S.union([centered, own]),
    centerLoose: S.union([centered, S.object({ kind: S.required(S.string()) }, { strict: false })]),
    deep: S.object({
      a: S.object({ b: S.object({ c: S.object({ d: S.string() }) }) }),
      grid: S.array(S.array(S.object({ cell: S.optional(S.array(S.number())) }))),
      pair: S.tuple([S.number(), S.tuple([S.object({ x: S.number() }), S.array(S.string())] as const)] as const),
      agree: S.union([
        S.object({ x: S.object({ y: S.array(S.string()) }) }),
        S.object({ x: S.optional(S.object({ z: S.string() })) }),
        S.nullable(),
      ]),
      disagree: S.union([
        S.object({ x: S.object({ y: S.string() }) }),
        S.object({ x: S.array(S.object({ y: S.string() })) }),
      ]),
      shape: S.discriminatedUnion('kind', {
        priced: S.object({
          kind: S.literal('priced'),
          prices: S.optional(S.object({ 101: S.array(S.object({ amount: S.number() })) })),
        }),
        free: S.object({ kind: S.literal('free') }),
      }),
      s1: own,
      s2: S.object({ own }),
      s3: S.array(S.object({ own })),
      s4: S.object({ t: S.tuple([S.object({ own })] as const) }),
      l2: S.object({ loose: S.object({ a: S.string() }, { strict: false }) }),
      u2: S.array(S.union([own, S.object({ b: S.object({ c: S.array(S.string()) }) })])),
      du3: S.object({
        x: S.discriminatedUnion('kind', {
          one: S.object({ kind: S.literal('one'), y: S.object({ z: S.array(S.object({ w: S.string() })) }) }),
          two: S.object({ kind: S.literal('two'), y: S.object({ z: own }) }),
        }),
      }),
    }),
    looseRoot: S.object({ a: S.object({ b: S.object({ c: S.string() }) }) }, { strict: false }),
    // A validator met first as a variant, whose answer the discriminated union doesn't use, then where it counts
    variantThenField: S.union([
      S.object({ a: S.discriminatedUnion('kind', { p: own, q: S.object({}) }) }),
      S.object({ a: own }),
    ]),
    variantThenMember: S.object({ a: S.union([S.discriminatedUnion('kind', { p: list }), list]) }),
  };

  const cases: readonly (readonly [string, readonly string[], Known, readonly (ContainerKind | undefined)[]])[] = [
    // What a schema says of a path
    ['user', [], 'field', []],
    ['user', ['nmae'], 'none', []],
    ['user', ['username'], 'field', []],
    ['user', ['age'], 'field', []],
    ['user', ['role'], 'field', []],
    ['user', ['address'], 'field', []],
    ['user', ['address', 'street'], 'field', ['object']],
    ['user', ['address', 'city'], 'field', ['object']],
    ['user', ['contacts'], 'field', []],
    ['user', ['members'], 'field', []],
    ['user', ['addres', 'city'], 'none', [undefined]],
    ['user', ['address', 'cty'], 'none', ['object']],
    ['user', ['constructor'], 'none', []],
    ['user', ['__proto__'], 'none', []],
    ['user', ['username', 'first'], 'none', [undefined]],
    ['user', ['age', '0'], 'none', [undefined]],
    ['user', ['role', 'x'], 'none', [undefined]],
    ['user', ['contacts', '0'], 'field', ['list']],
    ['user', ['contacts', '12'], 'field', ['list']],
    ['user', ['contacts', 'length'], 'none', ['list']],
    ['user', ['contacts', '-1'], 'none', ['list']],
    ['user', ['contacts', '1', '5'], 'none', ['list', undefined]],
    ['user', ['contacts', '0', 'kind'], 'none', ['list', undefined]],
    ['user', ['members', '0', 'name'], 'field', ['list', 'object']],
    ['user', ['members', '3', 'email'], 'field', ['list', 'object']],
    ['user', ['members', '0', 'nope'], 'none', ['list', 'object']],
    ['user', ['members', 'first', 'name'], 'none', ['list', undefined]],
    ['route', ['point', '0'], 'field', ['list']],
    ['route', ['point', '1', 'label'], 'field', ['list', 'object']],
    ['route', ['point', '2'], 'none', ['list']],
    ['route', ['point', 'x'], 'none', ['list']],
    ['route', ['point', '1e0'], 'none', ['list']],
    ['route', ['point', '-0'], 'none', ['list']],
    ['route', ['trio', '2'], 'field', ['list']],
    ['route', ['trio', '3'], 'none', ['list']],
    ['odd', ['odd'], 'field', []],
    ['odd', ['odd', '0'], 'none', ['list']],
    ['tagged', ['shape', 'kind'], 'field', ['object']],
    ['tagged', ['shape', 'radius'], 'field', ['object']],
    ['tagged', ['shape', 'side'], 'field', ['object']],
    ['tagged', ['shape', 'depth'], 'none', ['object']],
    ['plain', ['shape', 'kind'], 'field', ['object']],
    ['plain', ['shape', 'radius'], 'field', ['object']],
    ['plain', ['shape', 'side'], 'field', ['object']],
    ['plain', ['shape', 'depth'], 'none', ['object']],
    ['never', ['never', 'x'], 'none', [undefined]],
    ['empty', ['none'], 'field', []],
    ['empty', ['none', '0'], 'none', ['list']],
    ['empty', ['steps'], 'field', []],
    ['empty', ['steps', 'x'], 'unknown', [undefined]],
    ['fieldThenOwn', ['a'], 'field', []],
    ['ownThenField', ['a'], 'field', []],
    ['taggedOwnWithA', ['a'], 'field', []],
    ['twoWithField', ['b'], 'none', []],
    ['ownThenField', ['b'], 'unknown', []],
    ['fieldThenOwn', ['b'], 'unknown', []],
    ['silentVariantFirst', ['b'], 'unknown', []],
    ['silentVariantLast', ['b'], 'unknown', []],
    ['nestedUnions', ['a'], 'field', []],
    ['nestedUnions', ['zz'], 'none', []],
    ['nestedTagged', ['a'], 'field', []],
    ['nestedTagged', ['zz'], 'none', []],
    ['revisit', ['p', 'q', 'a'], 'field', ['object', 'object']],
    ['revisit', ['p', 'q', 'q'], 'field', ['object', 'object']],
    ['revisit', ['p', 'q', 'z'], 'none', ['object', 'object']],
    ['nullableAddress', ['address'], 'field', []],
    ['nullableAddress', ['address', 'city'], 'field', ['object']],
    ['nullableAddress', ['address', 'cty'], 'none', ['object']],
    ['wrapped', ['a', 'city'], 'field', ['object']],
    ['wrapped', ['a', 'town'], 'none', ['object']],
    ['wrapped', ['b', 'city'], 'field', ['object']],
    ['wrapped', ['b', 'town'], 'none', ['object']],
    ['wrapped', ['c', 'city'], 'field', ['object']],
    ['wrapped', ['c', 'town'], 'none', ['object']],
    ['wrapped', ['d', 'city'], 'field', ['object']],
    ['wrapped', ['d', 'town'], 'none', ['object']],
    ['own', [], 'field', []],
    ['identity', [], 'field', []],
    // Where a schema doesn't say
    ['mixed', ['meta'], 'field', []],
    ['mixed', ['meta', 'anything'], 'unknown', [undefined]],
    ['mixed', ['payload', 'a', 'b'], 'unknown', [undefined, undefined]],
    ['mixed', ['either', 'x'], 'unknown', [undefined]],
    ['mixed', ['nmae'], 'none', []],
    ['loose', ['name'], 'field', []],
    ['loose', ['extra'], 'unknown', []],
    ['loose', ['extra', 'deep'], 'unknown', [undefined]],
    ['loose', ['name', 'first'], 'none', [undefined]],
    ['zod', [], 'field', []],
    ['zod', ['name'], 'unknown', []],
    ['valibot', [], 'field', []],
    ['valibot', ['name'], 'unknown', []],
    ['arktype', [], 'field', []],
    ['arktype', ['name'], 'unknown', []],
    ['own', ['name'], 'unknown', []],
    ['text', ['name'], 'none', []],
    ['around', [], 'field', []],
    ['around', ['nmae'], 'unknown', []],
    ['aroundSaid', [], 'field', []],
    ['aroundSaid', ['address', 'city'], 'field', ['object']],
    ['aroundSaid', ['nmae'], 'none', []],
    ['brokenObject', ['x'], 'unknown', []],
    ['brokenTuple', ['x'], 'unknown', []],
    ['brokenUnion', ['x'], 'unknown', []],
    ['brokenChain', ['x'], 'unknown', []],
    ['insideBrokenObject', ['inside'], 'field', []],
    ['insideBrokenObject', ['inside', 'x'], 'unknown', [undefined]],
    ['insideBrokenTuple', ['inside'], 'field', []],
    ['insideBrokenTuple', ['inside', 'x'], 'unknown', [undefined]],
    ['insideBrokenUnion', ['inside'], 'field', []],
    ['insideBrokenUnion', ['inside', 'x'], 'unknown', [undefined]],
    ['insideBrokenChain', ['inside'], 'field', []],
    ['insideBrokenChain', ['inside', 'x'], 'unknown', [undefined]],
    ['taggedSilent', ['radius'], 'field', []],
    ['taggedSilent', ['depth'], 'unknown', []],
    ['converted', [], 'field', []],
    ['converted', ['nmae'], 'unknown', []],
    // A list of keys
    ['dottedKeys', ['a.b'], 'field', []],
    ['dottedKeys', ['a', 'b'], 'none', [undefined]],
    ['dottedKeys', ['address.city'], 'none', []],
    ['dottedKeys', ['address', 'city'], 'field', ['object']],
    ['dottedKeys', ['address', ''], 'none', ['object']],
    ['dottedKeys', [], 'field', []],
    // What a schema says a value is: each value as a parent, one key above the end
    ['values', ['list', 'x'], 'none', ['list']],
    ['values', ['pair', 'x'], 'none', ['list']],
    ['values', ['trio', 'x'], 'none', ['list']],
    ['values', ['strict', 'x'], 'none', ['object']],
    ['values', ['loose', 'x'], 'unknown', ['object']],
    ['values', ['tagged', 'x'], 'none', ['object']],
    ['values', ['required', 'x'], 'none', ['object']],
    ['values', ['optional', 'x'], 'none', ['object']],
    ['values', ['emptyAsOptional', 'x'], 'none', ['object']],
    ['values', ['wrapper', 'x'], 'none', ['object']],
    ['values', ['chained', 'x'], 'none', ['object']],
    ['values', ['text', 'x'], 'none', [undefined]],
    ['values', ['name', 'x'], 'none', [undefined]],
    ['values', ['meta', 'x'], 'unknown', [undefined]],
    ['values', ['nope', 'x'], 'none', [undefined]],
    ['values', ['strict', 'town', 'x'], 'none', ['object', undefined]],
    ['values', ['loose', 'extra', 'x'], 'unknown', ['object', undefined]],
    ['values', ['list', 'first', 'x'], 'none', ['list', undefined]],
    ['values', ['pair', '2', 'x'], 'none', ['list', undefined]],
    ['values', ['trio', '3', 'x'], 'none', ['list', undefined]],
    ['values', ['name', 'first', 'x'], 'none', [undefined, undefined]],
    ['values', ['meta', 'x', 'x'], 'unknown', [undefined, undefined]],
    ['values', ['orders', '0', 'x'], 'none', ['list', 'object']],
    ['values', ['orders', '3', 'lines', 'x'], 'none', ['list', 'object', 'list']],
    ['values', ['orders', '3', 'lines', '12', 'x'], 'none', ['list', 'object', 'list', 'object']],
    ['values', ['orders', '3', 'lines', '12', 'city', 'x'], 'none', ['list', 'object', 'list', 'object', undefined]],
    ['list', ['x'], 'none', []],
    ['string', ['x'], 'none', []],
    ['aboveNested', ['a', 'x'], 'none', ['object']],
    ['aboveNestedTagged', ['a', 'x'], 'none', ['object']],
    ['atNested', ['f', 'x'], 'none', ['object']],
    ['atDiffering', ['f', 'x'], 'none', ['object']],
    ['dotted', ['a.b', 'x'], 'none', ['object']],
    ['dotted', ['a', 'b', 'x'], 'none', [undefined, undefined]],
    ['dotted', ['42', 'x'], 'none', ['list']],
    ['zodPrices', ['prices', 'x'], 'unknown', [undefined]],
    ['aroundCity', ['x'], 'unknown', []],
    ['unions', ['nullableObject', 'x'], 'none', ['object']],
    ['unions', ['nullableList', 'x'], 'none', ['list']],
    ['unions', ['nullFirst', 'x'], 'none', ['object']],
    ['unions', ['twoObjects', 'x'], 'none', ['object']],
    ['unions', ['objectOrList', 'x'], 'none', [undefined]],
    ['unions', ['withSilent', 'x'], 'unknown', [undefined]],
    ['unions', ['silentFirst', 'x'], 'unknown', [undefined]],
    ['unions', ['onlyValues', 'x'], 'none', [undefined]],
    ['unions', ['empty', 'x'], 'none', [undefined]],
    ['unions', ['nested', 'x'], 'none', ['object']],
    ['unions', ['nestedSilent', 'x'], 'unknown', [undefined]],
    ['shapesTagged', ['shape', 'center', 'x'], 'field', ['object', 'object']],
    ['shapesTagged', ['shape', 'corners', 'x'], 'none', ['object', 'list']],
    ['shapesTagged', ['shape', 'kind', 'x'], 'none', ['object', undefined]],
    ['shapesPlain', ['shape', 'center', 'x'], 'field', ['object', 'object']],
    ['shapesPlain', ['shape', 'corners', 'x'], 'none', ['object', 'list']],
    ['shapesPlain', ['shape', 'kind', 'x'], 'none', ['object', undefined]],
    ['centerDisagrees', ['center', 'x'], 'field', [undefined]],
    ['centerSilent', ['center', 'x'], 'field', [undefined]],
    ['centerLoose', ['center', 'x'], 'field', [undefined]],
    // Three keys and more: nested objects, lists, tuples, unions and a discriminated union
    ['deep', ['a', 'b', 'c', 'd'], 'field', ['object', 'object', 'object']],
    ['deep', ['a', 'b', 'c', 'e'], 'none', ['object', 'object', 'object']],
    ['deep', ['a', 'b', 'x', 'd'], 'none', ['object', 'object', undefined]],
    ['deep', ['grid', '0', '1', 'cell', '2'], 'field', ['list', 'list', 'object', 'list']],
    ['deep', ['grid', '0', 'x', 'cell'], 'none', ['list', 'list', undefined]],
    ['deep', ['grid', '0', '1', 'cell', '2', 'x'], 'none', ['list', 'list', 'object', 'list', undefined]],
    ['deep', ['pair', '1', '0', 'x'], 'field', ['list', 'list', 'object']],
    ['deep', ['pair', '1', '1', '4'], 'field', ['list', 'list', 'list']],
    ['deep', ['pair', '1', '2', 'x'], 'none', ['list', 'list', undefined]],
    ['deep', ['agree', 'x', 'y', '0'], 'field', ['object', 'object', 'list']],
    ['deep', ['agree', 'x', 'z'], 'field', ['object', 'object']],
    ['deep', ['disagree', 'x', 'y'], 'field', ['object', undefined]],
    ['deep', ['disagree', 'x', '0', 'y'], 'field', ['object', undefined, 'object']],
    ['deep', ['shape', 'prices', '101', '0', 'amount'], 'field', ['object', 'object', 'list', 'object']],
    ['deep', ['shape', 'prices', '102', '0'], 'none', ['object', 'object', undefined]],
    ['deep', ['shape', 'kind', 'x', 'y'], 'none', ['object', undefined, undefined]],
    // A part that doesn't say what is below it, at each depth
    ['own', ['a', 'b', 'c'], 'unknown', [undefined, undefined]],
    ['looseRoot', ['zz', 'b', 'c'], 'unknown', [undefined, undefined]],
    ['looseRoot', ['a', 'b', 'c'], 'field', ['object', 'object']],
    ['looseRoot', ['a', 'b', 'd', 'e'], 'none', ['object', 'object', undefined]],
    ['deep', ['s1', 'a', 'b', 'c'], 'unknown', [undefined, undefined, undefined]],
    ['deep', ['s2', 'own', 'b', 'c'], 'unknown', ['object', undefined, undefined]],
    ['deep', ['s3', '0', 'own', 'c', 'd'], 'unknown', ['list', 'object', undefined, undefined]],
    ['deep', ['s4', 't', '0', 'own', 'x', 'y'], 'unknown', ['object', 'list', 'object', undefined, undefined]],
    ['deep', ['l2', 'loose', 'extra', 'b', 'c'], 'unknown', ['object', 'object', undefined, undefined]],
    ['deep', ['l2', 'loose', 'a', 'b', 'c'], 'none', ['object', 'object', undefined, undefined]],
    ['deep', ['u2', '0', 'b', 'c', '0'], 'field', ['list', undefined, undefined, undefined]],
    ['deep', ['u2', '0', 'b', 'c', 'x'], 'unknown', ['list', undefined, undefined, undefined]],
    ['deep', ['u2', '0', 'z', 'c', 'd'], 'unknown', ['list', undefined, undefined, undefined]],
    ['deep', ['du3', 'x', 'y', 'z', '0', 'w'], 'field', ['object', 'object', 'object', undefined, undefined]],
    ['deep', ['du3', 'x', 'y', 'q', '0'], 'none', ['object', 'object', 'object', undefined]],
    // A validator met again with as many keys taken
    ['variantThenField', ['a', 'b'], 'unknown', [undefined]],
    ['variantThenField', ['a', 'b', 'c'], 'unknown', [undefined, undefined]],
    ['variantThenMember', ['a', 'x'], 'none', [undefined]],
    ['variantThenMember', ['a', '0', 'x'], 'none', [undefined, undefined]],
  ];

  test('one walk says what the schema says of the field and of each parent, and knowsKeys says the same of the field', () => {
    for (const [name, keys, known, parents] of cases) {
      const fields = schemaFieldsOf(schemas[name]);

      expect([name, keys, fields.forWrite(keys)]).toEqual([name, keys, { known, parents }]);
      expect([name, keys, fields.knowsKeys(keys)]).toEqual([name, keys, known]);
    }
  });
});

describe('a field or a variant that is a getter is read each time the form asks of its object, as it is when the schema runs', () => {
  type Node = { value: string; children: Node[] };
  type Tree = { kind: 'leaf'; value: string } | { kind: 'branch'; children: Tree[] };
  type Comment = { body: string; replies?: Comment[] | undefined };
  const city = S.object({ city: S.required(S.string()) });

  test('a schema that names itself through a getter is known at every depth', () => {
    const node: S.Validator<unknown, Node> = S.object({
      value: S.required(S.string()),
      get children(): S.Validator<unknown, Node[]> {
        return S.required(S.array(node));
      },
    });
    const fields = schemaFieldsOf(node);

    expect(knows(fields, 'value')).toBe('field');
    expect(knows(fields, 'children')).toBe('field');
    expect(knows(fields, 'children.0.value')).toBe('field');
    expect(knows(fields, 'children.0.children.3.value')).toBe('field');
    expect(knows(fields, 'children.0.nmae')).toBe('none');
    expect(knows(fields, 'children.x')).toBe('none');
    expect(knows(fields, 'nmae')).toBe('none');
    // Each parent on the way is what the schema says it is
    expect(fields.forWrite(pathSegments('children.0.children.1.value')).parents).toEqual([
      'list',
      'object',
      'list',
      'object',
    ]);
  });

  test('a getter that gives a schema assigned later: no field until then, as the schema runs without it, and that schema after', () => {
    const later: { address?: typeof city } = {};
    const user = S.object({
      name: S.required(S.string()),
      get address(): typeof city {
        // Typed as the validator it will be: until it is assigned, it is undefined
        return later.address as never;
      },
    });
    const fields = schemaFieldsOf(user);

    expect(knows(fields, 'address')).toBe('none');
    expect(knows(fields, 'address.city')).toBe('none');
    expect(knows(fields, 'nmae')).toBe('none');

    later.address = city;

    expect(knows(fields, 'address')).toBe('field');
    expect(knows(fields, 'address.city')).toBe('field');
    expect(knows(fields, 'address.cty')).toBe('none');
    expect(holds(fields, ['address'])).toBe('object');
  });

  test('a getter that throws when the form asks: nothing is said of its object, which can’t run either, and nothing is thrown', () => {
    const user = S.object({
      name: S.required(S.string()),
      get address(): typeof city {
        throw new Error('boom');
      },
    });
    const fields = schemaFieldsOf(user);

    expect(() => user({ name: 'Ada' })).toThrow('boom');
    expect(knows(fields, 'name')).toBe('unknown');
    expect(knows(fields, 'address.city')).toBe('unknown');
    expect(knows(fields, 'nmae')).toBe('unknown');
  });

  test('a variant getter that throws when the form asks: nothing is said of its discriminated union, though it runs a variant it can read, and nothing is thrown', () => {
    const circle = S.object({ kind: S.literal('circle'), radius: S.number() });
    const shape = S.discriminatedUnion('kind', {
      circle,
      get square(): typeof circle {
        throw new Error('boom');
      },
    });
    const fields = schemaFieldsOf(S.object({ shape }));

    expect(shape({ kind: 'circle', radius: 1 }).ok).toBe(true);
    expect(knows(fields, 'shape.radius')).toBe('unknown');
    expect(knows(fields, 'shape.radiuss')).toBe('unknown');
    // Nothing is said of what it holds, so a parent a write needs below it is made from the next key
    expect(holds(fields, ['shape'])).toBeUndefined();
  });

  test('a getter is read once each time the form asks of its object, whichever key the write goes through', () => {
    let reads = 0;
    const user = S.object({
      name: S.required(S.string()),
      get address() {
        reads += 1;
        return city;
      },
    });
    const fields = schemaFieldsOf(user);
    expect(reads).toBe(0);

    // Once by each question
    expect(knows(fields, 'name')).toBe('field');
    expect(reads).toBe(2);
    expect(knows(fields, 'address.city')).toBe('field');
    expect(reads).toBe(4);
    expect(knows(fields, 'address.cty')).toBe('none');
    expect(reads).toBe(6);
  });

  test('a record whose keys are all getters, as a bundler makes of a namespace import, is asked as the plain record is', () => {
    const plain = {
      name: S.required(S.string()),
      address: city,
      prices: S.optional(S.object({ '101': S.optional(S.number()) })),
    };
    const bundled = {
      get name() {
        return plain.name;
      },
      get address() {
        return plain.address;
      },
      get prices() {
        return plain.prices;
      },
    };
    const fromPlain = schemaFieldsOf(S.object(plain));
    const fromBundled = schemaFieldsOf(S.object(bundled));

    for (const path of ['name', 'address.city', 'address.nmae', 'prices.101', 'prices.x', 'nmae']) {
      expect([path, fromBundled.forWrite(pathSegments(path))]).toEqual([path, fromPlain.forWrite(pathSegments(path))]);
    }
    expect(knows(fromBundled, 'address.city')).toBe('field');
    expect(knows(fromBundled, 'address.nmae')).toBe('none');
    // A missing parent is made what the schema says it is: an object, though the next key is all digits
    expect(holds(fromBundled, ['prices'])).toBe('object');
  });

  test('a discriminated union that names itself through a variant that is a getter is known at every depth', () => {
    const leaf = S.object({ kind: S.required(S.literal('leaf' as const)), value: S.required(S.string()) });
    const tree: S.Validator<unknown, Tree> = S.discriminatedUnion('kind', {
      leaf,
      get branch(): S.Validator<unknown, { kind: 'branch'; children: Tree[] }> {
        return S.object({ kind: S.required(S.literal('branch' as const)), children: S.required(S.array(tree)) });
      },
    });
    const fields = schemaFieldsOf(S.object({ tree }));

    expect(knows(fields, 'tree')).toBe('field');
    expect(knows(fields, 'tree.value')).toBe('field');
    expect(knows(fields, 'tree.children')).toBe('field');
    expect(knows(fields, 'tree.children.0.value')).toBe('field');
    expect(knows(fields, 'tree.children.0.children.2.kind')).toBe('field');
    expect(knows(fields, 'tree.nmae')).toBe('none');
    expect(knows(fields, 'tree.children.0.nmae')).toBe('none');
    expect(knows(fields, 'nmae')).toBe('none');
  });

  test('a discriminated union whose variant getter gives the union itself is walked once, and the walk ends', () => {
    type Same = { kind: 'leaf'; value: string } | { kind: 'same' };
    const leaf = S.object({ kind: S.required(S.literal('leaf' as const)), value: S.required(S.string()) });
    const same: S.Validator<unknown, Same> = S.discriminatedUnion('kind', {
      leaf,
      get same(): S.Validator<unknown, Same> {
        return same;
      },
    });
    const fields = schemaFieldsOf(same);

    expect(knows(fields, 'value')).toBe('field');
    expect(knows(fields, 'nmae')).toBe('none');
    expect(holds(fields, ['value'])).toBeUndefined();
  });

  test('a schema built anew each time its getter is read is known too, at one build each time the form asks of an object with the getter', () => {
    let built = 0;
    const comment = (): S.Validator<unknown, Comment> => {
      built += 1;
      return S.object({
        body: S.required(S.string()),
        get replies(): S.Validator<unknown, Comment[] | undefined> {
          return S.optional(S.array(comment()));
        },
      });
    };
    const fields = schemaFieldsOf(comment());
    expect(built).toBe(1);

    // Three objects on the way, each asked once by each question
    expect(knows(fields, 'replies.0.replies.0.body')).toBe('field');
    expect(built).toBe(1 + 2 * 3);
    expect(knows(fields, 'replies.0.nmae')).toBe('none');
    expect(built).toBe(7 + 2 * 2);
    expect(knows(fields, 'body')).toBe('field');
    expect(built).toBe(11 + 2 * 1);
  });
});

describe('a schema named through lazy() is read through it, as what its get gives when the form asks', () => {
  type Category = { name: string; children: Category[] };

  test('a field through lazy() is known, and so are the fields of what it gives', () => {
    const fields = schemaFieldsOf(S.object({ a: S.lazy(() => S.object({ b: S.string() })) }));

    expect(knows(fields, 'a')).toBe('field');
    expect(knows(fields, 'a.b')).toBe('field');
    expect(knows(fields, 'a.c')).toBe('none');
    expect(holds(fields, ['a'])).toBe('object');
  });

  test('a schema that names itself through lazy() is known at every depth', () => {
    const category: S.Validator<unknown, Category> = S.object({
      name: S.required(S.string()),
      children: S.required(S.array(S.lazy(() => category))),
    });
    const fields = schemaFieldsOf(category);

    expect(knows(fields, 'children.0.children.3.name')).toBe('field');
    expect(knows(fields, 'children.0.nmae')).toBe('none');
    expect(fields.forWrite(pathSegments('children.0.children.1.name')).parents).toEqual([
      'list',
      'object',
      'list',
      'object',
    ]);
  });

  test('get is called each time the form asks through it', () => {
    let calls = 0;
    const inner = S.object({ b: S.string() });
    const fields = schemaFieldsOf(
      S.object({
        a: S.lazy(() => {
          calls += 1;
          return inner;
        }),
      }),
    );
    expect(calls).toBe(0);

    // Once by each question
    expect(knows(fields, 'a.b')).toBe('field');
    expect(calls).toBe(2);
  });
});

describe('a schema that comes to name itself after it is built: the walk ends', () => {
  const text = S.string();

  test('through an object: each step takes a key', () => {
    const record: Record<string, S.Validator<unknown, unknown>> = { name: text };
    const self = S.object(record);
    record['self'] = S.optional(self);
    const fields = schemaFieldsOf(self);

    expect(knows(fields, 'self.self.name')).toBe('field');
    expect(knows(fields, 'self.self.nmae')).toBe('none');
  });

  test('through a union: a member met again at the same depth is walked once', () => {
    const members: S.Validator<unknown, unknown>[] = [S.object({ name: text })];
    const either = S.union(members);
    members.push(either);
    const fields = schemaFieldsOf(either);

    expect(knows(fields, 'name')).toBe('field');
    expect(knows(fields, 'nmae')).toBe('none');
  });

  test('through a wrapper whose parts name it: it is met again at the same depth, so the walk ends at once and it holds nothing, as a union that holds itself does, and a member after it is read', () => {
    const parts: { kind: 'wrapper'; inner: S.Validator<unknown, unknown> } = { kind: 'wrapper', inner: text };
    const wrapped = S.withParts(text, parts);
    parts.inner = wrapped;

    expect(knows(schemaFieldsOf(wrapped), 'name')).toBe('none');
    expect(knows(schemaFieldsOf(S.union([wrapped, S.object({ name: text })])), 'name')).toBe('field');
  });

  test('through a chain whose first step is the chain: it is met again at the same depth, so the walk ends at once and it holds nothing, and a member after it is read', () => {
    const steps: S.Validator<unknown, unknown>[] = [text];
    const chained = S.withParts(text, { kind: 'chain', steps });
    steps[0] = chained;

    expect(knows(schemaFieldsOf(chained), 'name')).toBe('none');
    expect(knows(schemaFieldsOf(S.union([chained, S.object({ name: text })])), 'name')).toBe('field');
  });

  test.each<[string, (fields: SchemaFields, keys: readonly string[]) => Known]>([
    ['a write', (fields, keys) => fields.forWrite(keys).known],
    ['the check of a key setValues is given', (fields, keys) => fields.knowsKeys(keys)],
  ])(
    'a validator reached through several wrappers at one key is asked once there, by %s, as one reached through several unions is',
    (_, ask) => {
      const shared = counted({ kind: 'object', fields: { name: text }, strict: true });
      const ways = [
        S.optional(shared.validator),
        S.required(shared.validator),
        S.emptyAsOptional(shared.validator),
        S.withParts(text, { kind: 'wrapper', inner: shared.validator }),
        S.chain(
          shared.validator,
          S.refine(() => true),
        ),
        shared.validator,
      ];

      // A key the strict object doesn't have, so neither question stops at a field before every way is taken
      expect(ask(schemaFieldsOf(S.object({ x: S.union(ways) })), ['x', 'nmae'])).toBe('none');
      expect(shared.count.reads).toBe(1);
    },
  );

  test('through a wrapper whose getter builds a new wrapper each time it is read: nothing is said', () => {
    const parts = {
      kind: 'wrapper' as const,
      get inner(): S.Validator<unknown, unknown> {
        return S.withParts(text, parts);
      },
    };

    expect(knows(schemaFieldsOf(S.withParts(text, parts)), 'name')).toBe('unknown');
  });

  /**
   * The most the walk reads for a path, as the form documents it: one for each validator it asks, one for each index of
   * a list an ask reads, and one for each key of a record an ask reads.
   */
  const MOST = 100_000;

  /** `count` validators that each check one value, none of them the same. */
  const values = (count: number): Check[] => Array.from({ length: count }, () => S.string());

  /** `count` validators that say nothing, none of them the same. */
  const silent = (count: number): Check[] => Array.from({ length: count }, () => S.refine(() => true));

  test.each<[string, (count: number) => Check[]]>([
    ['validators that check one value', values],
    ['validators that say nothing', silent],
  ])(
    'the walk reads at most 100,000, one for each validator and one for each entry, and past them what is left says nothing: %s cost one each, here all at one key',
    (_, make) => {
      const named = S.object({ name: text });
      // The union and its list, 1 + (before + 1); each member before the object, 1; the object and its field, 2: the
      // walk reads 2 * before + 4
      const wide = (before: number) => S.union([...make(before), named]);

      expect(knows(schemaFieldsOf(wide(49_998)), 'name')).toBe('field');
      expect(knows(schemaFieldsOf(wide(49_999)), 'name')).toBe('unknown');
    },
  );

  test.each<[string, (count: number) => Check]>([
    ['the fields of an object()', (count) => S.object(Object.fromEntries(values(count).map((v, i) => [`f${i}`, v])))],
    ['the items of a tuple()', (count) => S.tuple(values(count) as never)],
    [
      'the falsy entries of an object() record, which it leaves out',
      (count) => S.object(Object.fromEntries(Array.from({ length: count }, (_, i) => [`f${i}`, undefined])) as never),
    ],
    [
      'the entries of a list read up to one that is no validator',
      (count) => S.union([...values(count - 1), 5 as never]),
    ],
  ])('%s are read where it is asked, and count', (_, make) => {
    const named = S.object({ name: text });
    // The union and its list, 3; the container and what it reads, 1 + count; the object and its field, 2: 6 + count
    expect(knows(schemaFieldsOf(S.union([make(99_994), named])), 'name')).toBe('field');
    expect(knows(schemaFieldsOf(S.union([make(99_995), named])), 'name')).toBe('unknown');
  });

  test('each walk reads at most 100,000 of its own: a route walked again says the same', () => {
    // The union and its list, 1 + 49,999; each member before the object, 1; the object and its field, 2: 100,000
    const route = schemaFieldsOf(S.union([...values(49_998), S.object({ name: text })]));

    expect(knows(route, 'name')).toBe('field');
    expect(knows(route, 'name')).toBe('field');
    expect(route.knowsKeys(['name'])).toBe('field');
  });

  test('a union of 900 objects of 99 fields at one key is read whole, and one of 1,000 is not', () => {
    /** `count` objects of 99 fields, the last of them with a field named `last`. */
    const union = (count: number) =>
      S.union(
        Array.from({ length: count }, (_, at) =>
          S.object(
            Object.fromEntries(
              Array.from({ length: 99 }, (_, i) => [at === count - 1 && i === 0 ? 'last' : `f${i}`, text]),
            ),
          ),
        ),
      );

    // The union and its list, 1 + count; each object and its fields, 100
    expect(knows(schemaFieldsOf(union(900)), 'last')).toBe('field');
    expect(knows(schemaFieldsOf(union(1_000)), 'last')).toBe('unknown');
  });

  test.each<[string, number, (inner: Check) => Check]>([
    ['optional()', 1, (inner) => S.optional(inner)],
    [
      'a chain() of two steps',
      3,
      (inner) =>
        S.chain(
          inner,
          S.refine(() => true),
        ),
    ],
    ['union()', 2, (inner) => S.union([inner])],
    ['discriminatedUnion()', 2, (inner) => S.discriminatedUnion('kind', { a: inner as never })],
  ])(
    '%s nested in a row reads %i at each level: as many levels as fit in 100,000 say the field, and one more says nothing',
    (_, cost, make) => {
      const named = S.object({ kind: S.literal('a'), name: text });
      // The object below the levels and its two fields read 3, after the levels
      const fit = Math.floor((MOST - 3) / cost);
      const inner = nest(named, fit, make);

      expect(knows(schemaFieldsOf(inner), 'name')).toBe('field');
      expect(knows(schemaFieldsOf(make(inner)), 'name')).toBe('unknown');
    },
  );

  /** Each question by itself: the two walk the schema each its own way, so each is measured alone. */
  const questions: [string, (fields: SchemaFields, keys: readonly string[]) => Known][] = [
    ['a write', (fields, keys) => fields.forWrite(keys).known],
    ['the check of a key setValues is given', (fields, keys) => fields.knowsKeys(keys)],
  ];

  test.each(questions)(
    'the walk for %s takes steps that take no key without the call stack: it is as deep at the 1,000th nested union as at the first',
    (_, ask) => {
      /** How many frames the stack holds as the innermost union of `nesting` is asked. */
      const framesAt = (nesting: number): number => {
        let frames = 0;
        const members: Check[] = [];
        Object.defineProperty(members, 0, {
          enumerable: true,
          get: () => {
            frames = new Error('where').stack?.split('\n').length ?? 0;
            return S.object({ name: text });
          },
        });
        expect(ask(schemaFieldsOf(nest(S.union(members), nesting, (inner) => S.union([inner]))), ['name'])).toBe(
          'field',
        );
        return frames;
      };
      const limit = Error.stackTraceLimit;
      Error.stackTraceLimit = Infinity;
      try {
        expect(framesAt(1)).toBeGreaterThan(5);
        expect(framesAt(1_000)).toBe(framesAt(1));
      } finally {
        Error.stackTraceLimit = limit;
      }
    },
  );

  test('the 100,000 are shared by everything the walk reaches at one key, whichever member leads there', () => {
    // Below `a`: 60,001 in one member, and 40,000 in the other, whose object with the field is read last
    const filler = S.object({ a: S.union(values(30_000)) });
    const holder = S.object({ a: S.union([...values(19_998), S.object({ name: text })]) });

    expect(knows(schemaFieldsOf(holder), 'a.name')).toBe('field');
    expect(knows(schemaFieldsOf(S.union([filler, holder])), 'a.name')).toBe('unknown');
  });

  test('the 100,000 are for the whole path: what the walk reads at one key is not there for the next', () => {
    // At each key, 2 * before + 4, as in the first test: 50,000 at the first, and 50,000 or 50,002 at the second
    const outer = (before: number) =>
      S.union([...values(24_998), S.object({ inner: S.union([...values(before), S.object({ name: text })]) })]);

    expect(knows(schemaFieldsOf(outer(24_998)), 'inner.name')).toBe('field');
    expect(knows(schemaFieldsOf(outer(24_999)), 'inner.name')).toBe('unknown');
  });

  test.each(questions)(
    'the walk for %s takes each key without the call stack: it is as deep at the 1,000th key as at the first',
    (_, ask) => {
      /** How many frames the stack holds as the getter `levels` objects down is read. */
      const framesAt = (levels: number): number => {
        let frames = 0;
        const leaf = Object.defineProperty({}, 'name', {
          enumerable: true,
          get: () => {
            frames = new Error('where').stack?.split('\n').length ?? 0;
            return text;
          },
        });
        const keys = [...Array.from({ length: levels }, () => 'a'), 'name'];
        expect(ask(schemaFieldsOf(nest(S.object(leaf), levels, (inner) => S.object({ a: inner }))), keys)).toBe(
          'field',
        );
        return frames;
      };
      const limit = Error.stackTraceLimit;
      Error.stackTraceLimit = Infinity;
      try {
        expect(framesAt(1)).toBeGreaterThan(5);
        expect(framesAt(1_000)).toBe(framesAt(1));
      } finally {
        Error.stackTraceLimit = limit;
      }
    },
  );

  test('a path of 10,001 keys through a schema that names itself says the field, as one of 11 does', () => {
    const node: Check = S.object({
      value: S.string(),
      get children() {
        return S.required(S.array(node));
      },
    });
    /** `levels` times `children.0`, then `value`. */
    const path = (levels: number) => [...Array.from({ length: levels }, () => ['children', '0']).flat(), 'value'];

    expect(knows(schemaFieldsOf(node), path(5).join('.'))).toBe('field');
    expect(knows(schemaFieldsOf(node), path(5_000).join('.'))).toBe('field');
  });

  test("the check of a key setValues is given goes depth first, so it can find a field below an early member where the write's walk, which reads every member at a key first, runs out of its 100,000", () => {
    // The union and its list, 1 + (before + 1); the object with `a`, 2; the object below it, 2. The write's walk then
    // reads each member after the first, 1 each, before the key below: 2 * before + 6 in all, and the check before + 6
    const early = (before: number) =>
      schemaFieldsOf(S.union([S.object({ a: S.object({ name: text }) }), ...values(before)]));

    expect(knows(early(49_997), 'a.name')).toBe('field');
    expect(early(49_998).forWrite(['a', 'name']).known).toBe('unknown');
    expect(early(49_998).knowsKeys(['a', 'name'])).toBe('field');
    expect(early(99_994).knowsKeys(['a', 'name'])).toBe('field');
    expect(early(99_995).knowsKeys(['a', 'name'])).toBe('unknown');
  });

  test('a recursive schema written as a function, whose getters build a new one each time they are read: the walk reads 100,000 for the whole path, and every key before the one it runs out at says its parent', () => {
    const reads = { count: 0 };
    /** Two of its variants name `left`, so the validators the path leads to double at each key. */
    const expr = (): Check =>
      S.discriminatedUnion('op', {
        lit: S.object({ op: S.literal('lit'), value: S.number() }),
        add: S.object({
          op: S.literal('add'),
          get left() {
            reads.count += 1;
            return expr();
          },
        }),
        mul: S.object({
          op: S.literal('mul'),
          get left() {
            reads.count += 1;
            return expr();
          },
        }),
      });

    const said = schemaFieldsOf(expr()).forWrite(Array.from({ length: 30 }, () => 'left'));
    // Each discriminated union and its variants read 1 + 3, 1 + 2, 1 + 2 and 1 + 2: 13. The 2 ** d at key d read
    // 13 * (2 ** (d + 1) - 1) up to it: 106,483 by key 12, so it is the first key the walk can't read whole
    expect(said).toEqual({
      known: 'unknown',
      parents: [
        ...Array.from({ length: 11 }, (): ContainerKind => 'object'),
        ...Array.from({ length: 18 }, () => undefined),
      ],
    });
    expect(reads.count).toBeLessThan(MOST);
  });

  /**
   * A list of `first`, then `width` entries that are each a getter that counts its reads and builds a new union of the
   * list.
   */
  const selfBuilding = (width: number, first: readonly Check[] = []) => {
    const count = { reads: 0 };
    const members: Check[] = [...first];
    for (let index = first.length; index < first.length + width; index += 1) {
      Object.defineProperty(members, index, {
        enumerable: true,
        get: () => {
          count.reads += 1;
          return S.union(members);
        },
      });
    }
    return { members, count };
  };

  test('a union whose list builds a new union of itself each time it is read: the walk ends, and says nothing past 100,000', () => {
    const { members, count } = selfBuilding(1, [S.object({ a: text })]);

    expect(knows(schemaFieldsOf(S.union(members)), 'zz')).toBe('unknown');
    // The first union reads 3 and the object 2, then each union 3, one of them its getter: the 33,331st union after the
    // first ends at 99,998, and the next reads its object and stops before its getter. So each question reads its getter
    // 33,332 times
    expect(count.reads).toBe(2 * 33_332);
  });

  test.each([2, 100, 1_000])(
    'a union whose list builds %i new unions of itself each time it is read: the walk reads 100,000 at most',
    (width) => {
      const { members, count } = selfBuilding(width);

      expect(knows(schemaFieldsOf(S.union(members)), 'zz')).toBe('unknown');
      // Each union read whole costs 1 + width; with what is left, the next reads 1, then as many getters as it can pay.
      // Each question reads so
      const asks = Math.floor(MOST / (1 + width));
      const rest = MOST - asks * (1 + width);
      expect(count.reads).toBe(2 * (asks * width + Math.max(0, rest - 1)));
    },
  );

  test('a record of falsy getters and one that builds a new discriminatedUnion of it each time it is read: the walk reads 100,000 at most', () => {
    const count = { reads: 0 };
    const variants: Record<string, Check> = {};
    for (let index = 0; index < 1_000; index += 1) {
      Object.defineProperty(variants, `k${index}`, {
        enumerable: true,
        get: () => {
          count.reads += 1;
          return undefined;
        },
      });
    }
    Object.defineProperty(variants, 'next', {
      enumerable: true,
      get: () => {
        count.reads += 1;
        return S.discriminatedUnion('type', variants as never);
      },
    });

    expect(knows(schemaFieldsOf(S.discriminatedUnion('type', variants as never)), 'zz')).toBe('unknown');
    // Each discriminated union read whole costs 1 + 1,001: 99 of them, and the next, with 802 left, reads none of its
    // 1,001 keys. Each question reads so
    expect(count.reads).toBe(2 * 99 * 1_001);
  });

  test('what a union says does not depend on the order of its members, however deep one is below another', () => {
    const named = S.optional(S.object({ name: text }));
    const deep = nest(S.union([named]), 98, (inner) => S.optional(inner));

    for (const schema of [S.union([deep, named]), S.union([named, deep])]) {
      expect(schemaFieldsOf(schema).knowsKeys(['name'])).toBe('field');
      expect(knows(schemaFieldsOf(schema), 'name')).toBe('field');
      expect(knows(schemaFieldsOf(schema), 'nmae')).toBe('none');
    }
  });
});

describe('a walk lists a record many members share once (#102)', () => {
  test('a union of 500 objects sharing one record, with 1,000 keys Object.keys steps over, lists it once a walk', () => {
    const lists = { count: 0 };
    const own: Record<string, Check> = { name: S.string() };
    for (let i = 0; i < 1_000; i += 1) Object.defineProperty(own, `hidden${i}`, { value: S.string() });
    const record = new Proxy(own, {
      ownKeys(target) {
        lists.count += 1;
        return Reflect.ownKeys(target);
      },
    });
    const schema = S.union([S.refine(() => true), ...Array.from({ length: 500 }, () => S.object(record))]);

    const fields = schemaFieldsOf(schema);
    // The check of setValues' keys walks once, and reads the record once for all 500 members
    expect(fields.knowsKeys(pathSegments('name'))).toBe('field');
    expect(lists.count).toBe(1);
    // A write's walk takes a budget of its own, and lists the record again, once
    expect(fields.forWrite(pathSegments('zz')).known).toBe('unknown');
    expect(lists.count).toBe(2);
  });
});

describe('objectsAt: the object() validators a field resolves to', () => {
  test('through a wrapper a getter builds each time it is read, the object() it names, the same at each turn', () => {
    const link: Check = S.object({
      name: S.optional(S.string()),
      get next(): Check {
        return S.optional(link);
      },
    });
    const fields = schemaFieldsOf(link);
    expect([...fields.objectsAt([])]).toEqual([link]);
    expect([...fields.objectsAt(['next'])]).toEqual([link]);
    expect([...fields.objectsAt(['next', 'next'])]).toEqual([link]);
  });

  test('a schema that ends resolves to another object() at each depth, and to none past it or at a field of one value', () => {
    const inner = S.object({ x: S.string() });
    const outer = S.object({ a: S.required(inner) });
    const fields = schemaFieldsOf(outer);
    expect([...fields.objectsAt([])]).toEqual([outer]);
    expect([...fields.objectsAt(['a'])]).toEqual([inner]);
    expect(fields.objectsAt(['a', 'x']).size).toBe(0);
    expect(fields.objectsAt(['b']).size).toBe(0);
  });

  test("through a union's members, a discriminated union's variants and a chain's first step, each object() once", () => {
    const one = S.object({ kind: S.literal('one') });
    const two = S.object({ kind: S.literal('two') });
    const schema = S.object({
      either: S.union([one, two, one]),
      tagged: S.discriminatedUnion('kind', { one, two }),
      chained: S.chain(
        one,
        S.refine(() => true),
      ),
    });
    const fields = schemaFieldsOf(schema);
    expect([...fields.objectsAt(['either'])]).toEqual([one, two]);
    expect(new Set(fields.objectsAt(['tagged']))).toEqual(new Set([one, two]));
    expect([...fields.objectsAt(['chained'])]).toEqual([one]);
  });
});
