import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';

import { ok } from '@railway-ts/pipelines/result';
import * as S from '@railway-ts/pipelines/schema';
import { act, renderHook } from '@testing-library/react';
import { type } from 'arktype';
import { useEffect } from 'react';
import * as v from 'valibot';
import { z } from 'zod';

import { useForm } from '../../src/useForm';
import { withDeps } from '../../src/withDeps';
import { noIndex, noItem, noItemIndex, noList, noPath, notValues, refused } from '../fixtures/lines';
import { own } from '../fixtures/validators';

import type { ArrayHelpers, Refusal } from '../../src/types';

// A write to a field the schema says it doesn't have is refused: nothing changes, and the form logs it once.
// A path the schema doesn't say anything of is written as before. A validator of your own says nothing, so the form
// doesn't know what is below it.

/** A validator of your own for a form of `{ name }`. */
const silent = (value: unknown) => S.object({ name: S.string() })(value);

const schema = S.object({
  name: S.required(S.string()),
  count: S.required(S.number()),
  agree: S.required(S.boolean()),
  tags: S.array(S.string()),
  items: S.array(S.object({ label: S.required(S.string()), qty: S.required(S.parseNumber()) })),
  point: S.tuple([S.number(), S.number()] as const),
  address: S.optional(S.object({ city: S.required(S.string()), zip: S.optional(S.string()) })),
  meta: S.optional(own),
  payload: S.optional(S.parseJSON()),
});
type Values = S.InferSchemaType<typeof schema>;

const initialValues: Values = {
  name: 'Ada',
  count: 1,
  agree: false,
  tags: [],
  items: [{ label: 'a', qty: 1 }],
  point: [0, 0],
};

let consoleError: ReturnType<typeof spyOn<Console, 'error'>>;
beforeEach(() => {
  consoleError = spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  consoleError.mockRestore();
});

/** The form, with a count of the schema's runs. The counter says it wraps the schema, so the form can still ask it. */
const renderForm = (validationMode: 'live' | 'blur' = 'live') => {
  const run = mock((value: unknown, path?: string[]) => schema(value, path));
  const counted = S.withParts(run, { kind: 'wrapper', inner: schema });
  const onFieldChange = mock(() => {});
  const { result } = renderHook(() => useForm(counted, { initialValues, validationMode, onFieldChange }));
  return { result, run, onFieldChange };
};

/** The same form as renderForm's, with a validator of your own around the schema, which says nothing. */
const renderSilentForm = () => renderHook(() => useForm((value: unknown) => schema(value), { initialValues }));

/** A change event with the given target, as a binding's onChange takes it. */
const change = (target: Record<string, unknown>) => ({ target }) as never;

/**
 * A form whose `list` field the schema says is a list that may be left empty, as an empty optional field is, started
 * from any object, so `list` may hold anything.
 */
const listed = S.object({ list: S.emptyAsOptional(S.array(S.string())) });
const renderList = (values: object) => renderHook(() => useForm(listed, { initialValues: values }));

/** The same around a validator of your own, which says nothing. */
const silentListed = (value: unknown) => listed(value);
const renderSilentList = (values: object) => renderHook(() => useForm(silentListed, { initialValues: values }));

/** A list helper's write of the item `item`. */
type ListWrite = <T>(helpers: ArrayHelpers<T>, item: T) => void;

/**
 * Each helper that writes, with what it makes of a missing, `null` or empty-string field (undefined where it has
 * nothing to change in an empty list) and of `['a', 'b']`.
 */
const listWrites: ReadonlyArray<readonly [string, ListWrite, readonly string[] | undefined, readonly string[]]> = [
  ['push', (helpers, item) => helpers.push(item), ['x'], ['a', 'b', 'x']],
  ['insert', (helpers, item) => helpers.insert(0, item), ['x'], ['x', 'a', 'b']],
  ['remove', (helpers) => helpers.remove(0), undefined, ['b']],
  ['swap', (helpers) => helpers.swap(0, 1), undefined, ['b', 'a']],
  ['replace', (helpers, item) => helpers.replace(0, item), undefined, ['x', 'b']],
];

