import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';

import * as S from '@railway-ts/pipelines/schema';
import { act, renderHook } from '@testing-library/react';
import { useLayoutEffect } from 'react';

import { useForm } from '../../src/useForm';
import { noIndex, noItemIndex, noList, noPath, notValues, refused } from '../fixtures/lines';

import type { Refusal } from '../../src/types';

// onRefusal receives each write or call the form refuses, with the line it would log and the path that line names, in
// place of console.error. It is reported as the line is logged: once per path, or once per form for a line that names
// no path.

const schema = S.object({
  name: S.required(S.string()),
  tags: S.array(S.string()),
  items: S.array(S.object({ label: S.required(S.string()) })),
});
type Values = S.InferSchemaType<typeof schema>;

const initialValues: Values = { name: 'Ada', tags: [], items: [{ label: 'a' }] };

/** A change event with the given target, as a binding's onChange takes it. */
const change = (target: Record<string, unknown>) => ({ target }) as never;

let consoleError: ReturnType<typeof spyOn<Console, 'error'>>;
beforeEach(() => {
  consoleError = spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  consoleError.mockRestore();
});

describe('onRefusal', () => {
  test('receives each refusal, with its line and the path the line names, and nothing is logged', () => {
    const onRefusal = mock((_refusal: Refusal) => {});
    const { result } = renderHook(() => useForm(schema, { initialValues, onRefusal }));

    act(() => result.current.setFieldValue('nmae', 'x'));
    act(() => result.current.setFieldValue('', 'x'));
    act(() => result.current.setValues(null as never));
    act(() => result.current.arrayHelpers('name').push('x' as never));
    act(() => result.current.arrayHelpers('tags').remove(Number.NaN));
    act(() =>
      result.current
        .arrayHelpers('items')
        .getFieldProps(-1, 'label')
        .onChange(change({ value: 'x' })),
    );

    expect(onRefusal.mock.calls).toEqual([
      [{ message: refused('nmae'), path: 'nmae' }],
      [{ message: noPath, path: undefined }],
      [{ message: notValues, path: undefined }],
      [{ message: noList('name'), path: 'name' }],
      [{ message: noIndex, path: undefined }],
      [{ message: noItemIndex, path: undefined }],
    ]);
    expect(result.current.values).toEqual(initialValues);
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('names a path setValues refused by its keys joined with dots', () => {
    const onRefusal = mock((_refusal: Refusal) => {});
    const { result } = renderHook(() => useForm(schema, { initialValues, onRefusal }));

    act(() => result.current.setValues({ name: 'Grace', nmae: 'x' } as never));

    expect(onRefusal.mock.calls).toEqual([[{ message: refused('nmae'), path: 'nmae' }]]);
    expect(result.current.values.name).toBe('Grace');
  });

  test('reports a path once, as its line is logged once, through resetForm() and a resetKey change', () => {
    const onRefusal = mock((_refusal: Refusal) => {});
    const { result, rerender } = renderHook(({ resetKey }) => useForm(schema, { initialValues, resetKey, onRefusal }), {
      initialProps: { resetKey: 1 },
    });

    act(() => result.current.setFieldValue('nmae', 1));
    act(() => result.current.setFieldValue('nmae', 2));
    act(() => result.current.resetForm());
    act(() => result.current.setFieldValue('nmae', 3));
    rerender({ resetKey: 2 });
    act(() => result.current.setFieldValue('nmae', 4));

    expect(onRefusal).toHaveBeenCalledTimes(1);
  });

  test('is read from the latest render: a new function receives the next refusal, and the setters stay the same', () => {
    const first = mock((_refusal: Refusal) => {});
    const second = mock((_refusal: Refusal) => {});
    const { result, rerender } = renderHook(({ onRefusal }) => useForm(schema, { initialValues, onRefusal }), {
      initialProps: { onRefusal: first },
    });
    const { setFieldValue } = result.current;

    rerender({ onRefusal: second });
    act(() => result.current.setFieldValue('nmae', 'x'));

    expect(result.current.setFieldValue).toBe(setFieldValue);
    expect(first).not.toHaveBeenCalled();
    expect(second.mock.calls).toEqual([[{ message: refused('nmae'), path: 'nmae' }]]);
  });

  test('a layout effect of the commit that passes a new function reports to it', () => {
    const first = mock((_refusal: Refusal) => {});
    const second = mock((_refusal: Refusal) => {});
    const { rerender } = renderHook(
      ({ onRefusal, path }) => {
        const form = useForm(schema, { initialValues, onRefusal });
        const { setFieldValue } = form;
        useLayoutEffect(() => {
          setFieldValue(path, 'x');
        }, [setFieldValue, path]);
        return form;
      },
      { initialProps: { onRefusal: first, path: 'nmae' } },
    );

    rerender({ onRefusal: second, path: 'emial' });

    expect(first.mock.calls).toEqual([[{ message: refused('nmae'), path: 'nmae' }]]);
    expect(second.mock.calls).toEqual([[{ message: refused('emial'), path: 'emial' }]]);
  });

  test('a throw from it reaches the call that was refused, which changes nothing', () => {
    const onRefusal = () => {
      throw new Error('refused');
    };
    const { result } = renderHook(() => useForm(schema, { initialValues, onRefusal }));

    expect(() => result.current.setFieldValue('nmae', 'x')).toThrow('refused');
    expect(result.current.values).toEqual(initialValues);
  });

  test('left out, or undefined, the line goes to console.error', () => {
    const { result } = renderHook(() => useForm(schema, { initialValues, onRefusal: undefined }));

    act(() => result.current.setFieldValue('nmae', 'x'));

    expect(consoleError.mock.calls).toEqual([[refused('nmae')]]);
  });
});
