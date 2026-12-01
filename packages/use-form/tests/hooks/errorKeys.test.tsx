import { describe, expect, test } from 'bun:test';

import * as S from '@railway-ts/pipelines/schema';
import { act, renderHook } from '@testing-library/react';

import { useForm } from '../../src/useForm';

// An error reaches the form under its field's own path: the path's segments joined with dots, then normalized.

describe('error keys', () => {
  test('an error on a top-level field whose key is all digits shows', async () => {
    const filled = S.chain(S.string(), S.nonEmpty('Required'));
    const schema = S.object({ '42': S.required(filled), name: S.required(filled) });
    const { result } = renderHook(() => useForm(schema, { initialValues: { '42': '', name: '' } }));

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.errors).toEqual({ '42': 'Required', name: 'Required' });
    expect(result.current.getFieldError('42')).toBe('Required');
  });

  test('a server error whose path has bracket notation in a segment shows at the dot path', () => {
    const schema = S.object({ addresses: S.array(S.object({ city: S.required(S.string()) })) });
    const { result } = renderHook(() => useForm(schema, { initialValues: { addresses: [{ city: 'Oslo' }] } }));

    act(() => result.current.setServerErrors([{ path: ['addresses[0]', 'city'], message: 'Unknown city' }]));

    expect(result.current.serverErrors).toEqual({ 'addresses.0.city': 'Unknown city' });
    expect(result.current.touched['addresses.0.city']).toBe(true);
    expect(result.current.getFieldError('addresses.0.city' as never)).toBe('Unknown city');
  });

  test('a schema error from refineAt with a bracket path shows at the dot path', async () => {
    const base = S.object({ items: S.array(S.object({ name: S.required(S.string()) })) });
    const schema = S.chain(
      base,
      S.refineAt<S.InferSchemaType<typeof base>>('items[0].name', (value) => value.items[0]?.name !== 'x', 'Taken'),
    );
    const { result } = renderHook(() => useForm(schema, { initialValues: { items: [{ name: 'x' }] } }));

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.clientErrors).toEqual({ 'items.0.name': 'Taken' });
    expect(result.current.getFieldError('items.0.name' as never)).toBe('Taken');
  });

  test('a whole-form error is at the root key, from the schema and from the server', async () => {
    const base = S.object({ a: S.required(S.string()), b: S.required(S.string()) });
    const schema = S.chain(
      base,
      S.refine<S.InferSchemaType<typeof base>>((value) => value.a !== value.b, 'Must differ'),
    );
    const { result } = renderHook(() => useForm(schema, { initialValues: { a: 'x', b: 'x' } }));

    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.clientErrors).toEqual({ [S.ROOT_ERROR_KEY]: 'Must differ' });

    act(() => result.current.setServerErrors([{ path: [], message: 'Service unavailable' }]));
    expect(result.current.errors[S.ROOT_ERROR_KEY]).toBe('Service unavailable');
  });

  const ownKeyIn = (map: Record<string, unknown>) => {
    expect(Object.hasOwn(map, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(map)).toBe(Object.prototype);
  };

  test('a server error at a path named __proto__ shows', () => {
    const schema = S.object({ ['__proto__']: S.required(S.string()) });
    const { result } = renderHook(() => useForm(schema, { initialValues: { ['__proto__']: '' } }));

    act(() => result.current.setServerErrors([{ path: ['__proto__'], message: 'P' }]));

    ownKeyIn(result.current.errors);
    ownKeyIn(result.current.touched);
    expect(result.current.errors['__proto__']).toBe('P');
    expect(result.current.getFieldError('__proto__')).toBe('P');
    expect(result.current.isValid).toBe(false);
    expect(Object.hasOwn(Object.prototype, 'P')).toBe(false);
    expect(Object.keys(Object.prototype)).toEqual([]);
  });

  test('a schema error at a path named __proto__ shows after a submit', async () => {
    const filled = S.chain(S.string(), S.nonEmpty('Required'));
    const schema = S.object({ ['__proto__']: S.required(filled), name: S.required(filled) });
    const { result } = renderHook(() => useForm(schema, { initialValues: { ['__proto__']: '', name: 'x' } }));

    await act(async () => {
      await result.current.handleSubmit();
    });

    ownKeyIn(result.current.errors);
    ownKeyIn(result.current.touched);
    expect(result.current.getFieldError('__proto__')).toBe('Required');
    expect(result.current.isValid).toBe(false);
    expect(Object.keys(Object.prototype)).toEqual([]);
  });

  test('a field whose key is all digits is written by setFieldValue, and its error clears', async () => {
    const filled = S.chain(S.string(), S.nonEmpty('Required'));
    const schema = S.object({ '42': S.required(filled), name: S.required(filled) });
    const { result } = renderHook(() => useForm(schema, { initialValues: { '42': '', name: 'x' } }));

    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.getFieldError('42')).toBe('Required');

    act(() => result.current.setFieldValue('42', 'y'));

    expect(result.current.values).toEqual({ '42': 'y', name: 'x' });
    expect(result.current.getFieldError('42')).toBeUndefined();
  });

  test('a field whose key is all digits is written by its bindings', async () => {
    const filled = S.chain(S.string(), S.nonEmpty('Required'));
    const schema = S.object({ '42': S.required(filled), name: S.required(filled) });
    const { result } = renderHook(() => useForm(schema, { initialValues: { '42': '', name: 'x' } }));

    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.getFieldError('42')).toBe('Required');

    act(() => result.current.getFieldProps('42').onChange({ target: { value: 'y' } } as never));

    expect(result.current.values).toEqual({ '42': 'y', name: 'x' });
    expect(result.current.getFieldError('42')).toBeUndefined();
  });

  describe('a field named __proto__ is written as an own key', () => {
    const filled = S.chain(S.string(), S.nonEmpty('Required'));
    const schema = S.object({ ['__proto__']: S.required(filled), name: S.required(filled) });
    // The values hold no such key, which the form's types reject
    const renderMissing = () => renderHook(() => useForm(schema, { initialValues: { name: 'x' } as never }));
    const submitted = async () => {
      const rendered = renderMissing();
      await act(async () => {
        await rendered.result.current.handleSubmit();
      });
      expect(rendered.result.current.getFieldError('__proto__')).toBe('Field is required');
      return rendered.result;
    };
    const ownProto = (values: object): unknown => Object.getOwnPropertyDescriptor(values, '__proto__')?.value;

    test('setFieldValue fills it in, and its error clears', async () => {
      const result = await submitted();

      act(() => result.current.setFieldValue('__proto__', 'y'));

      expect(ownProto(result.current.values)).toBe('y');
      expect(Object.getPrototypeOf(result.current.values)).toBe(Object.prototype);
      expect(result.current.getFieldError('__proto__')).toBeUndefined();
    });

    test('its binding fills it in, and its error clears', async () => {
      const result = await submitted();

      act(() => result.current.getFieldProps('__proto__').onChange({ target: { value: 'y' } } as never));

      expect(ownProto(result.current.values)).toBe('y');
      expect(Object.getPrototypeOf(result.current.values)).toBe(Object.prototype);
      expect(result.current.getFieldError('__proto__')).toBeUndefined();
    });

    test('a write below it, under a validator that says nothing, changes no prototype', () => {
      const nothing = (value: unknown, path?: string[]) => S.object({ name: S.required(S.string()) })(value, path);
      const { result } = renderHook(() => useForm(nothing, { initialValues: { name: 'x' } }));

      act(() => result.current.setFieldValue('__proto__.city', 'Oslo'));

      expect(Object.getPrototypeOf(result.current.values)).toBe(Object.prototype);
      expect(Reflect.get(result.current.values, 'city')).toBeUndefined();
      expect(ownProto(result.current.values)).toEqual({ city: 'Oslo' });
      expect(Object.hasOwn(Object.prototype, 'city')).toBe(false);
    });
  });
});
