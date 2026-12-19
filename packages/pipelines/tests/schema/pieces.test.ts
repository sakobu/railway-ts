import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';

import { costRatio } from '@tests/fixtures/cost';

import { err, ok, type Result } from '@/result';
import * as S from '@/schema';

// Inside the library a combinator that fails hands its errors on as a piece, and the function users call makes the list
// once. These pin what no one outside sees change: each list is the list 0.17.1 gives, in its order, with its error
// objects; a list a validator of your own gives is read and copied once, where 0.17.1 read it; a union's answer reached
// again is the same Result; and a union reached through many unions costs what its list holds.

/** How many errors a list holds, and a hash of what they say, in order. */
const digest = (errors: readonly S.ValidationError[]) => ({
  count: errors.length,
  sha256: createHash('sha256').update(JSON.stringify(errors)).digest('hex'),
});

/** How many errors an answer gives. */
const countOf = (answer: Result<unknown, S.ValidationError[]>): number => (answer.ok ? 0 : answer.error.length);

/**
 * A check of a tag that says nothing of what it takes, so the value fits every member, as it did each on 0.17.1, and
 * each member's errors are listed: `literal()`'s message, and the list 0.17.1 gives with `literal()`.
 */
const tag = (expected: string | number) =>
  S.refine((value: unknown) => value === expected, `Value must be '${expected}'`);

describe('a failing tree lists what it lists on 0.17.1', () => {
  /** 0.17.1's spine.mjs value: a spine `depth` levels deep, each level `width` leaves that fail and the next level. */
  const spine = (depth: number, width: number): unknown => {
    let value: unknown;
    for (let i = 0; i < depth; i += 1) {
      const items = Array.from({ length: width }, () => ({ op: 'leaf', value: 1 }));
      value = value === undefined ? { op: 'or', items } : { op: 'or', items, next: value };
    }
    return value;
  };

  // Taken from main at 1e3acd4 (0.17.1), with tag() and with literal() alike: 569 errors, each union's listed once in
  // the order it first came
  const listed = { count: 569, sha256: '2ab9aca0d8db4533b27d79d01001f7f96e90a6f76e75a62a3d651b4644cbba8a' };

  test('named through getters, its unions reached again by both tags that take a list', () => {
    let items: S.Validator<unknown, unknown> | undefined;
    let next: S.Validator<unknown, unknown> | undefined;
    const expr: S.Validator<unknown, unknown> = S.union([
      S.object({
        op: tag('and'),
        get items(): S.Validator<unknown, unknown> {
          return (items ??= S.array(expr));
        },
        get next(): S.Validator<unknown, unknown> {
          return (next ??= S.optional(expr));
        },
      }),
      S.object({
        op: tag('or'),
        get items(): S.Validator<unknown, unknown> {
          return (items ??= S.array(expr));
        },
        get next(): S.Validator<unknown, unknown> {
          return (next ??= S.optional(expr));
        },
      }),
      S.object({ op: tag('leaf'), value: S.string() }),
    ]);
    const answer = S.validate(spine(30, 2), expr);
    expect(answer.ok ? undefined : digest(answer.error)).toEqual(listed);
  });

  test('named through a function of your own, whose list each level copies as it arrives', () => {
    const ref: S.Validator<unknown, unknown> = (value, path) => expr(value, path);
    const expr: S.Validator<unknown, unknown> = S.union([
      S.object({ op: tag('and'), items: S.array(ref), next: S.optional(ref) }),
      S.object({ op: tag('or'), items: S.array(ref), next: S.optional(ref) }),
      S.object({ op: tag('leaf'), value: S.string() }),
    ]);
    const answer = S.validate(spine(30, 2), expr);
    expect(answer.ok ? undefined : digest(answer.error)).toEqual(listed);
  });
});

