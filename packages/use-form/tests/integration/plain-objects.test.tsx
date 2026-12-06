import { describe, test, expect } from 'bun:test';

import * as S from '@railway-ts/pipelines/schema';
import { renderHook, act } from '@testing-library/react';

import { useForm } from '../../src/useForm';

import type { FormValidator } from '../../src/standardSchema';

// What a form sees of object() taking a record only

/**
 * Renders a form whose initial values `initial` builds anew on every render, and keeps what each submit hands to
 * `onSubmit`.
 */
const renderForm = <V extends Record<string, unknown>>(schema: FormValidator<V>, initial: () => NoInfer<V>) => {
  const submitted: unknown[] = [];
  const { result } = renderHook(() =>
    useForm(schema, {
      initialValues: initial(),
      onSubmit: (values) => {
        submitted.push(values);
      },
    }),
  );
  const submit = () =>
    act(async () => {
      await result.current.handleSubmit();
    });
  return { result, submitted, submit };
};

describe('a class instance with fields', () => {
  class Address {
    city = 'LA';
    zip = '90001';
  }

  const address = S.object({ city: S.required(S.string()), zip: S.required(S.string()) });
  const schema = S.object({ address: S.required(address) });

  test('under an object() field, it is validated by its fields on a submit with nothing edited', async () => {
    const { result, submitted, submit } = renderForm(schema, () => ({ address: new Address() }));

    await submit();
    expect(result.current.values.address).toBeInstanceOf(Address);
    expect(result.current.errors).toEqual({});
    expect(submitted).toStrictEqual([{ address: { city: 'LA', zip: '90001' } }]);
  });

  test('given to setValues, it is stored as given, and the submit passes', async () => {
    const { result, submitted, submit } = renderForm(schema, () => ({ address: { city: '', zip: '' } }));

    // As a model from a fetch
    act(() => result.current.setValues({ address: new Address() }));
    await submit();
    expect(result.current.values.address).toBeInstanceOf(Address);
    expect(result.current.errors).toEqual({});
    expect(submitted).toStrictEqual([{ address: { city: 'LA', zip: '90001' } }]);
  });

  test('as the values of the form, it passes a submit with nothing edited', async () => {
    const { result, submitted, submit } = renderForm(address, () => new Address());

    await submit();
    expect(result.current.errors).toEqual({});
    expect(submitted).toStrictEqual([{ city: 'LA', zip: '90001' }]);
  });

  test('as the items of a list, they pass a submit with nothing edited', async () => {
    const { result, submitted, submit } = renderForm(S.object({ addresses: S.required(S.array(address)) }), () => ({
      addresses: [new Address(), new Address()],
    }));

    await submit();
    expect(result.current.errors).toEqual({});
    expect(submitted).toStrictEqual([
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
    const { result, submitted, submit } = renderForm(
      S.object({ place: S.required(S.object({ city: S.required(S.string()) })) }),
      () => ({ place: new Place() }),
    );

    await submit();
    expect(result.current.errors).toEqual({ place: 'Expected an object' });
    expect(submitted).toEqual([]);
  });

  /** Holds its state in fields, which the form doesn't read */
  class Spot {
    city = 'LA';
    zip = '90001';
    tags = ['a'];
    get [Symbol.toStringTag](): string {
      return 'Spot';
    }
  }
  const spot = S.object({
    city: S.optional(S.string()),
    zip: S.optional(S.string()),
    tags: S.optional(S.array(S.string())),
  });
  const holdsSpot = S.object({ spot: S.required(spot) });

  test('nothing inside it is read, and a write below it replaces it with a plain object, as setValues does', async () => {
    const byField = renderForm(holdsSpot, () => ({ spot: new Spot() }));
    const byValues = renderForm(holdsSpot, () => ({ spot: new Spot() }));

    // The inputs inside it show nothing, so a write below it wipes nothing they showed
    expect(byField.result.current.getFieldProps('spot.city').value).toBe('');
    expect(byField.result.current.getFieldProps('spot.zip').value).toBe('');
    act(() => byField.result.current.setFieldValue('spot.city', 'NY'));
    act(() => byValues.result.current.setValues({ spot: { city: 'NY' } }));
    expect(byField.result.current.values).toStrictEqual({ spot: { city: 'NY' } });
    expect(byValues.result.current.values).toStrictEqual({ spot: { city: 'NY' } });
    expect(byField.result.current.getFieldProps('spot.zip').value).toBe('');

    await byField.submit();
    expect(byField.submitted).toStrictEqual([{ spot: { city: 'NY' } }]);
  });

  test('a write of undefined below it changes nothing, as below a field that is not there', () => {
    const { result } = renderForm(holdsSpot, () => ({ spot: new Spot() }));
    const held = result.current.values;

    act(() => result.current.setFieldValue('spot.zip', undefined));
    expect(result.current.values).toBe(held);
  });

  test('the list helpers below it find no list, and a push replaces it with a plain object that holds the new list', () => {
    const { result } = renderForm(holdsSpot, () => ({ spot: new Spot() }));

    expect(result.current.arrayHelpers('spot.tags').values).toEqual([]);
    act(() => result.current.arrayHelpers('spot.tags').push('b'));
    expect(result.current.values).toStrictEqual({ spot: { tags: ['b'] } });
  });

  test('given as the values themselves, nothing inside it is read, and a write or setValues starts from an empty object', async () => {
    const byField = renderForm(spot, () => new Spot());
    const byValues = renderForm(spot, () => new Spot());

    expect(byField.result.current.getFieldProps('zip').value).toBe('');
    act(() => byField.result.current.setFieldValue('city', 'NY'));
    act(() => byValues.result.current.setValues({ city: 'NY' }));
    expect(byField.result.current.values).toStrictEqual({ city: 'NY' });
    expect(byValues.result.current.values).toStrictEqual({ city: 'NY' });

    await byField.submit();
    expect(byField.submitted).toStrictEqual([{ city: 'NY' }]);
  });

  test('given as the values themselves, a setValues whose every key is refused leaves them as they are', () => {
    const { result } = renderForm(spot, () => new Spot());
    const held = result.current.values;

    // The types offer no key the schema lacks: a call from untyped code
    const given: Record<string, unknown> = { emial: 'x' };
    act(() => result.current.setValues(given));
    expect(result.current.values).toBe(held);
    expect(result.current.isDirty).toBe(false);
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
    const { result, submitted, submit } = renderForm<Values>(schema, () => ({}));
    act(() => result.current.setFieldValue('prices.101', 5));
    const stored: unknown = result.current.values.prices;
    await submit();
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
    const { result, submitted, submit } = renderForm(schema, () => ({ name: 'Ada' }));

    act(() => result.current.setFieldValue('__proto__', 'x'));
    await submit();

    expect(result.current.errors).toEqual({});
    expect(submitted).toHaveLength(1);
    const [values] = submitted;
    expect(Object.keys(values ?? {}).toSorted()).toEqual(['__proto__', 'name']);
    expect(Object.getOwnPropertyDescriptor(values, '__proto__')?.value).toBe('x');
    expect(Object.getPrototypeOf(values)).toBe(Object.prototype);
  });
});
