import { describe, expect, test } from 'bun:test';

import { costRatio } from '@tests/fixtures/cost';

import { err, ok } from '@/result';
import * as S from '@/schema';

// Inside the library a validator's path is a link to the path above it. These pin what no one outside sees change:
// every error's path, the array a validator of your own is given, a Proxy called as before, the place a union keeps
// each answer at, the 500-key limit, and what a passing value costs at depth.

/** The message a combinator gives at a path of 500 keys or more. */
const TOO_DEEP = 'Nested too deep: 500 keys or more';

describe('a validator of your own, and a Proxy, are called as before', () => {
  test('a validator of your own is given the path as an array, its own', () => {
    const given: (string[] | undefined)[] = [];
    const mine: S.Validator<unknown, unknown> = (value, path) => {
      given.push(path);
      return ok(value);
    };
    const root = ['root'];
    // At b, a library check makes an error at the place mine was given its array for
    const answer = S.object({ a: S.object({ b: S.chain(mine, S.number()), c: S.string(), d: mine }) })(
      { a: { b: 'x', c: 2, d: 3 } },
      root,
    );
    expect(given).toEqual([
      ['root', 'a', 'b'],
      ['root', 'a', 'd'],
    ]);
    const [b, d] = given;
    expect([Array.isArray(b), Array.isArray(d), b === d]).toEqual([true, true, false]);
    // Its own: changing it changes no other path, the error's at its own place and the caller's included
    b?.push('changed');
    d?.pop();
    expect(answer).toEqual(
      err([
        { path: ['root', 'a', 'b'], message: 'Must be a number' },
        { path: ['root', 'a', 'c'], message: 'Must be a string' },
      ]),
    );
    expect(root).toEqual(['root']);
  });

  test('a validator of your own a union calls after a member that answers later is given an array too, as on 0.17.1', async () => {
    const given: (string[] | undefined)[] = [];
    const mine: S.Validator<unknown, unknown> = (value, path) => {
      given.push(path);
      return ok(value);
    };
    // The union calls the members after one that answers later once that answer is in, where it calls no other
    const later = S.refineAsync(async () => false, 'no');
    expect(await S.object({ f: S.union([later, mine]) })({ f: 'x' })).toEqual(ok({ f: 'x' }));
    expect(given).toEqual([['f']]);
    expect(Array.isArray(given[0])).toBe(true);
  });

  test('a Proxy around a library validator is called, its apply trap runs', () => {
    const trapped = { applied: 0, read: 0, paths: [] as unknown[] };
    const proxied = new Proxy(S.string(), {
      apply: (target, self, args: unknown[]) => {
        trapped.applied += 1;
        trapped.paths.push(args[1]);
        return Reflect.apply(target, self, args);
      },
      get: (target, key, receiver) => {
        trapped.read += 1;
        return Reflect.get(target, key, receiver);
      },
    });
    expect(S.object({ f: proxied })({ f: 1 })).toEqual(err([{ path: ['f'], message: 'Must be a string' }]));
    expect(trapped).toEqual({ applied: 1, read: 0, paths: [['f']] });
  });
});