describe('errorPrefix', () => {
  // A union below another, so the answer it gives for `c` is kept and reached by both members of the outer union
  const kept = S.union([S.object({ n: S.number() })]);
  const prefixed = S.union([kept], { errorPrefix: 'P' });

  test('an error listed inside a prefixed union and outside it is listed in both places, as on 0.17.1', () => {
    const value = { c: { n: 'x' } };
    expect(S.validate(value, S.union([S.object({ c: prefixed }), S.object({ c: kept })]))).toEqual(
      err([
        { path: ['c', 'n'], message: 'P: Must be a number' },
        { path: ['c', 'n'], message: 'Must be a number' },
      ]),
    );
    expect(S.validate(value, S.union([S.object({ c: kept }), S.object({ c: prefixed })]))).toEqual(
      err([
        { path: ['c', 'n'], message: 'Must be a number' },
        { path: ['c', 'n'], message: 'P: Must be a number' },
      ]),
    );
  });

  test('reached through a function of your own and through a library validator, its copies are listed once', () => {
    const mine: S.Validator<unknown, unknown> = (value, path) => prefixed(value, path);
    // Taken from main at 1e3acd4 (0.17.1): the answer kept is one list, whichever way it is reached
    const listed = err([
      { path: ['k'], message: "Value must be 'a'" },
      { path: ['c', 'n'], message: 'P: Must be a number' },
      { path: ['k'], message: "Value must be 'b'" },
    ]);
    const value = { k: 'c', c: { n: 'x' } };
    expect(
      S.validate(value, S.union([S.object({ k: tag('a'), c: prefixed }), S.object({ k: tag('b'), c: mine })])),
    ).toEqual(listed);
    expect(
      S.validate(value, S.union([S.object({ k: tag('a'), c: mine }), S.object({ k: tag('b'), c: prefixed })])),
    ).toEqual(listed);
  });

  test('a prefixed union lists an error once, a list given twice or a kept answer reached twice included, as on 0.17.1', () => {
    // Taken from 0.17.1's npm tarball
    const error = { path: [], message: 'twice' };
    expect(S.union([() => err([error, error])], { errorPrefix: 'P' })(1)).toEqual(
      err([{ path: [], message: 'P: twice' }]),
    );
    const twice = S.union([S.object({ c: kept, t: tag('a') }), S.object({ c: kept, t: tag('b') })], {
      errorPrefix: 'P',
    });
    expect(S.validate({ c: { n: 'x' }, t: 'z' }, twice)).toEqual(
      err([
        { path: ['c', 'n'], message: 'P: Must be a number' },
        { path: ['t'], message: "P: Value must be 'a'" },
        { path: ['t'], message: "P: Value must be 'b'" },
      ]),
    );
  });

  // Each taken from 0.17.1's npm tarball: a prefixed union makes its copies as it fails, reading each error then
  test('an error that is no object, or whose message throws, throws as the union fails, before the next field runs', async () => {
    let ran = 0;
    const next: S.Validator<unknown, unknown> = (value) => {
      ran += 1;
      return ok(value);
    };
    const noObject = S.union([() => err([null as never])], { errorPrefix: 'P' });
    expect(() => S.object({ a: noObject, b: next })({ a: 1, b: 1 })).toThrow(TypeError);
    expect(ran).toBe(0);
    const throwing = S.union(
      [
        () =>
          err([
            {
              path: [],
              get message(): string {
                throw new Error('message read');
              },
            },
          ]),
      ],
      { errorPrefix: 'P' },
    );
    expect(() => S.object({ a: throwing, b: next })({ a: 1, b: 1 })).toThrow('message read');
    expect(ran).toBe(0);
    // A later field that answers later: the throw still comes as the union fails, not as a rejection
    const later: S.MaybeAsyncValidator<unknown, unknown> = async (value) => ok(value);
    expect(() => S.object({ a: noObject, b: later })({ a: 1, b: 1 })).toThrow(TypeError);
  });

  test('a message changed after the union failed is listed as it was then', () => {
    const error = { path: [], message: 'old' };
    const changes: S.Validator<unknown, unknown> = (value) => {
      error.message = 'new';
      return ok(value);
    };
    const prefixedMine = S.union([() => err([error])], { errorPrefix: 'P' });
    expect(S.object({ a: prefixedMine, b: changes })({ a: 1, b: 1 })).toEqual(err([{ path: [], message: 'P: old' }]));
    error.message = 'old';
    const second: S.Validator<unknown, unknown> = () => {
      error.message = 'new';
      return err([{ path: [], message: 'second' }]);
    };
    expect(S.union([prefixedMine, second])(1)).toEqual(
      err([
        { path: [], message: 'P: old' },
        { path: [], message: 'second' },
      ]),
    );
  });
});

