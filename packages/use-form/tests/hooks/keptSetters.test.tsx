import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';

import { ok } from '@railway-ts/pipelines/result';
import * as S from '@railway-ts/pipelines/schema';
import { act, renderHook } from '@testing-library/react';
import { useLayoutEffect } from 'react';

import { useForm } from '../../src/useForm';
import { createGatedOnSubmit } from '../fixtures/gates';
import { refused } from '../fixtures/lines';

// A setter kept from an earlier render, in an effect with no dependencies, a subscription or a timer, acts on the form
// as it is when it is called: it asks the latest schema, checks with it, and follows the latest mode. So the setters
// are the same functions for as long as the form lives.

const text = (message: string) => S.required(S.chain(S.string(), S.minLength(1, message)));
const before = S.object({ name: text('Name is required') });
const after = S.object({
  name: text('Enter a name'),
  company: S.optional(S.string()),
  tags: S.optional(S.array(S.string())),
});
type Mode = 'live' | 'blur' | 'mount' | 'submit';
type Values = { name: string; company?: string | undefined; tags?: string[] | undefined };
type Schema = S.Validator<unknown, Values>;

let consoleError: ReturnType<typeof spyOn<Console, 'error'>>;
beforeEach(() => {
  consoleError = spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  consoleError.mockRestore();
});

/** A form of `{ name }` whose schema and mode the test switches. */
const renderSwitching = (schema: Schema, validationMode: Mode = 'live') =>
  renderHook(
    ({ schema, validationMode }) => useForm<Values>(schema, { initialValues: { name: 'Ada' }, validationMode }),
    { initialProps: { schema, validationMode } },
  );

