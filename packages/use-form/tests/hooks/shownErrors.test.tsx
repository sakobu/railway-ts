import { describe, expect, mock, spyOn, test } from 'bun:test';

import { err, ok, type Result } from '@railway-ts/pipelines/result';
import * as S from '@railway-ts/pipelines/schema';
import { act, render as renderElement, renderHook, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { z } from 'zod';

import { useForm } from '../../src/useForm';
import { withDeps } from '../../src/withDeps';
import { createGatedOnSubmit, nextTask, withoutAct } from '../fixtures/gates';

import type { UseFormReturn } from '../../src/types';

type ValidationMode = 'live' | 'blur' | 'mount' | 'submit';

// When an error shows. Before a submit, on a touched field. After a submit attempt until a save passes or a reset,
// and always in mount mode, as soon as it exists: also on a field the values didn't hold, which no list of touched
// fields names. Auto-save adds nothing: an auto-save form's errors wait for a touch as any form's do. A submit attempt
// is a submission the app asked for: an auto-save's save is not one. `hiddenErrors` holds the errors this rule doesn't
// show.
// The rule needs nothing from the schema, so every case runs with a railway schema and a Zod schema, and compares a
// message with the form's own `errors` entry, since the two word their messages differently.

/** An address is optional, and its city is required once the address is there. A row's label is required. */
const railway = S.object({
  name: S.required(S.string()),
  address: S.optional(S.object({ city: S.required(S.string()), zip: S.optional(S.string()) })),
  rows: S.array(S.object({ label: S.required(S.string()) })),
});
type Values = S.InferSchemaType<typeof railway>;

const zod = z.object({
  name: z.string(),
  address: z.object({ city: z.string(), zip: z.string().optional() }).optional(),
  rows: z.array(z.object({ label: z.string() })),
});

const schemas = [
  ['a railway schema', railway],
  ['a Zod schema', zod],
] as const;
type Schema = (typeof schemas)[number][1];

const valid: Values = { name: 'Ada', rows: [] };
/** Fails on the name, which the values don't hold. */
const nameless = { rows: [] } as never;

const render = (schema: Schema, validationMode: ValidationMode, initialValues: Values = valid, resetKey?: string) =>
  renderHook(
    ({ values, key }: { values: Values; key: string | undefined }) =>
      useForm(schema, { initialValues: values, validationMode, ...(key !== undefined && { resetKey: key }) }),
    { initialProps: { values: initialValues, key: resetKey } },
  );
type Form = ReturnType<typeof render>['result'];

const settle = async (): Promise<void> => {
  await act(async () => {});
};
const submit = async (result: Form): Promise<void> => {
  await act(async () => {
    await result.current.handleSubmit();
  });
};
/** The edit, then whatever check it starts: a Zod schema's lands a tick later. */
const typeZip = async (result: Form): Promise<void> => {
  act(() => result.current.getFieldProps('address.zip').onChange({ target: { value: '0150' } } as never));
  await settle();
};
const addRow = async (result: Form): Promise<void> => {
  act(() => result.current.arrayHelpers('rows').push({} as never));
  await settle();
};
const cityError = (result: Form): string | undefined => result.current.getFieldError('address.city');
/** What getFieldError shows for a row's label: the rows are an array, so its path isn't one the types offer. */
const labelError = (result: Form, index = 0): string | undefined =>
  result.current.getFieldError(`rows.${index}.label` as never);
/** Checks the values now: no submit, and in `mount` and `submit` modes the app asks for it. */
const validate = async (result: Form): Promise<void> => {
  await act(async () => {
    await result.current.validateForm(result.current.values);
  });
};

type Answer = 'saves' | 'refuses' | 'throws';
/** A form whose `onSubmit` saves, refuses with a root error as a server that is down does, or throws. */
const renderSaving = (schema: Schema, validationMode: ValidationMode, answer: Answer, initialValues: Values = valid) =>
  renderHook(() =>
    useForm(schema, {
      initialValues,
      validationMode,
      onSubmit: (values: Values): Promise<Result<Values, S.ValidationError[]>> => {
        if (answer === 'throws') throw new Error('Network down');
        return Promise.resolve(answer === 'refuses' ? err([{ path: [], message: 'Server down' }]) : ok(values));
      },
    }),
  );

describe('an error a submit finds on a field the values don’t hold', () => {
  describe.each(schemas)('with %s', (_name, schema) => {
    test.each(['submit', 'blur', 'live'] as const)('shows after the first submit, %s mode', async (mode) => {
      const { result } = render(schema, mode);
      // The user fills in the zip only, so the address is there and has no city
      await typeZip(result);
      await submit(result);

      expect(Object.keys(result.current.errors)).toEqual(['address.city']);
      expect(cityError(result)).toBe(result.current.errors['address.city']);
    });

    test('shows at mount in mount mode, and again after resetForm()', async () => {
      const { result } = render(schema, 'mount', { ...valid, address: { zip: '0150' } as never });
      await settle();
      expect(Object.keys(result.current.errors)).toEqual(['address.city']);
      expect(cityError(result)).toBe(result.current.errors['address.city']);

      act(() => result.current.resetForm());
      await settle();
      expect(cityError(result)).toBe(result.current.errors['address.city']);
      expect(cityError(result)).toBeDefined();
    });

    test('shows after the first submit when a field validator found it', async () => {
      const { result } = renderHook(() =>
        useForm(schema, {
          initialValues: valid,
          validationMode: 'submit',
          fieldValidators: { 'address.zip': (zip) => (zip ? undefined : 'A zip is needed') },
        }),
      );
      await submit(result);

      expect(result.current.fieldErrors).toEqual({ 'address.zip': 'A zip is needed' });
      expect(result.current.getFieldError('address.zip')).toBe('A zip is needed');
    });
  });
});

describe('after a submit attempt, until a save passes, every error shows as soon as it exists', () => {
  describe.each(schemas)('with %s', (_name, schema) => {
    test('one that appears later on a field the values didn’t hold', async () => {
      const { result } = render(schema, 'live', nameless);
      await submit(result);
      expect(result.current.submitCount).toBe(1);

      await typeZip(result);

      expect(cityError(result)).toBe(result.current.errors['address.city']);
      expect(cityError(result)).toBeDefined();
    });

    test('one on a row added later, through the form and through the list helpers', async () => {
      const { result } = render(schema, 'live', nameless);
      await submit(result);

      await addRow(result);

      const error = result.current.errors['rows.0.label'];
      expect(error).toBeDefined();
      expect(labelError(result)).toBe(error);
      expect(result.current.arrayHelpers('rows').getFieldError(0, 'label')).toBe(error);
    });

    test('after a Save that failed, setFieldTouched(field, false) doesn’t hide an error', async () => {
      const { result } = render(schema, 'live', nameless);
      await submit(result);
      const error = result.current.errors['name'];
      expect(error).toBeDefined();
      expect(result.current.getFieldError('name')).toBe(error);

      act(() => result.current.setFieldTouched('name', false, false));

      expect(result.current.touched['name']).toBe(false);
      expect(result.current.getFieldError('name')).toBe(error);
    });

    test('in mount mode an error found after mount shows, with no submit', async () => {
      const { result } = render(schema, 'mount');
      await settle();
      await addRow(result);
      // mount mode doesn't check on a change: the app asks
      await validate(result);

      expect(result.current.submitCount).toBe(0);
      expect(result.current.errors['rows.0.label']).toBeDefined();
      expect(labelError(result)).toBe(result.current.errors['rows.0.label']);
    });
  });
});

/** A live-mode form with a Save of valid values running, whose `onSubmit` waits until `pass()` lets it succeed. */
const saveRunning = async (schema: Schema) => {
  const { saves, onSubmit } = createGatedOnSubmit<Values>();
  const { result } = renderHook(() => useForm(schema, { initialValues: valid, validationMode: 'live', onSubmit }));
  let saving!: ReturnType<typeof result.current.handleSubmit>;
  act(() => {
    saving = result.current.handleSubmit();
  });
  await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  const pass = async (): Promise<void> => {
    await act(async () => {
      saves[0]!.resolve(undefined);
      await saving;
    });
  };
  return { result, pass };
};

describe('a save that passes answers the attempt: an error then waits for a touch, as before the first submit', () => {
  describe.each(schemas)('with %s', (_name, schema) => {
    test.each(['live', 'blur'] as const)(
      'a row added after a Save that passed waits, and the next Save shows it, %s mode',
      async (mode) => {
        const { result } = renderSaving(schema, mode, 'saves');
        await submit(result);
        await addRow(result);
        // blur mode checks on a blur, here of another field
        act(() => result.current.getFieldProps('name').onBlur());
        await settle();

        const error = result.current.errors['rows.0.label'];
        expect(error).toBeDefined();
        expect(labelError(result)).toBeUndefined();
        expect(result.current.arrayHelpers('rows').getFieldError(0, 'label')).toBeUndefined();
        expect(result.current.hiddenErrors).toEqual({ 'rows.0.label': error! });

        await submit(result);

        expect(labelError(result)).toBe(error);
        expect(result.current.hiddenErrors).toEqual({});
      },
    );

    test('an error the next edit finds after a Save that passed waits too', async () => {
      const { result } = renderSaving(schema, 'live', 'saves');
      await submit(result);
      await typeZip(result);

      expect(result.current.submitCount).toBe(1);
      expect(result.current.errors['address.city']).toBeDefined();
      expect(cityError(result)).toBeUndefined();
    });

    test('a Save that failed and then passed: a row added after it waits', async () => {
      const { result } = renderSaving(schema, 'live', 'saves', nameless);
      await submit(result);
      expect(result.current.getFieldError('name')).toBe(result.current.errors['name']);

      act(() => result.current.setFieldValue('name', 'Ada'));
      await submit(result);
      await addRow(result);

      expect(result.current.submitCount).toBe(2);
      expect(result.current.errors['rows.0.label']).toBeDefined();
      expect(labelError(result)).toBeUndefined();
    });

    test('with no onSubmit, a Save whose checks pass answers it', async () => {
      const { result } = render(schema, 'live');
      await submit(result);
      await addRow(result);

      expect(result.current.errors['rows.0.label']).toBeDefined();
      expect(labelError(result)).toBeUndefined();
    });

    test.each(['refuses', 'throws'] as const)(
      'a Save whose onSubmit %s leaves it unanswered: a row added after it shows at once',
      async (answer) => {
        const consoleError = spyOn(console, 'error').mockImplementation(() => {});
        try {
          const { result } = renderSaving(schema, 'live', answer);
          await submit(result);
          expect(result.current.errors._root).toBeDefined();
          await addRow(result);

          expect(labelError(result)).toBe(result.current.errors['rows.0.label']);
          expect(labelError(result)).toBeDefined();
        } finally {
          consoleError.mockRestore();
        }
      },
    );

    test('after a Save that passed, setFieldTouched(field, false) hides an error again', async () => {
      const { result } = renderSaving(schema, 'live', 'saves');
      await submit(result);
      await addRow(result);
      act(() => result.current.setFieldTouched('rows.0.label', true, false));
      const error = result.current.errors['rows.0.label'];
      expect(labelError(result)).toBe(error);

      act(() => result.current.setFieldTouched('rows.0.label', false, false));

      expect(labelError(result)).toBeUndefined();
      expect(result.current.hiddenErrors).toEqual({ 'rows.0.label': error! });
    });

    test('a field validator that fails at submit leaves it unanswered', async () => {
      const { result } = renderHook(() =>
        useForm(schema, {
          initialValues: valid,
          validationMode: 'live',
          onSubmit: () => {},
          fieldValidators: { name: (name) => (name === 'Ada' ? 'Taken' : undefined) },
        }),
      );
      await submit(result);
      expect(result.current.fieldErrors).toEqual({ name: 'Taken' });
      await addRow(result);

      expect(labelError(result)).toBe(result.current.errors['rows.0.label']);
      expect(labelError(result)).toBeDefined();
    });

    test('validateForm() answers nothing, even when it passes: no save went out', async () => {
      const { result } = renderSaving(schema, 'live', 'saves', nameless);
      await submit(result);
      act(() => result.current.setFieldValue('name', 'Ada'));
      await validate(result);
      expect(result.current.errors).toEqual({});
      await addRow(result);

      expect(labelError(result)).toBe(result.current.errors['rows.0.label']);
      expect(labelError(result)).toBeDefined();
    });

    test('in mount mode every error still shows after a Save that passed', async () => {
      const { result } = renderSaving(schema, 'mount', 'saves');
      await submit(result);
      await addRow(result);
      // mount mode doesn't check on a change: the app asks
      await validate(result);

      expect(labelError(result)).toBe(result.current.errors['rows.0.label']);
      expect(labelError(result)).toBeDefined();
    });

    test('a row added while a Save runs keeps showing its errors once that save passes, and one added after waits', async () => {
      const { result, pass } = await saveRunning(schema);
      await addRow(result);
      const error = result.current.errors['rows.0.label'];
      expect(labelError(result)).toBe(error);

      await pass();

      expect(labelError(result)).toBe(error);
      expect(result.current.touched['rows.0.label']).toBe(true);

      await addRow(result);

      expect(result.current.errors['rows.1.label']).toBeDefined();
      expect(labelError(result, 1)).toBeUndefined();
    });

    test('a root error set while a Save runs keeps showing once that save passes', async () => {
      const { result, pass } = await saveRunning(schema);
      act(() => result.current.setServerErrors([{ path: [], message: 'Quota low' }]));
      expect(result.current.getFieldError('_root' as never)).toBe('Quota low');

      await pass();

      expect(result.current.errors._root).toBe('Quota low');
      expect(result.current.getFieldError('_root' as never)).toBe('Quota low');
      expect(result.current.hiddenErrors).toEqual({});
    });

    test('after a resetKey switch, a save of the previous record that passes answers nothing of the new record', async () => {
      const { saves, onSubmit } = createGatedOnSubmit<Values>();
      const { result, rerender } = renderHook(
        ({ key, record }: { key: string; record: Values }) =>
          useForm(schema, { initialValues: record, validationMode: 'live', onSubmit, resetKey: key }),
        { initialProps: { key: 'a', record: valid } },
      );
      let previous!: ReturnType<typeof result.current.handleSubmit>;
      act(() => {
        previous = result.current.handleSubmit();
      });
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      rerender({ key: 'b', record: nameless });
      await settle();
      // The new record's Save fails on the name, so its attempt is unanswered
      await submit(result);
      expect(result.current.getFieldError('name')).toBeDefined();

      await act(async () => {
        saves[0]!.resolve(undefined);
        await previous;
      });
      await addRow(result);

      expect(labelError(result)).toBe(result.current.errors['rows.0.label']);
      expect(labelError(result)).toBeDefined();
    });

    test('a Save button disabled only while no error is hidden stays enabled until a click shows them', async () => {
      const { result } = renderSaving(schema, 'live', 'saves');
      const disabled = () => !result.current.isValid && Object.keys(result.current.hiddenErrors).length === 0;
      await submit(result);
      await addRow(result);
      expect(result.current.isValid).toBe(false);
      expect(disabled()).toBe(false);

      await submit(result);

      expect(labelError(result)).toBeDefined();
      expect(disabled()).toBe(true);
    });
  });
});

describe('touched follows the rows through insert, remove and swap', () => {
  describe.each(schemas)('with %s', (_name, schema) => {
    const twoRows: Values = { ...valid, rows: [{ label: 'a' }, { label: 'b' }] };
    const blank = {} as never;
    const typeInRow = (result: Form, index: number, value: string) =>
      act(() =>
        result.current
          .arrayHelpers('rows')
          .getFieldProps(index, 'label')
          .onChange({ target: { value } } as never),
      );

    test('after a Save that passed, a row inserted at the top waits for a touch', async () => {
      const { result } = renderSaving(schema, 'live', 'saves', twoRows);
      await submit(result);
      act(() => result.current.arrayHelpers('rows').insert(0, blank));
      await settle();

      expect(result.current.errors['rows.0.label']).toBeDefined();
      expect(labelError(result, 0)).toBeUndefined();
      expect(result.current.touched['rows.1.label']).toBe(true);
      expect(result.current.touched['rows.2.label']).toBe(true);
    });

    test('after a Save that passed, a row pushed after one is removed waits for a touch', async () => {
      const { result } = renderSaving(schema, 'live', 'saves', twoRows);
      await submit(result);
      act(() => {
        result.current.arrayHelpers('rows').remove(1);
        result.current.arrayHelpers('rows').push(blank);
      });
      await settle();

      expect(result.current.errors['rows.1.label']).toBeDefined();
      expect(labelError(result, 1)).toBeUndefined();
    });

    test('after a Save that passed, a row pushed onto a list a whole write cleared waits for a touch', async () => {
      const { result } = renderSaving(schema, 'live', 'saves', twoRows);
      await submit(result);
      act(() => result.current.setFieldValue('rows', []));
      act(() => result.current.arrayHelpers('rows').push(blank));
      await settle();

      expect(result.current.errors['rows.0.label']).toBeDefined();
      expect(labelError(result, 0)).toBeUndefined();
    });

    test('after a Save that passed, a row pushed onto a shorter record the form followed waits for a touch', async () => {
      const { result, rerender } = render(schema, 'live', twoRows);
      await submit(result);
      rerender({ values: { ...valid, rows: [{ label: 'a' }] }, key: undefined });
      await settle();
      expect(result.current.values.rows).toHaveLength(1);
      act(() => result.current.arrayHelpers('rows').push(blank));
      await settle();

      expect(result.current.errors['rows.1.label']).toBeDefined();
      expect(labelError(result, 1)).toBeUndefined();
    });

    test('before a Save, a row inserted above one the user typed in waits, and the typed row keeps its touch', async () => {
      const { result } = render(schema, 'live', { ...valid, rows: [{ label: 'a' }] });
      typeInRow(result, 0, 'aa');
      act(() => result.current.arrayHelpers('rows').insert(0, blank));
      await settle();

      expect(labelError(result, 0)).toBeUndefined();
      expect(result.current.touched['rows.0.label']).toBeUndefined();
      expect(result.current.touched['rows.1.label']).toBe(true);
    });

    test('swap moves each row’s touches with it', async () => {
      const { result } = render(schema, 'live', twoRows);
      typeInRow(result, 0, 'aa');
      act(() => result.current.arrayHelpers('rows').replace(1, blank));
      await settle();
      expect(labelError(result, 1)).toBeUndefined();

      act(() => result.current.arrayHelpers('rows').swap(0, 1));
      await settle();

      expect(result.current.errors['rows.0.label']).toBeDefined();
      expect(labelError(result, 0)).toBeUndefined();
      expect(result.current.touched['rows.1.label']).toBe(true);
    });

    test('remove drops the removed row’s touches, so the row that takes its place has none', async () => {
      const { result } = render(schema, 'live', twoRows);
      typeInRow(result, 0, 'aa');
      act(() => result.current.arrayHelpers('rows').remove(0));
      act(() => result.current.arrayHelpers('rows').replace(0, blank));
      await settle();

      expect(result.current.errors['rows.0.label']).toBeDefined();
      expect(labelError(result, 0)).toBeUndefined();
      expect(result.current.touched['rows.0.label']).toBeUndefined();
    });
  });
});

describe('hiddenErrors', () => {
  test('an error whose message is empty follows the rule too: hidden before a submit, shown after a Save that failed', async () => {
    // A validator of your own whose error has no words
    const emptyMessage = (input: unknown): Result<Values, S.ValidationError[]> =>
      (input as Values).name === '' ? err([{ path: ['name'], message: '' }]) : ok(input as Values);
    const { result } = renderHook(() =>
      useForm(emptyMessage, { initialValues: { ...valid, name: '' }, validationMode: 'live', onSubmit: () => {} }),
    );
    await validate(result);
    expect(result.current.errors).toEqual({ name: '' });
    expect(result.current.hiddenErrors).toEqual({ name: '' });

    await submit(result);

    expect(result.current.getFieldError('name')).toBe('');
    expect(result.current.hiddenErrors).toEqual({});
  });

  describe.each(schemas)('with %s', (_name, schema) => {
    test('holds the errors getFieldError doesn’t show, under their keys in errors', async () => {
      const { result } = render(schema, 'live');
      await typeZip(result);
      const error = result.current.errors['address.city'];
      expect(error).toBeDefined();

      expect(result.current.hiddenErrors).toEqual({ 'address.city': error! });

      act(() => result.current.setFieldTouched('address.city', true, false));

      expect(cityError(result)).toBe(error);
      expect(result.current.hiddenErrors).toEqual({});
    });

    test('is one frozen empty object while it holds no error, the same before a check and once every error shows', async () => {
      const { result } = render(schema, 'live', nameless);
      const empty = result.current.hiddenErrors;
      expect(empty).toEqual({});
      expect(Object.isFrozen(empty)).toBe(true);

      await submit(result);

      expect(result.current.errors['name']).toBeDefined();
      expect(result.current.hiddenErrors).toBe(empty);
    });
  });
});

describe('the root error follows the same rule, under `_root`', () => {
  type Pair = { a: string; b: string };
  const differ: [string, S.Validator<unknown, Pair> | z.ZodType<Pair>][] = [
    [
      'a railway schema',
      S.chain(
        S.object({ a: S.required(S.string()), b: S.required(S.string()) }),
        S.refine((pair: Pair) => pair.a !== pair.b, 'Must differ'),
      ),
    ],
    ['a Zod schema', z.object({ a: z.string(), b: z.string() }).refine((pair) => pair.a !== pair.b, 'Must differ')],
  ];

  describe.each(differ)('with %s', (_name, schema) => {
    test('a whole-form error waits, hiddenErrors holds it, and a Save shows it', async () => {
      const { result } = renderHook(() =>
        useForm(schema, { initialValues: { a: 'x', b: 'y' }, validationMode: 'live', onSubmit: () => {} }),
      );
      act(() => result.current.getFieldProps('b').onChange({ target: { value: 'x' } } as never));
      await settle();

      expect(result.current.errors._root).toBe('Must differ');
      expect(result.current.getFieldError('_root' as never)).toBeUndefined();
      expect(result.current.hiddenErrors).toEqual({ _root: 'Must differ' });

      await act(async () => {
        await result.current.handleSubmit();
      });

      expect(result.current.getFieldError('_root' as never)).toBe('Must differ');
      expect(result.current.hiddenErrors).toEqual({});
    });

    test('a failed quiet save’s root error waits too, so hiddenErrors names why nothing was saved', async () => {
      const onSubmit = mock((): Promise<Result<Pair, S.ValidationError[]>> =>
        Promise.resolve(err([{ path: [], message: 'Server down' }])),
      );
      const { result } = renderHook(() =>
        useForm(schema, {
          initialValues: { a: 'x', b: 'y' },
          validationMode: 'live',
          onSubmit,
          autoSave: { delay: 20 },
        }),
      );
      act(() => result.current.getFieldProps('b').onChange({ target: { value: 'z' } } as never));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      await settle();

      expect(result.current.errors._root).toBe('Server down');
      expect(result.current.getFieldError('_root' as never)).toBeUndefined();
      expect(result.current.hiddenErrors).toEqual({ _root: 'Server down' });
    });
  });
});

describe('before a submit, an error shows on a touched field only, as before', () => {
  describe.each(schemas)('with %s', (_name, schema) => {
    test('typing the zip leaves the city’s error hidden', async () => {
      const { result } = render(schema, 'live');
      await typeZip(result);

      expect(Object.keys(result.current.errors)).toEqual(['address.city']);
      expect(cityError(result)).toBeUndefined();
    });

    test('a field validator that lists a field in bracket notation shows its error once that field is touched', async () => {
      const { result } = renderHook(() =>
        useForm(schema, {
          initialValues: { ...valid, rows: [{ label: 'x' }] },
          validationMode: 'live',
          fieldValidators: { name: withDeps(['rows[0].label'] as never, () => 'Taken in this row') },
        }),
      );
      act(() => result.current.getFieldProps('rows.0.label' as never).onChange({ target: { value: 'y' } } as never));
      await settle();

      expect(result.current.fieldErrors).toEqual({ name: 'Taken in this row' });
      expect(result.current.touched['name']).toBeUndefined();
      expect(result.current.getFieldError('name')).toBe('Taken in this row');
    });

    test('a server error wins at its field, and waits for a touch of that field, not of one its validator read', async () => {
      const { result } = renderHook(() =>
        useForm(schema, {
          initialValues: { ...valid, rows: [{ label: 'x' }] },
          validationMode: 'live',
          fieldValidators: { name: withDeps(['rows.0.label'] as never, () => 'Taken in this row') },
        }),
      );
      act(() => result.current.getFieldProps('rows.0.label' as never).onChange({ target: { value: 'y' } } as never));
      await settle();
      expect(result.current.getFieldError('name')).toBe('Taken in this row');

      // Placed and marked as setServerErrors does, then un-touched: the field it read is still touched
      act(() => result.current.setServerErrors([{ path: ['name'], message: 'Name is reserved' }]));
      act(() => result.current.setFieldTouched('name', false, false));

      expect(result.current.errors['name']).toBe('Name is reserved');
      expect(result.current.getFieldError('name')).toBeUndefined();
    });

    test('a row added leaves its label’s error hidden, and validateForm() is no submit', async () => {
      const { result } = render(schema, 'live');
      await addRow(result);
      await validate(result);

      expect(result.current.errors['rows.0.label']).toBeDefined();
      expect(labelError(result)).toBeUndefined();
      expect(result.current.arrayHelpers('rows').getFieldError(0, 'label')).toBeUndefined();
    });
  });
});

describe('a reset starts over', () => {
  describe.each(schemas)('with %s', (_name, schema) => {
    test('after resetForm(), an error shows on a touched field only, until the next submit', async () => {
      const { result } = render(schema, 'live', nameless);
      await submit(result);
      act(() => result.current.resetForm());
      expect(result.current.submitCount).toBe(0);

      await typeZip(result);
      expect(result.current.errors['address.city']).toBeDefined();
      expect(cityError(result)).toBeUndefined();

      await submit(result);
      expect(cityError(result)).toBeDefined();
    });

    test('after a resetKey change too', async () => {
      const { result, rerender } = render(schema, 'live', nameless, 'a');
      await submit(result);

      rerender({ values: nameless, key: 'b' });
      await settle();
      expect(result.current.submitCount).toBe(0);

      await typeZip(result);
      expect(result.current.errors['address.city']).toBeDefined();
      expect(cityError(result)).toBeUndefined();
    });

    test('a follow of new initialValues is no reset: the errors keep showing', async () => {
      const { result, rerender } = render(schema, 'live', nameless);
      // Fails on the name, so the attempt is unanswered
      await submit(result);

      // The record comes back from the server with a zip and no city, and the form follows it
      rerender({ values: { ...valid, address: { zip: '0150' } as never }, key: undefined });
      await settle();
      await validate(result);

      expect(result.current.values.address).toEqual({ zip: '0150' } as never);
      expect(result.current.submitCount).toBe(1);
      expect(cityError(result)).toBe(result.current.errors['address.city']);
      expect(cityError(result)).toBeDefined();
    });
  });
});

describe('`touched` is what it was', () => {
  describe.each(schemas)('with %s', (_name, schema) => {
    test('a submit marks the fields the values hold, not the field its check found an error on', async () => {
      const { result } = render(schema, 'submit');
      await typeZip(result);
      await submit(result);

      expect(result.current.touched).toEqual({ name: true, rows: true, address: true, 'address.zip': true });
      // so a gate of your own reads hiddenErrors
      expect(result.current.touched['address.city']).toBeUndefined();
      expect(result.current.errors['address.city']).toBeDefined();
      expect(result.current.hiddenErrors['address.city']).toBeUndefined();
    });

    test('a submit also marks the path of an error the form had before it', async () => {
      const { result } = render(schema, 'live');
      // live mode checks the edit, so the city's error is there before the submit
      await typeZip(result);
      expect(result.current.errors['address.city']).toBeDefined();
      expect(result.current.touched['address.city']).toBeUndefined();

      await submit(result);

      expect(result.current.touched['address.city']).toBe(true);
    });

    test('mount mode marks the fields the values hold', async () => {
      const { result } = render(schema, 'mount', { ...valid, address: { zip: '0150' } as never });
      await settle();

      expect(result.current.touched).toEqual({ name: true, rows: true, address: true, 'address.zip': true });
    });
  });
});

describe('with auto-save on, an error waits for a touch, as without it', () => {
  // An auto-save's save is no submit attempt, so it reveals nothing: a field the person hasn't reached shows no error
  // while they type elsewhere. hiddenErrors holds such an error, for the app to say why a save waits.

  /** Long enough that no save comes due in a test that doesn't wait for one. */
  const noSaveDelay = 1000;
  /** Short enough to wait for a save. */
  const saveDelay = 20;

  type AutoSaveSetup = { delay?: number; answer?: S.ValidationError[]; initialValues?: Values };
  const renderAutoSave = (
    schema: Schema,
    validationMode: ValidationMode,
    { delay = noSaveDelay, answer, initialValues = valid }: AutoSaveSetup = {},
  ) => {
    // Saves, or with an answer, fails with it, as a server that rejects the save does
    const onSubmit = mock((values: Values): Promise<Result<Values, S.ValidationError[]>> =>
      Promise.resolve(answer === undefined ? ok(values) : err(answer)),
    );
    const rendered = renderHook(
      ({ autoSave }: { autoSave: boolean }) =>
        useForm(schema, { initialValues, validationMode, onSubmit, ...(autoSave && { autoSave: { delay } }) }),
      { initialProps: { autoSave: true } },
    );
    return { onSubmit, ...rendered };
  };
  /** The person types a name, which leaves the form valid, and auto-save saves it. */
  const quietSave = async (result: Form, onSubmit: ReturnType<typeof renderAutoSave>['onSubmit']): Promise<void> => {
    act(() => result.current.getFieldProps('name').onChange({ target: { value: 'Grace' } } as never));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await settle();
  };
  /** Waits past the save delay, so a save that is due goes out. */
  const pastSaveDelay = async (): Promise<void> => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, saveDelay * 5));
    });
  };

  describe.each(schemas)('with %s', (_name, schema) => {
    test('one on a row just added waits, and hiddenErrors holds it', async () => {
      const { result, onSubmit } = renderAutoSave(schema, 'live');
      await addRow(result);

      const error = result.current.errors['rows.0.label'];
      expect(error).toBeDefined();
      expect(onSubmit).not.toHaveBeenCalled();
      expect(labelError(result)).toBeUndefined();
      expect(result.current.arrayHelpers('rows').getFieldError(0, 'label')).toBeUndefined();
      expect(result.current.hiddenErrors).toEqual({ 'rows.0.label': error! });
    });

    test.each(['live', 'blur', 'submit'] as const)(
      'a form that starts blank: once the delay passes, the save waits on errors nobody sees, and hiddenErrors names them, %s mode',
      async (mode) => {
        const { result, onSubmit } = renderAutoSave(schema, mode, { delay: saveDelay, initialValues: nameless });
        await typeZip(result);
        await pastSaveDelay();

        expect(onSubmit).not.toHaveBeenCalled();
        expect(result.current.isDirty).toBe(true);
        expect(Object.keys(result.current.errors).sort()).toEqual(['address.city', 'name']);
        expect(result.current.getFieldError('name')).toBeUndefined();
        expect(cityError(result)).toBeUndefined();
        expect(Object.keys(result.current.hiddenErrors).sort()).toEqual(['address.city', 'name']);
      },
    );

    test('a field the person touched shows its error', async () => {
      const { result } = renderAutoSave(schema, 'blur', { delay: saveDelay, initialValues: nameless });
      act(() => result.current.getFieldProps('name').onBlur());
      await settle();

      expect(result.current.getFieldError('name')).toBe(result.current.errors['name']);
      expect(result.current.getFieldError('name')).toBeDefined();
    });

    test('switching auto-save on or off changes nothing that shows', async () => {
      const { result, rerender } = renderAutoSave(schema, 'live');
      await typeZip(result);
      const error = result.current.errors['address.city'];
      expect(error).toBeDefined();
      expect(cityError(result)).toBeUndefined();

      rerender({ autoSave: false });
      expect(cityError(result)).toBeUndefined();

      rerender({ autoSave: true });
      expect(result.current.errors['address.city']).toBe(error);
      expect(cityError(result)).toBeUndefined();
    });

    test('a quiet save doesn’t count or mark, and a Save click after it counts and marks as before', async () => {
      const { result, onSubmit } = renderAutoSave(schema, 'live', { delay: saveDelay });
      await quietSave(result, onSubmit);

      expect(result.current.submitCount).toBe(0);
      // What the person touched: live mode marks a field on its first change
      expect(result.current.touched).toEqual({ name: true });

      await submit(result);

      expect(onSubmit).toHaveBeenCalledTimes(2);
      expect(result.current.submitCount).toBe(1);
      expect(result.current.touched).toEqual({ name: true, rows: true });
    });

    test('a Save click is a submit attempt: every error shows until a save passes', async () => {
      const { result } = renderAutoSave(schema, 'live', { initialValues: nameless });
      await submit(result);
      await typeZip(result);

      expect(result.current.getFieldError('name')).toBe(result.current.errors['name']);
      expect(cityError(result)).toBe(result.current.errors['address.city']);
      expect(cityError(result)).toBeDefined();
      expect(result.current.hiddenErrors).toEqual({});
    });

    test('a Save click that joins a quiet save already running counts at the click, and that save passing answers it', async () => {
      const { saves, onSubmit } = createGatedOnSubmit<Values>();
      const { result } = renderHook(() =>
        useForm(schema, { initialValues: valid, validationMode: 'live', onSubmit, autoSave: { delay: saveDelay } }),
      );
      act(() => result.current.getFieldProps('name').onChange({ target: { value: 'Grace' } } as never));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      let clicked!: ReturnType<typeof result.current.handleSubmit>;
      act(() => {
        clicked = result.current.handleSubmit();
      });
      expect(result.current.submitCount).toBe(1);
      await act(async () => {
        saves[0]!.resolve(undefined);
        await clicked;
      });
      expect(onSubmit).toHaveBeenCalledTimes(1);

      await addRow(result);

      expect(result.current.errors['rows.0.label']).toBeDefined();
      expect(labelError(result)).toBeUndefined();
    });

    test('a Save click that joins a quiet save after it passed, from an effect of the commit that shows it, is answered by it', async () => {
      await withoutAct(async () => {
        const { saves, onSubmit } = createGatedOnSubmit<Values>();
        const latest: { form?: UseFormReturn<Values>; queued: boolean; clicked?: Promise<unknown> } = { queued: false };
        // Holds a Save click while a save runs, and sends it once isSubmitting goes false, as an app can
        const Form = () => {
          const form = useForm(schema, {
            initialValues: valid,
            validationMode: 'live',
            onSubmit,
            autoSave: { delay: saveDelay },
          });
          latest.form = form;
          useEffect(() => {
            if (!latest.queued || form.isSubmitting) return;
            latest.queued = false;
            latest.clicked = form.handleSubmit();
          }, [form]);
          return null;
        };
        renderElement(<Form />);
        latest.form?.getFieldProps('name').onChange({ target: { value: 'Grace' } } as never);
        await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
        latest.queued = true;
        saves[0]!.resolve(undefined);
        await waitFor(() => expect(latest.clicked).toBeDefined());
        await latest.clicked;
        await nextTask();
        // It joined the quiet save, which went out once
        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(latest.form?.submitCount).toBe(1);

        latest.form?.arrayHelpers('rows').push({} as never);
        await waitFor(() => expect(latest.form?.errors['rows.0.label']).toBeDefined());

        expect(latest.form?.getFieldError('rows.0.label' as never)).toBeUndefined();
      });
    });

    test('a quiet save that passes answers a Save click that failed: a row added after it waits', async () => {
      const { result, onSubmit } = renderAutoSave(schema, 'live', { delay: saveDelay, initialValues: nameless });
      // The click fails on the name, so the attempt is unanswered
      await submit(result);
      expect(result.current.submitCount).toBe(1);
      await quietSave(result, onSubmit);

      await addRow(result);

      expect(result.current.errors['rows.0.label']).toBeDefined();
      expect(labelError(result)).toBeUndefined();
    });

    test('a quiet save that fails marks the field its error is on, so that error shows', async () => {
      const { result, onSubmit } = renderAutoSave(schema, 'live', {
        delay: saveDelay,
        answer: [{ path: ['rows'], message: 'Too many rows' }],
      });
      await quietSave(result, onSubmit);

      // Marked as setServerErrors marks one. The save is still no submit attempt.
      expect(result.current.submitCount).toBe(0);
      expect(result.current.touched).toEqual({ name: true, rows: true });
      expect(result.current.getFieldError('rows')).toBe('Too many rows');

      await typeZip(result);

      // An error on a field nobody touched waits for a touch
      expect(result.current.errors['address.city']).toBeDefined();
      expect(cityError(result)).toBeUndefined();
    });

    test.each(['submit', 'blur', 'live'] as const)(
      'a record the schema rejects, arriving after a quiet save, is checked: isValid is false, and its error waits, %s mode',
      async (mode) => {
        const onSubmit = mock((): void => {});
        const { result, rerender } = renderHook(
          ({ record }: { record: Values }) =>
            useForm(schema, { initialValues: record, validationMode: mode, onSubmit, autoSave: { delay: saveDelay } }),
          { initialProps: { record: valid } },
        );
        act(() => result.current.getFieldProps('name').onChange({ target: { value: 'Grace' } } as never));
        await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
        rerender({ record: { name: 'Grace', rows: [{ label: undefined as never }] } });
        await settle();

        const error = result.current.errors['rows.0.label'];
        expect(error).toBeDefined();
        expect(result.current.isValid).toBe(false);
        expect(labelError(result)).toBeUndefined();
        expect(result.current.hiddenErrors).toEqual({ 'rows.0.label': error! });
      },
    );

    test.each(['submit', 'blur'] as const)(
      'a record that arrives in the render that switches auto-save on is checked too, %s mode',
      async (mode) => {
        const { result, rerender } = renderHook(
          ({ record, autoSave }: { record: Values; autoSave: boolean }) =>
            useForm(schema, {
              initialValues: record,
              validationMode: mode,
              onSubmit: () => {},
              ...(autoSave && { autoSave: { delay: noSaveDelay } }),
            }),
          { initialProps: { record: valid, autoSave: false } },
        );
        rerender({ record: { name: 'Grace', rows: [{ label: undefined as never }] }, autoSave: true });
        await settle();

        const error = result.current.errors['rows.0.label'];
        expect(error).toBeDefined();
        expect(result.current.isValid).toBe(false);
        expect(result.current.hiddenErrors).toEqual({ 'rows.0.label': error! });
      },
    );

    test('in mount mode every error shows from the start, as without auto-save', async () => {
      const { result } = renderAutoSave(schema, 'mount', {
        initialValues: { ...valid, address: { zip: '0150' } as never },
      });
      await settle();

      expect(cityError(result)).toBe(result.current.errors['address.city']);
      expect(cityError(result)).toBeDefined();
    });
  });
});

