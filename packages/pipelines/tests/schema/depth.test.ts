import { describe, expect, test } from 'bun:test';

import { err, ok } from '@/result';
import * as S from '@/schema';

/** The message a combinator gives at a path of 500 keys or more. */
const TOO_DEEP = 'Nested too deep: 500 keys or more';

/** A path of `keys` keys. */
const pathOf = (keys: number): string[] => Array.from({ length: keys }, (_, i) => `k${i}`);

/** A value no code may touch: any read of it throws. */
const untouchable = (): object =>
  new Proxy([], {
    get: () => {
      throw new Error('read');
    },
    has: () => {
      throw new Error('read');
    },
    ownKeys: () => {
      throw new Error('read');
    },
    getOwnPropertyDescriptor: () => {
      throw new Error('read');
    },
    getPrototypeOf: () => {
      throw new Error('read');
    },
  });

/** The docs' category schema (API.md, under object), which names itself through a getter that keeps what it built. */
type Category = { name: string; children: Category[] };
let children: S.Validator<unknown, Category[]> | undefined;
const category: S.Validator<unknown, Category> = S.object({
  name: S.required(S.string()),
  get children(): S.Validator<unknown, Category[]> {
    return (children ??= S.required(S.array(category)));
  },
});

/** A category `levels` deep, as JSON a sender nested would parse to: each level holds the next in `children`. */
const nestedCategory = (levels: number): Category => {
  let value: Category = { name: 'a', children: [] };
  for (let i = 0; i < levels; i += 1) value = { name: 'a', children: [value] };
  return value;
};

/** The path of the category `level` levels down: `children` and `0` for each. */
const categoryPath = (level: number): string[] => Array.from({ length: level }, () => ['children', '0']).flat();

describe('a combinator that runs children at a longer path fails at a path of 500 keys or more (#101)', () => {
  const combinators: [string, S.MaybeAsyncValidator<unknown, unknown>, unknown][] = [
    ['object()', S.object({ a: S.string() }), { a: 'x' }],
    ['array()', S.array(S.string()), ['x']],
    ['tuple()', S.tuple([S.string()]), ['x']],
    ['tupleOf()', S.tupleOf(S.string(), 1), ['x']],
  ];

  test.each(combinators)('%s runs at a path of 499 keys', (_, validator, value) => {
    expect(validator(value, pathOf(499))).toEqual(ok(value));
  });

  test.each(combinators)('%s fails at a path of 500 keys with one error there', (_, validator, value) => {
    expect(validator(value, pathOf(500))).toEqual(err([{ path: pathOf(500), message: TOO_DEEP }]));
    expect(validator(value, pathOf(501))).toEqual(err([{ path: pathOf(501), message: TOO_DEEP }]));
  });

  test.each(combinators)('%s at a path of 500 keys reads nothing of its value, whatever it is', (_, validator) => {
    expect(validator(untouchable(), pathOf(500))).toEqual(err([{ path: pathOf(500), message: TOO_DEEP }]));
    expect(validator('not nested', pathOf(500))).toEqual(err([{ path: pathOf(500), message: TOO_DEEP }]));
  });

  test('an object() whose field answers later answers now at a path of 500 keys', () => {
    const answer = S.object({ a: S.refine(async () => true, 'no') })({ a: 'x' }, pathOf(500));
    expect(answer).toEqual(err([{ path: pathOf(500), message: TOO_DEEP }]));
  });

  test('a path a caller passes to validate() counts', () => {
    expect(S.validate({ a: 'x' }, S.object({ a: S.string() }), pathOf(500))).toEqual(
      err([{ path: pathOf(500), message: TOO_DEEP }]),
    );
  });

  test("the docs' category schema on a value 2,000 levels deep fails at the category 250 levels down", () => {
    expect(S.validate(nestedCategory(2000), category)).toEqual(err([{ path: categoryPath(250), message: TOO_DEEP }]));
  });

  test('a value deep enough to run the stack out fails with the same error, where it threw', () => {
    expect(S.validate(nestedCategory(20_000), category)).toEqual(err([{ path: categoryPath(250), message: TOO_DEEP }]));
  });

  test('with abortEarly the error is the first a full validation lists, in schema order', () => {
    const schema = S.object({ tree: category, after: S.string() });
    const value = { tree: nestedCategory(300), after: 1 };
    const deepest = ['tree', ...categoryPath(249), 'children', '0'];
    expect(S.validate(value, schema)).toEqual(
      err([
        { path: deepest.slice(0, 500), message: TOO_DEEP },
        { path: ['after'], message: 'Must be a string' },
      ]),
    );
    expect(S.validate(value, schema, { abortEarly: true })).toEqual(
      err([{ path: deepest.slice(0, 500), message: TOO_DEEP }]),
    );
  });

  test('it holds after an await: a tree whose names are checked later fails at the same path', async () => {
    let later: S.MaybeAsyncValidator<unknown, unknown[]> | undefined;
    const asyncCategory: S.MaybeAsyncValidator<unknown, unknown> = S.object({
      name: S.refine(async (name) => typeof name === 'string', 'Must be a string'),
      get children(): S.MaybeAsyncValidator<unknown, unknown[]> {
        return (later ??= S.required(S.array(asyncCategory)));
      },
    });
    expect(await S.validate(nestedCategory(600), asyncCategory)).toEqual(
      err([{ path: categoryPath(250), message: TOO_DEEP }]),
    );
  });
});

describe('a combinator takes the errors of a child that gives very many without running the stack out', () => {
  /** A list of a million numbers, each of which `string()` fails. */
  const wide = (): number[] => Array.from({ length: 1_000_000 }, () => 1);

  /** The errors and how many, for a check of the many a million failing items give. */
  const counted = (answer: unknown): [number, unknown] => {
    const error: unknown = Reflect.get(answer as object, 'error');
    return Array.isArray(error) ? [error.length, error.at(-1)] : [0, undefined];
  };

  test.each([
    ['object()', S.object({ items: S.array(S.string()) }), (items: number[]): unknown => ({ items }), ['items']],
    ['array()', S.array(S.array(S.string())), (items: number[]): unknown => [items], ['0']],
    ['tuple()', S.tuple([S.array(S.string())]), (items: number[]): unknown => [items], ['0']],
    ['tupleOf()', S.tupleOf(S.array(S.string()), 1), (items: number[]): unknown => [items], ['0']],
  ] as const)('%s', (_, validator, holding, at) => {
    expect(counted(validator(holding(wide())))).toEqual([
      1_000_000,
      { path: [...at, '999999'], message: 'Must be a string' },
    ]);
  });

  test('after a child that answers later', async () => {
    const validator = S.object({ first: S.refine(async () => true, 'no'), items: S.array(S.string()) });
    expect(counted(await validator({ first: 1, items: wide() }))).toEqual([
      1_000_000,
      { path: ['items', '999999'], message: 'Must be a string' },
    ]);
  });
});
