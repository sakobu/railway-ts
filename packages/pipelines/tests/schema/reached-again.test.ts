import { describe, expect, test } from 'bun:test';

import { costRatio } from '@tests/fixtures/cost';

import { err, ok } from '@/result';
import {
  array,
  chain,
  chainAsync,
  literal,
  object,
  optional,
  refine,
  string,
  union,
  validate,
  when,
  whenAsync,
  type MaybeAsyncValidator,
} from '@/schema';

/** Counts each try of the validators it wraps on an object: a union keeps its answers for objects only. */
const counter = () => {
  const counted = { calls: 0 };
  const wrap =
    <O>(validator: MaybeAsyncValidator<unknown, O>): MaybeAsyncValidator<unknown, O> =>
    (value, path) => {
      if (typeof value === 'object' && value !== null) counted.calls += 1;
      return validator(value, path);
    };
  return { counted, wrap };
};

/**
 * A check of the tag that says nothing of what it takes, so no union sets a member aside by it: the value fits both
 * members that check it, and the second reaches what the first kept. Its message is `literal()`'s.
 */
const tag = (kind: string) => refine((value: unknown) => value === kind, `Value must be '${kind}'`);

/** A union over one refine() that always fails with `no`, and how many times its predicate ran. */
const failing = () => {
  const ran = { calls: 0 };
  const validator = union([
    refine((_value: unknown) => {
      ran.calls += 1;
      return false;
    }, 'no'),
  ]);
  return { ran, validator };
};

/** An expression tree written with union(): each member's try on an object counted. */
const expressions = () => {
  const { counted, wrap } = counter();
  const ref: MaybeAsyncValidator<unknown, unknown> = (value, path) => expr(value, path);
  const expr: MaybeAsyncValidator<unknown, unknown> = union([
    wrap(object({ op: literal('and'), left: ref, right: ref })),
    wrap(object({ op: literal('or'), left: ref, right: ref })),
    wrap(object({ op: literal('leaf'), value: string() })),
  ]);
  return { counted, expr };
};

/** A tree `levels` deep: each level an `op` node holding the level below on the left and a leaf on the right. */
const tree = (levels: number, op: (level: number) => string, bottom: unknown): unknown => {
  let value: unknown = { op: 'leaf', value: bottom };
  for (let level = 0; level < levels; level += 1) {
    value = { op: op(level), left: value, right: { op: 'leaf', value: 'y' } };
  }
  return value;
};

/** Kinds nested `levels` deep, `{ kind: 'a', child: … }`, with `{ kind: 1 }` at the bottom. */
const kinds = (levels: number): unknown => {
  let value: unknown = { kind: 1 };
  for (let level = 0; level < levels; level += 1) value = { kind: 'a', child: value };
  return value;
};

/** Two members that both take kind `a`, each naming `node()` through a getter that builds a new optional() each read. */
const untagged = (wrap: ReturnType<typeof counter>['wrap'], node: () => MaybeAsyncValidator<unknown, unknown>) =>
  union([
    wrap(
      object({
        kind: literal('a'),
        get child() {
          return optional(node());
        },
      }),
    ),
    wrap(
      object({
        kind: optional(string()),
        get child() {
          return optional(node());
        },
      }),
    ),
  ]);

/** A step that answers later, with the value as it is. */
const later: MaybeAsyncValidator<unknown, unknown> = (value) => Promise.resolve(ok(value));

/** `untagged`'s shape, each child reached through `step(ref)`, a combinator that goes on after an await. */
const laterKinds = (
  wrap: ReturnType<typeof counter>['wrap'],
  step: (ref: MaybeAsyncValidator<unknown, unknown>) => MaybeAsyncValidator<unknown, unknown>,
) => {
  const ref: MaybeAsyncValidator<unknown, unknown> = (value, path) => node(value, path);
  const node = untagged(wrap, () => step(ref));
  return node;
};

