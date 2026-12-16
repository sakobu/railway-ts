import { describe, expect, test } from 'bun:test';

import { err, ok } from '@railway-ts/pipelines/result';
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

  test('two fields that report at one path show the later one in schema order, whether it answers now or later', async () => {
    // Each ignores the path it is given and reports at ['a']: the form keeps the last error listed for a path
    const atA =
      (message: string): S.Validator<unknown, string> =>
      () =>
        err([{ path: ['a'], message }]);
    const atALater =
      (message: string): S.AsyncValidator<unknown, string> =>
      () =>
        new Promise((resolve) => setTimeout(() => resolve(err([{ path: ['a'], message }])), 1));
    const schema = S.object({ a: atALater('from a'), b: atA('from b') });
    const { result } = renderHook(() => useForm(schema, { initialValues: { a: '', b: '' } }));

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.errors).toEqual({ a: 'from b' });
  });

  test('a schema whose refine() predicate answers later shows its error after a submit (#85)', async () => {
    const taken = (name: string) => Promise.resolve(name === 'admin');
    const schema = S.object({
      name: S.chain(
        S.string(),
        S.refine(async (name: string) => !(await taken(name)), 'Taken'),
      ),
    });
    const { result } = renderHook(() => useForm(schema, { initialValues: { name: 'admin' } }));

    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.errors).toEqual({ name: 'Taken' });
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

  test('an own accessor in the values is read, so a write next to it keeps its siblings', () => {
    const schema = S.object({
      name: S.required(S.string()),
      address: S.required(S.object({ city: S.required(S.string()), zip: S.required(S.string()) })),
    });
    // An own accessor, as an observable or a getter on a record has
    const initialValues = {
      name: 'x',
      get address() {
        return { city: 'Oslo', zip: '0150' };
      },
    };
    const { result } = renderHook(() => useForm(schema, { initialValues }));

    act(() => result.current.setFieldValue('address.city', 'Bergen'));

    expect(result.current.values).toEqual({ name: 'x', address: { city: 'Bergen', zip: '0150' } });
  });

  describe('a key the values only inherit is not read', () => {
    const names = S.object({
      constructor: S.required(S.string()),
      toString: S.required(S.string()),
      ['__proto__']: S.required(S.string()),
    });
    // The values hold none of these keys, which the form's types reject
    const renderMissing = () => renderHook(() => useForm(names, { initialValues: {} as never }));

    test.each(['constructor', 'toString', '__proto__'] as const)('getFieldProps(%p).value is empty', (field) => {
      const { result } = renderMissing();

      expect(result.current.getFieldProps(field).value).toBe('');
    });

    test('setFieldValue writes an own key, even with the value the prototype holds there', () => {
      const { result } = renderMissing();

      // Object.prototype.toString: a reader that found the inherited member would see this value there already, and
      // drop the write
      const inherited: unknown = Reflect.get(Object.prototype, 'toString');
      act(() => result.current.setFieldValue('toString', inherited));

      expect(Object.getOwnPropertyDescriptor(result.current.values, 'toString')?.value).toBe(inherited);
    });

    test('a list helper on a missing list stores the list as an own key, and doesn’t throw', () => {
      const lists = S.object({ ['__proto__']: S.array(S.string()) });
      const { result } = renderHook(() => useForm(lists, { initialValues: {} as never }));

      act(() => result.current.arrayHelpers('__proto__').push('a'));

      expect(Object.getOwnPropertyDescriptor(result.current.values, '__proto__')?.value).toEqual(['a']);
      expect(Object.getPrototypeOf(result.current.values)).toBe(Object.prototype);
    });
  });

  test('setValues and setFieldValue give the same result below a getter the class defines', () => {
    class Profile {
      name = 'a';

      get meta() {
        return { inherited: true };
      }
    }
    const nothing = (value: unknown, path?: string[]) => S.object({ p: S.object({}) })(value, path);
    const render = () => renderHook(() => useForm(nothing, { initialValues: { p: new Profile() } as never }));
    const merged = render();
    const written = render();

    act(() => merged.result.current.setValues({ p: { meta: { x: 1 } } }, false));
    act(() => written.result.current.setFieldValue('p.meta.x', 1, false));

    expect<unknown>(merged.result.current.values).toEqual({ p: { name: 'a', meta: { x: 1 } } });
    expect<unknown>(written.result.current.values).toEqual({ p: { name: 'a', meta: { x: 1 } } });
  });
});