describe('every error keeps the path it has on 0.17.1', () => {
  /** A note of your own, which makes its error at the path it is given. */
  const note: S.Validator<unknown, string> = (value, path = []) =>
    typeof value === 'string' ? ok(value) : err([{ path, message: 'Write a note' }]);
  // Every union member fits each value given here, and every tag is a variant's, so the errors are the paths alone
  const flag = S.union([S.object({ on: S.boolean() }), S.object({ on: S.number(), off: S.optional(S.boolean()) })]);
  const cell = S.object({ size: S.number(), pair: S.tupleOf(flag, 2), note: S.optional(note) });
  const shape = S.discriminatedUnion('type', {
    grid: S.object({ type: S.literal('grid'), cells: S.array((value, path) => cell(value, path)) }),
    dot: S.object({ type: S.literal('dot') }),
  });
  const entry = S.union(
    [S.object({ kind: S.literal('shape'), shape }), S.object({ kind: S.literal('shape'), label: S.string() })],
    { errorPrefix: 'entry' },
  );
  const row = S.tuple([S.string(), entry]);
  const root = S.object({ title: S.string(), rows: S.array(row) });

  /** A value that fails at each level: the object, the list, the tuple, both unions, the variant, and below them. */
  const value = {
    title: 1,
    extra: true,
    rows: [
      'not a row',
      ['a', 'b', 'c'],
      [2, { kind: 'shape', label: 3 }],
      ['b', { kind: 'shape', shape: 'not a shape' }],
      ['c', { kind: 'shape', shape: { type: 'dot', size: 1 } }],
      [
        'd',
        {
          kind: 'shape',
          shape: {
            type: 'grid',
            cells: [
              { size: 'big', pair: [{ on: true }, { on: 'yes' }], note: 3 },
              { size: 2, pair: [{ on: 1 }] },
              'not a cell',
              { size: 3, pair: [{ on: 1, off: 'no' }, { on: false }] },
            ],
          },
        },
      ],
    ],
  };

  // Taken from main at 1e3acd4 (0.17.1), before paths became links
  const errors: S.ValidationError[] = [
    { path: ['extra'], message: "Unexpected field: 'extra'" },
    { path: ['title'], message: 'Must be a string' },
    { path: ['rows', '0'], message: 'Expected an array' },
    { path: ['rows', '1'], message: 'Expected tuple of length 2, got 3' },
    { path: ['rows', '2', '0'], message: 'Must be a string' },
    { path: ['rows', '2', '1', 'label'], message: "entry: Unexpected field: 'label'" },
    { path: ['rows', '2', '1', 'shape'], message: 'entry: Expected an object' },
    { path: ['rows', '2', '1', 'label'], message: 'entry: Must be a string' },
    { path: ['rows', '3', '1', 'shape'], message: 'entry: Expected an object' },
    { path: ['rows', '3', '1', 'shape'], message: "entry: Unexpected field: 'shape'" },
    { path: ['rows', '3', '1', 'label'], message: 'entry: Must be a string' },
    { path: ['rows', '4', '1', 'shape', 'size'], message: "entry: Unexpected field: 'size'" },
    { path: ['rows', '4', '1', 'shape'], message: "entry: Unexpected field: 'shape'" },
    { path: ['rows', '4', '1', 'label'], message: 'entry: Must be a string' },
    { path: ['rows', '5', '1', 'shape', 'cells', '0', 'size'], message: 'entry: Must be a number' },
    { path: ['rows', '5', '1', 'shape', 'cells', '0', 'pair', '1', 'on'], message: 'entry: Must be a boolean' },
    { path: ['rows', '5', '1', 'shape', 'cells', '0', 'pair', '1', 'on'], message: 'entry: Must be a number' },
    { path: ['rows', '5', '1', 'shape', 'cells', '0', 'note'], message: 'entry: Write a note' },
    { path: ['rows', '5', '1', 'shape', 'cells', '1', 'pair'], message: 'entry: Expected tuple of length 2, got 1' },
    { path: ['rows', '5', '1', 'shape', 'cells', '2'], message: 'entry: Expected an object' },
    { path: ['rows', '5', '1', 'shape', 'cells', '3', 'pair', '0', 'off'], message: "entry: Unexpected field: 'off'" },
    { path: ['rows', '5', '1', 'shape', 'cells', '3', 'pair', '0', 'on'], message: 'entry: Must be a boolean' },
    { path: ['rows', '5', '1', 'shape', 'cells', '3', 'pair', '0', 'off'], message: 'entry: Must be a boolean' },
    { path: ['rows', '5', '1', 'shape'], message: "entry: Unexpected field: 'shape'" },
    { path: ['rows', '5', '1', 'label'], message: 'entry: Must be a string' },
  ];

  // What a form shows of them, taken from main at 1e3acd4 too
  const formatted = {
    extra: "Unexpected field: 'extra'",
    title: 'Must be a string',
    'rows[0]': 'Expected an array',
    'rows[1]': 'Expected tuple of length 2, got 3',
    'rows[2][0]': 'Must be a string',
    'rows[2][1].label': 'entry: Must be a string',
    'rows[2][1].shape': 'entry: Expected an object',
    'rows[3][1].shape': "entry: Unexpected field: 'shape'",
    'rows[3][1].label': 'entry: Must be a string',
    'rows[4][1].shape.size': "entry: Unexpected field: 'size'",
    'rows[4][1].shape': "entry: Unexpected field: 'shape'",
    'rows[4][1].label': 'entry: Must be a string',
    'rows[5][1].shape.cells[0].size': 'entry: Must be a number',
    'rows[5][1].shape.cells[0].pair[1].on': 'entry: Must be a number',
    'rows[5][1].shape.cells[0].note': 'entry: Write a note',
    'rows[5][1].shape.cells[1].pair': 'entry: Expected tuple of length 2, got 1',
    'rows[5][1].shape.cells[2]': 'entry: Expected an object',
    'rows[5][1].shape.cells[3].pair[0].off': 'entry: Must be a boolean',
    'rows[5][1].shape.cells[3].pair[0].on': 'entry: Must be a boolean',
    'rows[5][1].shape': "entry: Unexpected field: 'shape'",
    'rows[5][1].label': 'entry: Must be a string',
  };

  test('every error keeps today’s path', () => {
    const answer = root(value);
    expect(answer).toEqual(err(errors));
    expect(answer.ok ? undefined : S.formatErrors(answer.error)).toEqual(formatted);
  });

  test('below a path the caller gives, each error’s path starts with it', () => {
    const top = errors.map((error) => ({ ...error, path: ['top', ...error.path] }));
    expect(S.validate(value, root, ['top'])).toEqual(err(top));
  });
});

