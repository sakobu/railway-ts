import { describe, expect, mock, test } from 'bun:test';

import { err, ok, type Result } from '@railway-ts/pipelines/result';
import * as S from '@railway-ts/pipelines/schema';
import { act, renderHook, waitFor } from '@testing-library/react';
import { z } from 'zod';

import { useForm } from '../../src/useForm';

type ValidationMode = 'live' | 'blur' | 'mount' | 'submit';

// When an error shows. Before a submit, on a touched field. Once a submit was attempted, until a reset, always in
// mount mode, and always while auto-save is on, as soon as it exists: also on a field the values didn't hold, which no
// list of touched fields names. A submit attempt is a submission the app asked for: an auto-save's save is not one.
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

describe('once a submit was attempted, every error shows as soon as it exists', () => {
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
      expect(result.current.getFieldError('rows.0.label' as never)).toBe(error);
      expect(result.current.arrayHelpers('rows').getFieldError(0, 'label')).toBe(error);
    });

    test('a submit that passed counts too', async () => {
      const { result } = render(schema, 'live');
      await submit(result);
      expect(result.current.errors).toEqual({});

      await typeZip(result);

      expect(cityError(result)).toBeDefined();
    });

    test('setFieldTouched(field, false) no longer hides an error', async () => {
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
      await act(async () => {
        await result.current.validateForm(result.current.values);
      });

      expect(result.current.submitCount).toBe(0);
      expect(result.current.errors['rows.0.label']).toBeDefined();
      expect(result.current.getFieldError('rows.0.label' as never)).toBe(result.current.errors['rows.0.label']);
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

    test('a row added leaves its label’s error hidden, and validateForm() is no submit', async () => {
      const { result } = render(schema, 'live');
      await addRow(result);
      await act(async () => {
        await result.current.validateForm(result.current.values);
      });

      expect(result.current.errors['rows.0.label']).toBeDefined();
      expect(result.current.getFieldError('rows.0.label' as never)).toBeUndefined();
      expect(result.current.arrayHelpers('rows').getFieldError(0, 'label')).toBeUndefined();
    });
  });
});