describe('a write to a field the schema doesn’t have', () => {
  test.each([
    ['nmae', 'a key no object lists'],
    ['address.cty', 'a key a nested object doesn’t list'],
    ['name.first', 'below a field that holds one value'],
    ['tags.0.x', 'below a list item that holds one value'],
    ['items.first', 'a segment under a list that isn’t an index'],
    ['items.0.nope', 'a key a list item doesn’t list'],
    ['point.2', 'a tuple index past its end'],
  ])('setFieldValue(%p) does nothing and logs once: %s', (path) => {
    const { result, run, onFieldChange } = renderForm();
    const before = result.current.values;

    act(() => result.current.setFieldValue(path, 'x', true));

    expect(result.current.values).toBe(before);
    expect(result.current.touched).toEqual({});
    expect(onFieldChange).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    expect(consoleError.mock.calls).toEqual([[refused(path)]]);

    act(() => result.current.setFieldValue(path, 'y'));
    expect(result.current.values).toBe(before);
    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  test('setFieldTouched is not refused: it marks the path touched, its check runs, and nothing is logged', () => {
    const { result, run } = renderForm('blur');

    act(() => result.current.setFieldTouched('nmae'));
    act(() => result.current.setFieldTouched('nmae', true, true));

    expect(result.current.touched).toEqual({ nmae: true });
    expect(run).toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('setValues drops each key the schema doesn’t have, at any depth, and applies the rest', () => {
    const { result } = renderForm();

    act(() =>
      result.current.setValues({ name: 'Grace', nmae: 1, address: { city: 'Oslo', cty: 'x' } } as never, false),
    );

    expect(result.current.values).toEqual({ ...initialValues, name: 'Grace', address: { city: 'Oslo' } });
    expect(consoleError.mock.calls).toEqual([[refused('nmae')], [refused('address.cty')]]);
  });

  test('setValues with nothing but keys the schema doesn’t have is setValues({}): no value changes', () => {
    const { result, run } = renderForm();

    act(() => result.current.setValues({ nmae: 1 } as never));

    expect(result.current.values).toEqual(initialValues);
    expect(result.current.isDirty).toBe(false);
    // as setValues({}) does in live mode, it checks the schema once
    expect(run).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls).toEqual([[refused('nmae')]]);
  });

  test('setValues keeps a value below a path the schema doesn’t speak for as it was given', () => {
    const { result } = renderForm();
    // Nothing below `meta` or `payload` can be refused, so the form doesn't look inside: not even at a value that
    // refers to itself, which the form stored before it could ask the schema
    const cyclic: Record<string, unknown> = { nmae: 1 };
    cyclic['self'] = cyclic;

    act(() => result.current.setValues({ meta: cyclic, payload: { a: { nmae: 1 } } } as never, false));

    expect<unknown>(result.current.values.meta).toBe(cyclic);
    expect<unknown>(result.current.values.payload).toEqual({ a: { nmae: 1 } });
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('setValues stores an object it keeps as it was given, and an array with what it holds', () => {
    const { result } = renderForm();
    const addr = { city: 'Oslo' };
    const rows = [{ label: 'x', qty: 1, nope: 2 }];

    act(() => result.current.setValues({ address: addr, items: rows }, false));

    expect(result.current.values.address).toBe(addr);
    expect(result.current.values.items).toBe(rows);
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('setValues takes a key as one key: one that holds a dot is stored when the schema lists it', () => {
    const dotted = S.object({ 'a.b': S.required(S.string()) });
    const { result } = renderHook(() => useForm(dotted, { initialValues: { 'a.b': '' } }));

    act(() => result.current.setValues({ 'a.b': 'x' }, false));

    expect(result.current.values).toEqual({ 'a.b': 'x' });
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('setValues drops a key that spells a path of the schema, as it is not a key the schema lists', () => {
    const { result } = renderForm();

    act(() => result.current.setValues({ 'address.city': 'X' } as never, false));

    expect(result.current.values).toEqual(initialValues);
    expect(consoleError.mock.calls).toEqual([[refused('address.city')]]);
  });

  test('setValues drops an empty key and logs it once', () => {
    const { result } = renderForm();

    act(() => result.current.setValues({ address: { '': 1 } } as never, false));
    act(() => result.current.setValues({ address: { '': 2 } } as never, false));

    // `address` lost the one key it was given, so it is dropped too: the values hold no `address`, as before
    expect(result.current.values).toEqual(initialValues);
    expect(Object.hasOwn(result.current.values, 'address')).toBe(false);
    expect(consoleError.mock.calls).toEqual([[refused('address.')]]);
  });

  test('setValues followed by setFieldValue at the same path logs the path once in all', () => {
    const { result } = renderForm();

    act(() => result.current.setValues({ address: { cty: 1 } } as never, false));
    act(() => result.current.setFieldValue('address.cty', 1, false));

    expect(consoleError.mock.calls).toEqual([[refused('address.cty')]]);
  });

  test('the same path in bracket notation, or with stray dots, is the same field: it is logged once', () => {
    const { result } = renderForm();

    for (const path of ['items[0].nope', 'items.0.nope', 'items.0.nope.', '.items[0].nope', 'items..0.nope']) {
      act(() => result.current.setFieldValue(path, 'x'));
    }
    for (const path of ['nmae', 'nmae.', '.nmae', 'nmae..']) act(() => result.current.setFieldValue(path, 'x'));

    expect(consoleError.mock.calls).toEqual([[refused('items[0].nope')], [refused('nmae')]]);
  });

  test('a key that holds a dot is a field of its own: its refusal is logged apart from the path it spells', () => {
    const { result } = renderForm();

    act(() => result.current.setFieldValue('address.cty', 'x'));
    act(() => result.current.setValues({ 'address.cty': 'x' } as never, false));

    expect(consoleError.mock.calls).toEqual([[refused('address.cty')], [refused('address.cty')]]);
  });

  test('each form logs a path once', () => {
    const first = renderForm();
    const second = renderForm();

    act(() => first.result.current.setFieldValue('nmae', 'x'));
    act(() => second.result.current.setFieldValue('nmae', 'x'));

    expect(consoleError).toHaveBeenCalledTimes(2);
  });

  test('a schema built anew on every render refuses the same, and still logs a path once', () => {
    const { result, rerender } = renderHook(() =>
      useForm(S.object({ name: S.required(S.string()) }), { initialValues: { name: '' } }),
    );

    act(() => result.current.setFieldValue('nmae', 'x', false));
    rerender();
    act(() => result.current.setFieldValue('nmae', 'y', false));
    act(() => result.current.setFieldValue('name', 'Ada', false));

    expect(result.current.values).toEqual({ name: 'Ada' });
    expect(consoleError.mock.calls).toEqual([[refused('nmae')]]);
  });

  test('a field added to the record of a schema after it was built is written, as the schema runs it', () => {
    const record: Record<string, S.Validator<unknown, unknown>> = { name: S.required(S.string()) };
    const user = S.object(record);
    record['email'] = S.optional(S.string());
    const { result } = renderHook(() => useForm(user, { initialValues: { name: 'Ada' } }));

    act(() => result.current.setFieldValue('email', 'ada@example.com', false));

    expect(result.current.values).toEqual({ name: 'Ada', email: 'ada@example.com' });
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('a field whose getter gives nothing is refused, as the schema skips it when it runs', () => {
    const later: { nickname?: S.Validator<unknown, string | undefined> } = {};
    const user = S.object({
      name: S.required(S.string()),
      get nickname(): S.Validator<unknown, string | undefined> {
        // Typed as the validator it will be: until it is assigned, it is undefined
        return later.nickname as never;
      },
    });
    const { result } = renderHook(() => useForm(user, { initialValues: { name: 'Ada' } }));
    const before = result.current.values;

    act(() => result.current.setFieldValue('nickname', 'A', false));
    expect(result.current.values).toBe(before);
    expect(consoleError.mock.calls).toEqual([[refused('nickname')]]);

    later.nickname = S.optional(S.string());
    act(() => result.current.setFieldValue('nickname', 'A', false));
    expect(result.current.values).toEqual({ name: 'Ada', nickname: 'A' });
  });

  test('a line logged stays logged through resetForm()', () => {
    const { result } = renderForm();

    act(() => result.current.setFieldValue('nmae', 'x'));
    act(() => result.current.resetForm());
    act(() => result.current.setFieldValue('nmae', 'y'));

    expect(consoleError.mock.calls).toEqual([[refused('nmae')]]);
  });

  test('a line logged stays logged through a resetKey change', () => {
    const { result, rerender } = renderHook(({ resetKey }) => useForm(schema, { initialValues, resetKey }), {
      initialProps: { resetKey: 'first' },
    });

    act(() => result.current.setFieldValue('nmae', 'x'));
    rerender({ resetKey: 'second' });
    act(() => result.current.setFieldValue('nmae', 'y'));

    expect(consoleError.mock.calls).toEqual([[refused('nmae')]]);
  });

  test('a refused write made inside onFieldChange leaves the write that caused it, and the others, in place', () => {
    const run = mock((value: unknown, path?: string[]) => schema(value, path));
    const counted = S.withParts(run, { kind: 'wrapper', inner: schema });
    const { result } = renderHook(() =>
      useForm(counted, {
        initialValues,
        onFieldChange: (field) => {
          if (field !== 'name') return;
          result.current.setFieldValue('nmae', 1);
          result.current.setFieldValue('count', 2);
        },
      }),
    );

    act(() => result.current.setFieldValue('name', 'Grace'));

    expect(result.current.values).toEqual({ ...initialValues, name: 'Grace', count: 2 });
    // one pass for the whole call, as before
    expect(run).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls).toEqual([[refused('nmae')]]);
  });

  test('setValues drops a __proto__ key from parsed JSON, and changes no prototype', () => {
    const { result } = renderForm();
    const parsed: unknown = JSON.parse('{"__proto__": {"polluted": true}, "name": "Grace"}');

    act(() => result.current.setValues(parsed as never, false));

    expect(result.current.values).toEqual({ ...initialValues, name: 'Grace' });
    expect(Object.getPrototypeOf(result.current.values)).toBe(Object.prototype);
    expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
    expect(consoleError.mock.calls).toEqual([[refused('__proto__')]]);
  });

  test('a server error on a path the schema doesn’t have is still placed: it is no write to the values', () => {
    const { result } = renderForm();

    act(() => result.current.setServerErrors([{ path: ['nmae'], message: 'Unknown on the server' }]));

    expect(result.current.serverErrors).toEqual({ nmae: 'Unknown on the server' });
    expect(result.current.touched).toEqual({ nmae: true });
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('every member that writes follows', () => {
  type Form = ReturnType<typeof renderForm>['result']['current'];
  const nope = 'nope' as never;

  test.each<[string, (form: Form) => { onChange: (event: never) => void; onBlur: () => void }, never]>([
    ['getFieldProps', (form) => form.getFieldProps(nope), change({ value: 'x' })],
    ['getSelectFieldProps', (form) => form.getSelectFieldProps(nope), change({ value: 'x' })],
    ['getCheckboxProps', (form) => form.getCheckboxProps(nope), change({ checked: true })],
    ['getSwitchProps', (form) => form.getSwitchProps(nope), change({ checked: true })],
    ['getSliderProps', (form) => form.getSliderProps(nope), change({ value: '3' })],
    ['getCheckboxGroupOptionProps', (form) => form.getCheckboxGroupOptionProps(nope, 'a'), change({ checked: true })],
    ['getFileFieldProps', (form) => form.getFileFieldProps(nope), change({ files: [], multiple: false })],
    ['getRadioGroupOptionProps', (form) => form.getRadioGroupOptionProps(nope, 'a'), change({ checked: true })],
  ])(
    '%s: a change on a path the schema doesn’t have does nothing, and a blur marks it touched',
    (_name, bind, event) => {
      const { result, onFieldChange } = renderForm();
      const before = result.current.values;

      act(() => bind(result.current).onChange(event));

      expect(result.current.values).toBe(before);
      expect(result.current.touched).toEqual({});
      expect(onFieldChange).not.toHaveBeenCalled();
      expect(consoleError.mock.calls).toEqual([[refused('nope')]]);

      // A touch changes no value, so the schema doesn't refuse it
      act(() => bind(result.current).onBlur());

      expect(result.current.values).toBe(before);
      expect(result.current.touched).toEqual({ nope: true });
      expect(consoleError).toHaveBeenCalledTimes(1);
    },
  );

  test('the list helpers of a list the schema doesn’t have do nothing', () => {
    const { result } = renderForm();
    const before = result.current.values;

    act(() => result.current.arrayHelpers(nope).push('x'));
    act(() => result.current.arrayHelpers(nope).insert(0, 'x'));

    expect(result.current.values).toBe(before);
    expect(consoleError.mock.calls).toEqual([[refused('nope')]]);
  });

  test('each list helper is refused for a list the values hold and the schema doesn’t have', () => {
    // A stray key can come in with initialValues. Whether a write is refused comes from the schema alone.
    const { result } = renderHook(() =>
      useForm(schema, { initialValues: { ...initialValues, extras: ['a', 'b'] } as never }),
    );
    const before = result.current.values;
    const extras = () => result.current.arrayHelpers('extras' as never);

    act(() => extras().push('c'));
    act(() => extras().insert(0, 'c'));
    act(() => extras().remove(0));
    act(() => extras().swap(0, 1));
    act(() => extras().replace(0, 'c'));

    expect(result.current.values).toBe(before);
    expect<unknown>(result.current.values).toEqual({ ...initialValues, extras: ['a', 'b'] });
    expect(consoleError.mock.calls).toEqual([[refused('extras')]]);
  });

  test('a list helper’s binding on a field its item doesn’t have does nothing', () => {
    const { result } = renderForm();
    const before = result.current.values;

    act(() =>
      result.current
        .arrayHelpers('items')
        .getFieldProps(0, nope)
        .onChange(change({ value: 'x' })),
    );

    expect(result.current.values).toBe(before);
    expect(consoleError.mock.calls).toEqual([[refused('items.0.nope')]]);
  });

  test('the list helpers of a list the schema has still write', () => {
    const { result } = renderForm();

    act(() => result.current.arrayHelpers('tags').push('a'));
    act(() =>
      result.current
        .arrayHelpers('items')
        .getFieldProps(0, 'label')
        .onChange(change({ value: 'b' })),
    );

    expect(result.current.values.tags).toEqual(['a']);
    expect(result.current.values.items[0]?.label).toBe('b');
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('setValues and a plain object that loses every key it was given to refusals', () => {
  // It is dropped with them, at any depth, so the field keeps what it held
  const nested = S.object({
    a: S.optional(S.object({ b: S.optional(S.object({ c: S.optional(S.string()) })) })),
    prefs: S.optional(S.object({ theme: S.optional(S.string()) }, { strict: false })),
  });

  test('a field that holds one value keeps it, and the refused key is logged', () => {
    const { result } = renderForm();

    act(() => result.current.setValues({ name: { first: 'A' } } as never, false));

    expect(result.current.values.name).toBe('Ada');
    expect(consoleError.mock.calls).toEqual([[refused('name.first')]]);
  });

  test('a call that loses every key it was given changes nothing, so onValuesChange isn’t called', () => {
    const onValuesChange = mock(() => {});
    const { result } = renderHook(() => useForm(schema, { initialValues, onValuesChange }));
    const before = result.current.values;
    // What the mount called
    const calls = onValuesChange.mock.calls.length;

    act(() => result.current.setValues({ nmae: 'y' } as never, false));

    expect(result.current.values).toBe(before);
    expect(onValuesChange).toHaveBeenCalledTimes(calls);
    expect(consoleError.mock.calls).toEqual([[refused('nmae')]]);
  });

  test('a field that holds a list keeps it', () => {
    const { result } = renderHook(() => useForm(schema, { initialValues: { ...initialValues, tags: ['a'] } }));

    act(() => result.current.setValues({ tags: { first: 1 } } as never, false));

    expect(result.current.values.tags).toEqual(['a']);
    expect(consoleError.mock.calls).toEqual([[refused('tags.first')]]);
  });

  test('an object field the values don’t hold stays out of them', () => {
    const { result } = renderForm();

    act(() => result.current.setValues({ address: { cty: 'x' } } as never, false));

    expect(Object.hasOwn(result.current.values, 'address')).toBe(false);
    expect(result.current.values).toEqual(initialValues);
  });

  test('an object field the values hold keeps what it held, and a key it keeps is applied', () => {
    const { result } = renderHook(() =>
      useForm(schema, { initialValues: { ...initialValues, address: { city: 'Oslo' } } }),
    );

    act(() => result.current.setValues({ address: { cty: 'x' } } as never, false));
    expect(result.current.values.address).toEqual({ city: 'Oslo' });

    act(() => result.current.setValues({ address: { cty: 'x', city: 'Rome' } } as never, false));
    expect(result.current.values.address).toEqual({ city: 'Rome' });
  });

  test('at any depth: the inner object is dropped, then the one that held it', () => {
    const { result } = renderHook(() => useForm(nested, { initialValues: {} }));

    act(() => result.current.setValues({ a: { b: { nope: 1 } } } as never, false));

    expect(result.current.values).toEqual({});
    expect(consoleError.mock.calls).toEqual([[refused('a.b.nope')]]);
  });

  test('an object given empty is applied as before', () => {
    const { result } = renderForm();

    act(() => result.current.setValues({ address: {} }, false));

    expect<unknown>(result.current.values.address).toEqual({});
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('a key the schema doesn’t speak for is kept, so an object that holds one is applied', () => {
    const { result } = renderHook(() => useForm(nested, { initialValues: {} }));

    // `theme.x` is below a string; `extra` is a key of an object that isn't strict
    act(() => result.current.setValues({ prefs: { theme: { x: 1 }, extra: 1 } } as never, false));

    expect<unknown>(result.current.values).toEqual({ prefs: { extra: 1 } });
    expect(consoleError.mock.calls).toEqual([[refused('prefs.theme.x')]]);
  });
});

describe('setValues needs an object of values', () => {
  /** The form, with a count of the validator's runs and of onValuesChange's calls. */
  const renderCounted = (says: boolean) => {
    const run = mock((value: unknown, path?: string[]) => schema(value, path));
    const validator = says ? S.withParts(run, { kind: 'wrapper', inner: schema }) : run;
    const onValuesChange = mock(() => {});
    const { result } = renderHook(() => useForm(validator, { initialValues, onValuesChange }));
    return { result, run, onValuesChange };
  };

  const schemas = [
    ['a railway schema', true],
    ['a validator that says nothing', false],
  ] as const;

  test.each(schemas)(
    'with %s, null, undefined, a primitive, a list or a function changes nothing and logs once',
    (_name, says) => {
      const { result, run, onValuesChange } = renderCounted(says);
      const before = result.current.values;
      // What the mount called
      const calls = onValuesChange.mock.calls.length;

      for (const given of [null, undefined, 'abc', 5, true, 1n, Symbol('x'), [1, 2], () => ({ name: 'Grace' })]) {
        act(() => result.current.setValues(given as never, true));
      }

      expect(result.current.values).toBe(before);
      expect(run).not.toHaveBeenCalled();
      expect(onValuesChange).toHaveBeenCalledTimes(calls);
      expect(consoleError.mock.calls).toEqual([[notValues]]);
    },
  );

  test.each(schemas)('with %s, a class instance’s own fields are applied, and nothing is logged', (_name, says) => {
    class Patch {
      name = 'Grace';
    }
    const { result } = renderCounted(says);

    act(() => result.current.setValues(new Patch() as never, false));

    expect(result.current.values.name).toBe('Grace');
    expect(consoleError).not.toHaveBeenCalled();
  });

  test.each(schemas)(
    'with %s, a value the form treats as one value changes nothing and logs once, whatever fields it holds',
    (_name, says) => {
      const { result, run } = renderCounted(says);
      const before = result.current.values;
      const coded = Object.assign(new Error('Card declined'), { name: 'Grace' });

      for (const given of [
        new Map([['name', 'Grace']]),
        new Set(['name']),
        new Date(),
        /a/,
        coded,
        new Uint8Array([1]),
        new (class NoFields {})(),
      ]) {
        act(() => result.current.setValues(given as never, true));
      }

      expect(result.current.values).toBe(before);
      expect(run).not.toHaveBeenCalled();
      expect(consoleError.mock.calls).toEqual([[notValues]]);
    },
  );

  test('each form logs its own line', () => {
    const first = renderCounted(true);
    const second = renderCounted(true);

    act(() => first.result.current.setValues(null as never));
    act(() => second.result.current.setValues(null as never));

    expect(consoleError.mock.calls).toEqual([[notValues], [notValues]]);
  });
});

describe('a touch is never refused by the schema: it changes no value', () => {
  test('a touch at a path a cross-field rule places its error at runs the check and shows the error', () => {
    const range = S.chain(
      S.object({ start: S.required(S.number()), end: S.required(S.number()) }),
      S.refineAt<{ start: number; end: number }>('range', (value) => value.start <= value.end, 'End before start'),
    );
    const { result } = renderHook(() =>
      useForm(range, { initialValues: { start: 2, end: 1 }, validationMode: 'blur' }),
    );

    act(() => result.current.setFieldTouched('range', true, true));

    expect(result.current.touched).toEqual({ range: true });
    expect(result.current.getFieldError('range' as never)).toBe('End before start');
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('setFieldTouched at a field the schema doesn’t have marks it touched, and nothing is logged', () => {
    const { result } = renderForm();
    const before = result.current.values;

    act(() => result.current.setFieldTouched('nmae'));

    expect(result.current.values).toBe(before);
    expect(result.current.touched).toEqual({ nmae: true });
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('a path that names no field is still ignored, with the empty-path line', () => {
    const { result } = renderForm();

    act(() => result.current.setFieldTouched(''));
    act(() => result.current.setFieldTouched(undefined as never));

    expect(result.current.touched).toEqual({});
    expect(consoleError.mock.calls).toEqual([[noPath]]);
  });
});

describe('a write the schema doesn’t refuse', () => {
  test.each([
    ['address.city', 'a field under an object that isn’t there yet'],
    ['items.0.label', 'a field inside a list item'],
    ['items[0].label', 'the same in bracket notation'],
    ['items.4.label', 'a list item at any index'],
    ['point.1', 'a tuple item'],
    ['tags.3', 'a list item'],
    ['meta.anything', 'below a validator of your own'],
    ['payload.a.b', 'below parsed JSON'],
  ])('setFieldValue(%p) is stored: %s', (path) => {
    const { result } = renderForm();
    const before = result.current.values;

    act(() => result.current.setFieldValue(path, 'x', false));

    expect(result.current.values).not.toBe(before);
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('another key of an object that isn’t strict is stored', () => {
    const loose = S.object({ name: S.required(S.string()) }, { strict: false });
    const { result } = renderHook(() => useForm(loose, { initialValues: { name: '' } }));

    act(() => result.current.setFieldValue('extra', 1, false));

    expect<unknown>(result.current.values).toEqual({ name: '', extra: 1 });
    expect(consoleError).not.toHaveBeenCalled();
  });

  test.each([
    ['a Zod schema', z.object({ name: z.string() })],
    ['a Valibot schema', v.object({ name: v.string() })],
    ['an ArkType schema', type({ name: 'string' })],
    ['a validator of your own', (value: unknown) => S.object({ name: S.string() })(value)],
  ])('with %s every write is stored, as before', (_name, silent) => {
    const { result } = renderHook(() => useForm(silent, { initialValues: { name: '' } }));

    act(() => result.current.setFieldValue('nmae', 1, false));
    act(() => result.current.setFieldTouched('nmae', true, false));
    act(() => result.current.setValues({ other: 2 } as never, false));

    expect<unknown>(result.current.values).toEqual({ name: '', nmae: 1, other: 2 });
    expect(result.current.touched).toEqual({ nmae: true });
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('the schema of the latest render decides', () => {
    const narrow = S.object({ name: S.required(S.string()) });
    const wide = S.object({ name: S.required(S.string()), extra: S.optional(S.number()) });
    const { result, rerender } = renderHook(
      ({ current }: { current: S.Validator<unknown, { name: string; extra?: number | undefined }> }) =>
        useForm(current, { initialValues: { name: '' } }),
      { initialProps: { current: narrow } },
    );

    act(() => result.current.setFieldValue('extra', 1, false));
    expect(result.current.values).toEqual({ name: '' });

    rerender({ current: wide });
    act(() => result.current.setFieldValue('extra', 1, false));
    expect(result.current.values).toEqual({ name: '', extra: 1 });
  });
});

describe('a path the types offer below a field that holds one value', () => {
  test('home.href, below parseURL() holding a URL string, is refused and logged once, and the string is kept', () => {
    const urlSchema = S.object({ home: S.required(S.parseURL()) });
    const { result } = renderHook(() => useForm(urlSchema, { initialValues: { home: 'https://a.test/' } as never }));

    act(() => result.current.getFieldProps('home.href').onChange({ target: { value: 'x' } } as never));
    act(() => result.current.getFieldProps('home.href').onChange({ target: { value: 'y' } } as never));

    expect<unknown>(result.current.values).toEqual({ home: 'https://a.test/' });
    expect(consoleError.mock.calls).toEqual([[refused('home.href')]]);
  });

  test('f.a, below a string that is transformed into an object, is refused and logged once, and the string is kept', () => {
    const parsed = S.chain(
      S.string(),
      S.transform<string, { a: string }>((text) => ({ a: text })),
      S.object({ a: S.required(S.string()) }),
    );
    const jsonSchema = S.object({ f: S.required(parsed) });
    const { result } = renderHook(() => useForm(jsonSchema, { initialValues: { f: '{"a":"x"}' } as never }));

    act(() => result.current.getFieldProps('f.a').onChange({ target: { value: 'y' } } as never));

    expect<unknown>(result.current.values).toEqual({ f: '{"a":"x"}' });
    expect(consoleError.mock.calls).toEqual([[refused('f.a')]]);
  });
});

describe('a write below a field the form can’t say holds one value', () => {
  test('a parseString() field holding a list can write a row, and nothing is logged', () => {
    const tagsSchema = S.object({ tags: S.required(S.parseString()) });
    const { result } = renderHook(() => useForm(tagsSchema, { initialValues: { tags: ['a', 'b'] } as never }));

    act(() => result.current.setFieldValue('tags.0', 'z', false));

    expect<unknown>(result.current.values).toEqual({ tags: ['z', 'b'] });
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('setValues and a key named __proto__', () => {
  test('setValues ignores it in what it is given, and stores the rest', () => {
    // A validator that says nothing, so the form's own merge is what drops the key
    const { result } = renderHook(() => useForm(silent, { initialValues: { name: 'x' } }));
    const parsed: unknown = JSON.parse('{"__proto__":{"x":1},"name":"Ada"}');

    act(() => result.current.setValues(parsed as never, false));

    expect(result.current.values.name).toBe('Ada');
    expect(Object.hasOwn(result.current.values, '__proto__')).toBe(false);
    expect(Object.getPrototypeOf(result.current.values)).toBe(Object.prototype);
    expect(Object.hasOwn(Object.prototype, 'x')).toBe(false);
  });
});

describe('a write with an empty path', () => {
  test.each([
    ['a validator that says nothing', () => renderHook(() => useForm(silent, { initialValues: { name: '' } }))],
    ['a railway schema', () => renderHook(() => useForm(schema, { initialValues }))],
  ])('with %s, setFieldValue and setFieldTouched change nothing and log once', (_name, render) => {
    const { result } = render();
    const before = result.current.values;

    act(() => result.current.setFieldValue('', 'x', true));
    act(() => result.current.setFieldValue('.', 'y'));
    act(() => result.current.setFieldTouched(''));
    act(() => result.current.setFieldTouched('.', true, true));

    expect(result.current.values).toBe(before);
    expect(result.current.touched).toEqual({});
    expect(consoleError.mock.calls).toEqual([[noPath]]);
  });

  test('onFieldChange isn’t called and no check starts', () => {
    const onFieldChange = mock(() => {});
    const run = mock((value: unknown) => silent(value));
    const { result } = renderHook(() => useForm(run, { initialValues: { name: '' }, onFieldChange }));

    act(() => result.current.setFieldValue('', 'x', true));

    expect(onFieldChange).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  test('its line is logged apart from the refused paths: no path suppresses it, and it suppresses none', () => {
    // A path that spells the line, and an empty key, which setValues refuses as a key like any other
    const emptyFirst = renderHook(() => useForm(schema, { initialValues }));
    act(() => emptyFirst.result.current.setFieldValue('', 'x'));
    act(() => emptyFirst.result.current.setFieldValue(noPath, 'x'));
    act(() => emptyFirst.result.current.setValues({ '': 1 } as never, false));

    expect(consoleError.mock.calls).toEqual([[noPath], [refused(noPath)], [refused('')]]);

    consoleError.mockClear();
    const pathFirst = renderHook(() => useForm(schema, { initialValues }));
    act(() => pathFirst.result.current.setFieldValue(noPath, 'x'));
    act(() => pathFirst.result.current.setValues({ '': 1 } as never, false));
    act(() => pathFirst.result.current.setFieldValue('', 'x'));

    expect(consoleError.mock.calls).toEqual([[refused(noPath)], [refused('')], [noPath]]);
  });

  test.each(listWrites)('arrayHelpers("").%s changes nothing and logs the same line, once per form', (_name, write) => {
    for (const render of [renderList, renderSilentList]) {
      consoleError.mockClear();
      const { result } = render({ list: ['a', 'b'] });
      const before = result.current.values;

      act(() => write(result.current.arrayHelpers('' as never), 'x'));
      act(() => write(result.current.arrayHelpers('.' as never), 'x'));

      // The helper refuses the write itself: remove, swap and replace would write nothing on an empty list anyway
      expect(result.current.values).toBe(before);
      expect(consoleError.mock.calls).toEqual([[noPath]]);

      // A write with an empty path shares the line, logged once per form
      act(() => result.current.setFieldValue('', 'x'));
      expect(consoleError.mock.calls).toEqual([[noPath]]);
    }
  });
});

describe('a path that isn’t a string, which only untyped code passes', () => {
  // It names no field, so the form takes it as an empty path. The form's types reject such a path.
  const notStrings: readonly unknown[] = [undefined, null, 0, {}];

  test.each([undefined, null, 0, {}])(
    'getFieldProps and arrayHelpers read %p as no path, and the form renders',
    (path) => {
      const render = () =>
        renderHook(() => {
          const form = useForm(schema, { initialValues });
          return { props: form.getFieldProps(path as never), helpers: form.arrayHelpers(path as never) };
        });

      expect(render).not.toThrow();
    },
  );

  test('setFieldValue and setFieldTouched change nothing, and log the empty-path line once per form', () => {
    const { result, run, onFieldChange } = renderForm();
    const before = result.current.values;

    for (const path of notStrings) {
      act(() => result.current.setFieldValue(path as never, 'x', true));
      act(() => result.current.setFieldTouched(path as never, true, true));
    }

    expect(result.current.values).toBe(before);
    expect(result.current.touched).toEqual({});
    expect(onFieldChange).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    expect(consoleError.mock.calls).toEqual([[noPath]]);

    // Another form logs its own line
    const other = renderForm();
    act(() => other.result.current.setFieldValue(undefined as never, 'x'));
    expect(consoleError.mock.calls).toEqual([[noPath], [noPath]]);
  });

  test('a symbol throws nowhere, and an id made of a path and an option takes nothing from a path that isn’t a string', () => {
    const { result } = renderForm();
    const sym = Symbol('path');

    expect(result.current.getCheckboxGroupOptionProps(sym as never, 'a').id).toBe('-a');
    expect(result.current.getRadioGroupOptionProps(sym as never, 'a').id).toBe('-a');
    expect(result.current.getFieldId(sym as never, 'o')).toBe('-o');
    // With no option, getFieldId gives back the path as given
    expect<unknown>(result.current.getFieldId(sym as never)).toBe(sym);
    for (const path of notStrings) expect(result.current.getFieldId(path as never, 'o')).toBe('-o');
  });

  type Form = ReturnType<typeof renderForm>['result']['current'];
  test.each<[string, (form: Form, path: never) => { onChange: (event: never) => void; onBlur: () => void }, never]>([
    ['getFieldProps', (form, path) => form.getFieldProps(path), change({ value: 'x' })],
    ['getSelectFieldProps', (form, path) => form.getSelectFieldProps(path), change({ value: 'x' })],
    ['getCheckboxProps', (form, path) => form.getCheckboxProps(path), change({ checked: true })],
    ['getSwitchProps', (form, path) => form.getSwitchProps(path), change({ checked: true })],
    ['getSliderProps', (form, path) => form.getSliderProps(path), change({ value: '3' })],
    [
      'getCheckboxGroupOptionProps',
      (form, path) => form.getCheckboxGroupOptionProps(path, 'a'),
      change({ checked: true }),
    ],
    ['getFileFieldProps', (form, path) => form.getFileFieldProps(path), change({ files: [], multiple: false })],
    ['getRadioGroupOptionProps', (form, path) => form.getRadioGroupOptionProps(path, 'a'), change({ checked: true })],
  ])(
    '%s renders, and its onChange and onBlur change nothing and log the empty-path line once',
    (_name, bind, event) => {
      const { result, onFieldChange } = renderForm();
      const before = result.current.values;

      for (const path of notStrings) {
        act(() => bind(result.current, path as never).onChange(event));
        act(() => bind(result.current, path as never).onBlur());
      }

      expect(result.current.values).toBe(before);
      expect(result.current.touched).toEqual({});
      expect(onFieldChange).not.toHaveBeenCalled();
      expect(consoleError.mock.calls).toEqual([[noPath]]);
    },
  );

  test('an array helper reads as for an empty path, and its writes, and its bindings’ writes, change nothing', () => {
    for (const render of [renderForm, renderSilentForm]) {
      consoleError.mockClear();
      const { result } = render();
      const before = result.current.values;

      for (const path of notStrings) {
        const helpers = () => result.current.arrayHelpers(path as never);
        expect<unknown>(helpers().values).toEqual([]);
        expect(helpers().getFieldError(0, 'label' as never)).toBeUndefined();
        for (const [, write] of listWrites) act(() => write(helpers(), 'x'));
        act(() =>
          helpers()
            .getFieldProps(0, 'label' as never)
            .onChange(change({ value: 'x' })),
        );
        act(() =>
          helpers()
            .getCheckboxProps(0, 'label' as never)
            .onBlur(),
        );
      }
      // A sub-field that is neither a string, which is a path, nor a number or a bigint, which names an index when it
      // is a whole number from 0 up, names no field either, and logs the empty-path line
      for (const sub of [undefined, null, {}, Symbol('sub')]) {
        const items = () => result.current.arrayHelpers('items');
        expect(items().getFieldError(0, sub as never)).toBeUndefined();
        act(() =>
          items()
            .getFieldProps(0, sub as never)
            .onChange(change({ value: 'x' })),
        );
        act(() =>
          items()
            .getFieldProps(0, sub as never)
            .onBlur(),
        );
      }

      expect(result.current.values).toBe(before);
      expect(result.current.touched).toEqual({});
      expect(consoleError.mock.calls).toEqual([[noPath]]);
    }
  });

  test('mixed with writes to an empty path, the line is logged once in all', () => {
    const { result } = renderForm();

    act(() => result.current.setFieldValue('', 'x'));
    for (const path of notStrings) {
      act(() => result.current.setFieldValue(path as never, 'x'));
      act(() => result.current.getFieldProps(path as never).onBlur());
      act(() => result.current.arrayHelpers(path as never).push('x'));
    }
    act(() => result.current.setFieldTouched('.'));

    expect(consoleError.mock.calls).toEqual([[noPath]]);
  });
});

describe('a read with a path that names no field reads as a field that isn’t there', () => {
  // No segment, or not a string. The form's types reject the last.
  const noField: readonly unknown[] = ['', '.', undefined];
  type Form = ReturnType<typeof renderForm>['result']['current'];
  /** What a binding reads: its props without the handlers, and without the id and name, which echo the path given. */
  const readOf = (props: object) =>
    Object.fromEntries(
      Object.entries(props).filter(([key, value]) => typeof value !== 'function' && key !== 'id' && key !== 'name'),
    );

  // On this form, reading the whole of the values would show in each of these: the radio's option is what the values
  // read as text, so it would be checked
  test.each<[string, (form: Form, path: never) => object]>([
    ['getFieldProps', (form, path) => form.getFieldProps(path)],
    ['getSelectFieldProps', (form, path) => form.getSelectFieldProps(path)],
    ['getCheckboxProps', (form, path) => form.getCheckboxProps(path)],
    ['getSwitchProps', (form, path) => form.getSwitchProps(path)],
    ['getRadioGroupOptionProps', (form, path) => form.getRadioGroupOptionProps(path, '[object Object]')],
  ])('%s reads as for a field the values don’t hold', (_name, bind) => {
    const { result } = renderForm();
    const missing = readOf(bind(result.current, 'nope' as never));

    for (const path of noField) expect([path, readOf(bind(result.current, path as never))]).toEqual([path, missing]);
  });

  // These read the same whether they read a missing field or the whole of the values: a slider takes an object as 0,
  // a checkbox group as no list, and a file input reads nothing
  test.each<[string, (form: Form, path: never) => object]>([
    ['getSliderProps', (form, path) => form.getSliderProps(path)],
    ['getCheckboxGroupOptionProps', (form, path) => form.getCheckboxGroupOptionProps(path, 'a')],
    ['getFileFieldProps', (form, path) => form.getFileFieldProps(path)],
  ])('%s renders the props it renders for a field the values don’t hold', (_name, bind) => {
    const { result } = renderForm();
    const missing = readOf(bind(result.current, 'nope' as never));

    for (const path of noField) expect([path, readOf(bind(result.current, path as never))]).toEqual([path, missing]);
  });

  test('getFieldError reads an error there only when the form keeps one under that path', async () => {
    // A form with errors, none under an empty path: a failed submit, and a whole-form server error
    const { result } = renderHook(() => useForm(schema, { initialValues: { ...initialValues, count: 'x' } as never }));
    await act(async () => {
      await result.current.handleSubmit();
    });
    act(() => result.current.setServerErrors([{ path: [], message: 'Service unavailable' }]));
    expect(result.current.getFieldError('count')).toBeDefined();

    // No segment, and any path that isn't a string
    for (const path of [...noField, null, 0, {}]) expect(result.current.getFieldError(path as never)).toBeUndefined();

    // A form with one: a field validator keyed '', which the types reject
    const keyed = renderHook(() => useForm(schema, { initialValues, fieldValidators: { '': () => 'Whole' } as never }));
    await act(async () => {
      await keyed.result.current.handleSubmit();
    });

    expect(keyed.result.current.getFieldError('' as never)).toBe('Whole');
    // A path that isn't a string is an empty path
    expect(keyed.result.current.getFieldError(undefined as never)).toBe('Whole');
  });

  test('an item binding that names no field has no error, though the form keeps one under the empty path', async () => {
    const { result } = renderHook(() =>
      useForm(schema, { initialValues, fieldValidators: { '': () => 'Whole' } as never }),
    );
    await act(async () => {
      await result.current.handleSubmit();
    });
    // The form's own getFieldError reads the error kept under the empty path
    expect(result.current.getFieldError('' as never)).toBe('Whole');

    // A list path that names no field
    for (const path of noField) {
      expect([path, result.current.arrayHelpers(path as never).getFieldError(0, 'label' as never)]).toEqual([
        path,
        undefined,
      ]);
    }
    // A sub-field that names nothing
    for (const sub of [undefined, null, {}]) {
      expect([sub, result.current.arrayHelpers('items').getFieldError(0, sub as never)]).toEqual([sub, undefined]);
    }
  });

  test('an item binding whose index, or number sub-field, is no whole number from 0 up has no error either', async () => {
    const { result } = renderHook(() =>
      useForm(schema, { initialValues, fieldValidators: { '': () => 'Whole' } as never }),
    );
    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.getFieldError('' as never)).toBe('Whole');

    expect(result.current.arrayHelpers('items').getFieldError(-1, 'label')).toBeUndefined();
    // The types take a sub-field as a string
    expect(result.current.arrayHelpers('items').getFieldError(0, 1.5 as never)).toBeUndefined();
  });

  test('an array helper’s values is an empty list', () => {
    const { result } = renderForm();

    for (const path of noField) expect([path, result.current.arrayHelpers(path as never).values]).toEqual([path, []]);
  });

  test('the item bindings of such an array helper read blank, and their writes change nothing and log once', () => {
    for (const render of [renderForm, renderSilentForm]) {
      consoleError.mockClear();
      const { result } = render();
      const before = result.current.values;
      const missing = readOf(result.current.getFieldProps('nope' as never));

      for (const path of noField) {
        const helpers = () => result.current.arrayHelpers(path as never);
        expect([path, readOf(helpers().getFieldProps(0, 'label' as never))]).toEqual([path, missing]);
        expect(helpers().getCheckboxProps(0, 'label' as never).checked).toBe(false);
        act(() =>
          helpers()
            .getFieldProps(0, 'label' as never)
            .onChange(change({ value: 'x' })),
        );
        act(() =>
          helpers()
            .getFieldProps(0, 'label' as never)
            .onBlur(),
        );
      }

      // Not written to a top-level field named 0, as `.0.label` would spell it
      expect(result.current.values).toBe(before);
      expect(Object.hasOwn(result.current.values, '0')).toBe(false);
      expect(result.current.touched).toEqual({});
      expect(consoleError.mock.calls).toEqual([[noPath]]);
    }
  });
});

describe('a field validator keyed by an empty path reads the whole of the values, as before', () => {
  // The types reject such a key, and a dependency on it
  const named = S.object({ name: S.required(S.string()), other: S.optional(S.string()) });

  test('it, and a withDeps that lists it, receive the values, and their errors clear once the values change', async () => {
    const received: unknown[] = [];
    const listed: unknown[] = [];
    const fieldValidators = {
      '': (value: unknown) => {
        received.push(value);
        return 'Whole';
      },
      other: withDeps<Record<string, unknown>, unknown, readonly ['']>([''], (_value, depValues) => {
        listed.push(depValues['']);
        return 'Other';
      }),
    };
    const { result } = renderHook(() =>
      useForm(named, { initialValues: { name: 'Ada' }, fieldValidators: fieldValidators as never }),
    );

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(received.at(-1)).toEqual({ name: 'Ada' });
    expect(listed.at(-1)).toEqual({ name: 'Ada' });
    expect(result.current.fieldErrors).toEqual({ '': 'Whole', other: 'Other' });
    expect(result.current.getFieldError('' as never)).toBe('Whole');

    act(() => result.current.setFieldValue('name', 'Bob', false));

    // The values they read changed, so their errors no longer describe them
    expect(result.current.fieldErrors).toEqual({});
    // A binding still reads an empty path as a field that isn't there
    expect(result.current.getFieldProps('' as never).value).toBe('');
    expect(result.current.arrayHelpers('' as never).values).toEqual([]);
  });

  test('a withDeps that lists a path that isn’t a string gets the whole values under that key, and nothing throws', async () => {
    let got: Record<string, unknown> = {};
    const fieldValidators = {
      other: withDeps<Record<string, unknown>, unknown, readonly string[]>(
        [undefined, null, 5] as never,
        (_value, depValues) => {
          got = { ...depValues };
          return 'Other';
        },
      ),
    };
    const { result } = renderHook(() =>
      useForm(named, { initialValues: { name: 'Ada' }, fieldValidators: fieldValidators as never }),
    );

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(got).toEqual({ undefined: { name: 'Ada' }, null: { name: 'Ada' }, 5: { name: 'Ada' } });
    expect(result.current.fieldErrors).toEqual({ other: 'Other' });
  });

  test('in live mode, a withDeps that lists it shows its error once the schema check it waits on lands', () => {
    const fieldValidators = { other: withDeps<Record<string, unknown>, unknown, readonly ['']>([''], () => 'Other') };
    const { result } = renderHook(() =>
      useForm(named, { initialValues: { name: 'Ada' }, fieldValidators: fieldValidators as never }),
    );

    act(() => result.current.setFieldValue('other', 'x'));

    expect(result.current.fieldErrors).toEqual({ other: 'Other' });
  });

  test('in live mode, a withDeps that lists it, held back by a schema error, runs once that error is gone', () => {
    let failOther = true;
    const gated = S.chain(
      named,
      S.refineAt<S.InferSchemaType<typeof named>>('other', () => !failOther, 'Taken'),
    );
    const fieldValidators = { other: withDeps<Record<string, unknown>, unknown, readonly ['']>([''], () => 'Other') };
    const { result } = renderHook(() =>
      useForm(gated, { initialValues: { name: 'Ada' }, fieldValidators: fieldValidators as never }),
    );

    // The schema rejects `other`, so its check is held back
    act(() => result.current.setFieldValue('other', 'x'));
    expect(result.current.fieldErrors).toEqual({});

    failOther = false;
    act(() => result.current.setFieldTouched('name', true));

    expect(result.current.fieldErrors).toEqual({ other: 'Other' });
  });
});

describe('an array helper’s sub-field', () => {
  const grid = S.object({ matrix: S.array(S.array(S.number())) });
  const renderGrid = () =>
    renderHook(() =>
      useForm(grid, {
        initialValues: {
          matrix: [
            [1, 2],
            [3, 4],
          ],
        },
      }),
    );

  test('a number names that index: the binding reads the cell, and its change writes it', () => {
    const { result } = renderGrid();
    // The types take a sub-field as a string
    const cell = () => result.current.arrayHelpers('matrix').getFieldProps(0, 1 as never);

    expect(cell().value).toBe(2);
    expect(cell().name).toBe('matrix.0.1');

    act(() => cell().onChange(change({ value: '9' })));

    expect<unknown>(result.current.values.matrix).toEqual([
      [1, '9'],
      [3, 4],
    ]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('a bigint names that index too: the binding reads the cell, and its change writes it', () => {
    const { result } = renderGrid();
    const cell = () => result.current.arrayHelpers('matrix').getFieldProps(0, 1n as never);

    expect(cell().value).toBe(2);
    expect(cell().name).toBe('matrix.0.1');

    act(() => cell().onChange(change({ value: '9' })));

    expect<unknown>(result.current.values.matrix).toEqual([
      [1, '9'],
      [3, 4],
    ]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('any other value, a boolean included, names no field: it reads as missing, and its write is refused', () => {
    const { result } = renderGrid();
    const before = result.current.values;

    for (const sub of [true, false, undefined, null, {}, Symbol('sub')]) {
      const cell = () => result.current.arrayHelpers('matrix').getFieldProps(0, sub as never);
      expect(cell().value).toBe('');
      act(() => cell().onChange(change({ value: '9' })));
    }

    expect(result.current.values).toBe(before);
    expect(consoleError.mock.calls).toEqual([[noPath]]);
  });
});

describe('an array helper’s item index, and a number sub-field, is a whole number from 0 up', () => {
  const sheet = S.object({
    matrix: S.array(S.array(S.string())),
    rows: S.array(S.object({ label: S.string(), address: S.optional(S.object({ city: S.string() })) })),
  });
  const sheetValues = {
    matrix: [
      ['a', 'b'],
      ['c', 'd'],
    ],
    rows: [{ label: 'x' }, { label: 'y', address: { city: 'Oslo' } }],
  };
  const schemas = [
    ['a railway schema', sheet],
    ['a validator that says nothing', (value: unknown) => sheet(value)],
  ] as const;

  /** Indexes that are no whole number from 0 up. */
  const nonIndexes: readonly unknown[] = [undefined, null, true, {}, 'x', -1, Number.NaN, Infinity, -1n, 1e21, 1.5];
  /** The same, as a sub-field that is a number or a bigint. */
  const noNumber: readonly unknown[] = [-1, Number.NaN, Infinity, -1n, 1e21, 1.5];

  test.each(schemas)(
    'with %s, an index that is none names no field, its change and blur log a line of their own once, and nothing throws',
    (_name, validator) => {
      const { result } = renderHook(() => useForm(validator, { initialValues: sheetValues }));
      const before = result.current.values;
      const helpers = () => result.current.arrayHelpers('matrix');

      for (const index of [...nonIndexes, Symbol('index')]) {
        const props = helpers().getFieldProps(index as never, 1 as never);
        expect([index, props.name, props.id, props.value]).toEqual([index, '', '', '']);
        expect(helpers().getFieldError(index as never, 1 as never)).toBeUndefined();
        expect(helpers().getFieldId(index as never, 1 as never)).toBe('');
        act(() => props.onChange(change({ value: 'Z' })));
        act(() => props.onBlur());
      }

      expect(result.current.values).toBe(before);
      expect(result.current.touched).toEqual({});
      expect(consoleError.mock.calls).toEqual([[noItemIndex]]);
    },
  );

  test.each(schemas)('with %s, a blur alone on such a binding logs the same line', (_name, validator) => {
    const { result } = renderHook(() => useForm(validator, { initialValues: sheetValues }));

    act(() =>
      result.current
        .arrayHelpers('matrix')
        .getCheckboxProps(-1, 1 as never)
        .onBlur(),
    );

    expect(result.current.touched).toEqual({});
    expect(consoleError.mock.calls).toEqual([[noItemIndex]]);
  });

  /** A binding's two handlers. */
  type Handlers = { onChange: (event: never) => void; onBlur: () => void };
  test.each<[string, (items: ArrayHelpers<Values['items'][number]>) => Handlers, never]>([
    ['getFieldProps', (items) => items.getFieldProps(-1, 'label'), change({ value: 'x' })],
    ['getSelectFieldProps', (items) => items.getSelectFieldProps(-1, 'label'), change({ value: 'x' })],
    ['getSliderProps', (items) => items.getSliderProps(-1, 'qty'), change({ value: '3' })],
    ['getCheckboxProps', (items) => items.getCheckboxProps(-1, 'label'), change({ checked: true })],
    ['getSwitchProps', (items) => items.getSwitchProps(-1, 'label'), change({ checked: true })],
    ['getFileFieldProps', (items) => items.getFileFieldProps(-1, 'label'), change({ files: [], multiple: false })],
    [
      'getRadioGroupOptionProps',
      (items) => items.getRadioGroupOptionProps(-1, 'label', 'a'),
      change({ checked: true }),
    ],
  ])(
    '%s at index -1: its change and its blur each change nothing, and log the item-index line, not the empty-path one',
    (_name, bind, event) => {
      // A form for each handler, so each shows the line it logs
      for (const handle of [(props: Handlers) => props.onChange(event), (props: Handlers) => props.onBlur()]) {
        consoleError.mockClear();
        const { result, onFieldChange } = renderForm();
        const before = result.current.values;

        act(() => handle(bind(result.current.arrayHelpers('items'))));

        expect(result.current.values).toBe(before);
        expect(result.current.touched).toEqual({});
        expect(onFieldChange).not.toHaveBeenCalled();
        expect(consoleError.mock.calls).toEqual([[noItemIndex]]);
      }
    },
  );

  test.each(schemas)(
    'with %s, a number sub-field that is none names no field, and logs the same line',
    (_name, validator) => {
      const { result } = renderHook(() => useForm(validator, { initialValues: sheetValues }));
      const before = result.current.values;
      const helpers = () => result.current.arrayHelpers('matrix');

      for (const sub of noNumber) {
        const props = helpers().getFieldProps(1, sub as never);
        expect([sub, props.name, props.value]).toEqual([sub, '', '']);
        expect(helpers().getFieldError(1, sub as never)).toBeUndefined();
        act(() => props.onChange(change({ value: 'Z' })));
      }

      expect(result.current.values).toBe(before);
      expect(consoleError.mock.calls).toEqual([[noItemIndex]]);
    },
  );

  test('the line has a memory of its own: it is logged after the empty-path line, and that one after it', () => {
    const emptyFirst = renderHook(() => useForm(sheet, { initialValues: sheetValues }));
    act(() => emptyFirst.result.current.setFieldValue('', 'x'));
    act(() =>
      emptyFirst.result.current
        .arrayHelpers('matrix')
        .getFieldProps(-1, 1 as never)
        .onChange(change({ value: 'Z' })),
    );

    expect(consoleError.mock.calls).toEqual([[noPath], [noItemIndex]]);

    consoleError.mockClear();
    const indexFirst = renderHook(() => useForm(sheet, { initialValues: sheetValues }));
    act(() =>
      indexFirst.result.current
        .arrayHelpers('matrix')
        .getFieldProps(Number.NaN, 1 as never)
        .onChange(change({ value: 'Z' })),
    );
    act(() => indexFirst.result.current.setFieldValue('', 'x'));

    expect(consoleError.mock.calls).toEqual([[noItemIndex], [noPath]]);
  });

  test('the list path is judged first, then the index, then the sub-field', () => {
    /** The lines a write through an item binding logs, on a form of its own. */
    const linesOf = (path: unknown, index: unknown, sub: unknown) => {
      consoleError.mockClear();
      const { result } = renderHook(() => useForm(sheet, { initialValues: sheetValues }));
      act(() =>
        result.current
          .arrayHelpers(path as never)
          .getFieldProps(index as never, sub as never)
          .onChange(change({ value: 'Z' })),
      );
      return [...consoleError.mock.calls];
    };

    // A list path that names no field: the empty-path line, whatever the index
    expect(linesOf('', -1, 1)).toEqual([[noPath]]);
    // An index that is none, whatever the sub-field: the item index line
    expect(linesOf('matrix', -1, undefined)).toEqual([[noItemIndex]]);
    // A whole index and a sub-field of a kind that is no path: the empty-path line
    expect(linesOf('matrix', 0, true)).toEqual([[noPath]]);
  });

  test.each(schemas)('with %s, a whole number from 0 up binds the row or the cell, as before', (_name, validator) => {
    const { result } = renderHook(() => useForm(validator, { initialValues: sheetValues }));
    const matrix = () => result.current.arrayHelpers('matrix');
    const rows = () => result.current.arrayHelpers('rows');

    for (const index of [1, 1n, '1']) {
      expect([index, matrix().getFieldProps(index as never, 1 as never).name]).toEqual([index, 'matrix.1.1']);
      expect(matrix().getFieldProps(index as never, 1 as never).value).toBe('d');
    }
    expect(matrix().getFieldProps(0, 1n as never).value).toBe('b');
    expect(rows().getFieldProps(1, 'label').value).toBe('y');
    expect(rows().getFieldProps(1, 'address.city').value).toBe('Oslo');

    act(() =>
      matrix()
        .getFieldProps(0, 1 as never)
        .onChange(change({ value: 'B' })),
    );
    act(() =>
      matrix()
        .getFieldProps(1n as never, 0 as never)
        .onChange(change({ value: 'C' })),
    );
    act(() =>
      rows()
        .getFieldProps('0' as never, 'label')
        .onChange(change({ value: 'X' })),
    );

    expect(result.current.values.matrix).toEqual([
      ['a', 'B'],
      ['C', 'd'],
    ]);
    expect(result.current.values.rows[0]?.label).toBe('X');
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('an array helper’s values, when the field holds no list, is one frozen empty list', () => {
  const withOther = S.object({ other: S.optional(S.string()), list: S.emptyAsOptional(S.array(S.string())) });
  /** Fields that hold no list, and paths that name no field, which the types reject. */
  const noList: ReadonlyArray<readonly [string, object, unknown]> = [
    ['a missing field', {}, 'list'],
    ['null', { list: null }, 'list'],
    ['an empty string', { list: '' }, 'list'],
    ['0', { list: 0 }, 'list'],
    ['30', { list: 30 }, 'list'],
    ['a string with text', { list: 'abc' }, 'list'],
    ['an object', { list: { a: 1 } }, 'list'],
    ["the path ''", { list: ['a'] }, ''],
    ['the path undefined', { list: ['a'] }, undefined],
  ];
  /** The form, the helper's values as each render reads them, and how often an effect keyed on them runs. */
  const renderWithEffect = (values: object, path: unknown) => {
    const effect = { runs: 0 };
    const rendered = renderHook(() => {
      const form = useForm(withOther, { initialValues: values });
      const list = form.arrayHelpers(path as never).values;
      useEffect(() => {
        effect.runs += 1;
      }, [list]);
      return { form, list };
    });
    return { ...rendered, effect };
  };

  test('it is the same object on every render and for every such field, and an effect keyed on it runs once', () => {
    const seen = new Set<unknown>();

    for (const [label, values, path] of noList) {
      const { result, effect } = renderWithEffect(values, path);
      const first = result.current.list;
      // Renders that don't touch the field
      for (const text of ['a', 'b', 'c']) act(() => result.current.form.setFieldValue('other', text));

      expect([label, result.current.list === first, effect.runs]).toEqual([label, true, 1]);
      seen.add(first);
    }
    expect(seen.size).toBe(1);
  });

  test('it is frozen and typed read-only: a push to it fails to compile and throws, and the form is as it was', () => {
    const { result } = renderWithEffect({ list: 30 }, 'list');
    const list = result.current.form.arrayHelpers('list').values;

    expect(Object.isFrozen(list)).toBe(true);
    expect(() => {
      // @ts-expect-error values is read-only
      list.push('x');
    }).toThrow(TypeError);
    expect(result.current.form.arrayHelpers('list').values).toEqual([]);
  });

  test('a field that holds a list still gives that list itself, and a new one after a write', () => {
    const { result, effect } = renderWithEffect({ list: ['a'] }, 'list');
    const stored = result.current.form.values.list;

    expect<unknown>(result.current.list).toBe(stored);
    for (const text of ['a', 'b', 'c']) act(() => result.current.form.setFieldValue('other', text));
    expect<unknown>(result.current.list).toBe(stored);
    expect(effect.runs).toBe(1);

    act(() => result.current.form.arrayHelpers('list').push('b'));

    expect(result.current.list).not.toBe(stored);
    expect(result.current.list).toEqual(['a', 'b']);
    expect(effect.runs).toBe(2);
  });
});

describe('a list operation’s index is a whole number', () => {
  const tagged = S.object({ tags: S.array(S.string()) });
  const schemas = [
    ['a railway schema', tagged],
    ['a validator that says nothing', (value: unknown) => tagged(value)],
  ] as const;
  const renderTags = (validator: (typeof schemas)[number][1]) =>
    renderHook(() => useForm(validator, { initialValues: { tags: ['a', 'b', 'c'] } }));

  /** A call of one list operation. The types take an index as a number. */
  type ListCall = (helpers: ArrayHelpers<string>) => void;

  // A whole number keeps its handling: out of range, remove, replace and swap do nothing, and insert adds at the
  // nearer end. A bigint and a string of digits are their number.
  const whole: ReadonlyArray<readonly [string, ListCall, readonly string[]]> = [
    ['remove(-1)', (helpers) => helpers.remove(-1), ['a', 'b', 'c']],
    ['remove(Infinity)', (helpers) => helpers.remove(Infinity), ['a', 'b', 'c']],
    ["remove('1')", (helpers) => helpers.remove('1' as never), ['a', 'c']],
    ['remove(1n)', (helpers) => helpers.remove(1n as never), ['a', 'c']],
    ['insert(-1)', (helpers) => helpers.insert(-1, 'Z'), ['Z', 'a', 'b', 'c']],
    ['insert(Infinity)', (helpers) => helpers.insert(Infinity, 'Z'), ['a', 'b', 'c', 'Z']],
    ['insert(1n)', (helpers) => helpers.insert(1n as never, 'Z'), ['a', 'Z', 'b', 'c']],
    ["replace('1')", (helpers) => helpers.replace('1' as never, 'Z'), ['a', 'Z', 'c']],
    ['replace(1n)', (helpers) => helpers.replace(1n as never, 'Z'), ['a', 'Z', 'c']],
    ['replace(-1)', (helpers) => helpers.replace(-1, 'Z'), ['a', 'b', 'c']],
    ["swap('1', 0)", (helpers) => helpers.swap('1' as never, 0), ['b', 'a', 'c']],
    ['swap(1n, 0)', (helpers) => helpers.swap(1n as never, 0), ['b', 'a', 'c']],
    ['swap(-Infinity, 0)', (helpers) => helpers.swap(-Infinity, 0), ['a', 'b', 'c']],
  ];

  /** Indexes that are no whole number. */
  const notWhole: readonly unknown[] = [Number.NaN, 1.5, undefined, null, true, {}, 'x', '-1', Symbol('index')];
  const calls: ReadonlyArray<readonly [string, (index: unknown) => ListCall]> = [
    ['remove', (index) => (helpers) => helpers.remove(index as never)],
    ['insert', (index) => (helpers) => helpers.insert(index as never, 'Z')],
    ['replace', (index) => (helpers) => helpers.replace(index as never, 'Z')],
    ['swap, as the first index', (index) => (helpers) => helpers.swap(index as never, 0)],
    ['swap, as the second index', (index) => (helpers) => helpers.swap(2, index as never)],
  ];

  test.each(schemas)('with %s, a whole number is handled as before, and nothing is logged', (_name, validator) => {
    for (const [label, call, after] of whole) {
      const { result } = renderTags(validator);

      act(() => call(result.current.arrayHelpers('tags')));

      expect<unknown>([label, result.current.values.tags]).toEqual([label, after]);
    }
    expect(consoleError).not.toHaveBeenCalled();
  });

  test.each(schemas)(
    'with %s, an index that is no whole number changes nothing, puts no key on the list, and logs once',
    (_name, validator) => {
      for (const [label, call] of calls) {
        consoleError.mockClear();
        const { result } = renderTags(validator);
        const before = result.current.values;

        for (const index of notWhole) act(() => call(index)(result.current.arrayHelpers('tags')));

        expect([label, result.current.values]).toEqual([label, before]);
        expect(result.current.values).toBe(before);
        expect(Object.keys(result.current.values.tags)).toEqual(['0', '1', '2']);
        expect([label, consoleError.mock.calls]).toEqual([label, [[noIndex]]]);
      }
    },
  );

  test('the field is judged first: on a field that holds no list, or a path that names none, that line is logged', () => {
    const { result } = renderHook(() =>
      useForm((value: unknown) => tagged(value), { initialValues: { tags: 30 } as never }),
    );

    act(() => result.current.arrayHelpers('tags').remove(Number.NaN));
    act(() => result.current.arrayHelpers('' as never).swap(Number.NaN, 0));

    expect(consoleError.mock.calls).toEqual([['useForm: "tags" holds no list, so the write was ignored.'], [noPath]]);
  });

  test.each<[string, (helpers: ArrayHelpers<unknown>) => void]>([
    ['insert(NaN)', (helpers) => helpers.insert(Number.NaN, 'Z')],
    ['replace(NaN)', (helpers) => helpers.replace(Number.NaN, 'Z')],
    ['swap(0, NaN)', (helpers) => helpers.swap(0, Number.NaN)],
    ['swap(NaN, 0)', (helpers) => helpers.swap(Number.NaN, 0)],
  ])('the field is judged first for %s too: only the line for the field is logged', (_name, call) => {
    const aged = S.object({ age: S.number() });
    // A field that holds no list. The types give no list operation on it.
    const holdsNone = renderHook(() => useForm(aged, { initialValues: { age: 30 } }));
    act(() => call(holdsNone.result.current.arrayHelpers('age' as never)));

    expect(consoleError.mock.calls).toEqual([[noList('age')]]);

    // A path that names no field
    consoleError.mockClear();
    const namesNone = renderHook(() => useForm(aged, { initialValues: { age: 30 } }));
    act(() => call(namesNone.result.current.arrayHelpers('' as never)));

    expect(consoleError.mock.calls).toEqual([[noPath]]);
  });
});

describe('an array helper on a field that holds no list', () => {
  test('its values is an empty list, whatever the field holds instead', () => {
    for (const render of [renderList, renderSilentList]) {
      for (const held of [30, 'abc', { a: 1 }, 0, false, '', null]) {
        const { result } = render({ list: held });

        expect([held, result.current.arrayHelpers('list').values]).toEqual([held, []]);
      }
    }
  });

  test.each(listWrites)(
    '%s on a number, a boolean, an object or a string with text changes nothing, and logs once',
    (_name, write) => {
      for (const render of [renderList, renderSilentList]) {
        for (const held of [30, 0, true, false, { a: 1 }, 'abc']) {
          consoleError.mockClear();
          const { result } = render({ list: held });
          const before = result.current.values;

          act(() => write(result.current.arrayHelpers('list'), 'x'));
          act(() => write(result.current.arrayHelpers('list'), 'y'));

          expect(result.current.values).toBe(before);
          expect(consoleError.mock.calls).toEqual([[noList('list')]]);
        }
      }
    },
  );

  test('the line names the path as first given, and the same field in bracket notation or with stray dots is logged once', () => {
    const { result } = renderHook(() =>
      useForm(silent, { initialValues: { name: '', rows: [{ list: 30 }], tags: 30 } as never }),
    );

    for (const path of ['rows[0].list', 'rows.0.list', 'rows.0.list.', '.rows[0].list', 'rows..0.list']) {
      act(() => result.current.arrayHelpers(path as never).push('x'));
    }
    for (const path of ['tags', 'tags.', '.tags', 'tags..'])
      act(() => result.current.arrayHelpers(path as never).push('x'));

    expect(consoleError.mock.calls).toEqual([[noList('rows[0].list')], [noList('tags')]]);
  });

  test('its line is logged apart from a refused write to the same path', () => {
    const { result } = renderHook(() => useForm(schema, { initialValues: { ...initialValues, extras: 30 } as never }));

    act(() => result.current.arrayHelpers('extras' as never).push('x'));
    act(() => result.current.setFieldValue('extras', 'x'));

    expect(consoleError.mock.calls).toEqual([[noList('extras')], [refused('extras')]]);
  });

  test.each(listWrites)(
    '%s takes a missing, null or empty-string field as an empty list',
    (_name, write, fromEmpty) => {
      for (const render of [renderList, renderSilentList]) {
        for (const [values, held] of [
          [{}, undefined],
          [{ list: null }, null],
          [{ list: '' }, ''],
        ] as const) {
          const { result } = render(values);

          act(() => write(result.current.arrayHelpers('list'), 'x'));

          expect<unknown>(result.current.values.list).toEqual(fromEmpty ?? held);
        }
      }
      expect(consoleError).not.toHaveBeenCalled();
    },
  );

  test.each(listWrites)('%s on a list works as before', (_name, write, _fromEmpty, fromList) => {
    for (const render of [renderList, renderSilentList]) {
      const { result } = render({ list: ['a', 'b'] });

      act(() => write(result.current.arrayHelpers('list'), 'x'));

      expect<unknown>(result.current.values.list).toEqual(fromList);
    }
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('a value an object inherits', () => {
  test('reads as missing through a binding, and an own property reads as before', () => {
    class Profile {
      first = 'Ada';

      get fullName() {
        return `${this.first} Lovelace`;
      }
    }
    // A class instance is not a type the form's values accept
    const { result } = renderHook(() => useForm(silent, { initialValues: { profile: new Profile() } as never }));

    expect(result.current.getFieldProps('profile.first' as never).value).toBe('Ada');
    expect(result.current.getFieldProps('profile.fullName' as never).value).toBe('');
  });

  test('a write below a parseString() field holding a string is stored as it would be with a schema that says nothing', () => {
    const named = S.object({ name: S.required(S.parseString()) });
    const { result } = renderHook(() => useForm(named, { initialValues: { name: 'abc' } }));

    act(() => result.current.setFieldValue('name.first', 'A', false));

    expect<unknown>(result.current.values).toStrictEqual({ name: { first: 'A' } });
  });
});

describe('the lines logged once per form', () => {
  test('each has a memory of its own: four refusals log four lines, once each, and again log nothing', () => {
    const { result } = renderForm();
    const refuseEach = () => {
      act(() => result.current.setFieldValue('', 1));
      act(() => result.current.setValues(null as never));
      act(() => result.current.arrayHelpers('tags').remove(Number.NaN));
      act(() =>
        result.current
          .arrayHelpers('tags')
          .getFieldProps(-1, 'x' as never)
          .onChange(change({ value: 'Z' })),
      );
    };

    refuseEach();
    expect(consoleError.mock.calls).toEqual([[noPath], [notValues], [noIndex], [noItemIndex]]);

    refuseEach();
    expect(consoleError).toHaveBeenCalledTimes(4);
  });
});

describe('an item binding that names no field logs its line when it is written, not when it is made or read', () => {
  test('making the seven bindings at index -1, and one under an empty list path, and reading each, its error and its id, logs nothing; a change through one then logs its line', () => {
    const { result } = renderForm();
    const items = () => result.current.arrayHelpers('items');
    // A list path that names no field, which the types reject
    const unnamed = () => result.current.arrayHelpers('' as never);
    /** Makes each binding and reads what it reads: a file input reads nothing, so its name. */
    const makeAndRead = (): unknown[] => [
      items().getFieldProps(-1, 'label').value,
      items().getSelectFieldProps(-1, 'label').value,
      items().getSliderProps(-1, 'qty').value,
      items().getCheckboxProps(-1, 'label').checked,
      items().getSwitchProps(-1, 'label').checked,
      items().getFileFieldProps(-1, 'label').name,
      items().getRadioGroupOptionProps(-1, 'label', 'a').checked,
      items().getFieldError(-1, 'label'),
      items().getFieldId(-1, 'label'),
      unnamed().getFieldProps(0, 'label' as never).value,
      unnamed().getFieldError(0, 'label' as never),
      unnamed().getFieldId(0, 'label' as never),
    ];

    makeAndRead();
    expect(consoleError.mock.calls).toEqual([]);

    act(() =>
      items()
        .getFieldProps(-1, 'label')
        .onChange(change({ value: 'x' })),
    );
    expect(consoleError.mock.calls).toEqual([[noItemIndex]]);
  });
});

describe('an array helper that adds an item past the last index the schema has a field at', () => {
  const lists = S.object({
    rgb: S.tupleOf(S.required(S.number()), 3),
    pair: S.tuple([S.number(), S.string()] as const),
    either: S.union([S.tupleOf(S.number(), 2), S.tupleOf(S.number(), 3)]),
    rows: S.array(S.object({ rgb: S.tupleOf(S.number(), 3) })),
  });
  // Typed loosely, so the test can start from a list the schema's types reject and name a nested list's path
  type Lists = Record<string, unknown>;
  const start: Lists = { rgb: [1, 2, 3], pair: [1, 'a'], either: [1, 2], rows: [{ rgb: [1, 2, 3] }] };
  const renderLists = (values: Lists = start) => {
    const onFieldChange = mock(() => {});
    const { result } = renderHook(() => useForm<Lists>(lists, { initialValues: values, onFieldChange }));
    return { result, onFieldChange };
  };

  test('push and insert past a tuple’s end change nothing, and report the new index as a write there', () => {
    const { result, onFieldChange } = renderLists();
    const before = result.current.values;

    act(() => result.current.arrayHelpers<string, unknown>('rgb').push(4));
    act(() => result.current.arrayHelpers<string, unknown>('rgb').insert(1, 7));
    act(() => result.current.arrayHelpers<string, unknown>('pair').push(2));

    expect(result.current.values).toBe(before);
    expect(onFieldChange).not.toHaveBeenCalled();
    expect(consoleError.mock.calls).toEqual([[refused('rgb.3')], [refused('pair.2')]]);
  });

  test('the line names the list path as written, nested and in bracket notation', () => {
    const { result } = renderLists();

    act(() => result.current.arrayHelpers<string, unknown>('rows[0].rgb').push(4));

    expect(result.current.values).toEqual(start);
    expect(consoleError.mock.calls).toEqual([[refused('rows[0].rgb.3')]]);
  });

  test('an item up to the end is added, and a union of tuples grows to its longest member', () => {
    const { result } = renderLists({ ...start, rgb: [1, 2] });

    act(() => result.current.arrayHelpers<string, unknown>('rgb').insert(0, 0));
    act(() => result.current.arrayHelpers<string, unknown>('either').push(3));
    act(() => result.current.arrayHelpers<string, unknown>('either').push(4));

    expect([result.current.values.rgb, result.current.values.either]).toEqual([
      [0, 1, 2],
      [1, 2, 3],
    ]);
    expect(consoleError.mock.calls).toEqual([[refused('either.3')]]);
  });

  test('remove still shortens a tuple: the schema’s check reports it', () => {
    const { result } = renderLists();

    act(() => result.current.arrayHelpers<string, unknown>('rgb').remove(0));

    expect(result.current.values.rgb).toEqual([2, 3]);
    expect(result.current.errors).toEqual({ rgb: 'Expected tuple of length 3, got 2' });
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('a validator of your own, which says nothing, refuses no item', () => {
    const { result } = renderHook(() => useForm<Lists>((value: unknown) => lists(value), { initialValues: start }));

    act(() => result.current.arrayHelpers<string, unknown>('rgb').push(4));

    expect(result.current.values.rgb).toEqual([1, 2, 3, 4]);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('a segment under a list is an index only as JavaScript writes one', () => {
  const anything = (input: unknown) => ok(input as Record<string, unknown>);
  const listed = S.object({
    items: S.array(S.required(S.string())),
    map: S.object({ '01': S.optional(S.string()), '1': S.optional(S.string()) }),
  });
  const values = { items: ['first', 'second'], map: { '01': 'a', '1': 'b' } };

  test('items.01 reads nothing and writes nothing: a railway schema refuses it with its line, any other with its own', () => {
    for (const [validator, line] of [
      [listed, refused('items.01')],
      [anything, noItem('items.01')],
    ] as const) {
      consoleError.mockClear();
      const { result } = renderHook(() => useForm<Record<string, unknown>>(validator, { initialValues: values }));
      const before = result.current.values;

      act(() => result.current.setFieldValue('items.01', 'changed'));
      act(() => result.current.setFieldValue('items[01]', 'changed'));

      expect(result.current.getFieldProps('items.01').value).toBe('');
      expect(result.current.values).toBe(before);
      expect(consoleError.mock.calls).toEqual([[line]]);
    }
  });

  test('any other key under a list is refused with that line too, where a schema that says nothing let it drop silently', () => {
    const { result } = renderHook(() => useForm<Record<string, unknown>>(anything, { initialValues: values }));
    const before = result.current.values;

    act(() => result.current.setFieldValue('items.name', 'x'));

    expect(result.current.values).toBe(before);
    expect(consoleError.mock.calls).toEqual([[noItem('items.name')]]);
  });

  test('under a plain object, 01 is a key like any other', () => {
    const { result } = renderHook(() => useForm<Record<string, unknown>>(listed, { initialValues: values }));

    act(() => result.current.setFieldValue('map.01', 'A'));

    expect(result.current.values.map).toEqual({ '01': 'A', '1': 'b' });
    expect(result.current.getFieldProps('map.01').value).toBe('A');
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('an index given to a list operation or an item binding takes a string of digits as its number', () => {
    const { result } = renderHook(() =>
      useForm(S.object({ rows: S.array(S.object({ label: S.required(S.string()) })) }), {
        initialValues: { rows: [{ label: 'a' }, { label: 'b' }, { label: 'c' }] },
      }),
    );
    const binding = result.current.arrayHelpers('rows').getFieldProps('01' as never, 'label');

    expect([binding.name, binding.value]).toEqual(['rows.1.label', 'b']);
    act(() => binding.onChange(change({ value: 'B' })));
    act(() => result.current.arrayHelpers('rows').remove('00' as never));

    expect(result.current.values.rows).toEqual([{ label: 'B' }, { label: 'c' }]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('values that are a list stay a list through setFieldValue and setValues, which refuse any key that is no index', () => {
    const list = ['a', 'b'] as unknown as Record<string, unknown>;
    const onRefusal = mock((_refusal: Refusal) => {});
    const { result } = renderHook(() => useForm(anything, { initialValues: list, onRefusal }));

    act(() => result.current.setFieldValue('1', 'z'));
    act(() => result.current.setValues({ 0: 'y', name: 'n' }));
    act(() => result.current.setFieldValue('name', 'n'));

    expect<unknown>(result.current.values).toEqual(['y', 'z']);
    expect(onRefusal.mock.calls).toEqual([[{ message: noItem('name'), path: 'name' }]]);
  });
});
