import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';

import * as S from '@railway-ts/pipelines/schema';

import { createRefusals, itemFieldsOf, type ItemField, type Refusals } from '../../src/refusals';
import { schemaFieldsOf, type SchemaFields } from '../../src/schemaFields';
import { descend, nest } from '../fixtures/deep';
import { noIndex, noItem, noItemIndex, noList, noPath, notValues, refused } from '../fixtures/lines';
import { own } from '../fixtures/validators';

import type { Refusal } from '../../src/types';

// What a form refuses, and the seven lines it logs for it, without rendering a hook. A validator of your own says
// nothing, so nothing below it is refused.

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
    objectsAt: (keys) => fields.objectsAt(keys),
    forWrite: (keys) => {
      asked.forWrite += 1;
      return fields.forWrite(keys);
    },
  };
  return { reader, asked };
};

let consoleError: ReturnType<typeof spyOn<Console, 'error'>>;
beforeEach(() => {
  consoleError = spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  consoleError.mockRestore();
});

describe('the seven lines, each exactly as written', () => {
  test('a write to a field the schema has none at', () => {
    expect(createRefusals().parentsToWrite('nmae', fields, {})).toBeUndefined();
    expect(consoleError.mock.calls).toEqual([['useForm: the schema has no field "nmae", so the write was ignored.']]);
  });

  test('a write with no path segment', () => {
    expect(createRefusals().parentsToWrite('', fields, {})).toBeUndefined();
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
    expect(createRefusals().listIndex(Number.NaN)).toBeUndefined();
    expect(consoleError.mock.calls).toEqual([
      ["useForm: an array helper's index must be a whole number, so the call was ignored."],
    ]);
  });

  test('an item binding whose index is no whole number from 0 up', () => {
    createRefusals().refuseItemField('index');
    expect(consoleError.mock.calls).toEqual([
      ["useForm: an array helper's item index must be a whole number from 0 up, so the write was ignored."],
    ]);
  });

  test('a write into a list with a segment that is no index of it', () => {
    expect(createRefusals().parentsToWrite('items.01', schemaFieldsOf(own), { items: ['a'] })).toBeUndefined();
    expect(consoleError.mock.calls).toEqual([
      ['useForm: "items.01" names no item of the list it goes into, so the write was ignored.'],
    ]);
  });

  test('each is logged on a form that has logged the other six', () => {
    const refusals = createRefusals();
    refusals.parentsToWrite('nmae', fields, {});
    refusals.parentsToWrite('items.01', schemaFieldsOf(own), { items: ['a'] });
    refusals.parentsToWrite('', fields, {});
    refusals.listToWrite('name', { name: 'Ada' });
    refusals.takesValues(null);
    refusals.listIndex(Number.NaN);
    refusals.refuseItemField('index');

    expect(consoleError.mock.calls).toEqual([
      [refused('nmae')],
      [noItem('items.01')],
      [noPath],
      [noList('name')],
      [notValues],
      [noIndex],
      [noItemIndex],
    ]);
  });
});