describe('a list a validator of your own gives is read and copied once, where 0.17.1 read it', () => {
  test('a list it changes after it gave it is taken as it was then', () => {
    const list: S.ValidationError[] = [{ path: ['a'], message: 'given' }];
    const mine: S.Validator<unknown, unknown> = () => err(list);
    const pushes: S.Validator<unknown, unknown> = (value) => {
      list.push({ path: ['b'], message: 'pushed' });
      return ok(value);
    };
    // As on 0.17.1, where object() copied it as it came, and required() handed it on to object() as it came
    expect(S.object({ a: mine, b: pushes })({})).toEqual(err([{ path: ['a'], message: 'given' }]));
    list.length = 1;
    expect(S.object({ a: S.required(mine), b: pushes })({ a: 1 })).toEqual(err([{ path: ['a'], message: 'given' }]));
    // A union read its members' lists once every member had run, so it lists what a later member pushed
    list.length = 1;
    const second: S.Validator<unknown, unknown> = () => {
      list.push({ path: [], message: 'pushed' });
      return err([{ path: [], message: 'second' }]);
    };
    expect(S.union([mine, second])(1)).toEqual(
      err([
        { path: ['a'], message: 'given' },
        { path: [], message: 'pushed' },
        { path: [], message: 'second' },
      ]),
    );
  });

  test('a list that can be read once is read once, as on 0.17.1', () => {
    const mine: S.Validator<unknown, unknown> = (_value, path = []) =>
      err(
        (function* () {
          yield { path, message: 'one' };
          yield { path, message: 'two' };
        })() as never,
      );
    expect(S.object({ a: mine })({ a: 1 })).toEqual(
      err([
        { path: ['a'], message: 'one' },
        { path: ['a'], message: 'two' },
      ]),
    );
    expect(S.union([mine])(1)).toEqual(
      err([
        { path: [], message: 'one' },
        { path: [], message: 'two' },
      ]),
    );
    // Its union's answer is kept and reached by both members: the list is read once, and listed once
    const once = S.union([mine]);
    expect(
      S.validate({ k: 'c', c: {} }, S.union([S.object({ k: tag('a'), c: once }), S.object({ k: tag('b'), c: once })])),
    ).toEqual(
      err([
        { path: ['k'], message: "Value must be 'a'" },
        { path: ['c'], message: 'one' },
        { path: ['c'], message: 'two' },
        { path: ['k'], message: "Value must be 'b'" },
      ]),
    );
  });

  test('an error that is no list throws a TypeError where it throws on 0.17.1', async () => {
    let ran = 0;
    const mine: S.Validator<unknown, unknown> = () => err(5 as never);
    const next: S.Validator<unknown, unknown> = (value) => {
      ran += 1;
      return ok(value);
    };
    // object() reads it as it comes, before the next field runs
    expect(() => S.object({ a: mine, b: next })({})).toThrow(TypeError);
    expect(() => S.object({ a: S.required(mine), b: next })({ a: 1 })).toThrow(TypeError);
    expect(ran).toBe(0);
    // A union reads it once every member has run
    const fails: S.Validator<unknown, unknown> = (_value, path = []) => {
      ran += 1;
      return err([{ path, message: 'no' }]);
    };
    expect(() => S.union([mine, fails])(1)).toThrow(TypeError);
    expect(ran).toBe(1);
    // Once a child answers later, the answer rejects
    const later: S.MaybeAsyncValidator<unknown, unknown> = (value) => Promise.resolve(ok(value));
    const answer = S.object({ a: later, b: mine })({ a: 1, b: 2 });
    expect(answer).toBeInstanceOf(Promise);
    await expect(answer).rejects.toThrow(TypeError);
    // A combinator that hands an answer on hands it on as it is
    expect([S.required(mine)(1), S.chain(mine)(1), S.when(() => true, mine)(1)]).toEqual([
      err(5 as never),
      err(5 as never),
      err(5 as never),
    ]);
  });
});

describe('the list made once', () => {
  test('a union lists an error once, a list a validator of your own gave holding it twice included', () => {
    const twice = { path: ['x'], message: 'twice' };
    const mine: S.Validator<unknown, unknown> = () => err([twice, twice]);
    expect(S.union([mine])(1)).toEqual(err([twice]));
    expect(S.validate(1, S.union([mine]))).toEqual(err([twice]));
    // An object lists what it was given as it was given, as on 0.17.1
    expect(S.object({ a: mine })({ a: 1 })).toEqual(err([twice, twice]));
  });

  test('object() runs what each field holds at each run: a field replaced after a run runs the validator it holds then', async () => {
    const record: Record<string, S.MaybeAsyncValidator<unknown, unknown>> = {
      name: S.required(S.string()),
      n: S.number(),
    };
    const schema = S.object(record);
    expect(schema({ name: 'Ada', n: 1 })).toEqual(ok({ name: 'Ada', n: 1 }));
    record['name'] = S.required(S.number());
    expect(schema({ name: 'Ada', n: 1 })).toEqual(err([{ path: ['name'], message: 'Must be a number' }]));
    // A validator of your own in its place is called with the path as an array
    record['name'] = (value, path) => ok(Array.isArray(path) ? value : 'no array');
    expect(schema({ name: 'Ada', n: 1 })).toEqual(ok({ name: 'Ada', n: 1 }));
    // Once a field answers later, the fields after it are read again too
    record['name'] = S.refineAsync(async () => true);
    record['n'] = S.string();
    expect(await schema({ name: 'Ada', n: 1 })).toEqual(err([{ path: ['n'], message: 'Must be a string' }]));
  });
});

