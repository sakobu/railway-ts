import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';

import { ok } from '@railway-ts/pipelines/result';
import * as S from '@railway-ts/pipelines/schema';
import { act, renderHook } from '@testing-library/react';
import { useLayoutEffect } from 'react';

import { useForm } from '../../src/useForm';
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