describe('where a refusal goes', () => {
  test('to the function given to reportTo, in place of console.error, with the line and the path it names', () => {
    const report = mock((_refusal: Refusal) => {});
    const refusals = createRefusals();
    refusals.reportTo(report);

    refusals.parentsToWrite('nmae', fields, {});
    refusals.valuesToApply({ address: { cty: 'x' } }, fields, {});
    refusals.listToWrite('name', { name: 'Ada' });
    refusals.takesValues(null);

    expect(report.mock.calls).toEqual([
      [{ message: refused('nmae'), path: 'nmae' }],
      [{ message: refused('address.cty'), path: 'address.cty' }],
      [{ message: noList('name'), path: 'name' }],
      [{ message: notValues, path: undefined }],
    ]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('back to console.error once reportTo is given undefined, and a line reported to either stays reported', () => {
    const report = mock((_refusal: Refusal) => {});
    const refusals = createRefusals();
    refusals.reportTo(report);
    refusals.parentsToWrite('nmae', fields, {});
    refusals.reportTo(undefined);
    refusals.parentsToWrite('nmae', fields, {});
    refusals.parentsToWrite('emial', fields, {});

    expect(report.mock.calls).toEqual([[{ message: refused('nmae'), path: 'nmae' }]]);
    expect(consoleError.mock.calls).toEqual([[refused('emial')]]);
  });
});

describe('a write that names no item of a list the values hold', () => {
  const silent = schemaFieldsOf(own);

  test('is refused whatever the schema: by the schema line where the schema says so, and by its own line otherwise', () => {
    const refusals = createRefusals();
    const values = { tags: ['a', 'b'], custom: ['x'] };

    expect(refusals.parentsToWrite('tags.01', fields, values)).toBeUndefined();
    expect(refusals.parentsToWrite('custom.01', fields, values)).toBeUndefined();
    expect(refusals.parentsToWrite('items.name', silent, { items: ['a'] })).toBeUndefined();
    expect(refusals.parentsToWrite('tags.1', fields, values)).toEqual(['list']);
    expect(consoleError.mock.calls).toEqual([[refused('tags.01')], [noItem('custom.01')], [noItem('items.name')]]);
  });

  test('its line is logged once per path, with a memory of its own', () => {
    const refusals = createRefusals();
    const values = { items: ['a'] };

    refusals.parentsToWrite('items.01', silent, values);
    refusals.parentsToWrite('items[01]', silent, values);
    refusals.parentsToWrite('items.01', fields, values);

    expect(consoleError.mock.calls).toEqual([[noItem('items.01')], [refused('items.01')]]);
  });

  test('setValues into values that are a list drops each key that is no index of it, once the schema’s refusals are', () => {
    const refusals = createRefusals();
    const given = { 1: 'z', name: 'y', '01': 'x' };

    expect(refusals.valuesToApply(given, silent, ['a', 'b'])).toEqual({ 1: 'z' });
    expect(refusals.valuesToApply({ 1: 'z' }, silent, ['a', 'b'])).toEqual({ 1: 'z' });
    expect(refusals.valuesToApply(given, silent, { a: 1 })).toBe(given);
    // In the given object's key order: an index first, then the other keys as written
    expect(consoleError.mock.calls).toEqual([[noItem('name')], [noItem('01')]]);
  });
});

describe('a line that names a path is logged once per field', () => {
  test('a write the schema refuses, however its path is spelled', () => {
    const refusals = createRefusals();

    for (const path of ['name[0]', 'name.0', 'name.0.'])
      expect(refusals.parentsToWrite(path, fields, {})).toBeUndefined();
    // It names the path as the first write spelled it
    expect(consoleError.mock.calls).toEqual([[refused('name[0]')]]);
  });

  test('a key that holds a dot is told apart from the path its characters spell', () => {
    const refusals = createRefusals();

    // setValues asks of the one key `a.b`, a write of the keys `a` and `b`: two fields, each refused once
    expect(refusals.valuesToApply({ 'a.b': 1 }, fields, {})).toEqual({});
    expect(refusals.parentsToWrite('a.b', fields, {})).toBeUndefined();
    expect(refusals.parentsToWrite('a.b', fields, {})).toBeUndefined();
    expect(refusals.valuesToApply({ 'a.b': 1 }, fields, {})).toEqual({});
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

    expect(refusals.parentsToWrite('', fields, {})).toBeUndefined();
    expect(refusals.parentsToWrite('.', fields, {})).toBeUndefined();
    expect(refusals.takesTouch('')).toBe(false);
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
    refusals.listIndex(Number.NaN);
    refusals.listIndex(Number.NaN);

    expect(consoleError.mock.calls).toEqual([[noIndex]]);
  });

  test('the item-index line has a memory of its own: it is logged on a form that logged the empty-path line', () => {
    const refusals = createRefusals();
    refusals.parentsToWrite('', fields, {});
    refusals.refuseItemField('index');
    refusals.refuseItemField('index');
    refusals.listIndex(Number.NaN);

    expect(consoleError.mock.calls).toEqual([[noPath], [noItemIndex], [noIndex]]);
  });
});

describe('each line is logged for its own reason', () => {
  test('a refusal of a path and a no-list line for the same path are each logged', () => {
    const refusals = createRefusals();

    expect(refusals.parentsToWrite('count', fields, {})).toBeUndefined();
    expect(refusals.listToWrite('count', { count: 3 })).toBeUndefined();
    expect(consoleError.mock.calls).toEqual([[refused('count')], [noList('count')]]);
  });

  test('one path refused by a write and by what setValues applies is logged once, either way round', () => {
    const writeFirst = createRefusals();
    writeFirst.parentsToWrite('nmae', fields, {});
    writeFirst.valuesToApply({ nmae: 'A' }, fields, {});

    const valuesFirst = createRefusals();
    valuesFirst.valuesToApply({ nmae: 'A' }, fields, {});
    valuesFirst.parentsToWrite('nmae', fields, {});

    expect(consoleError.mock.calls).toEqual([[refused('nmae')], [refused('nmae')]]);
  });

  test('a new schema is asked, with the memory of the lines logged', () => {
    const refusals = createRefusals();

    expect(refusals.parentsToWrite('city', schemaFieldsOf(S.object({ name: S.string() })), {})).toBeUndefined();
    expect(refusals.parentsToWrite('city', schemaFieldsOf(S.object({ zip: S.string() })), {})).toBeUndefined();
    expect(refusals.parentsToWrite('city', schemaFieldsOf(S.object({ city: S.string() })), {})).toEqual([]);
    expect(consoleError.mock.calls).toEqual([[refused('city')]]);
  });
});

describe('a write', () => {
  test('to a field the schema has, or doesn’t say of, goes on with what the schema says of each parent', () => {
    const refusals = createRefusals();

    expect(refusals.parentsToWrite('address.city', fields, {})).toEqual(['object']);
    expect(refusals.parentsToWrite('tags[3]', fields, {})).toEqual(['list']);
    expect(refusals.parentsToWrite('meta.extra.deep', fields, {})).toEqual(['object', undefined]);
    expect(refusals.parentsToWrite('custom.a.b', fields, {})).toEqual([undefined, undefined]);
    expect(refusals.parentsToWrite('a.b', schemaFieldsOf(own), {})).toEqual([undefined]);
    expect(consoleError.mock.calls).toEqual([]);
  });

  test('asks the schema one question, the one that answers for each parent, and none for a path with no segment', () => {
    const refusals = createRefusals();
    const { reader, asked } = counting();

    expect(refusals.parentsToWrite('', reader, {})).toBeUndefined();
    expect(asked).toEqual({ forWrite: 0, knowsKeys: 0 });

    expect(refusals.parentsToWrite('a.b', reader, {})).toBeUndefined();
    expect(asked).toEqual({ forWrite: 1, knowsKeys: 0 });
    expect(consoleError.mock.calls).toEqual([[noPath], [refused('a.b')]]);
  });

  test('a touch is refused only when its path names no field: the schema doesn’t refuse it', () => {
    const refusals = createRefusals();

    expect(refusals.takesTouch('nmae')).toBe(true);
    expect(refusals.takesTouch('name.first')).toBe(true);
    expect(refusals.takesTouch('.')).toBe(false);
    expect(consoleError.mock.calls).toEqual([[noPath]]);
  });
});

describe('what setValues applies', () => {
  test('it takes a plain object, or a class instance with fields of its own, read by its own keys', () => {
    const refusals = createRefusals();
    class Patch {
      name = 'A';
    }

    for (const given of [{}, { name: 'A' }, Object.create(null), new Patch()]) {
      expect(refusals.takesValues(given)).toBe(true);
    }
    expect(consoleError.mock.calls).toEqual([]);
  });

  test('it refuses a value the form treats as one value, whatever fields it holds, with the line once', () => {
    const refusals = createRefusals();
    const coded = Object.assign(new Error('Card declined'), { code: 402 });
    const given = [new Map([['name', 'A']]), new Set(['name']), new Date(), /a/, coded, new Uint8Array([1])];

    for (const value of [...given, new (class NoFields {})()]) expect(refusals.takesValues(value)).toBe(false);
    expect(consoleError.mock.calls).toEqual([[notValues]]);
  });

  test('a key the schema has no field for is dropped, at any depth of the plain objects given, and the rest applies', () => {
    const refusals = createRefusals();

    expect(refusals.valuesToApply({ name: 'A', nmae: 'B' }, fields, {})).toEqual({ name: 'A' });
    expect(refusals.valuesToApply({ address: { city: 'X', cty: 'Y' } }, fields, {})).toEqual({
      address: { city: 'X' },
    });
    expect(consoleError.mock.calls).toEqual([[refused('nmae')], [refused('address.cty')]]);
  });

  test('a plain object given with keys that loses every one is dropped with them, at any depth', () => {
    const refusals = createRefusals();

    // `name` holds one value, so `name.first` is no field, and `name` loses every key it was given
    expect(refusals.valuesToApply({ name: { first: 'A' }, tags: ['a'] }, fields, {})).toEqual({ tags: ['a'] });
    expect(refusals.valuesToApply({ address: { cty: 'Y' }, name: 'A' }, fields, {})).toEqual({ name: 'A' });
    // What was given loses every key: nothing applies
    expect(refusals.valuesToApply({ address: { cty: 'Y' } }, fields, {})).toEqual({});
    expect(refusals.valuesToApply({ nmae: 'A' }, fields, {})).toEqual({});
  });

  test('an object given empty loses nothing, and one that loses nothing is kept as it is, not copied', () => {
    const refusals = createRefusals();
    const empty = {};
    const emptyInside = { address: {} };
    const whole = { name: 'A', address: { city: 'X' } };

    expect(refusals.valuesToApply(empty, fields, {})).toBe(empty);
    expect(refusals.valuesToApply(emptyInside, fields, {})).toBe(emptyInside);
    expect(refusals.valuesToApply(whole, fields, {})).toBe(whole);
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

    // Not plain either: a list, whatever its prototype was set to
    const bareList: unknown = Object.setPrototypeOf([{ cty: 'Y' }], null);
    const bare = { address: bareList };

    expect(refusals.valuesToApply({ address: instance }, fields, {})).toEqual({ address: instance });
    expect(refusals.valuesToApply(unsaid, fields, {})).toBe(unsaid);
    expect(refusals.valuesToApply(list, fields, {})).toBe(list);
    expect(refusals.valuesToApply(bare, fields, {})).toBe(bare);
    expect(consoleError.mock.calls).toEqual([]);

    // A value that refers to itself, at a path the schema doesn't say anything of: kept as given, and nothing overflows
    const loop: Record<string, unknown> = {};
    loop['self'] = loop;
    const cyclic = { meta: { extra: loop }, custom: loop };
    expect(refusals.valuesToApply(cyclic, fields, {})).toBe(cyclic);
    expect(consoleError.mock.calls).toEqual([]);
  });

  test('asks the schema the question that stops at the first field, never the one a write asks', () => {
    const { reader, asked } = counting();

    // name, address, then city inside address: one question each
    expect(createRefusals().valuesToApply({ name: 'A', address: { city: 'X' } }, reader, {})).toEqual({
      name: 'A',
      address: { city: 'X' },
    });
    expect(asked).toEqual({ forWrite: 0, knowsKeys: 3 });
  });

  test('a schema that says nothing drops no key', () => {
    const given = { anything: { deep: 1 }, other: 2 };

    expect(createRefusals().valuesToApply(given, schemaFieldsOf(own), {})).toBe(given);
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

describe('the field an array helper’s item binding names', () => {
  const sym = Symbol('x');
  /** Each row: what it shows, the list path, the index, the sub-field, and the field the item names or why it names none. */
  const rows: ReadonlyArray<readonly [string, unknown, unknown, unknown, ItemField]> = [
    // A whole number from 0 up, as a number, a bigint or a string of digits, binds the row or the cell
    ['the index 0 and the sub-field 1', 'matrix', 0, 1, { path: 'matrix.0.1' }],
    ['the index 1', 'matrix', 1, 1, { path: 'matrix.1.1' }],
    ['the index 1n', 'matrix', 1n, 1, { path: 'matrix.1.1' }],
    ['the index 0n', 'matrix', 0n, 1, { path: 'matrix.0.1' }],
    ["the index '1'", 'matrix', '1', 1, { path: 'matrix.1.1' }],
    ["the index '10'", 'matrix', '10', 1, { path: 'matrix.10.1' }],
    ["the index '01', written as JavaScript writes an index", 'matrix', '01', 1, { path: 'matrix.1.1' }],
    ["the index '00'", 'matrix', '00', 1, { path: 'matrix.0.1' }],
    ['the sub-field 1n', 'matrix', 0, 1n, { path: 'matrix.0.1' }],
    ['the sub-field 0n', 'matrix', 0, 0n, { path: 'matrix.0.0' }],
    ["the sub-field 'label'", 'rows', 1, 'label', { path: 'rows.1.label' }],
    ["the sub-field 'address.city'", 'rows', 1, 'address.city', { path: 'rows.1.address.city' }],
    // A number does up to the largest safe integer, the last that names one row
    ['the index Number.MAX_SAFE_INTEGER', 'matrix', Number.MAX_SAFE_INTEGER, 1, { path: 'matrix.9007199254740991.1' }],
    [
      'the sub-field Number.MAX_SAFE_INTEGER',
      'matrix',
      0,
      Number.MAX_SAFE_INTEGER,
      { path: 'matrix.0.9007199254740991' },
    ],
    // A bigint has no such limit
    ['the index 2n ** 53n + 1n', 'matrix', 2n ** 53n + 1n, 1, { path: 'matrix.9007199254740993.1' }],
    ['the sub-field 2n ** 53n + 1n', 'matrix', 0, 2n ** 53n + 1n, { path: 'matrix.0.9007199254740993' }],
    // The list path as the caller wrote it, nested and in bracket notation
    [
      "the list path 'order.lines[3].items'",
      'order.lines[3].items',
      2,
      'label',
      { path: 'order.lines[3].items.2.label' },
    ],
    // An index that is no whole number from 0 up names no field, for its index
    ['the index undefined', 'matrix', undefined, 1, { noField: 'index' }],
    ['the index null', 'matrix', null, 1, { noField: 'index' }],
    ['the index true', 'matrix', true, 1, { noField: 'index' }],
    ['the index {}', 'matrix', {}, 1, { noField: 'index' }],
    ["the index 'x'", 'matrix', 'x', 1, { noField: 'index' }],
    ["the index '1x'", 'matrix', '1x', 1, { noField: 'index' }],
    ["the index ' 1'", 'matrix', ' 1', 1, { noField: 'index' }],
    ["the index ''", 'matrix', '', 1, { noField: 'index' }],
    ["the index '-1'", 'matrix', '-1', 1, { noField: 'index' }],
    ["the index '+1'", 'matrix', '+1', 1, { noField: 'index' }],
    ["the index '1.5'", 'matrix', '1.5', 1, { noField: 'index' }],
    ['the index -1', 'matrix', -1, 1, { noField: 'index' }],
    ['the index NaN', 'matrix', Number.NaN, 1, { noField: 'index' }],
    ['the index Infinity', 'matrix', Infinity, 1, { noField: 'index' }],
    ['the index -1n', 'matrix', -1n, 1, { noField: 'index' }],
    ['the index 1e21', 'matrix', 1e21, 1, { noField: 'index' }],
    ['the index 1.5', 'matrix', 1.5, 1, { noField: 'index' }],
    ['the index a symbol', 'matrix', sym, 1, { noField: 'index' }],
    // Above the largest safe integer, a number no longer names one row: 2 ** 53 + 1 === 2 ** 53
    ['the index 2 ** 53', 'matrix', 2 ** 53, 1, { noField: 'index' }],
    // So does a sub-field that is a number or a bigint and no whole number from 0 up
    ['the sub-field -1', 'matrix', 1, -1, { noField: 'index' }],
    ['the sub-field NaN', 'matrix', 1, Number.NaN, { noField: 'index' }],
    ['the sub-field Infinity', 'matrix', 1, Infinity, { noField: 'index' }],
    ['the sub-field -1n', 'matrix', 1, -1n, { noField: 'index' }],
    ['the sub-field 1e21', 'matrix', 1, 1e21, { noField: 'index' }],
    ['the sub-field 1.5', 'matrix', 1, 1.5, { noField: 'index' }],
    ['the sub-field 2 ** 53', 'matrix', 1, 2 ** 53, { noField: 'index' }],
    // A sub-field of a kind that is no path names no field, for its path
    ['the sub-field undefined', 'matrix', 0, undefined, { noField: 'path' }],
    ['the sub-field null', 'matrix', 0, null, { noField: 'path' }],
    ['the sub-field true', 'matrix', 0, true, { noField: 'path' }],
    ['the sub-field false', 'matrix', 0, false, { noField: 'path' }],
    ['the sub-field {}', 'matrix', 0, {}, { noField: 'path' }],
    ['the sub-field a symbol', 'matrix', 0, sym, { noField: 'path' }],
    // So does a list path that names no field: no segment, or not a string
    ["the list path ''", '', 0, 'label', { noField: 'path' }],
    ["the list path '.'", '.', 0, 'label', { noField: 'path' }],
    ['the list path undefined', undefined, 0, 'label', { noField: 'path' }],
    ['the list path null', null, 0, 'label', { noField: 'path' }],
    ['the list path 0', 0, 0, 'label', { noField: 'path' }],
    ['the list path {}', {}, 0, 'label', { noField: 'path' }],
    // Judged in order, the list path, then the index, then the sub-field: the first that names no field decides
    ["the list path '' before the index -1", '', -1, 1, { noField: 'path' }],
    ["the list path '' before the sub-field true", '', 0, true, { noField: 'path' }],
    ["the list path '' before the sub-field -1", '', 0, -1, { noField: 'path' }],
    ['the index -1 before the sub-field undefined', 'matrix', -1, undefined, { noField: 'index' }],
    ['the index NaN before the sub-field true', 'matrix', Number.NaN, true, { noField: 'index' }],
  ];

  // The types take a list path and a sub-field as strings and an index as a number: untyped code passes the rest
  test.each(rows)('%s', (_name, listPath, index, subField, named) => {
    expect(itemFieldsOf(listPath as never)(index as never, subField as never)).toEqual(named);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('a list operation’s index', () => {
  /** Each row: what it shows, the index given, and the index as a number, or undefined when the call is refused. */
  const rows: ReadonlyArray<readonly [string, unknown, number | undefined]> = [
    // A whole number, out of range included, and a bigint or a string of digits as its number
    ['0', 0, 0],
    ['2', 2, 2],
    ['-1', -1, -1],
    ['Infinity', Infinity, Infinity],
    ['-Infinity', -Infinity, -Infinity],
    ['1n', 1n, 1],
    ['-1n', -1n, -1],
    ["'1'", '1', 1],
    // No whole number: refused, and logged
    ['NaN', Number.NaN, undefined],
    ['1.5', 1.5, undefined],
    ['undefined', undefined, undefined],
    ['null', null, undefined],
    ['true', true, undefined],
    ['{}', {}, undefined],
    ["'x'", 'x', undefined],
    ["'-1'", '-1', undefined],
    ["''", '', undefined],
    ["' 1'", ' 1', undefined],
    ["'+1'", '+1', undefined],
    ["'1.5'", '1.5', undefined],
    ["'1x'", '1x', undefined],
    ['a symbol', Symbol('index'), undefined],
  ];

  test.each(rows)('%s', (_name, index, at) => {
    expect(createRefusals().listIndex(index)).toBe(at);
    expect(consoleError.mock.calls).toEqual(at === undefined ? [[noIndex]] : []);
  });

  test('two that are no whole number, on one form, log one line', () => {
    const refusals = createRefusals();

    expect(refusals.listIndex(Number.NaN)).toBeUndefined();
    expect(refusals.listIndex(1.5)).toBeUndefined();
    expect(consoleError.mock.calls).toEqual([[noIndex]]);
  });
});

describe('an item binding that names no field', () => {
  test('for its path, it logs the empty-path line, once with a write, a touch and a list read that name no field', () => {
    const itemFirst = createRefusals();
    itemFirst.refuseItemField('path');
    expect(itemFirst.parentsToWrite('', fields, {})).toBeUndefined();
    expect(itemFirst.takesTouch('')).toBe(false);
    expect(itemFirst.listToWrite('', {})).toBeUndefined();
    itemFirst.refuseItemField('path');

    expect(consoleError.mock.calls).toEqual([[noPath]]);

    const firsts: ReadonlyArray<(refusals: Refusals) => void> = [
      (refusals) => refusals.parentsToWrite('', fields, {}),
      (refusals) => refusals.takesTouch(''),
      (refusals) => refusals.listToWrite('', {}),
    ];
    for (const first of firsts) {
      consoleError.mockClear();
      const refusals = createRefusals();
      first(refusals);
      refusals.refuseItemField('path');

      expect(consoleError.mock.calls).toEqual([[noPath]]);
    }
  });

  test('for its index, it logs the item-index line, once, with a memory of its own', () => {
    const pathFirst = createRefusals();
    pathFirst.parentsToWrite('', fields, {});
    pathFirst.refuseItemField('index');
    pathFirst.refuseItemField('index');
    pathFirst.listIndex(Number.NaN);

    expect(consoleError.mock.calls).toEqual([[noPath], [noItemIndex], [noIndex]]);

    consoleError.mockClear();
    const indexFirst = createRefusals();
    indexFirst.refuseItemField('index');
    indexFirst.refuseItemField('path');
    indexFirst.listIndex(Number.NaN);
    indexFirst.refuseItemField('index');

    expect(consoleError.mock.calls).toEqual([[noItemIndex], [noPath], [noIndex]]);
  });
});

describe('setValues given plain objects nested deep (#101)', () => {
  /** A schema that names itself at every key, so every plain object given is walked into, and comes back to itself. */
  const itself = new Set<unknown>(['itself']);
  const everyField: SchemaFields = {
    knowsKeys: () => 'field',
    objectsAt: () => itself,
    forWrite: () => ({ known: 'field', parents: [] }),
  };

  // The check copies each key's path and joins it into the text it would log, at every level, so this takes time in the
  // square of the depth: about 2.5 s here, and more than bun's 5 s default on the release run's runner.
  test('a value 25,000 levels deep is filtered without running the stack out, and a refused key at the bottom dropped', () => {
    const refusals = createRefusals();
    const refusing: SchemaFields = {
      ...everyField,
      knowsKeys: (keys) => (keys.at(-1) === 'refused' ? 'none' : 'field'),
    };
    const given = nest<Record<string, unknown>>(25_000, { leaf: 1, refused: 2 }, (inner) => ({ a: inner }));
    expect(descend(refusals.valuesToApply(given, refusing, {}), 25_000, 'a')).toEqual({ leaf: 1 });
    expect(consoleError.mock.calls).toEqual([[refused(`${'a.'.repeat(25_000)}refused`)]]);
  }, 30_000);

  test('a plain object that contains itself under a schema that ends is walked as the schema goes, its refused keys dropped', () => {
    const refusals = createRefusals();
    const ending = schemaFieldsOf(S.object({ a: S.object({ a: S.object({ x: S.string() }) }) }));
    const given: Record<string, unknown> = { junk: 1 };
    given['a'] = given;
    expect(refusals.valuesToApply(given, ending, {})).toEqual({});
    expect(consoleError.mock.calls).toEqual([
      [refused('junk')],
      [refused('a.junk')],
      [refused('a.a.junk')],
      [refused('a.a.a')],
    ]);
  });

  test('a plain object that contains itself under a schema that ends 100 levels down is walked all the way, as main did', () => {
    const refusals = createRefusals();
    let schema: S.Validator<unknown, unknown> = S.object({});
    for (let level = 0; level < 100; level += 1) schema = S.object({ a: schema });
    const given: Record<string, unknown> = {};
    given['a'] = given;
    expect(refusals.valuesToApply(given, schemaFieldsOf(schema), {})).toEqual({});
    expect(consoleError.mock.calls).toEqual([[refused(Array.from({ length: 101 }, () => 'a').join('.'))]]);
  });

  test('a plain object that contains itself under a schema that names itself through a getter that builds is kept as given where it repeats', () => {
    const refusals = createRefusals();
    const link: S.Validator<unknown, unknown> = S.object({
      name: S.optional(S.string()),
      get next(): S.Validator<unknown, unknown> {
        return S.optional(link);
      },
    });
    const given: Record<string, unknown> = { name: 'a', junk: 1 };
    given['next'] = given;
    const kept = refusals.valuesToApply(given, schemaFieldsOf(link), {});
    expect(kept).toEqual({ name: 'a', next: given });
    expect(kept['next']).toBe(given);
    expect(consoleError.mock.calls).toEqual([[refused('junk')]]);
  });

  test('a plain object that contains itself, where every level is a field, is kept as given where it repeats', () => {
    const given: Record<string, unknown> = { v: 1 };
    given['self'] = given;
    expect(createRefusals().valuesToApply(given, everyField, {})).toBe(given);
  });

  test('a plain object that loses no key is kept as given, and one that loses every key is dropped', () => {
    const refusals = createRefusals();
    const refusing: SchemaFields = { ...everyField, knowsKeys: (keys) => (keys.at(-1) === 'gone' ? 'none' : 'field') };
    const inner = { leaf: 1 };
    const given = { keep: inner, lose: { gone: 1 }, after: 2 };
    const kept = refusals.valuesToApply(given, refusing, {});
    expect(kept).toEqual({ keep: inner, after: 2 });
    expect(kept['keep']).toBe(inner);
  });
});
