import { describe, expect, test } from 'bun:test';

import * as S from '@railway-ts/pipelines/schema';
import { act, renderHook } from '@testing-library/react';
import { z } from 'zod';

import { useForm } from '../../src/useForm';

type ValidationMode = 'live' | 'blur' | 'mount' | 'submit';

// When an error shows. Before a submit, on a touched field. Once a submit was attempted, until a reset, and always in
// mount mode, as soon as it exists: also on a field the values didn't hold, which no list of touched fields names.
// The rule needs nothing from the schema, so every case runs with a railway schema and a Zod schema.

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

const valid: Values = { name: 'Ada', rows: [] };
/** Fails on the name, which the values don't hold. */
const nameless = { rows: [] } as never;

const render = (
  schema: (typeof schemas)[number][1],
  validationMode: ValidationMode,
  initialValues: Values = valid,
  resetKey?: string,
) =>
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
  });

  test('shows after the first submit when a field validator found it', async () => {
    const { result } = renderHook(() =>
      useForm(zod, {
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
  });

  test('setFieldTouched(field, false) no longer hides an error', async () => {
    const { result } = render(railway, 'live', nameless);
    await submit(result);
    expect(result.current.getFieldError('name')).toBe('Field is required');

    act(() => result.current.setFieldTouched('name', false, false));

    expect(result.current.touched['name']).toBe(false);
    expect(result.current.getFieldError('name')).toBe('Field is required');
  });

  test('in mount mode an error found after mount shows, with no submit', async () => {
    const { result } = render(zod, 'mount');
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
  test('after resetForm(), an error shows on a touched field only, until the next submit', async () => {
    const { result } = render(railway, 'live');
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
    const { result, rerender } = render(railway, 'live', valid, 'a');
    await submit(result);

    rerender({ values: valid, key: 'b' });
    await settle();
    expect(result.current.submitCount).toBe(0);

    await typeZip(result);
    expect(result.current.errors['address.city']).toBeDefined();
    expect(cityError(result)).toBeUndefined();
  });

  test('a follow of new initialValues is no reset: the errors keep showing', async () => {
    const { result, rerender } = render(zod, 'live');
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

describe('`touched` is what it was', () => {
  test('a submit marks the fields the values hold, not the field its check found an error on', async () => {
    const { result } = render(zod, 'submit');
    await typeZip(result);
    await submit(result);

    expect(result.current.touched).toEqual({ name: true, rows: true, address: true, 'address.zip': true });
    // so a gate of your own needs the count as well
    expect(result.current.touched['address.city']).toBeUndefined();
    expect(result.current.submitCount > 0 && result.current.errors['address.city'] !== undefined).toBe(true);
  });

  test('mount mode marks the fields the values hold', async () => {
    const { result } = render(railway, 'mount', { ...valid, address: { zip: '0150' } as never });
    await settle();

    expect(result.current.touched).toEqual({ name: true, rows: true, address: true, 'address.zip': true });
  });
});

describe('with auto-save on, every error shows from the start', () => {
  // An auto-save form has no Save press to reveal an error, and an error nobody sees stops it saving. No save runs
  // in these tests: the form is unchanged or invalid throughout, so the rule is the option's, not a save's.
  const renderAutoSave = (schema: (typeof schemas)[number][1], validationMode: ValidationMode) =>
    renderHook(
      ({ autoSave }: { autoSave: boolean }) =>
        useForm(schema, { initialValues: valid, validationMode, ...(autoSave && { autoSave: { delay: 1000 } }) }),
      { initialProps: { autoSave: true } },
    );

  describe.each(schemas)('with %s', (_name, schema) => {
    test('one on a row just added, before any save', async () => {
      const { result } = renderAutoSave(schema, 'live');
      await addRow(result);

      const error = result.current.errors['rows.0.label'];
      expect(error).toBeDefined();
      expect(result.current.submitCount).toBe(0);
      expect(result.current.getFieldError('rows.0.label' as never)).toBe(error);
      expect(result.current.arrayHelpers('rows').getFieldError(0, 'label')).toBe(error);
    });

    test('one on a field the values didn’t hold, before any save', async () => {
      const { result } = renderAutoSave(schema, 'live');
      await typeZip(result);

      expect(result.current.submitCount).toBe(0);
      expect(cityError(result)).toBe(result.current.errors['address.city']);
      expect(cityError(result)).toBeDefined();
    });
  });

  test('in blur mode it shows once a check has found it', async () => {
    const { result } = renderAutoSave(railway, 'blur');
    await typeZip(result);
    // blur mode doesn't check on a change
    expect(result.current.errors).toEqual({});

    act(() => result.current.getFieldProps('address.zip').onBlur());
    await settle();

    expect(result.current.touched['address.city']).toBeUndefined();
    expect(cityError(result)).toBe('Field is required');
  });

  test('with auto-save switched off, an error waits for a touch again', async () => {
    const { result, rerender } = renderAutoSave(railway, 'live');
    await typeZip(result);
    expect(cityError(result)).toBe('Field is required');

    rerender({ autoSave: false });

    expect(result.current.errors['address.city']).toBe('Field is required');
    expect(cityError(result)).toBeUndefined();
  });
});