describe('a union reached again in one run for the same value at the same path gives the answer it gave', () => {
  test('a tree that fails at its bottom: each object is tried by each member once, and each error is listed once', async () => {
    const { counted, expr } = expressions();
    const result = await validate(
      tree(16, (level) => (level % 2 ? 'and' : 'or'), 1),
      expr,
    );
    // 33 objects (16 nodes, their 16 leaves, the leaf at the bottom), 3 members each
    expect(counted.calls).toBe(99);
    expect(result.ok ? 0 : result.error.length).toBe(97);
  });

  test('a tree that passes, each level one the first member doesn’t match: each object is tried once', async () => {
    const { counted, expr } = expressions();
    const result = await validate(
      tree(16, () => 'or', 'x'),
      expr,
    );
    expect(result.ok).toBe(true);
    // Each `or` node: and, then or; each leaf: and, or, leaf
    expect(counted.calls).toBe(83);
  });

  test('called directly, outside validate(), the union shares what it keeps with the unions below it', async () => {
    const { counted, expr } = expressions();
    const result = await expr(tree(16, (level) => (level % 2 ? 'and' : 'or'), 1));
    expect(result.ok).toBe(false);
    expect(counted.calls).toBe(99);
  });

  test('members that both take the value’s kind, named through a getter that builds a new optional() each read', async () => {
    const { counted, wrap } = counter();
    const node: MaybeAsyncValidator<unknown, unknown> = untagged(wrap, () => node);
    const result = await validate(kinds(16), node);
    expect(result.ok).toBe(false);
    // 17 objects, 2 members each
    expect(counted.calls).toBe(34);
  });

  test('a predicate below a union reached again runs once, and the error it gives is listed once', () => {
    const { ran, validator } = failing();
    const outer = union([
      object({ kind: tag('a'), child: validator }),
      object({ kind: literal('b'), child: validator }),
    ]);
    expect(validate({ kind: 'b', child: {} }, outer)).toEqual(
      err([
        { path: ['kind'], message: "Value must be 'a'" },
        { path: ['child'], message: 'no' },
      ]),
    );
    expect(ran.calls).toBe(1);
  });

  test('reached at another path, or for another value, it runs again', () => {
    const { ran, validator } = failing();
    const shared = {};
    expect(validate({ a: shared, b: shared, c: {} }, object({ a: validator, b: validator, c: validator }))).toEqual(
      err([
        { path: ['a'], message: 'no' },
        { path: ['b'], message: 'no' },
        { path: ['c'], message: 'no' },
      ]),
    );
    expect(ran.calls).toBe(3);
  });

  test('a value held at two places is kept at each: reached again at either, it gives that place’s answer', () => {
    const { ran, validator } = failing();
    const member = (kind: string) => object({ kind: tag(kind), a: validator, b: object({ c: validator }) });
    const shared = {};
    expect(validate({ kind: 'q', a: shared, b: { c: shared } }, union([member('p'), member('q')]))).toEqual(
      err([
        { path: ['kind'], message: "Value must be 'p'" },
        { path: ['a'], message: 'no' },
        { path: ['b', 'c'], message: 'no' },
      ]),
    );
    expect(ran.calls).toBe(2);
  });

  test('reached through two members that hand it the same path, it runs once', () => {
    const { ran, validator } = failing();
    expect(validate({}, union([validator, optional(validator)]))).toEqual(err([{ path: [], message: 'no' }]));
    expect(ran.calls).toBe(1);
  });

  test('a value with nothing below it is tried each time; a function reached again is not', () => {
    const { ran, validator } = failing();
    const outer = union([object({ kind: tag('a'), s: validator }), object({ kind: literal('b'), s: validator })]);
    validate({ kind: 'b', s: 'text' }, outer);
    expect(ran.calls).toBe(2);
    ran.calls = 0;
    validate({ kind: 'b', s: () => 'text' }, outer);
    expect(ran.calls).toBe(1);
  });

  test('a later run tries the value again: what one run kept is not given in another', () => {
    let passes = false;
    const validator = union([refine((_value: unknown) => passes, 'no')]);
    const value = {};
    expect(validate(value, validator).ok).toBe(false);
    passes = true;
    expect(validate(value, validator).ok).toBe(true);
  });

  test('a run started inside another, by validate() in a predicate, has its own answers and its own abortEarly', () => {
    const { ran, validator } = failing();
    let laterField = 0;
    const pair = object({
      x: string(),
      y: refine((_value: unknown) => {
        laterField += 1;
        return true;
      }),
    });
    let nested: unknown;
    const value = {};
    const outer = union([
      validator,
      refine((_value: unknown) => {
        validate(value, validator);
        nested = validate(value, pair, { abortEarly: true });
        return false;
      }, 'no'),
    ]);
    expect(validate(value, outer).ok).toBe(false);
    // Once in the outer run, once in the run validate() started inside it
    expect(ran.calls).toBe(2);
    // The run inside stops at its first failure, though the outer run doesn't
    expect(nested).toEqual(err([{ path: ['x'], message: 'Must be a string' }]));
    expect(laterField).toBe(0);
  });

  const steps: Array<[string, (ref: MaybeAsyncValidator<unknown, unknown>) => MaybeAsyncValidator<unknown, unknown>]> =
    [
      ['chainAsync()', (ref) => chainAsync(later, ref)],
      ['chain() with a step that answers later', (ref) => chain(later, ref)],
      ['when() with a predicate that answers later', (ref) => when(() => Promise.resolve(true), ref)],
      ['whenAsync()', (ref) => whenAsync(() => true, ref)],
    ];
  for (const [name, step] of steps) {
    test(`after an await in ${name}, a union below gives the answer it gave`, async () => {
      const { counted, wrap } = counter();
      const result = await validate(kinds(12), laterKinds(wrap, step));
      expect(result.ok).toBe(false);
      // 13 objects, 2 members each
      expect(counted.calls).toBe(26);
    });
  }

  test('two runs at once on the same value keep their answers apart: each tries each object once', async () => {
    const { counted, wrap } = counter();
    const node = laterKinds(wrap, (ref) => chainAsync(later, ref));
    const value = kinds(12);
    const results = await Promise.all([validate(value, node), validate(value, node)]);
    expect(results.map((result) => result.ok)).toEqual([false, false]);
    // 13 objects, 2 members each, in each run
    expect(counted.calls).toBe(52);
  });

  test('a union no other union is trying members above keeps nothing: called twice for one value at one path, it runs twice', () => {
    const { ran, validator } = failing();
    const twice: MaybeAsyncValidator<unknown, unknown> = (value, path) => {
      validator(value, path);
      return validator(value, path);
    };
    validate({}, twice);
    expect(ran.calls).toBe(2);
  });

  test('one object held at many places costs about what as many objects do', () => {
    const items = union([object({ kind: literal('a') }), object({ kind: literal('b') })]);
    // Below a union whose members both reach the list, so each item's union keeps its answers
    const schema = union([array(items), array(items)]);
    const shared = { kind: 'b' };
    const many = Array.from({ length: 10_000 }, () => shared);
    const distinct = Array.from({ length: 10_000 }, () => ({ kind: 'b' }));
    const ratio = costRatio(
      () => validate(many, schema),
      () => validate(distinct, schema),
      1,
      5,
    );
    // Each new place looked up by its path: 1.0 to 1.3, under Bun and Node; scanned, 50 and more
    expect(ratio < 3).toBe(true);
  });

  test('reached again for the same value at the same path from inside its own answer that is still to come, it tries again rather than waiting for itself', async () => {
    const upgrade: MaybeAsyncValidator<unknown, unknown> = (value) => {
      if (typeof value === 'object' && value !== null) Reflect.set(value, 'version', 2);
      return Promise.resolve(ok(value));
    };
    const ref: MaybeAsyncValidator<unknown, unknown> = (value, path) => node(value, path);
    const node: MaybeAsyncValidator<unknown, unknown> = union([
      object({ version: literal(2) }),
      chainAsync(upgrade, ref),
    ]);
    // Below a union whose members both reach it, so node keeps its answers
    const result = await validate({ version: 1 }, union([node, node]));
    expect(result.ok).toBe(true);
  }, 2000);

  test('errorPrefix is put before each error once', () => {
    const { validator } = failing();
    const outer = union(
      [object({ kind: literal('a'), child: validator }), object({ kind: literal('b'), child: validator })],
      { errorPrefix: 'P' },
    );
    expect(validate({ kind: 'c', child: {} }, outer)).toEqual(
      err([
        { path: ['kind'], message: "P: Value must be 'a'" },
        { path: ['child'], message: 'P: no' },
        { path: ['kind'], message: "P: Value must be 'b'" },
      ]),
    );
  });

  test('a union built anew each time it is read is a new union each time: each level doubles its tries', async () => {
    const triesAt = async (levels: number) => {
      const { counted, wrap } = counter();
      const node = (): MaybeAsyncValidator<unknown, unknown> => untagged(wrap, node);
      await validate(kinds(levels), node());
      return counted.calls;
    };
    // 2^(levels + 2) - 2: each level doubles the tries below it
    expect(await triesAt(6)).toBe(254);
    expect(await triesAt(7)).toBe(510);
  });
});