describe('a Save click that joins a quiet save', () => {
  test('a Save click that joins a quiet save after it passed is answered by it, even when its count’s walk throws', async () => {
    const consoleError = spyOn(console, 'error').mockImplementation(() => {});
    try {
      await withoutAct(async () => {
        const boom = new Error('boom');
        // A value whose walk throws while armed: only the count at the join walks the values then
        let armed = false;
        const tricky = {
          get deep() {
            if (armed) throw boom;
            return 'x';
          },
        };
        // A schema of your own that, once switched, reports an error at a path the values don't hold
        let ghost = false;
        const validator = (input: unknown): Result<Record<string, unknown>, S.ValidationError[]> =>
          ghost ? err([{ path: ['ghost'], message: 'Ghost is wrong' }]) : ok(input as Record<string, unknown>);
        const { saves, onSubmit } = createGatedOnSubmit<Record<string, unknown>>();
        const latest: { form?: UseFormReturn<Record<string, unknown>>; queued: boolean; clicked?: Promise<unknown> } = {
          queued: false,
        };
        const Form = () => {
          const form = useForm(validator, { initialValues: { name: '' }, onSubmit, autoSave: { delay: 20 } });
          latest.form = form;
          useEffect(() => {
            if (!latest.queued || form.isSubmitting) return;
            latest.queued = false;
            armed = true;
            try {
              latest.clicked = form.handleSubmit();
            } finally {
              armed = false;
            }
          }, [form]);
          return null;
        };
        renderElement(<Form />);
        latest.form?.setFieldValue('tricky', tricky);
        await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
        latest.queued = true;
        saves[0]!.resolve(undefined);
        await waitFor(() => expect(latest.clicked).toBeDefined());
        await latest.clicked;
        await nextTask();
        expect(consoleError).toHaveBeenCalledWith('Form submission error:', boom);
        expect(latest.form?.submitCount).toBe(1);

        ghost = true;
        const form = latest.form;
        await form?.validateForm(form.values);
        await waitFor(() => expect(latest.form?.errors['ghost']).toBe('Ghost is wrong'));

        // The save that passed answered the attempt, so an error nobody touched waits
        expect(latest.form?.getFieldError('ghost')).toBeUndefined();
      });
    } finally {
      consoleError.mockRestore();
    }
  });
});