describe('a second argument that is no array counts as the root path', () => {
  // 0.17.1 used it as the path of a check's error, and object(), array() and discriminatedUnion() threw a TypeError
  /** A validator called with what its types reject as the path. */
  const at = (validator: S.MaybeAsyncValidator<unknown, unknown>, value: unknown, given: unknown) =>
    Reflect.apply(validator, undefined, [value, given]);

  /** What `values.map(validator)` gives, which the types reject: map() passes each value's index as the path. */
  const mapped = (values: unknown[], validator: S.MaybeAsyncValidator<unknown, unknown>) =>
    Reflect.apply(Array.prototype.map, values, [validator]);

  test('a check given an index, as map() gives one, or null, makes its error at []', () => {
    expect(mapped(['a', 1], S.string())).toEqual([ok('a'), err([{ path: [], message: 'Must be a string' }])]);
    expect(at(S.string(), 1, null)).toEqual(err([{ path: [], message: 'Must be a string' }]));
    expect(at(S.string(), 1, 'ab')).toEqual(err([{ path: [], message: 'Must be a string' }]));
    expect(at(S.required(S.string()), null, 7)).toEqual(err([{ path: [], message: 'Field is required' }]));
  });

  test('an object of the shape of the library’s own path is no path', () => {
    expect(at(S.string(), 1, { above: ['x'], key: 'y', depth: 2 })).toEqual(
      err([{ path: [], message: 'Must be a string' }]),
    );
    // Its depth counts for nothing: the 500-key limit counts the keys of a path
    expect(at(S.object({}), {}, { above: [], key: 'k', depth: 600 })).toEqual(ok({}));
  });

  test('a combinator given an index checks below []', () => {
    expect(mapped([{ a: 1 }, { a: 'x' }], S.object({ a: S.number() }))).toEqual([
      ok({ a: 1 }),
      err([{ path: ['a'], message: 'Must be a number' }]),
    ]);
    expect(mapped([['x'], [1]], S.array(S.string()))).toEqual([
      ok(['x']),
      err([{ path: ['0'], message: 'Must be a string' }]),
    ]);
    expect(at(S.union([S.string(), S.number()]), true, 0)).toEqual(
      err([{ path: [], message: 'Expected a string or a number' }]),
    );
    expect(at(S.discriminatedUnion('t', { a: S.object({ t: S.literal('a') }) }), { t: 'b' }, 3)).toEqual(
      err([{ path: ['t'], message: 'Value must be one of: a' }]),
    );
    expect(
      at(
        S.lazy(() => S.chain(S.string())),
        1,
        3,
      ),
    ).toEqual(err([{ path: [], message: 'Must be a string' }]));
  });

  test('a validator of your own a union or an object calls is given [] below it', () => {
    const given: unknown[] = [];
    const mine: S.Validator<unknown, unknown> = (_value, path) => {
      given.push(path);
      return err([{ path: path ?? [], message: 'mine' }]);
    };
    expect(at(S.union([mine]), 1, 5)).toEqual(err([{ path: [], message: 'mine' }]));
    expect(at(S.object({ f: mine }), { f: 1 }, 5)).toEqual(err([{ path: ['f'], message: 'mine' }]));
    expect(given).toEqual([[], ['f']]);
  });

  test('a combinator that runs a validator of your own with its own path hands it [], and its answer on', async () => {
    const given: unknown[] = [];
    const mine: S.Validator<unknown, unknown> = (_value, path) => {
      given.push(path);
      return err([{ path: path ?? [], message: 'mine' }]);
    };
    const value = { t: 'a' };
    const answer = err([{ path: [], message: 'mine' }]);
    const wrappers: [string, S.MaybeAsyncValidator<unknown, unknown>][] = [
      ['required', S.required(mine)],
      ['optional', S.optional(mine)],
      ['emptyAsOptional', S.emptyAsOptional(mine)],
      ['lazy', S.lazy(() => mine)],
      ['chain', S.chain(mine)],
      ['chainAsync', S.chainAsync(mine)],
      ['when', S.when(() => true, mine)],
      ['whenAsync', S.whenAsync(() => true, mine)],
      ['withParts', S.withParts(mine, { kind: 'value' })],
      ['discriminatedUnion', S.discriminatedUnion('t', { a: mine })],
    ];
    const answers: [string, unknown][] = [];
    for (const [name, wrapper] of wrappers) answers.push([name, await at(wrapper, value, 5)]);
    expect(answers).toEqual(wrappers.map(([name]) => [name, answer]));
    expect(given).toEqual(wrappers.map(() => []));
    // A path that is an array is handed on as it is, and withParts() given none hands on none, as on 0.17.1
    const root = ['root'];
    given.length = 0;
    for (const [, wrapper] of wrappers) await wrapper(value, root);
    expect(given.map((path) => path === root)).toEqual(wrappers.map(() => true));
    given.length = 0;
    S.withParts(mine, { kind: 'value' })(value);
    expect(given).toEqual([undefined]);
  });
});

