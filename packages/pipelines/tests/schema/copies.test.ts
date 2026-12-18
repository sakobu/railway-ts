import { describe, expect, test } from 'bun:test';

import * as Old from 'pipelines-0.8.1/schema';

import * as S from '@/schema';

/** The keys of the record a schema says, or undefined when it says no record. */
const fieldsOf = (said: S.SchemaParts | Old.SchemaParts | undefined) => {
  if (said?.kind === 'object') return Object.keys(said.fields);
  if (said?.kind === 'discriminatedUnion') return Object.keys(said.variants);
  return undefined;
};

/** The length of the list a schema says, or undefined when it says no list. */
const lengthOf = (said: S.SchemaParts | Old.SchemaParts | undefined) => {
  if (said?.kind === 'union') return said.members.length;
  if (said?.kind === 'tuple') return said.items.length;
  return undefined;
};

/** What one copy says, read as a value: the two copies' types differ, since each brands its results with its own symbol. */
const seen = (value: unknown): unknown => value;

test('the two are separate copies of the package', () => {
  expect(seen(Old.partsOf)).not.toBe(seen(S.partsOf));
  expect(seen(Old.object)).not.toBe(seen(S.object));
});

describe('the published 0.8.1 reads what this copy says, as it is when asked', () => {
  test('object() and discriminatedUnion(): a key added to the record after the schema was built is said', () => {
    const fields: Record<string, S.Validator<unknown, unknown>> = { name: S.string() };
    const variants: Record<string, S.Validator<unknown, unknown>> = { a: S.object({ type: S.literal('a') }) };
    const object = S.object(fields);
    const union = S.discriminatedUnion('type', variants);
    fields['age'] = S.number();
    variants['b'] = S.object({ type: S.literal('b') });

    expect(fieldsOf(Old.partsOf(object))).toEqual(['name', 'age']);
    expect(fieldsOf(Old.partsOf(union))).toEqual(['a', 'b']);
  });

  test('union(), tuple() and withParts(): a list that gains an entry after the schema was built is said with it', () => {
    const members: S.Validator<unknown, unknown>[] = [S.string()];
    const items: S.Validator<unknown, unknown>[] = [S.string()];
    const steps: S.Validator<unknown, unknown>[] = [S.string()];
    const union = S.union(members);
    const tuple = S.tuple(items);
    const chain = S.withParts(S.string(), { kind: 'chain', steps });
    members.push(S.number());
    items.push(S.number());
    steps.push(S.number());

    expect(lengthOf(Old.partsOf(union))).toBe(2);
    expect(lengthOf(Old.partsOf(tuple))).toBe(2);
    const said = Old.partsOf(chain);
    expect(said?.kind === 'chain' ? said.steps.length : undefined).toBe(2);
  });

  test('a getter in the record: the validator it gives is the field 0.8.1 reads', () => {
    const count = S.number();
    const said = Old.partsOf(
      S.object({
        get count() {
          return count;
        },
      }),
    );
    expect(seen(said?.kind === 'object' ? said.fields['count'] : undefined)).toBe(count);
  });

  test('a getter in the record that throws: 0.8.1 reads that the schema says nothing, and nothing is thrown', () => {
    const user = S.object({
      get name(): S.Validator<unknown, unknown> {
        throw new Error('not there yet');
      },
    });
    let said: unknown = 'not asked';

    expect(() => {
      said = Old.partsOf(seen(user));
    }).not.toThrow();
    expect(said).toBeUndefined();
  });

  test('what a leaf and a wrapper say', () => {
    const text = S.string();
    // A check of one value, and what it says it takes, which 0.8.1 gives as it finds it
    expect(seen(Old.partsOf(text))).toEqual({ kind: 'value', takes: 'string' });
    expect(seen(Old.partsOf(S.optional(text)))).toEqual({ kind: 'optional', inner: text });
  });

  test('chain() and chainAsync(), which read their steps when asked: their steps', () => {
    const text = S.string();
    const short = S.minLength(1);
    expect(seen(Old.partsOf(S.chain(text, short)))).toEqual({ kind: 'chain', steps: [text, short] });
    expect(seen(Old.partsOf(S.chainAsync(text, short)))).toEqual({ kind: 'chain', steps: [text, short] });
  });
});

describe('this copy reads what the published 0.8.1 says', () => {
  test('object() and union(): their fields and members', () => {
    expect(fieldsOf(S.partsOf(Old.object({ name: Old.string(), age: Old.number() })))).toEqual(['name', 'age']);
    expect(lengthOf(S.partsOf(Old.union([Old.string(), Old.number()])))).toBe(2);
  });

  test('chain() and chainAsync(): their steps', () => {
    const text = Old.string();
    const short = Old.minLength(1);
    expect(seen(S.partsOf(Old.chain(text, short)))).toEqual({ kind: 'chain', steps: [text, short] });
    expect(seen(S.partsOf(Old.chainAsync(text, short)))).toEqual({ kind: 'chain', steps: [text, short] });
  });

  test('a getter in the record: the validator 0.8.1 said for its key says what the getter gives', () => {
    const said = S.partsOf(
      Old.object({
        get name() {
          return Old.optional(Old.string());
        },
      }),
    );
    const name = said?.kind === 'object' ? said.fields['name'] : undefined;
    expect(S.partsOf(name)?.kind).toBe('optional');
  });

  test('a schema of each copy nested in the other’s: each field is said', () => {
    // The records are filled as the program runs, since each copy's types take only its own validators
    const fields: Record<string, S.Validator<unknown, unknown>> = {};
    Reflect.set(fields, 'address', Old.object({ city: Old.string() }));
    fields['name'] = S.string();
    const outer = S.object(fields);
    const said = S.partsOf(outer);
    expect(fieldsOf(said)).toEqual(['address', 'name']);
    expect(fieldsOf(S.partsOf(said?.kind === 'object' ? said.fields['address'] : undefined))).toEqual(['city']);
    const oldFields: Record<string, Old.Validator<unknown, unknown>> = {};
    Reflect.set(oldFields, 'outer', outer);
    expect(fieldsOf(Old.partsOf(Old.object(oldFields)))).toEqual(['outer']);
  });
});
