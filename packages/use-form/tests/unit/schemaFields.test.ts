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

describe('what a schema says of a path', () => {
  const fields = schemaFieldsOf(userSchema);

  test('a railway schema can be asked', () => {
    expect(fields.canAsk).toBe(true);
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

  test('the schema as a whole isn’t a field', () => {
    expect(fields.knows('')).toBe('none');
    expect(fields.knows('.')).toBe('none');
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
    // no member has it: one that doesn't say wins over those that say none
    expect(schemaFieldsOf(S.union([withField, own])).knows('b')).toBe('unknown');
    expect(schemaFieldsOf(S.union([withField, withField])).knows('b')).toBe('none');
  });

  test('a member that doesn’t say makes the answer unknown wherever it sits among members with no such field', () => {
    const own = (value: unknown) => S.string()(value);
    const withField = S.object({ a: S.required(S.string()) });
    // The variants are asked in the order Object.values gives them: the key order written here
    const silentFirst = { own, withField };
    expect(Object.keys(silentFirst)[0]).toBe('own');

    expect(schemaFieldsOf(S.union([own, withField])).knows('b')).toBe('unknown');
    expect(schemaFieldsOf(S.union([withField, own])).knows('b')).toBe('unknown');
  });

  test('a variant that doesn’t say makes the answer unknown wherever it sits among variants with no such field', () => {
    const own = (value: unknown) => S.string()(value);
    const withField = S.object({ a: S.required(S.string()) });
    // The variants are asked in the order Object.values gives them: the key order written here
    const silentFirst = { own, withField };
    expect(Object.keys(silentFirst)[0]).toBe('own');

    expect(schemaFieldsOf(S.discriminatedUnion('kind', silentFirst)).knows('b')).toBe('unknown');
    expect(schemaFieldsOf(S.discriminatedUnion('kind', { withField, own })).knows('b')).toBe('unknown');
  });

  test('nested unions stop at the first member that has the field', () => {
    const depth = 12;
    const key = Symbol.for('@railway-ts/pipelines/parts');
    // A leaf that counts how often its parts are read: each read is one visit by the walk
    let reads = 0;
    const leaf = Object.defineProperty((value: unknown) => S.string()(value), key, {
      get: () => {
        reads += 1;
        return { kind: 'object', fields: { a: S.string() }, strict: true };
      },
    });

    type Check = S.Validator<unknown, unknown>;
    const nest = (make: (member: Check) => Check) => {
      let nested: Check = leaf;
      for (let level = 0; level < depth; level += 1) nested = make(nested);
      return nested;
    };

    for (const nested of [
      nest((member) => S.union([member, member])),
      nest((member) => S.discriminatedUnion('kind', { first: member, second: member })),
    ]) {
      reads = 0;
      expect(schemaFieldsOf(nested).knows('a')).toBe('field');
      // Each union asks its first member, which has the field, and no other: one visit to the leaf. Without the stop
      // every member is asked, and the leaf is visited 2 ** depth times.
      expect(reads).toBeLessThanOrEqual(1);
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
      expect(said.canAsk).toBe(false);
      expect(said.knows('name')).toBe('unknown');
      expect(said.knows('')).toBe('unknown');
    }
  });

  test('a schema that holds one value can be asked, and has no field', () => {
    const text = schemaFieldsOf(S.chain(S.string(), S.minLength(1)));

    expect(text.canAsk).toBe(true);
    expect(text.knows('name')).toBe('none');
  });

  test('a function around a schema says nothing, and withParts builds one that says it wraps the schema', () => {
    // As a debounce helper returns: a new function that calls the schema
    const around = (value: unknown, path?: string[]) => userSchema(value, path);
    expect(schemaFieldsOf(around).canAsk).toBe(false);
    expect(schemaFieldsOf(around).knows('nmae')).toBe('unknown');

    const said = schemaFieldsOf(S.withParts(around, { kind: 'wrapper', inner: userSchema }));
    expect(said.canAsk).toBe(true);
    expect(said.knows('address.city')).toBe('field');
    expect(said.knows('nmae')).toBe('none');
    // the function itself is as it was
    expect(schemaFieldsOf(around).canAsk).toBe(false);
  });

  test('parts set by hand with no body can’t be asked, and asking never throws', () => {
    const key = Symbol.for('@railway-ts/pipelines/parts');
    const bodiless = [{ kind: 'object' }, { kind: 'tuple' }, { kind: 'union' }, { kind: 'chain' }];

    for (const parts of bodiless) {
      const broken = Object.assign((value: unknown) => S.string()(value), { [key]: parts });

      const alone = schemaFieldsOf(broken);
      expect(alone.canAsk).toBe(false);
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

    expect(converted.canAsk).toBe(false);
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

  test('no keys name no field, as the empty path does', () => {
    expect(fields.knowsKeys([])).toBe('none');
    expect(schemaFieldsOf((value: unknown) => value).knowsKeys([])).toBe('unknown');
  });
});
