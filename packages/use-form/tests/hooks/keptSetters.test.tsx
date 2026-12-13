import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';

import { err, ok, type Result } from '@railway-ts/pipelines/result';
import * as S from '@railway-ts/pipelines/schema';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useLayoutEffect } from 'react';

import { useForm } from '../../src/useForm';
import { createGatedOnSubmit, createGatedValidator, nextTask } from '../fixtures/gates';
import { refused } from '../fixtures/lines';
import { publishValidator, type PublishForm } from '../fixtures/validators';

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

  test('validateForm checks with the new schema', async () => {
    const { result, rerender } = renderSwitching(before);
    const { validateForm } = result.current;

    rerender({ schema: after, validationMode: 'live' });
    const outcome = await act(() => validateForm({ name: 'Ada', company: 'ACME' }));

    expect(outcome).toEqual(ok({ name: 'Ada', company: 'ACME' }));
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

  test('every method that acts is the same function as the schema, onSubmit, savedValues, messages and the mode change', () => {
    const { result, rerender } = renderHook(
      ({ schema, mode, submitFailed }) =>
        useForm<Values>(schema, {
          initialValues: { name: 'Ada' },
          validationMode: mode,
          // Inline, so a new function on every render
          onSubmit: (values) => ok(values),
          savedValues: (saved) => saved,
          messages: { submitFailed },
        }),
      { initialProps: { schema: before, mode: 'live' as Mode, submitFailed: 'First' } },
    );
    const first = result.current;

    rerender({ schema: after, mode: 'mount', submitFailed: 'Second' });
    rerender({ schema: before, mode: 'blur', submitFailed: 'Third' });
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

describe('a submission takes the submit options as it starts', () => {
  test('one already running keeps the onSubmit and the messages it started with', async () => {
    const { pending, gated } = createGatedValidator<Values>();
    const failsOne = mock((_values: Values): void => {
      throw new Error('down');
    });
    const onSubmitTwo = mock((_values: Values) => {});
    const consoleError = spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { result, rerender } = renderHook(
        ({ onSubmit, submitFailed }) =>
          useForm<Values>(gated, { initialValues: { name: 'Ada' }, onSubmit, messages: { submitFailed } }),
        { initialProps: { onSubmit: failsOne, submitFailed: 'First' } },
      );

      let submitted!: ReturnType<typeof result.current.handleSubmit>;
      act(() => {
        submitted = result.current.handleSubmit();
      });
      await act(async () => {
        while (pending.length === 0) await nextTask();
      });
      rerender({ onSubmit: onSubmitTwo, submitFailed: 'Second' });
      let outcome: unknown;
      await act(async () => {
        pending[0]!.resolve(ok({ name: 'Ada' }));
        outcome = await submitted;
      });

      expect(failsOne).toHaveBeenCalledTimes(1);
      expect(onSubmitTwo).not.toHaveBeenCalled();
      expect(outcome).toEqual(err([{ path: [], message: 'First' }]));
    } finally {
      consoleError.mockRestore();
    }
  });

  test('a follow-up of the same record takes the onSubmit of the commit it starts in', async () => {
    const { saves, onSubmit: gatedOne } = createGatedOnSubmit<Values>();
    const onSubmitTwo = mock((_values: Values) => {});
    const { result, rerender } = renderHook(
      ({ onSubmit }) => useForm<Values>(before, { initialValues: { name: 'Ada' }, onSubmit }),
      { initialProps: { onSubmit: gatedOne as typeof gatedOne | typeof onSubmitTwo } },
    );

    act(() => {
      void result.current.handleSubmit();
    });
    await act(async () => {
      while (saves.length === 0) await nextTask();
    });
    act(() => result.current.setFieldValue('name', 'Grace'));
    let followUp!: ReturnType<typeof result.current.handleSubmit>;
    act(() => {
      followUp = result.current.handleSubmit();
    });
    rerender({ onSubmit: onSubmitTwo });
    await act(async () => {
      saves[0]!.resolve(undefined);
      await followUp;
    });

    expect(gatedOne).toHaveBeenCalledTimes(1);
    expect(onSubmitTwo.mock.calls).toEqual([[{ name: 'Grace' }]]);
  });
  test('a follow-up of the same record checks with the schema of the commit it starts in', async () => {
    const { saves, onSubmit } = createGatedOnSubmit<Values>();
    const refusesName = (): Result<Values, S.ValidationError[]> => err([{ path: ['name'], message: 'Not now' }]);
    const { result, rerender } = renderHook(
      ({ schema }) => useForm<Values>(schema, { initialValues: { name: 'Ada' }, onSubmit }),
      { initialProps: { schema: before } },
    );

    act(() => {
      void result.current.handleSubmit();
    });
    await act(async () => {
      while (saves.length === 0) await nextTask();
    });
    act(() => result.current.setFieldValue('name', 'Grace'));
    let followUp!: ReturnType<typeof result.current.handleSubmit>;
    act(() => {
      followUp = result.current.handleSubmit();
    });
    rerender({ schema: refusesName });
    let outcome: unknown;
    await act(async () => {
      saves[0]!.resolve(undefined);
      outcome = await followUp;
    });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(outcome).toEqual(err([{ path: ['name'], message: 'Not now' }]));
  });

  test('one already running reports a check that went stale with the message it started with', async () => {
    const { pending, gated } = createGatedValidator<Values>();
    const { result, rerender } = renderHook(
      ({ changedWhileChecking }) =>
        useForm<Values>(gated, {
          initialValues: { name: 'Ada' },
          onSubmit: () => {},
          messages: { changedWhileChecking },
        }),
      { initialProps: { changedWhileChecking: 'First' } },
    );

    let submitted!: ReturnType<typeof result.current.handleSubmit>;
    act(() => {
      submitted = result.current.handleSubmit();
    });
    await act(async () => {
      while (pending.length === 0) await nextTask();
    });
    act(() => result.current.setFieldValue('name', 'Grace', false));
    rerender({ changedWhileChecking: 'Second' });
    let outcome: unknown;
    await act(async () => {
      pending[0]!.resolve(err([{ path: ['name'], message: 'Bad' }]));
      outcome = await submitted;
    });

    expect(outcome).toEqual(
      err([
        { path: ['name'], message: 'Bad' },
        { path: [], message: 'First' },
      ]),
    );
  });

  test('one already running reports a save a newer version overtook with the message it started with', async () => {
    const { pending, gated } = createGatedValidator<Values>();
    const onSubmit = mock((_values: Values) => {});
    const { result, rerender } = renderHook(
      ({ initialValues, changedWhileSaving }) =>
        useForm<Values>(gated, { initialValues, onSubmit, messages: { changedWhileSaving } }),
      { initialProps: { initialValues: { name: 'Ada' }, changedWhileSaving: 'First' } },
    );

    let submitted!: ReturnType<typeof result.current.handleSubmit>;
    act(() => {
      submitted = result.current.handleSubmit();
    });
    await act(async () => {
      while (pending.length === 0) await nextTask();
    });
    rerender({ initialValues: { name: 'Newer' }, changedWhileSaving: 'Second' });
    let outcome: unknown;
    await act(async () => {
      pending[0]!.resolve(ok({ name: 'Ada' }));
      outcome = await submitted;
    });

    expect(onSubmit).not.toHaveBeenCalled();
    expect(outcome).toEqual(err([{ path: [], message: 'First' }]));
  });
});

describe('a submission whose record a resetKey switch retired', () => {
  const recordA: PublishForm = { title: 'Hello', status: 'draft', tags: [] };
  const recordB: PublishForm = { title: 'B', status: 'published', tags: ['x'] };
  // The next record's schema refuses every value, so a check with it fails
  const refusesAll = (): Result<PublishForm, S.ValidationError[]> =>
    err([{ path: ['title'], message: 'Not this record' }]);
  type Props = {
    record: PublishForm;
    id: string;
    validator: (value: unknown) => Result<PublishForm, S.ValidationError[]>;
  };

  /** A form whose onSubmit, savedValues and messages close over the record's id, as the Edit Record recipe writes it. */
  const renderRecords = (onSubmit: (id: string, values: PublishForm) => Promise<void>) => {
    const saved: string[] = [];
    const rendered = renderHook(
      ({ record, id, validator }: Props) =>
        useForm(validator, {
          initialValues: record,
          resetKey: id,
          onSubmit: (values) => onSubmit(id, values),
          savedValues: (values) => {
            saved.push(id);
            return values;
          },
          messages: { submitFailed: `Failed for ${id}` },
        }),
      { initialProps: { record: recordA, id: 'a', validator: publishValidator } },
    );
    return { ...rendered, saved };
  };

  test('a follow-up it queued uses the schema, onSubmit and savedValues of the call that queued it', async () => {
    const calls: { savedInto: string; title: string }[] = [];
    const gates: (() => void)[] = [];
    const { result, rerender, saved } = renderRecords(async (id, values) => {
      calls.push({ savedInto: id, title: values.title });
      await new Promise<void>((resolve) => gates.push(resolve));
    });

    act(() => result.current.setFieldValue('title', 'A1'));
    act(() => {
      void result.current.handleSubmit();
    });
    await waitFor(() => expect(calls.length).toBe(1));
    act(() => result.current.setFieldValue('title', 'A2'));
    let followUp!: Promise<unknown>;
    act(() => {
      followUp = result.current.handleSubmit();
    });
    rerender({ record: recordB, id: 'b', validator: refusesAll });
    await act(async () => {
      gates[0]!();
      await nextTask();
    });
    await waitFor(() => expect(calls.length).toBe(2));
    await act(async () => {
      gates[1]!();
      await followUp;
    });

    expect(calls).toEqual([
      { savedInto: 'a', title: 'A1' },
      { savedInto: 'a', title: 'A2' },
    ]);
    expect(saved).toEqual(['a', 'a']);
  });

  test('a follow-up it queued that fails reports with the messages of the call that queued it', async () => {
    const gates: (() => void)[] = [];
    const consoleError = spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { result, rerender } = renderRecords(async (_id, values) => {
        if (values.title === 'A2') throw new Error('down');
        await new Promise<void>((resolve) => gates.push(resolve));
      });

      act(() => result.current.setFieldValue('title', 'A1'));
      act(() => {
        void result.current.handleSubmit();
      });
      await waitFor(() => expect(gates.length).toBe(1));
      act(() => result.current.setFieldValue('title', 'A2'));
      let followUp!: Promise<unknown>;
      act(() => {
        followUp = result.current.handleSubmit();
      });
      rerender({ record: recordB, id: 'b', validator: refusesAll });
      let outcome: unknown;
      await act(async () => {
        gates[0]!();
        outcome = await followUp;
      });

      expect(outcome).toEqual(err([{ path: [], message: 'Failed for a' }]));
    } finally {
      consoleError.mockRestore();
    }
  });

  test('a follow-up it queued uses the options of the call, not those of an earlier commit of its record', async () => {
    const calls: string[] = [];
    const gates: (() => void)[] = [];
    const { result, rerender } = renderHook(
      ({ record, id, version }: { record: PublishForm; id: string; version: string }) =>
        useForm(publishValidator, {
          initialValues: record,
          resetKey: id,
          onSubmit: async () => {
            calls.push(`${id} ${version}`);
            await new Promise<void>((resolve) => gates.push(resolve));
          },
        }),
      { initialProps: { record: recordA, id: 'a', version: 'v1' } },
    );

    rerender({ record: recordA, id: 'a', version: 'v2' });
    act(() => result.current.setFieldValue('title', 'A1'));
    act(() => {
      void result.current.handleSubmit();
    });
    await waitFor(() => expect(calls.length).toBe(1));
    act(() => result.current.setFieldValue('title', 'A2'));
    let followUp!: Promise<unknown>;
    act(() => {
      followUp = result.current.handleSubmit();
    });
    rerender({ record: recordB, id: 'b', version: 'v1' });
    await act(async () => {
      gates[0]!();
      await nextTask();
    });
    await waitFor(() => expect(calls.length).toBe(2));
    await act(async () => {
      gates[1]!();
      await followUp;
    });

    expect(calls).toEqual(['a v2', 'a v2']);
  });
});