describe('a union below another keeps each answer at its place', () => {
  /** A union over a record whose `n` must be a number, and an outer union whose members both reach it at `a` and `b`. */
  const outer = (through: (inner: S.Validator<unknown, unknown>) => S.Validator<unknown, unknown>) => {
    const inner: S.Validator<unknown, unknown> = S.union([S.object({ n: S.number() })]);
    // The tag checked by a refine(), which says nothing of what it takes, so the value fits both members, and the
    // second reaches what the first kept
    const tag = (kind: string) => S.refine((value: unknown) => value === kind, `Value must be '${kind}'`);
    const member = (kind: string) => S.object({ kind: tag(kind), a: through(inner), b: through(inner) });
    return S.union([member('p'), member('q')]);
  };

  // Taken from main at 1e3acd4 (0.17.1): the value at `b` gets the errors of `b`, not the ones kept at `a`
  const errors = [
    { path: ['kind'], message: "Value must be 'p'" },
    { path: ['a', 'n'], message: 'Must be a number' },
    { path: ['b', 'n'], message: 'Must be a number' },
  ];

  test('one value under two keys at the same depth gets each place’s answer', () => {
    const shared = { n: 'x' };
    expect(
      S.validate(
        { kind: 'q', a: shared, b: shared },
        outer((inner) => inner),
      ),
    ).toEqual(err(errors));
  });

  test('so does one a validator of your own hands on, with the path it was given', () => {
    const shared = { n: 'x' };
    const mine =
      (inner: S.Validator<unknown, unknown>): S.Validator<unknown, unknown> =>
      (value, path) =>
        inner(value, path);
    expect(S.validate({ kind: 'q', a: shared, b: shared }, outer(mine))).toEqual(err(errors));
  });
});