describe('a reset starts over', () => {
  describe.each(schemas)('with %s', (_name, schema) => {
    test('after resetForm(), an error shows on a touched field only, until the next submit', async () => {
      const { result } = render(schema, 'live');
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
      const { result, rerender } = render(schema, 'live', valid, 'a');
      await submit(result);

      rerender({ values: valid, key: 'b' });
      await settle();
      expect(result.current.submitCount).toBe(0);

      await typeZip(result);
      expect(result.current.errors['address.city']).toBeDefined();
      expect(cityError(result)).toBeUndefined();
    });

    test('a follow of new initialValues is no reset: the errors keep showing', async () => {
      const { result, rerender } = render(schema, 'live');
      await submit(result);

      // The record comes back from the server with a zip and no city, and the form follows it
      rerender({ values: { ...valid, address: { zip: '0150' } as never }, key: undefined });
      await settle();
      await act(async () => {
        await result.current.validateForm(result.current.values);
      });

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
      // so a gate of your own needs the count as well
      expect(result.current.touched['address.city']).toBeUndefined();
      expect(result.current.submitCount > 0 && result.current.errors['address.city'] !== undefined).toBe(true);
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

describe('with auto-save on, every error shows from the start', () => {
  // An auto-save form has no Save press to reveal an error, and an error nobody sees stops it saving. Its saves are no
  // submit attempts, so once it is switched off an error waits for a touch, whether a save ran or not.

  /** Long enough that no save comes due in a test that doesn't wait for one. */
  const noSaveDelay = 1000;
  /** Short enough to wait for a save. */
  const saveDelay = 20;

  const renderAutoSave = (
    schema: Schema,
    validationMode: ValidationMode,
    delay = noSaveDelay,
    answer?: S.ValidationError[],
  ) => {
    // Saves, or with an answer, fails with it, as a server that rejects the save does
    const onSubmit = mock((values: Values): Promise<Result<Values, S.ValidationError[]>> =>
      Promise.resolve(answer === undefined ? ok(values) : err(answer)),
    );
    const rendered = renderHook(
      ({ autoSave }: { autoSave: boolean }) =>
        useForm(schema, { initialValues: valid, validationMode, onSubmit, ...(autoSave && { autoSave: { delay } }) }),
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

  describe.each(schemas)('with %s', (_name, schema) => {
    test('one on a row just added, before any save', async () => {
      const { result, onSubmit } = renderAutoSave(schema, 'live');
      await addRow(result);

      const error = result.current.errors['rows.0.label'];
      expect(error).toBeDefined();
      expect(onSubmit).not.toHaveBeenCalled();
      expect(result.current.submitCount).toBe(0);
      expect(result.current.getFieldError('rows.0.label' as never)).toBe(error);
      expect(result.current.arrayHelpers('rows').getFieldError(0, 'label')).toBe(error);
    });

    test('one on a field the values didn’t hold, before any save', async () => {
      const { result, onSubmit } = renderAutoSave(schema, 'live');
      await typeZip(result);

      expect(onSubmit).not.toHaveBeenCalled();
      expect(result.current.submitCount).toBe(0);
      expect(cityError(result)).toBe(result.current.errors['address.city']);
      expect(cityError(result)).toBeDefined();
    });

    test('in blur mode it shows once a check has found it', async () => {
      const { result } = renderAutoSave(schema, 'blur');
      await typeZip(result);
      // blur mode doesn't check on a change
      expect(result.current.errors).toEqual({});

      act(() => result.current.getFieldProps('address.zip').onBlur());
      await settle();

      expect(result.current.touched['address.city']).toBeUndefined();
      expect(cityError(result)).toBe(result.current.errors['address.city']);
      expect(cityError(result)).toBeDefined();
    });

    test('a quiet save doesn’t count or mark, and a Save click after it counts and marks as before', async () => {
      const { result, onSubmit } = renderAutoSave(schema, 'live', saveDelay);
      await quietSave(result, onSubmit);

      expect(result.current.submitCount).toBe(0);
      // What the person touched: live mode marks a field on its first change
      expect(result.current.touched).toEqual({ name: true });

      await submit(result);

      expect(onSubmit).toHaveBeenCalledTimes(2);
      expect(result.current.submitCount).toBe(1);
      expect(result.current.touched).toEqual({ name: true, rows: true });
    });

    test('switched off before any save, an error on an untouched field waits for a touch again', async () => {
      const { result, rerender, onSubmit } = renderAutoSave(schema, 'live');
      await typeZip(result);
      const error = result.current.errors['address.city'];
      expect(error).toBeDefined();
      expect(cityError(result)).toBe(error);

      rerender({ autoSave: false });

      expect(onSubmit).not.toHaveBeenCalled();
      expect(result.current.errors['address.city']).toBe(error);
      expect(cityError(result)).toBeUndefined();
    });

    test('switched off after a quiet save, an error on an untouched field waits for a touch again too', async () => {
      const { result, rerender, onSubmit } = renderAutoSave(schema, 'live', saveDelay);
      await quietSave(result, onSubmit);
      await typeZip(result);
      const error = result.current.errors['address.city'];
      expect(error).toBeDefined();
      expect(cityError(result)).toBe(error);

      rerender({ autoSave: false });

      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(result.current.submitCount).toBe(0);
      expect(result.current.errors['address.city']).toBe(error);
      expect(cityError(result)).toBeUndefined();
    });

    test('a quiet save that fails marks the field its error is on, and that error stays shown once auto-save is off', async () => {
      const { result, rerender, onSubmit } = renderAutoSave(schema, 'live', saveDelay, [
        { path: ['rows'], message: 'Too many rows' },
      ]);
      await quietSave(result, onSubmit);

      // Marked as setServerErrors marks one. The save is still no submit attempt.
      expect(result.current.submitCount).toBe(0);
      expect(result.current.touched).toEqual({ name: true, rows: true });

      await typeZip(result);
      expect(result.current.errors['address.city']).toBeDefined();
      rerender({ autoSave: false });

      expect(result.current.getFieldError('rows')).toBe('Too many rows');
      // An error on a field nobody touched waits for a touch
      expect(cityError(result)).toBeUndefined();
    });
  });
});