describe('a validator of another copy of the package', () => {
  test('is called with the path as an array, and its list is copied as it arrives, as on 0.17.1', () => {
    const given: unknown[] = [];
    const pair = S.object({ n: S.number(), s: S.string() });
    // As another copy's object() is to this copy: a function this copy didn't build, which calls a validator
    const otherCopy: S.Validator<unknown, unknown> = (value, path) => {
      given.push(path);
      return pair(value, path);
    };
    const schema = S.object({ a: S.array(otherCopy), b: S.required(otherCopy), c: S.union([otherCopy, S.string()]) });
    const answer = S.validate({ a: [{ n: 'x', s: 1 }], b: { n: 1, s: 's', t: 0 }, c: [] }, schema, ['root']);
    expect(given).toEqual([
      ['root', 'a', '0'],
      ['root', 'b'],
      ['root', 'c'],
    ]);
    expect(answer).toEqual(
      err([
        { path: ['root', 'a', '0', 'n'], message: 'Must be a number' },
        { path: ['root', 'a', '0', 's'], message: 'Must be a string' },
        { path: ['root', 'b', 't'], message: "Unexpected field: 't'" },
        // string() is set aside for a list
        { path: ['root', 'c'], message: 'Expected an object' },
      ]),
    );
  });
});

describe('a union’s answer kept in a run, reached again by the function users call', () => {
  test('is the same Result, as on 0.17.1', () => {
    const answers: unknown[] = [];
    const kept = S.union([S.object({ n: S.number() })]);
    const mine: S.Validator<unknown, unknown> = (value, path) => {
      const answer = kept(value, path);
      answers.push(answer);
      return answer;
    };
    const outer = S.union([S.object({ k: tag('a'), c: mine }), S.object({ k: tag('b'), c: mine })]);
    expect(S.validate({ k: 'c', c: { n: 'x' } }, outer)).toEqual(
      err([
        { path: ['k'], message: "Value must be 'a'" },
        { path: ['c', 'n'], message: 'Must be a number' },
        { path: ['k'], message: "Value must be 'b'" },
      ]),
    );
    expect(answers).toHaveLength(2);
    expect(answers[0]).toBe(answers[1]);
  });

  test('is the same promise, once the first has settled', async () => {
    const answers: unknown[] = [];
    const later: S.MaybeAsyncValidator<unknown, unknown> = (value, path = []) =>
      Promise.resolve(typeof value === 'number' ? ok(value) : err([{ path, message: 'Later, a number' }]));
    const kept = S.union([S.object({ n: later })]);
    const mine: S.MaybeAsyncValidator<unknown, unknown> = (value, path) => {
      const answer = kept(value, path);
      answers.push(answer);
      return answer;
    };
    const outer = S.union([S.object({ k: tag('a'), c: mine }), S.object({ k: tag('b'), c: mine })]);
    expect(await S.validate({ k: 'c', c: { n: 'x' } }, outer)).toEqual(
      err([
        { path: ['k'], message: "Value must be 'a'" },
        { path: ['c', 'n'], message: 'Later, a number' },
        { path: ['k'], message: "Value must be 'b'" },
      ]),
    );
    expect(answers).toHaveLength(2);
    expect(answers[0]).toBeInstanceOf(Promise);
    expect(answers[0]).toBe(answers[1]);
  });
});

describe('a union reached through many unions costs what its list holds', () => {
  /** `levels` unions nested at one place, each with a member of its own that fails, so each lists every error below it. */
  const nested = (levels: number): S.Validator<unknown, unknown> => {
    let schema: S.Validator<unknown, unknown> = tag(-1);
    for (let level = 0; level < levels; level += 1) schema = S.union([tag(level), schema]);
    return schema;
  };

  test('600 unions nested cost per error what six nests of 100 cost', () => {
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
    // Under Bun's test runner, each union copying the list below it cost 4.3 to 5.0 (5.3 with coverage), on 0.17.1 and
    // with paths as links; a union's piece, 0.94 to 1.13. A spine's ratio can't tell them apart: each error's path is
    // as long as the levels that copied it, so both cost the same per byte and path key at any depth
    expect(ratio).toBeLessThan(2.5);
  });
});
