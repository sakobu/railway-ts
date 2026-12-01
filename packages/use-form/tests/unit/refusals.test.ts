import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';

import * as S from '@railway-ts/pipelines/schema';

import { createRefusals } from '../../src/refusals';
import { schemaFieldsOf, type SchemaFields } from '../../src/schemaFields';

// What a form refuses, and the six lines it logs for it, without rendering a hook

/** A validator of your own: it says nothing, so nothing below it is refused. */
const own = (value: unknown) => S.string()(value);

const fields = schemaFieldsOf(
  S.object({
    name: S.required(S.string()),
    tags: S.array(S.string()),
    address: S.optional(S.object({ city: S.required(S.string()) })),
    meta: S.object({ note: S.optional(S.string()) }, { strict: false }),
    custom: S.optional(own),
  }),
);

/** What `fields` says, with a count of each question asked of it. */
const counting = () => {
  const asked = { forWrite: 0, knowsKeys: 0 };
  const reader: SchemaFields = {
    knowsKeys: (keys) => {
      asked.knowsKeys += 1;
      return fields.knowsKeys(keys);
    },
    forWrite: (keys) => {
      asked.forWrite += 1;
      return fields.forWrite(keys);
    },
  };
  return { reader, asked };
};

const refused = (path: string): string => `useForm: the schema has no field "${path}", so the write was ignored.`;
const noPath = 'useForm: a write needs a field path, so the write was ignored.';
const noList = (path: string): string => `useForm: "${path}" holds no list, so the write was ignored.`;
const notValues = 'useForm: setValues needs an object of values, so the call was ignored.';
const noIndex = "useForm: an array helper's index must be a whole number, so the call was ignored.";
const noItemIndex = "useForm: an array helper's item index must be a whole number from 0 up, so the write was ignored.";

let consoleError: ReturnType<typeof spyOn<Console, 'error'>>;
beforeEach(() => {
  consoleError = spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  consoleError.mockRestore();
});

describe('the six lines, each exactly as written', () => {
  test('a write to a field the schema has none at', () => {
    expect(createRefusals().write('nmae', fields)).toBeUndefined();
    expect(consoleError.mock.calls).toEqual([['useForm: the schema has no field "nmae", so the write was ignored.']]);
  });

  test('a write with no path segment', () => {
    expect(createRefusals().write('', fields)).toBeUndefined();
    expect(consoleError.mock.calls).toEqual([['useForm: a write needs a field path, so the write was ignored.']]);
  });

  test('an array helper on a field that holds no list', () => {
    expect(createRefusals().listToWrite('name', { name: 'Ada' })).toBeUndefined();
    expect(consoleError.mock.calls).toEqual([['useForm: "name" holds no list, so the write was ignored.']]);
  });

  test('setValues given no object of values', () => {
    expect(createRefusals().takesValues(null)).toBe(false);
    expect(consoleError.mock.calls).toEqual([
      ['useForm: setValues needs an object of values, so the call was ignored.'],
    ]);
  });

  test('a list operation given an index that is no whole number', () => {
    createRefusals().noIndex();
    expect(consoleError.mock.calls).toEqual([
      ["useForm: an array helper's index must be a whole number, so the call was ignored."],
    ]);
  });

  test('an item binding whose index is no whole number from 0 up', () => {
    createRefusals().noItemIndex();
    expect(consoleError.mock.calls).toEqual([
      ["useForm: an array helper's item index must be a whole number from 0 up, so the write was ignored."],
    ]);
  });

  test('each is logged on a form that has logged the other five', () => {
    const refusals = createRefusals();
    refusals.write('nmae', fields);
    refusals.write('', fields);
    refusals.listToWrite('name', { name: 'Ada' });
    refusals.takesValues(null);
    refusals.noIndex();
    refusals.noItemIndex();

    expect(consoleError.mock.calls).toEqual([
      [refused('nmae')],
      [noPath],
      [noList('name')],
      [notValues],
      [noIndex],
      [noItemIndex],
    ]);
  });
});

describe('a line that names a path is logged once per field', () => {
  test('a write the schema refuses, however its path is spelled', () => {
    const refusals = createRefusals();

    for (const path of ['name[0]', 'name.0', 'name.0.']) expect(refusals.write(path, fields)).toBeUndefined();
    // It names the path as the first write spelled it
    expect(consoleError.mock.calls).toEqual([[refused('name[0]')]]);
  });

  test('a key that holds a dot is told apart from the path its characters spell', () => {
    const refusals = createRefusals();

    // setValues asks of the one key `a.b`, a write of the keys `a` and `b`: two fields, each refused once
    expect(refusals.valuesToApply({ 'a.b': 1 }, fields)).toEqual({});
    expect(refusals.write('a.b', fields)).toBeUndefined();
    expect(refusals.write('a.b', fields)).toBeUndefined();
    expect(refusals.valuesToApply({ 'a.b': 1 }, fields)).toEqual({});
    expect(consoleError.mock.calls).toEqual([[refused('a.b')], [refused('a.b')]]);
  });

  test('a field that holds no list, however its path is spelled', () => {
    const refusals = createRefusals();
    const values = { matrix: [5] };

    for (const path of ['matrix[0]', 'matrix.0', 'matrix.0.'])
      expect(refusals.listToWrite(path, values)).toBeUndefined();
    expect(consoleError.mock.calls).toEqual([[noList('matrix[0]')]]);
  });
});

