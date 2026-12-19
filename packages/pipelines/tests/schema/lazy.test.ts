import { describe, expect, test } from 'bun:test';

import { costRatio } from '@tests/fixtures/cost';
import { thenableOf } from '@tests/fixtures/thenables';

import { err, ok, type Result } from '@/result';
import * as S from '@/schema';

// lazy() is the library's way for a schema to name itself: it calls get each time it runs and each time it is asked
// what it is made of, never as it is built, hands on the answer of what get gives, and says it wraps that.

type Category = { name: string; children: Category[] };
type Nested = string | number | boolean | null | Nested[];

/** How many errors an answer gives. */
const countOf = (answer: Result<unknown, S.ValidationError[]>): number => (answer.ok ? 0 : answer.error.length);

describe('a schema names itself through lazy()', () => {
  const category: S.Validator<unknown, Category> = S.object({
    name: S.required(S.string()),
    children: S.required(S.array(S.lazy(() => category))),
  });
  const nested: S.Validator<unknown, Nested> = S.union([
    S.string(),
    S.number(),
    S.boolean(),
    S.nullable(),
    S.array(S.lazy(() => nested)),
  ]);

  test('a value that passes gives its output', () => {
    const tree = { name: 'a', children: [{ name: 'b', children: [{ name: 'c', children: [] }] }] };
    expect(S.validate(tree, category)).toEqual(ok(tree));
    expect(S.validate([1, [true, ['x', null]]], nested)).toEqual(ok([1, [true, ['x', null]]]));
  });

  test('a value that fails gets its errors at the place it fails', () => {
    expect(
      S.validate({ name: 'a', children: [{ name: 'b', children: [{ name: 3, children: [] }] }] }, category),
    ).toEqual(err([{ path: ['children', '0', 'children', '0', 'name'], message: 'Must be a string' }]));
    const answer = S.validate([1, [true, ['x', {}]]], nested);
    const paths = answer.ok ? [] : answer.error.map((error) => error.path);
    // Each union reports its members' errors where they fail: the deepest at the object, none below it or beside it
    const deepest = ['1', '1', '1'];
    expect(paths).toContainEqual(deepest);
    expect(paths.every((path) => path.every((key, i) => key === deepest[i]))).toBe(true);
  });

  test('a list of itself, and a union whose member is a list of itself', () => {
    type Many = string | Many[];
    const list: S.Validator<unknown, Many[]> = S.array(S.lazy(() => list));
    expect(S.validate([[], [[]]], list)).toEqual(ok([[], [[]]]));
    expect(S.validate([[], ['x']], list)).toEqual(err([{ path: ['1', '0'], message: 'Expected an array' }]));
    const many: S.Validator<unknown, Many> = S.union([S.string(), S.array(S.lazy(() => many))]);
    expect(S.validate(['a', ['b', ['c']]], many)).toEqual(ok(['a', ['b', ['c']]]));
    expect(S.validate('a', many)).toEqual(ok('a'));
    expect(S.validate(['a', ['b', [1]]], many)).toEqual(
      err([{ path: ['1', '1', '0'], message: 'Expected a string or an array' }]),
    );
  });
});

describe('get is called each time lazy() runs and each time it is asked, never as it is built', () => {
  test('a counting get: none after building, one for each run and for each ask', () => {
    let calls = 0;
    const text = S.string();
    const named = S.lazy(() => {
      calls += 1;
      return text;
    });
    expect(calls).toBe(0);
    expect(named('a')).toEqual(ok('a'));
    expect(calls).toBe(1);
    expect(S.partsOf(named)).toEqual({ kind: 'wrapper', inner: text });
    expect(calls).toBe(2);
    expect(S.object({ a: named })({ a: 'b' })).toEqual(ok({ a: 'b' }));
    expect(calls).toBe(3);
  });

  test('a get that gives another validator at each call: each run runs what it gives then, and each ask says it', () => {
    const given: S.Validator<unknown, unknown>[] = [S.string(), S.number()];
    let next = 0;
    const named = S.lazy(() => given[next]!);
    expect(named('a')).toEqual(ok('a'));
    next = 1;
    expect(named('a')).toEqual(err([{ path: [], message: 'Must be a number' }]));
    expect(S.partsOf(named)).toEqual({ kind: 'wrapper', inner: given[1]! });
  });

  test('a name not there yet as lazy() is built: it is read when the schema runs', () => {
    const later: { schema?: S.Validator<unknown, string> } = {};
    const named = S.lazy(() => later.schema!);
    later.schema = S.string();
    expect(named('a')).toEqual(ok('a'));
  });
});

describe('what lazy() says it is made of', () => {
  test('it says it wraps what get gives', () => {
    const inner = S.object({ a: S.string() });
    const said = S.partsOf(S.lazy(() => inner));
    expect(said).toEqual({ kind: 'wrapper', inner });
    expect(Object.isFrozen(said)).toBe(true);
  });

  test('a get that throws as it is asked says nothing, and throws nothing; one that throws as it runs throws out', () => {
    const boom = new Error('boom');
    const throwing = S.lazy((): S.Validator<unknown, unknown> => {
      throw boom;
    });
    expect(S.partsOf(throwing)).toBeUndefined();
    expect(() => throwing('a')).toThrow(boom);
    expect(() => S.object({ a: throwing })({ a: 'a' })).toThrow(boom);
  });

  test('a get that gives no validator says nothing', () => {
    expect(S.partsOf(S.lazy(() => 5 as never))).toBeUndefined();
  });

  test('a schema that names itself through lazy() says parts that lead back to it', () => {
    const category: S.Validator<unknown, Category> = S.object({
      name: S.required(S.string()),
      children: S.required(S.array(S.lazy(() => category))),
    });
    const fields = S.partsOf(category);
    const children = fields?.kind === 'object' ? S.partsOf(fields.fields['children']) : undefined;
    const list = children?.kind === 'required' ? S.partsOf(children.inner) : undefined;
    const item = list?.kind === 'array' ? S.partsOf(list.item) : undefined;
    expect(item).toEqual({ kind: 'wrapper', inner: category });
  });
});

