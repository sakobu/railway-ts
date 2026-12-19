import { describe, expect, test } from 'bun:test';

import * as S from '@railway-ts/pipelines/schema';
import { act, renderHook } from '@testing-library/react';

import { useForm } from '../../src/useForm';

// A form shows the errors of the union member the values are meant for, and one error a place where they fit none.
// 0.25 with pipelines 0.17.1 showed `radius: Unexpected field: 'radius'`, `kind: Value must be 'square'` and
// `side: Must be a number` for a circle whose radius is no number, the square's errors.

const circle = S.object({ kind: S.literal('circle'), radius: S.number() });
const square = S.object({ kind: S.literal('square'), side: S.number() });

describe('a union’s errors in a form', () => {
  test('a circle whose radius is no number shows the circle’s error, and a shape of no kind shows its kind’s', async () => {
    const schema = S.object({ shape: S.required(S.union([circle, square])) });
    const { result } = renderHook(() =>
      useForm(schema, { initialValues: { shape: { kind: 'circle', radius: 'big' } } as never }),
    );

    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.errors).toEqual({ 'shape.radius': 'Must be a number' });

    act(() => result.current.setFieldValue('shape', { kind: 'triangle' } as never));
    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.errors).toEqual({ 'shape.kind': 'Value must be one of: circle, square' });
  });

  test('a discriminatedUnion() given a tag that names no variant shows the variants at its field', async () => {
    const schema = S.object({ shape: S.required(S.discriminatedUnion('kind', { circle, square })) });
    const { result } = renderHook(() => useForm(schema, { initialValues: { shape: { kind: 'triangle' } } as never }));

    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.errors).toEqual({ 'shape.kind': 'Value must be one of: circle, square' });
  });
});