describe('a line that names no path is logged once per form', () => {
  test('a write with no path segment, whichever write it is', () => {
    const refusals = createRefusals();

    expect(refusals.write('', fields)).toBeUndefined();
    expect(refusals.write('.', fields)).toBeUndefined();
    expect(refusals.touch('')).toBe(false);
    expect(refusals.listToWrite('', { '': [] })).toBeUndefined();
    expect(consoleError.mock.calls).toEqual([[noPath]]);
  });

  test('setValues given no object of values', () => {
    const refusals = createRefusals();

    for (const given of [null, undefined, 'a', 1, [], () => ({})]) expect(refusals.takesValues(given)).toBe(false);
    expect(consoleError.mock.calls).toEqual([[notValues]]);
  });

  test('a list operation given an index that is no whole number', () => {
    const refusals = createRefusals();
    refusals.noIndex();
    refusals.noIndex();

    expect(consoleError.mock.calls).toEqual([[noIndex]]);
  });

  test('the item-index line has a memory of its own: it is logged on a form that logged the empty-path line', () => {
    const refusals = createRefusals();
    refusals.write('', fields);
    refusals.noItemIndex();
    refusals.noItemIndex();
    refusals.noIndex();

    expect(consoleError.mock.calls).toEqual([[noPath], [noItemIndex], [noIndex]]);
  });
});

describe('each line is logged for its own reason', () => {
  test('a refusal of a path and a no-list line for the same path are each logged', () => {
    const refusals = createRefusals();

    expect(refusals.write('count', fields)).toBeUndefined();
    expect(refusals.listToWrite('count', { count: 3 })).toBeUndefined();
    expect(consoleError.mock.calls).toEqual([[refused('count')], [noList('count')]]);
  });

  test('one path refused by a write and by what setValues applies is logged once, either way round', () => {
    const writeFirst = createRefusals();
    writeFirst.write('nmae', fields);
    writeFirst.valuesToApply({ nmae: 'A' }, fields);

    const valuesFirst = createRefusals();
    valuesFirst.valuesToApply({ nmae: 'A' }, fields);
    valuesFirst.write('nmae', fields);

    expect(consoleError.mock.calls).toEqual([[refused('nmae')], [refused('nmae')]]);
  });

  test('a new schema is asked, with the memory of the lines logged', () => {
    const refusals = createRefusals();

    expect(refusals.write('city', schemaFieldsOf(S.object({ name: S.string() })))).toBeUndefined();
    expect(refusals.write('city', schemaFieldsOf(S.object({ zip: S.string() })))).toBeUndefined();
    expect(refusals.write('city', schemaFieldsOf(S.object({ city: S.string() })))).toEqual([]);
    expect(consoleError.mock.calls).toEqual([[refused('city')]]);
  });
});

describe('a write', () => {
  test('to a field the schema has, or doesn’t say of, goes on with what the schema says of each parent', () => {
    const refusals = createRefusals();

    expect(refusals.write('address.city', fields)).toEqual(['object']);
    expect(refusals.write('tags[3]', fields)).toEqual(['list']);
    expect(refusals.write('meta.extra.deep', fields)).toEqual(['object', undefined]);
    expect(refusals.write('custom.a.b', fields)).toEqual([undefined, undefined]);
    expect(refusals.write('a.b', schemaFieldsOf(own))).toEqual([undefined]);
    expect(consoleError.mock.calls).toEqual([]);
  });

  test('asks the schema one question, the one that answers for each parent, and none for a path with no segment', () => {
    const refusals = createRefusals();
    const { reader, asked } = counting();

    expect(refusals.write('', reader)).toBeUndefined();
    expect(asked).toEqual({ forWrite: 0, knowsKeys: 0 });

    expect(refusals.write('a.b', reader)).toBeUndefined();
    expect(asked).toEqual({ forWrite: 1, knowsKeys: 0 });
    expect(consoleError.mock.calls).toEqual([[noPath], [refused('a.b')]]);
  });

  test('a touch is refused only when its path names no field: the schema doesn’t refuse it', () => {
    const refusals = createRefusals();

    expect(refusals.touch('nmae')).toBe(true);
    expect(refusals.touch('name.first')).toBe(true);
    expect(refusals.touch('.')).toBe(false);
    expect(consoleError.mock.calls).toEqual([[noPath]]);
  });
});