describe('the 500-key limit counts the keys of a link', () => {
  /** `count` keys named `next`. */
  const nexts = (count: number): string[] => Array.from({ length: count }, () => 'next');

  /** A value `levels` deep, each level holding the next under `next`. */
  const nested = (levels: number): unknown => {
    let value: unknown = {};
    for (let i = 0; i < levels; i += 1) value = { next: value };
    return value;
  };

  let next: S.Validator<unknown, unknown> | undefined;
  const node: S.Validator<unknown, unknown> = S.object({
    get next(): S.Validator<unknown, unknown> {
      return (next ??= S.optional(node));
    },
  });

  // A function of your own at each level gives the validator below it a path of its own
  const throughMine: S.Validator<unknown, unknown> = S.object({
    next: S.optional((value: unknown, path?: string[]) => throughMine(value, path)),
  });

  test('a value 500 keys deep fails with one error at the 500-key path, as on 0.17.1', () => {
    expect(S.validate(nested(600), node)).toEqual(err([{ path: nexts(500), message: TOO_DEEP }]));
    expect(S.validate(nested(600), throughMine)).toEqual(err([{ path: nexts(500), message: TOO_DEEP }]));
  });

  test('the keys of the path a caller gives count', () => {
    expect(S.validate(nested(600), node, ['a', 'b'])).toEqual(
      err([{ path: ['a', 'b', ...nexts(498)], message: TOO_DEEP }]),
    );
    expect(S.validate(nested(600), throughMine, ['a', 'b'])).toEqual(
      err([{ path: ['a', 'b', ...nexts(498)], message: TOO_DEEP }]),
    );
  });
});

describe('a passing value costs the same per byte at any depth', () => {
  /** A spine `depth` levels deep, each level 40 leaves and the next level. */
  const spine = (depth: number): unknown => {
    let value: unknown;
    for (let i = 0; i < depth; i += 1) {
      const items = Array.from({ length: 40 }, () => ({ op: 'leaf', value: 'x' }));
      value = value === undefined ? { op: 'or', items } : { op: 'or', items, next: value };
    }
    return value;
  };

  let next: S.Validator<unknown, unknown> | undefined;
  const leaf = S.object({ op: S.literal('leaf'), value: S.string() });
  const node: S.Validator<unknown, unknown> = S.object({
    op: S.string(),
    items: S.array(leaf),
    get next(): S.Validator<unknown, unknown> {
      return (next ??= S.optional(node));
    },
  });

  test('a passing spine 240 levels deep costs per byte what six 40 levels deep cost', () => {
    const deep = spine(240);
    const shallow = spine(40);
    expect([S.validate(deep, node).ok, S.validate(shallow, node).ok]).toEqual([true, true]);
    // Six of the shallow one hold the bytes of the deep one, so each side makes as much for the collector
    const perByte =
      (costRatio(
        () => S.validate(deep, node),
        () => {
          for (let i = 0; i < 6; i += 1) S.validate(shallow, node);
        },
        10,
      ) *
        6 *
        JSON.stringify(shallow).length) /
      JSON.stringify(deep).length;
    // Under Bun's test runner, copying the path at each level cost 4.0 to 4.3 (3.7 with coverage); a link, 1.05 to
    // 1.13, and up to 1.21 with three runs at once
    expect(perByte).toBeLessThan(1.5);
  });
});
