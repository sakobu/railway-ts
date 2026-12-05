import { describe, test, expect } from 'bun:test';

import * as S from '@railway-ts/pipelines/schema';
import { renderHook, act } from '@testing-library/react';

import { useForm } from '../../src/useForm';

// What a form sees of object() taking a record only

describe('a class instance with fields', () => {
  class Address {
    city = 'LA';
    zip = '90001';
  }

  const address = S.object({ city: S.required(S.string()), zip: S.required(S.string()) });
  const schema = S.object({ address: S.required(address) });

  test('under an object() field, it is validated by its fields on a submit with nothing edited', async () => {
    const submitted: unknown[] = [];
    const { result } = renderHook(() =>
      useForm(schema, {
        initialValues: { address: new Address() },
        onSubmit: (values) => {
          submitted.push(values);
        },
      }),
    );

    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.values.address).toBeInstanceOf(Address);
    expect(result.current.errors).toEqual({});
    expect(submitted).toStrictEqual([{ address: { city: 'LA', zip: '90001' } }]);
  });

  test('given to setValues, it is stored as given, and the submit passes', async () => {
    const submitted: unknown[] = [];
    const { result } = renderHook(() =>
      useForm(schema, {
        initialValues: { address: { city: '', zip: '' } },
        onSubmit: (values) => {
          submitted.push(values);
        },
      }),
    );

    // As a model from a fetch
    act(() => result.current.setValues({ address: new Address() }));
    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.values.address).toBeInstanceOf(Address);
    expect(result.current.errors).toEqual({});
    expect(submitted).toStrictEqual([{ address: { city: 'LA', zip: '90001' } }]);
  });

  test('as the values of the form, it passes a submit with nothing edited', async () => {
    const submitted: unknown[] = [];
    const { result } = renderHook(() =>
      useForm(address, {
        initialValues: new Address(),
        onSubmit: (values) => {
          submitted.push(values);
        },
      }),
    );

    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.errors).toEqual({});
    expect(submitted).toStrictEqual([{ city: 'LA', zip: '90001' }]);
  });

  test('as the items of a list, they pass a submit with nothing edited', async () => {
    const submitted: unknown[] = [];
    const { result } = renderHook(() =>
      useForm(S.object({ addresses: S.required(S.array(address)) }), {
        initialValues: { addresses: [new Address(), new Address()] },
        onSubmit: (values) => {
          submitted.push(values);
        },
      }),
    );

    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.errors).toEqual({});
    expect(submitted).toEqual([
      {
        addresses: [
          { city: 'LA', zip: '90001' },
          { city: 'LA', zip: '90001' },
        ],
      },
    ]);
  });
});

describe('an instance of a class with a type tag of its own', () => {
  /** As a library that names its own type builds a value, with its state in a field */
  class Place {
    city = 'LA';
    get [Symbol.toStringTag](): string {
      return 'Place';
    }
  }

  test('under an object() field, it fails the submit with Expected an object at that field', async () => {
    const submitted: unknown[] = [];
    // Built once: it compares by identity, so one built inline would be a new version on every render
    const initialValues = { place: new Place() };
    const { result } = renderHook(() =>
      useForm(S.object({ place: S.required(S.object({ city: S.required(S.string()) })) }), {
        initialValues,
        onSubmit: (values) => {
          submitted.push(values);
        },
      }),
    );

    await act(async () => {
      await result.current.handleSubmit();
    });
    expect(result.current.errors).toEqual({ place: 'Expected an object' });
    expect(submitted).toEqual([]);
  });
});

describe('an all-digit key under a parent the values do not hold', () => {
  const prices = S.object({ '101': S.optional(S.number()) });
  const itself = S.object({ prices: S.optional(prices) });
  type Values = S.InferSchemaType<typeof itself>;

  // A function around a railway schema says nothing of its fields, unless withParts says them for it
  const silent: S.Validator<unknown, Values> = (value, path) => itself(value, path);
  const said = S.withParts(silent, { kind: 'wrapper', inner: itself });
  // A chain is read by its first step, and parseJSON() says nothing
  const behindAParser: S.Validator<unknown, Values> = S.object({
    prices: S.optional(S.chain(S.parseJSON(), prices)),
  });

  /** Writes `prices.101` into a form with no `prices`, submits, and says what the form holds and what was submitted. */
  const writeAndSubmit = async (schema: S.Validator<unknown, Values>) => {
    const submitted: unknown[] = [];
    const { result } = renderHook(() =>
      useForm<Values>(schema, {
        initialValues: {},
        onSubmit: (values) => {
          submitted.push(values);
        },
      }),
    );
    act(() => result.current.setFieldValue('prices.101', 5));
    const stored: unknown = result.current.values.prices;
    await act(async () => {
      await result.current.handleSubmit();
    });
    return { stored, errors: result.current.errors, submitted };
  };

  test.each([
    ['a railway schema that says the parent is an object', itself],
    ['a function around it, with withParts', said],
  ])('%s: the parent is created as an object, and the submit passes', async (_, schema) => {
    const { stored, errors, submitted } = await writeAndSubmit(schema);
    expect(stored).toEqual({ '101': 5 });
    expect(Array.isArray(stored)).toBe(false);
    expect(errors).toEqual({});
    expect(submitted).toStrictEqual([{ prices: { '101': 5 } }]);
  });

  test.each([
    ['a function around it that says nothing', silent],
    ['a railway schema with the parent behind parseJSON()', behindAParser],
  ])('%s: the parent is created as a list, and the submit fails at it', async (_, schema) => {
    const { stored, errors, submitted } = await writeAndSubmit(schema);
    expect(Array.isArray(stored)).toBe(true);
    expect(stored).toHaveLength(102);
    expect(errors).toEqual({ prices: 'Expected an object' });
    expect(submitted).toEqual([]);
  });
});

describe('a field named __proto__', () => {
  const schema = S.object({ ['__proto__']: S.optional(S.string()), name: S.optional(S.string()) });

  test('written with setFieldValue, it reaches onSubmit as a key of the values', async () => {
    const submitted: object[] = [];
    const { result } = renderHook(() =>
      useForm(schema, {
        initialValues: { name: 'Ada' },
        onSubmit: (values) => {
          submitted.push(values);
        },
      }),
    );

    act(() => result.current.setFieldValue('__proto__', 'x'));
    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.errors).toEqual({});
    expect(submitted).toHaveLength(1);
    const [values] = submitted;
    expect(Object.keys(values ?? {}).toSorted()).toEqual(['__proto__', 'name']);
    expect(Object.getOwnPropertyDescriptor(values, '__proto__')?.value).toBe('x');
    expect(Object.getPrototypeOf(values)).toBe(Object.prototype);
  });
});