describe('what setValues applies', () => {
  test('it takes any object but a list, read by its own keys', () => {
    const refusals = createRefusals();

    for (const given of [{}, { name: 'A' }, Object.create(null), new Date(), new (class Values {})()]) {
      expect(refusals.takesValues(given)).toBe(true);
    }
    expect(consoleError.mock.calls).toEqual([]);
  });

  test('a key the schema has no field for is dropped, at any depth of the plain objects given, and the rest applies', () => {
    const refusals = createRefusals();

    expect(refusals.valuesToApply({ name: 'A', nmae: 'B' }, fields)).toEqual({ name: 'A' });
    expect(refusals.valuesToApply({ address: { city: 'X', cty: 'Y' } }, fields)).toEqual({ address: { city: 'X' } });
    expect(consoleError.mock.calls).toEqual([[refused('nmae')], [refused('address.cty')]]);
  });

  test('a plain object given with keys that loses every one is dropped with them, at any depth', () => {
    const refusals = createRefusals();

    // `name` holds one value, so `name.first` is no field, and `name` loses every key it was given
    expect(refusals.valuesToApply({ name: { first: 'A' }, tags: ['a'] }, fields)).toEqual({ tags: ['a'] });
    expect(refusals.valuesToApply({ address: { cty: 'Y' }, name: 'A' }, fields)).toEqual({ name: 'A' });
    // What was given loses every key: nothing applies
    expect(refusals.valuesToApply({ address: { cty: 'Y' } }, fields)).toEqual({});
    expect(refusals.valuesToApply({ nmae: 'A' }, fields)).toEqual({});
  });

  test('an object given empty loses nothing, and one that loses nothing is kept as it is, not copied', () => {
    const refusals = createRefusals();
    const empty = {};
    const emptyInside = { address: {} };
    const whole = { name: 'A', address: { city: 'X' } };

    expect(refusals.valuesToApply(empty, fields)).toBe(empty);
    expect(refusals.valuesToApply(emptyInside, fields)).toBe(emptyInside);
    expect(refusals.valuesToApply(whole, fields)).toBe(whole);
  });

  test('it looks inside a plain object only at a field the schema has: any other value is kept as it was given', () => {
    const refusals = createRefusals();
    // Not plain: a class instance, whose keys the schema refuses, is kept with them
    const instance = new (class Address {
      cty = 'Y';
    })();
    // At a path the schema doesn't say anything of: a loose object's key, and below a validator of your own
    const unsaid = { meta: { extra: { deep: 1 } }, custom: { a: { b: 1 } } };
    const list = { tags: [{ nmae: 'A' }] };

    expect(refusals.valuesToApply({ address: instance }, fields)).toEqual({ address: instance });
    expect(refusals.valuesToApply(unsaid, fields)).toBe(unsaid);
    expect(refusals.valuesToApply(list, fields)).toBe(list);
    expect(consoleError.mock.calls).toEqual([]);

    // A value that refers to itself, at a path the schema doesn't say anything of: kept as given, and nothing overflows
    const loop: Record<string, unknown> = {};
    loop['self'] = loop;
    const cyclic = { meta: { extra: loop }, custom: loop };
    expect(refusals.valuesToApply(cyclic, fields)).toBe(cyclic);
    expect(consoleError.mock.calls).toEqual([]);
  });

  test('asks the schema the question that stops at the first field, never the one a write asks', () => {
    const { reader, asked } = counting();

    // name, address, then city inside address: one question each
    expect(createRefusals().valuesToApply({ name: 'A', address: { city: 'X' } }, reader)).toEqual({
      name: 'A',
      address: { city: 'X' },
    });
    expect(asked).toEqual({ forWrite: 0, knowsKeys: 3 });
  });

  test('a schema that says nothing drops no key', () => {
    const given = { anything: { deep: 1 }, other: 2 };

    expect(createRefusals().valuesToApply(given, schemaFieldsOf(own))).toBe(given);
    expect(consoleError.mock.calls).toEqual([]);
  });
});

describe('the list an array helper writes', () => {
  test('a field with nothing in it starts a list, and a field that holds one gives it', () => {
    const refusals = createRefusals();
    const tags = ['a'];

    expect(refusals.listToWrite('tags', {})).toEqual([]);
    expect(refusals.listToWrite('tags', { tags: null })).toEqual([]);
    expect(refusals.listToWrite('tags', { tags: '' })).toEqual([]);
    expect(refusals.listToWrite('tags', { tags })).toBe(tags);
    expect(refusals.listToWrite('a[0]', { a: [tags] })).toBe(tags);
    expect(consoleError.mock.calls).toEqual([]);
  });

  test('a field that holds anything else is refused, and logged once for each field', () => {
    const refusals = createRefusals();
    const values = { zero: 0, no: false, text: 'abc', object: {}, count: 5 };

    for (const path of Object.keys(values)) expect(refusals.listToWrite(path, values)).toBeUndefined();
    expect(consoleError.mock.calls).toEqual(Object.keys(values).map((path) => [noList(path)]));
  });
});