describe('a setter kept from before the schema changed', () => {
  test('setFieldValue writes a field the new schema added, and its check uses the new schema', () => {
    const { result, rerender } = renderSwitching(before);
    const kept = result.current.setFieldValue;

    rerender({ schema: after, validationMode: 'live' });
    act(() => kept('company', 'ACME'));
    act(() => kept('name', ''));

    expect(result.current.values).toEqual({ name: '', company: 'ACME' });
    expect(result.current.errors).toEqual({ name: 'Enter a name' });
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('setFieldValue refuses a field the new schema dropped, with its line', () => {
    const { result, rerender } = renderSwitching(after);
    const kept = result.current.setFieldValue;

    rerender({ schema: before, validationMode: 'live' });
    act(() => kept('company', 'ACME'));

    expect(result.current.values).toEqual({ name: 'Ada' });
    expect(consoleError.mock.calls).toEqual([[refused('company')]]);
  });

  test('setValues and an array helper write a field the new schema added', () => {
    const { result, rerender } = renderSwitching(before);
    const { setValues } = result.current;
    const tags = result.current.arrayHelpers('tags');

    rerender({ schema: after, validationMode: 'live' });
    act(() => setValues({ company: 'ACME' }));
    act(() => tags.push('new'));

    expect(result.current.values).toEqual({ name: 'Ada', company: 'ACME', tags: ['new'] });
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('handleSubmit checks with the new schema', async () => {
    const { result, rerender } = renderSwitching(before);
    const { handleSubmit, setFieldValue } = result.current;

    rerender({ schema: after, validationMode: 'live' });
    act(() => setFieldValue('company', 'ACME'));
    const outcome = await act(() => handleSubmit());

    expect(outcome).toEqual(ok({ name: 'Ada', company: 'ACME' }));
  });

  test('a layout effect of the commit that passes the new schema writes with it', () => {
    const { result, rerender } = renderHook(
      ({ schema, path }) => {
        const form = useForm<Values>(schema, { initialValues: { name: 'Ada' } });
        const { setFieldValue } = form;
        useLayoutEffect(() => {
          if (path) setFieldValue(path, 'ACME');
        }, [setFieldValue, path]);
        return form;
      },
      { initialProps: { schema: before, path: '' } },
    );

    rerender({ schema: after, path: 'company' });

    expect(result.current.values).toEqual({ name: 'Ada', company: 'ACME' });
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('a setter kept from before the mode changed follows the new mode', () => {
  test('setFieldValue kept from live mode neither touches nor checks in submit mode', () => {
    const { result, rerender } = renderSwitching(before, 'live');
    const kept = result.current.setFieldValue;

    rerender({ schema: before, validationMode: 'submit' });
    act(() => kept('name', ''));

    expect(result.current.touched).toEqual({});
    expect(result.current.errors).toEqual({});
  });

  test('setFieldTouched kept from submit mode checks in blur mode', () => {
    const { result, rerender } = renderSwitching(before, 'submit');
    const { setFieldValue, setFieldTouched } = result.current;
    act(() => setFieldValue('name', ''));

    rerender({ schema: before, validationMode: 'blur' });
    act(() => setFieldTouched('name'));

    expect(result.current.errors).toEqual({ name: 'Name is required' });
  });
});

test('the setters are the same functions after a new schema and a new mode', () => {
  const { result, rerender } = renderSwitching(before, 'live');
  const { setFieldValue, setValues, setFieldTouched } = result.current;

  rerender({ schema: after, validationMode: 'submit' });
  rerender({ schema: before, validationMode: 'blur' });

  expect(result.current.setFieldValue).toBe(setFieldValue);
  expect(result.current.setValues).toBe(setValues);
  expect(result.current.setFieldTouched).toBe(setFieldTouched);
});

describe('a method kept from an earlier render acts with the latest commit', () => {
  test('handleSubmit calls the latest onSubmit with the values the latest schema checked', async () => {
    const onSubmitOne = mock((_values: Values) => {});
    const onSubmitTwo = mock((_values: Values) => {});
    const { result, rerender } = renderHook(
      ({ schema, onSubmit }) => useForm<Values>(schema, { initialValues: { name: 'Ada' }, onSubmit }),
      { initialProps: { schema: before, onSubmit: onSubmitOne } },
    );
    const { handleSubmit, setFieldValue } = result.current;

    rerender({ schema: after, onSubmit: onSubmitTwo });
    act(() => setFieldValue('company', 'ACME'));
    await act(() => handleSubmit());

    expect(onSubmitOne).not.toHaveBeenCalled();
    expect(onSubmitTwo.mock.calls).toEqual([[{ name: 'Ada', company: 'ACME' }]]);
  });

  test('a submission already running keeps the savedValues it started with', async () => {
    const { saves, onSubmit } = createGatedOnSubmit<Values>();
    const savedOne = mock((saved: Values) => saved);
    const savedTwo = mock((saved: Values) => saved);
    const { result, rerender } = renderHook(
      ({ savedValues }) => useForm<Values>(before, { initialValues: { name: 'Ada' }, onSubmit, savedValues }),
      { initialProps: { savedValues: savedOne } },
    );

    let submitted!: ReturnType<typeof result.current.handleSubmit>;
    act(() => {
      submitted = result.current.handleSubmit();
    });
    await act(async () => {
      while (saves.length === 0) await Promise.resolve();
    });
    rerender({ savedValues: savedTwo });
    await act(async () => {
      saves[0]!.resolve(undefined);
      await submitted;
    });

    expect(savedOne).toHaveBeenCalledTimes(1);
    expect(savedTwo).not.toHaveBeenCalled();
  });

  test('handleSubmit kept from an earlier render reports with the latest messages', async () => {
    const throws = () => {
      throw new Error('down');
    };
    const { result, rerender } = renderHook(
      ({ submitFailed }) =>
        useForm<Values>(before, { initialValues: { name: 'Ada' }, onSubmit: throws, messages: { submitFailed } }),
      { initialProps: { submitFailed: 'First' } },
    );
    const { handleSubmit } = result.current;

    rerender({ submitFailed: 'Second' });
    await act(() => handleSubmit());

    expect(result.current.errors._root).toBe('Second');
  });

  test('resetForm kept from live mode does what mount mode does, after a switch to mount', () => {
    const { result, rerender } = renderSwitching(before, 'live');
    const { resetForm } = result.current;

    rerender({ schema: before, validationMode: 'mount' });
    act(() => result.current.setFieldTouched('name', false));
    act(() => resetForm());

    expect(result.current.touched).toEqual({ name: true });
  });

  test('every method that acts is the same function as onSubmit, savedValues, messages and the mode change', () => {
    const { result, rerender } = renderHook(
      ({ mode, submitFailed }) =>
        useForm<Values>(before, {
          initialValues: { name: 'Ada' },
          validationMode: mode,
          // Inline, so a new function on every render
          onSubmit: (values) => ok(values),
          savedValues: (saved) => saved,
          messages: { submitFailed },
        }),
      { initialProps: { mode: 'live' as Mode, submitFailed: 'First' } },
    );
    const first = result.current;

    rerender({ mode: 'mount', submitFailed: 'Second' });
    rerender({ mode: 'blur', submitFailed: 'Third' });
    const now = result.current;

    expect([
      now.handleSubmit === first.handleSubmit,
      now.resetForm === first.resetForm,
      now.validateForm === first.validateForm,
      now.setServerErrors === first.setServerErrors,
      now.clearServerErrors === first.clearServerErrors,
      now.setFieldValue === first.setFieldValue,
      now.setValues === first.setValues,
      now.setFieldTouched === first.setFieldTouched,
    ]).toEqual([true, true, true, true, true, true, true, true]);
  });
});