describe('lazy() hands on the answer of what get gives', () => {
  test('called directly, it gives what the validator gives, as it is, with the path it was given', () => {
    const given = err([{ path: ['x'], message: 'mine' }]);
    const paths: (string[] | undefined)[] = [];
    const mine: S.Validator<unknown, unknown> = (_value, path) => {
      paths.push(path);
      return given;
    };
    expect(S.lazy(() => mine)(1)).toBe(given);
    expect(S.lazy(() => mine)(1, ['root'])).toBe(given);
    expect(paths).toEqual([[], ['root']]);
  });

  test('a thenable comes back as it was, and an async validator makes it async', async () => {
    // Typed as a promise, as such a validator's types say, though it is no Promise
    const answer = thenableOf(Promise.resolve(ok(1))) as Promise<Result<number, S.ValidationError[]>>;
    expect(S.lazy((): S.AsyncValidator<unknown, number> => () => answer)(1)).toBe(answer);
    const fetched: S.AsyncValidator<unknown, string> = async (value) => ok(String(value));
    const named = S.lazy(() => fetched);
    await expect(named(1)).resolves.toEqual(ok('1'));
    await expect(S.object({ a: named })({ a: 2 })).resolves.toEqual(ok({ a: '2' }));
  });

  test('below a library validator, a validator of your own is given the path as an array of its own, and its list is copied', () => {
    const given: S.ValidationError[] = [{ path: ['a'], message: 'mine' }];
    const paths: (string[] | undefined)[] = [];
    const mine: S.Validator<unknown, unknown> = (_value, path) => {
      paths.push(path);
      return err(given);
    };
    // A later field changes the list mine gave, before the list of errors is made
    const changes: S.Validator<unknown, unknown> = (value) => {
      given.push({ path: ['b'], message: 'later' });
      return ok(value);
    };
    const answer = S.object({ a: S.lazy(() => mine), b: changes })({ a: 1, b: 2 }, ['root']);
    // Its list copied as it came: the change after it is not listed
    expect(answer).toEqual(err([{ path: ['a'], message: 'mine' }]));
    expect(paths).toEqual([['root', 'a']]);
    expect(Array.isArray(paths[0])).toBe(true);
  });

  test('below a library validator, a library validator is called at its place', () => {
    expect(S.object({ a: S.lazy(() => S.object({ b: S.number() })) })({ a: { b: 'x' } })).toEqual(
      err([{ path: ['a', 'b'], message: 'Must be a number' }]),
    );
    expect(S.validate({ a: { b: 'x' } }, S.object({ a: S.lazy(() => S.object({ b: S.number() })) }), ['top'])).toEqual(
      err([{ path: ['top', 'a', 'b'], message: 'Must be a number' }]),
    );
  });
});

describe('a failing tree named through lazy() costs what its list holds', () => {
  /**
   * A check of a tag that says nothing of what it takes, so the value fits every member, as it did each on 0.17.1, and
   * each member's errors are listed: `literal()`'s message.
   */
  const tag = (expected: number) => S.refine((value: unknown) => value === expected, `Value must be '${expected}'`);

  /** `levels` unions nested at one place, each naming the one below through lazy() and with a member that fails. */
  const nested = (levels: number): S.Validator<unknown, unknown> => {
    let schema: S.Validator<unknown, unknown> = tag(-1);
    for (let level = 0; level < levels; level += 1) {
      const below = schema;
      schema = S.union([tag(level), S.lazy(() => below)]);
    }
    return schema;
  };

  test('600 unions named through lazy() cost per error what six nests of 100 cost', () => {
    const deep = nested(600);
    const shallow = nested(100);
    expect([countOf(S.validate(true, deep)), countOf(S.validate(true, shallow))]).toEqual([601, 101]);
    // Six of the shallow one list the errors of the deep one, and pass through as many unions
    const ratio = costRatio(
      () => S.validate(true, deep),
      () => {
        for (let i = 0; i < 6; i += 1) S.validate(true, shallow);
      },
      5,
      7,
    );
    // Under Bun's test runner, with coverage or without, each level named through a function of your own, which lists
    // the errors below it, cost 4.9 to 5.8; through lazy(), which hands its piece on, 0.9 to 1.1
    expect(ratio).toBeLessThan(2.5);
  });
});

describe('lazy() is a validator like any other', () => {
  test('lazy takes one argument, and what it builds has no name and a length of 1', () => {
    const named = S.lazy(() => S.string());
    expect([S.lazy.length, named.name, named.length]).toEqual([1, '', 1]);
  });

  test('its types: a Validator from a Validator, a MaybeAsyncValidator from a MaybeAsyncValidator', () => {
    const sync: S.Validator<unknown, string> = S.lazy(() => S.string());
    const fetched: S.AsyncValidator<unknown, string> = async () => ok('a');
    const maybe: S.MaybeAsyncValidator<unknown, string> = S.lazy(() => fetched);
    // @ts-expect-error what an async validator gives may come later
    const notSync: S.Validator<unknown, string> = S.lazy(() => fetched);
    expect([typeof sync, typeof maybe, typeof notSync]).toEqual(['function', 'function', 'function']);
  });
});