describe('a parent that isn’t in the values is created as what the schema says it is', () => {
  const schema = S.object({
    name: S.required(S.string()),
    prices: S.optional(S.object({ 101: S.required(S.number()), 7: S.optional(S.number()) })),
  });

  test('setFieldValue under an object that isn’t there yet creates the object, and a submit passes', async () => {
    const { result } = renderHook(() => useForm(schema, { initialValues: { name: 'Ada' } }));

    act(() => result.current.setFieldValue('prices.101', 5));

    expect(result.current.values.prices).toEqual({ 101: 5 });
    expect(Array.isArray(result.current.values.prices)).toBe(false);

    let outcome!: Awaited<ReturnType<typeof result.current.handleSubmit>>;
    await act(async () => {
      outcome = await result.current.handleSubmit();
    });
    expect(outcome).toEqual(ok({ name: 'Ada', prices: { 101: 5 } }));
  });

  test('a binding under an object that isn’t there yet creates the object', () => {
    const { result } = renderHook(() => useForm(schema, { initialValues: { name: 'Ada' } }));

    act(() => result.current.getFieldProps('prices.101').onChange({ target: { value: '5' } } as never));

    expect<unknown>(result.current.values.prices).toEqual({ 101: '5' });
    expect(Array.isArray(result.current.values.prices)).toBe(false);
  });

  test('a write under an object that may be null, and is null in the values, stores an object, not a list', () => {
    const nullable = S.object({ prices: S.union([S.object({ 101: S.required(S.number()) }), S.nullable()]) });
    const { result } = renderHook(() => useForm(nullable, { initialValues: { prices: null } }));

    act(() => result.current.setFieldValue('prices.101', 5));

    expect(result.current.values.prices).toEqual({ 101: 5 });
    expect(Array.isArray(result.current.values.prices)).toBe(false);
  });

  test('two objects in a row that aren’t there yet are both created as objects', () => {
    const nested = S.object({ a: S.optional(S.object({ 5: S.optional(S.object({ 7: S.optional(S.string()) })) })) });
    const { result } = renderHook(() => useForm(nested, { initialValues: {} }));

    act(() => result.current.setFieldValue('a.5.7', 'x'));

    expect(result.current.values).toEqual({ a: { 5: { 7: 'x' } } });
    expect(Array.isArray(result.current.values.a)).toBe(false);
    expect(Array.isArray(result.current.values.a?.[5])).toBe(false);
  });

  test('a list that isn’t there yet is created as a list, as before', () => {
    const listed = S.object({ items: S.optional(S.array(S.object({ name: S.required(S.string()) }))) });
    const { result } = renderHook(() => useForm(listed, { initialValues: {} }));

    act(() => result.current.setFieldValue('items.0.name', 'x'));

    expect(result.current.values).toEqual({ items: [{ name: 'x' }] });
    expect(Array.isArray(result.current.values.items)).toBe(true);
  });

  test('a parent held as null is created as what the schema says, and from the next segment where it doesn’t say', () => {
    const listed = S.object({ items: S.optional(S.array(S.object({ label: S.string() }))) });
    const around = (value: unknown, path?: string[]) => listed(value, path);

    for (const validator of [listed, around]) {
      // The values may hold null where the type says the field is a list or missing
      const { result } = renderHook(() => useForm(validator, { initialValues: { items: null } as never }));

      act(() => result.current.setFieldValue('items.0.label', 'x'));

      expect(result.current.values).toEqual({ items: [{ label: 'x' }] });
      expect(Array.isArray(result.current.values.items)).toBe(true);
    }
  });

  test('with a schema that doesn’t say, an all-digit segment under a missing parent still creates a list', () => {
    // A function of your own around the same schema says nothing, so the form can't ask it what `prices` is
    const around = (value: unknown, path?: string[]) => schema(value, path);
    const { result } = renderHook(() => useForm(around, { initialValues: { name: 'Ada' } }));

    act(() => result.current.setFieldValue('prices.101', 5));

    expect(Array.isArray(result.current.values.prices)).toBe(true);
    expect(result.current.values.prices?.[101]).toBe(5);
  });
});
