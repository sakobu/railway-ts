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
});
