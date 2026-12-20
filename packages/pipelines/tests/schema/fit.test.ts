import { describe, expect, test } from 'bun:test';

import { costRatio } from '@tests/fixtures/cost';
import * as Old from 'pipelines-0.8.1/schema';

import * as own from '@/internal/own';
import { FIRSTS_KEPT, placesOf, SETS_KEPT, voiceOf } from '@/internal/places';
import { askingWhy, askWhy, currentRun, type Run } from '@/internal/run';
import { err, ok } from '@/result';
import * as S from '@/schema';

import { fitCases, outcomeOf, type Outcome } from './fixtures/fit-cases';
import main from './fixtures/fit-main.json';

// A union tries the members a value fits, in order, and gives the first that passes; when all of them fail, it reports
// their errors. A member is set aside only where the value certainly fails it, read before it runs from what it says it
// takes, so what passes and the output stay 0.17.1's. Answers are kept only where two members the value fits could
// both reach a part of it.

const circle = S.object({ kind: S.literal('circle'), radius: S.number() });
const square = S.object({ kind: S.literal('square'), side: S.number() });
const shape = S.union([circle, square]);

/**
 * Why a member is set aside, as these tests read it: how, the field for a check that set it aside at one, what the
 * check expected, and the message it gives there.
 */
type Said =
  | { by: 'kind' | 'value' | 'field'; key?: string; expected: own.Expected; message: string }
  | { by: 'members'; misfits: Said[] };

/** A misfit, its message made now, for the value the union was given. */
const said = (misfit: own.Misfit, value: unknown): Said => {
  if (misfit.by === 'members') return { by: 'members', misfits: misfit.misfits.map((each) => said(each, value)) };
  const { by, key, expected } = misfit;
  const message = misfit.message(value);
  return key === undefined ? { by, expected, message } : { by, key, expected, message };
};

/**
 * Why a union sets a member aside for a value, read as a union does when it isn't about to try it, with nothing read of
 * the value yet, and why made; with any validator: another copy's has another type.
 */
const misfitOf = (validator: unknown, value: unknown): Said | undefined => {
  const entry = own.knownOf(validator as S.MaybeAsyncValidator<unknown, unknown>);
  const misfit = own.decided(entry, value, { record: undefined }, false, true);
  return misfit === undefined ? undefined : said(misfit, value);
};

/** A misfit by kind. */
const byKind = (expected: own.Expected) => ({ by: 'kind', expected, message: expect.any(String) });

describe('a union tries the members a value fits', () => {
  test('a value with one member’s tag gets that member’s errors only', () => {
    expect(S.validate({ kind: 'circle', radius: 'big' }, shape)).toEqual(
      err([{ path: ['radius'], message: 'Must be a number' }]),
    );
    expect(S.validate({ kind: 'square', side: 'big' }, shape)).toEqual(
      err([{ path: ['side'], message: 'Must be a number' }]),
    );
  });

  test('a member set aside doesn’t run: its predicates and transforms don’t run for the value', () => {
    let ran = 0;
    const counted = S.union([
      circle,
      S.object({
        kind: S.literal('square'),
        side: S.refine((_value: unknown) => {
          ran += 1;
          return true;
        }),
      }),
      S.chain(
        S.object({ kind: S.literal('triangle') }),
        S.transform((value) => {
          ran += 1;
          return value;
        }),
      ),
    ]);
    expect(S.validate({ kind: 'circle', radius: 'big' }, counted)).toEqual(
      err([{ path: ['radius'], message: 'Must be a number' }]),
    );
    // 0.17.1 ran the square's predicate, and listed its errors
    expect(ran).toBe(0);
  });

  test('a member the value fits that passes is the answer, whatever members are set aside before it', () => {
    expect(shape({ kind: 'square', side: 2 })).toEqual(ok({ kind: 'square', side: 2 }));
    expect(S.union([S.number(), S.string()])('x')).toEqual(ok('x'));
  });

  /** A list whose includes says yes to every value, whatever it holds. */
  class Every<T> extends Array<T> {
    override includes(): boolean {
      return true;
    }
  }

  test('a check that says fixed values decides by running itself, as a member: an Array whose includes says yes passes all', () => {
    // Its list says 'a' alone, but oneOf() reads it with includes, as it does when it runs: 'b' passes
    expect(S.union([S.oneOf(Every.of<unknown>('a')), S.number()])('b')).toEqual(ok('b'));
    expect(misfitOf(S.oneOf(Every.of<unknown>('a')), 'b')).toBeUndefined();
  });

  test('a check that says fixed values decides by running itself, at a field: an Array whose includes says yes passes all', () => {
    const lenient = S.object({ kind: S.oneOf(Every.of<unknown>('a')) });
    const strict = S.object({ kind: S.string(), count: S.number() });
    expect(S.union([lenient, strict])({ kind: 'b' })).toEqual(ok({ kind: 'b' }));
    expect(misfitOf(lenient, { kind: 'b' })).toBeUndefined();
  });

  test('a check that reads its values from a list runs once to decide, and says then what the union reports', () => {
    let reads = 0;
    class Counted<T> extends Array<T> {
      override includes(value: T): boolean {
        reads += 1;
        return super.includes(value);
      }
    }
    expect(S.union([S.oneOf(Counted.of<unknown>('a', 'b'))])('c')).toEqual(
      err([{ path: [], message: 'Value must be one of: a, b' }]),
    );
    expect(reads).toBe(1);
  });

  test('a member that reads its values from a list is run to decide, and its list read only for a value it fails', () => {
    let reads = 0;
    // A list whose includes reads no index, and whose first index counts the reads of it
    class Lenient<T> extends Array<T> {
      override includes(value: T): boolean {
        return value === 'a' || value === 'b';
      }
    }
    const list = Lenient.of<unknown>(undefined, 'b');
    Object.defineProperty(list, 0, {
      get: () => {
        reads += 1;
        return 'a';
      },
    });
    const member = S.union([S.oneOf(list), S.number()]);
    // Run to decide, and run again as the member: its list is not read by its indexes
    expect(member('a')).toEqual(ok('a'));
    expect(reads).toBe(0);
    // A value it fails: its list is read, to tell that it says values, and which
    expect(member(true)).toEqual(err([{ path: [], message: "Expected 'a', 'b' or a number" }]));
    expect(reads).toBeGreaterThan(0);
  });

  test('a member whose list holds an object says nothing, and is tried for a value it fails, as any such check is', () => {
    // Its own error, where a member set aside would give one place with what each expected
    expect(S.union([S.oneOf<unknown>([{}, 'a']), S.number()])('z')).toEqual(
      err([{ path: [], message: 'Value must be one of: the expected object, a' }]),
    );
  });

  test('a member whose list throws as the union reads it for a value it fails is tried, and fails as it does', () => {
    class Strict<T> extends Array<T> {
      override includes(): boolean {
        return false;
      }
    }
    const list = Strict.of<unknown>('x');
    Object.defineProperty(list, 0, {
      get: () => {
        throw new Error('read');
      },
    });
    // Its message names no value, so the check fails without reading the list; the union's read throws, and it tries it
    expect(S.union([S.oneOf(list, 'Pick one'), S.number()])('z')).toEqual(err([{ path: [], message: 'Pick one' }]));
  });

  test('each member is read and checked as the union comes to it: none after the one that passes', () => {
    let reads = 0;
    const members = new Proxy<S.Validator<unknown, unknown>[]>([S.string(), S.number()], {
      get: (target, key, receiver): unknown => {
        if (key === '1') reads += 1;
        return Reflect.get(target, key, receiver);
      },
    });
    expect(S.union(members)('x')).toEqual(ok('x'));
    expect(reads).toBe(0);
    // A value the first member is set aside for reads the second once
    expect(S.union(members)(1)).toEqual(ok(1));
    expect(reads).toBe(1);
  });

  test('the union looks for a later member the value fits only once a union below would keep its answer, and to the first', () => {
    let reads = 0;
    const counted = (rest: Record<string, unknown>) => ({
      kind: 'a',
      ...rest,
      get tag(): string {
        reads += 1;
        return 't';
      },
    });
    const first = S.object(
      { kind: S.literal('a'), child: S.optional(S.union([S.object({ n: S.number() })])) },
      { strict: false },
    );
    const second = S.object({ kind: S.string() }, { strict: false });
    const third = S.object({ tag: S.literal('t') }, { strict: false });
    const aside = S.object({ kind: S.literal('b') }, { strict: false });
    // No union below the first ran: the later members were never read
    expect(S.union([first, aside, third])(counted({}))).toEqual(ok({ kind: 'a' }));
    expect(reads).toBe(0);
    // The union below asks: the union looks ahead to the second, which the value fits, and no further
    expect(S.union([first, second, third])(counted({ child: { n: 1 } }))).toEqual(ok({ kind: 'a', child: { n: 1 } }));
    expect(reads).toBe(0);
    // With no later member the value fits before it, the third is read
    expect(S.union([first, aside, third])(counted({ child: { n: 1 } }))).toEqual(ok({ kind: 'a', child: { n: 1 } }));
    expect(reads).toBe(1);
  });

  test('a member pushed onto the list during a run is tried in that run, with or without a look-ahead before it', () => {
    // A value that is no record: the member that fails pushes a number() the same run reaches
    const plain: S.Validator<unknown, unknown>[] = [];
    plain.push((_value, path) => {
      plain.push(S.number());
      return err([{ path: path ?? [], message: 'mine' }]);
    });
    expect(S.union(plain)(1)).toEqual(ok(1));

    // A record: a union below the first member's first field looks ahead (it stops at the later member, which the
    // fit check takes though k is no string), then a later field pushes a member
    const members: S.Validator<unknown, unknown>[] = [];
    const pusher: S.Validator<unknown, unknown> = (_value, path) => {
      members.push(S.object({ k: S.number() }, { strict: false }));
      return err([{ path: path ?? [], message: 'mine' }]);
    };
    members.push(
      S.object({ a: S.union([S.object({ n: S.number() })]), b: pusher }, { strict: false }),
      S.object({ k: S.string() }, { strict: false }),
    );
    expect(S.union(members)({ a: { n: 1 }, k: 1 })).toEqual(ok({ k: 1 }));
  });

  test('a member pushed during a run is tried after a look-ahead that found no later member, and after an await', async () => {
    const pushing = (members: S.MaybeAsyncValidator<unknown, unknown>[]): S.Validator<unknown, unknown> => {
      return (_value, path) => {
        members.push(S.object({ k: S.number() }, { strict: false }));
        return err([{ path: path ?? [], message: 'mine' }]);
      };
    };
    const asked = S.union([S.object({ n: S.number() })]);
    // Alone: the look-ahead scans to the end of the list and finds nothing, and the list has grown by the time the
    // union reaches its end
    const alone: S.MaybeAsyncValidator<unknown, unknown>[] = [];
    alone.push(S.object({ a: asked, b: pushing(alone) }, { strict: false }));
    expect(S.union(alone)({ a: { n: 1 }, k: 1 })).toEqual(ok({ k: 1 }));
    // A later member the fit check sets aside is passed over the same way
    const aside: S.MaybeAsyncValidator<unknown, unknown>[] = [];
    aside.push(
      S.object({ a: asked, b: pushing(aside) }, { strict: false }),
      S.object({ k: S.literal('zzz') }, { strict: false }),
    );
    expect(S.union(aside)({ a: { n: 1 }, k: 1 })).toEqual(ok({ k: 1 }));
    // After a member that answers later, the members tried then are read at their index and the list's length again
    const later: S.MaybeAsyncValidator<unknown, unknown>[] = [];
    later.push(
      async (_value, path) => err([{ path: path ?? [], message: 'later' }]),
      (_value, path) => {
        later.push(S.number());
        return err([{ path: path ?? [], message: 'mine' }]);
      },
    );
    expect(await S.union(later)(1)).toEqual(ok(1));
    // After a member that answers later, a look-ahead that finds no later member, and a member pushed then
    const afterAwait: S.MaybeAsyncValidator<unknown, unknown>[] = [];
    afterAwait.push(
      async (_value, path) => err([{ path: path ?? [], message: 'later' }]),
      S.object({ a: asked, b: pushing(afterAwait) }, { strict: false }),
    );
    expect(await S.union(afterAwait)({ a: { n: 1 }, k: 1 })).toEqual(ok({ k: 1 }));
  });

  test('a union member, there or below lazy(), required(), optional() or emptyAsOptional(), is tried, and set aside when the value fits none of its members', () => {
    const a = S.union([S.literal('a')]);
    const b = S.union([S.literal('b')]);
    // Each runs none of its members, and the union above reports them as its own
    expect(
      S.union([
        S.required(a),
        S.lazy(() => b),
        S.optional(S.union([S.literal('c')])),
        S.emptyAsOptional(S.union([S.literal('e')])),
      ])('d'),
    ).toEqual(err([{ path: [], message: 'Value must be one of: a, b, c, e' }]));
    // A member after it that the value fits reports alone
    expect(S.union([a, S.object({ k: S.number() })])({ k: 'x' })).toEqual(
      err([{ path: ['k'], message: 'Must be a number' }]),
    );
    expect(S.union([S.lazy(() => a), S.number()])(Number.NaN)).toEqual(
      err([{ path: [], message: "Expected 'a' or a number" }]),
    );
  });

  test('collectAllErrors: false gives the errors of the first member the value fits', () => {
    const members: S.Validator<unknown, unknown>[] = [
      S.object({ kind: S.literal('x'), a: S.number() }),
      S.object({ kind: S.literal('y'), b: S.number() }),
      S.object({ kind: S.literal('y'), c: S.number() }),
    ];
    expect(S.union(members, { collectAllErrors: false })({ kind: 'y' })).toEqual(
      err([{ path: ['b'], message: 'Must be a number' }]),
    );
    expect(S.union(members)({ kind: 'y' })).toEqual(
      err([
        { path: ['b'], message: 'Must be a number' },
        { path: ['c'], message: 'Must be a number' },
      ]),
    );
  });

  test('a union member tried after one that answers later is set aside when the value fits none of its members', async () => {
    const later = S.union([
      S.object({ k: S.refineAsync(async () => false, 'no') }),
      S.required(S.union([S.object({ kind: S.literal('x') })])),
    ]);
    expect(await later({ k: 1 })).toEqual(err([{ path: ['k'], message: 'no' }]));
  });

  test('a union whose async members are all set aside answers at once; one with an async member that fits, later', async () => {
    const later = S.union([
      S.object({ k: S.literal('a'), x: S.refineAsync(async () => true) }),
      S.object({ k: S.literal('b') }),
    ]);
    const now = later({ k: 'b' });
    expect(now).not.toBeInstanceOf(Promise);
    expect(now).toEqual(ok({ k: 'b' }));
    const fits = later({ k: 'a', x: 1 });
    expect(fits).toBeInstanceOf(Promise);
    expect(await fits).toEqual(ok({ k: 'a', x: 1 }));
  });
});

describe('a value no member fits gets one error a place', () => {
  const kindA = S.object({ kind: S.literal('a') });
  const kindB = S.object({ kind: S.literal('b') });

  /** A union of members of any type. */
  const anyOf = (members: S.MaybeAsyncValidator<unknown, unknown>[]) => S.union(members);

  test('at a field: one error there, with the message oneOf() gives for the values the members take', () => {
    expect(S.validate({ kind: 'triangle' }, shape)).toEqual(
      err([{ path: ['kind'], message: 'Value must be one of: circle, square' }]),
    );
    // Below the union's own path
    expect(shape({ kind: 'triangle' }, ['shapes', '0'])).toEqual(
      err([{ path: ['shapes', '0', 'kind'], message: 'Value must be one of: circle, square' }]),
    );
    expect(S.validate({ shape: {} }, S.object({ shape }))).toEqual(
      err([{ path: ['shape', 'kind'], message: 'Value must be one of: circle, square' }]),
    );
  });

  test('the union’s answer is its list alone, but where a union above asks why, or with a prefix: then why too', () => {
    const scalar = S.union([S.string(), S.number()]);
    /** What the union answers the library's own, where a union above asks why or not. */
    const answer = (union: S.Validator<unknown, unknown>, asked: boolean): unknown => {
      const before = askWhy(asked);
      try {
        return own.innerOf(union)!(true, []);
      } finally {
        askWhy(before);
      }
    };
    const list = [{ path: [], message: 'Expected a string or a number' }];
    expect(answer(scalar, false)).toEqual(err(list));
    const why = (prefix?: string) => ({
      kind: 'union',
      pieces: [list],
      prefix,
      misfit: {
        by: 'members',
        misfits: [expect.objectContaining({ by: 'kind' }), expect.objectContaining({ by: 'kind' })],
        voice: expect.objectContaining({ message: undefined, prefix }),
      },
    });
    expect(answer(scalar, true)).toEqual(err(why()));
    expect(answer(S.union([S.string(), S.number()], { errorPrefix: 'Pick' }), false)).toEqual(err(why('Pick')));
  });

  test('a union puts back what asked why once a member it tried returns or throws, so that nothing asks outside it', async () => {
    S.union([S.required(S.union([S.literal('a')])), S.number()])('b');
    S.union([S.required(S.union([S.literal('a')])), S.number()])({ k: 1 });
    expect(askingWhy()).toBe(false);
    // The union tried throws as it reads its list, before it calls a member
    const members = new Proxy([S.literal('a')], {
      get: (list, key) => {
        if (key === '0') throw new Error('read');
        return Reflect.get(list, key);
      },
    });
    const throws = S.union([S.required(S.union(members))]);
    expect(() => throws('x')).toThrow('read');
    expect(askingWhy()).toBe(false);
    expect(() => throws({ k: 1 })).toThrow('read');
    expect(askingWhy()).toBe(false);
    // After a member that answers later, the union it tries to tell throws as it reads its list, and the answer rejects
    const later = S.union([S.refineAsync(async () => false, 'later'), S.required(S.union(members))]);
    await expect(later('x')).rejects.toThrow('read');
    expect(askingWhy()).toBe(false);
  });

  test('by kind: one error at the union’s path, the check’s message where the members expect one kind', () => {
    expect(S.validate('circle', shape)).toEqual(err([{ path: [], message: 'Expected an object' }]));
    expect(S.validate({}, S.union([S.array(S.string()), S.tuple([S.number()])]))).toEqual(
      err([{ path: [], message: 'Expected an array' }]),
    );
  });

  test.each<[string, S.MaybeAsyncValidator<unknown, unknown>, unknown, string[]]>([
    [
      'members set aside by kind add nothing where one is set aside at a field',
      anyOf([S.nullable(), kindA, kindB]),
      { kind: 'c' },
      ['kind|Value must be one of: a, b'],
    ],
    ['kinds', anyOf([S.string(), S.number()]), true, ['|Expected a string or a number']],
    ['fixed values', anyOf([S.literal('a'), S.literal('b')]), 'c', ['|Value must be one of: a, b']],
    ['a value and a kind', anyOf([S.literal('auto'), S.number()]), true, ["|Expected 'auto' or a number"]],
    [
      'every kind, by its noun',
      anyOf([
        S.string(),
        S.number(),
        S.boolean(),
        S.bigint(),
        S.nullable(),
        S.date(),
        S.object({}),
        S.array(S.string()),
      ]),
      undefined,
      ['|Expected a string, a number, a boolean, a bigint, null, a Date, an object or an array'],
    ],
    [
      'each value and each kind once, in member order',
      anyOf([S.literal('a'), S.oneOf<unknown>(['a', 'b']), S.number(), S.chain(S.number(), S.integer()), S.literal(1)]),
      true,
      ["|Expected 'a', 'b', a number or '1'"],
    ],
    ['a value list that is empty, and a kind', anyOf([S.oneOf<unknown>([]), S.string()]), 1, ['|Expected a string']],
    // A list of values that is empty beside a kind expects that kind, of a value of another kind or of its own
    [
      'stringEnum([]) and a kind, given neither',
      anyOf([S.stringEnum([]), S.number()]),
      true,
      ['|Expected a string or a number'],
    ],
    [
      'stringEnum([]) and a kind, given a string',
      anyOf([S.stringEnum([]), S.number()]),
      'a',
      ['|Expected a string or a number'],
    ],
    // number() takes a number that isn't NaN
    [
      'NaN, which no check that says a number takes',
      anyOf([S.number(), S.string()]),
      Number.NaN,
      ['|Expected a number or a string'],
    ],
    [
      'NaN, beside an object',
      anyOf([S.object({ kind: S.literal('a') }), S.chain(S.number(), S.integer())]),
      Number.NaN,
      ['|Expected an object or a number'],
    ],
    [
      'lists of values that begin alike, each once',
      anyOf([
        S.oneOf<unknown>(['a', 'x']),
        S.oneOf<unknown>(['a', 'y']),
        S.oneOf<unknown>(['a', 'z']),
        S.oneOf<unknown>(['a', 'y']),
        S.oneOf<unknown>(['a', 'x']),
      ]),
      'q',
      ['|Value must be one of: a, x, y, z'],
    ],
    [
      'many lists of values, some that begin alike, each once',
      anyOf([
        ...Array.from({ length: 9 }, (_, i) => S.oneOf<unknown>([`v${i}`])),
        S.oneOf<unknown>(['a', 'x']),
        S.oneOf<unknown>(['a', 'y']),
        S.oneOf<unknown>(['a', 'z']),
        S.oneOf<unknown>(['a', 'y']),
        S.oneOf<unknown>(['a', 'x']),
        S.oneOf<unknown>(['v0']),
      ]),
      'q',
      ['|Value must be one of: v0, v1, v2, v3, v4, v5, v6, v7, v8, a, x, y, z'],
    ],
    [
      'values of several kinds, by kind or by value',
      anyOf([S.literal('a'), S.literal(1), S.oneOf<unknown>([null, Number.NaN])]),
      true,
      ['|Value must be one of: a, 1, null, NaN'],
    ],
    [
      'one place for each field a member is set aside at, in member order',
      anyOf([kindA, S.object({ type: S.literal('t') }), S.string(), kindB]),
      { kind: 'c', type: 'u' },
      ['kind|Value must be one of: a, b', "type|Value must be 't'"],
    ],
    [
      'a field the value lacks, under required()',
      anyOf([S.object({ kind: S.required(S.literal('a')) }), S.object({ kind: S.required(S.literal('b')) })]),
      {},
      ['kind|Value must be one of: a, b'],
    ],
  ])('%s', async (_name, union, value, expected) => {
    const answer = union(value);
    expect(answer).not.toBeInstanceOf(Promise);
    const result = await answer;
    const errors = result.ok ? [] : result.error;
    expect(errors.map((error) => `${error.path.join('/')}|${error.message}`)).toEqual(expected);
  });

  test('under required(), a property that is one of the check’s values, null or undefined among them, fits: the member runs', () => {
    expect(
      S.union([S.object({ y: S.required(S.oneOf<unknown>([null, 1])) }), S.object({ y: S.literal(2) })])({ y: null }),
    ).toEqual(err([{ path: ['y'], message: 'Field is required' }]));
    expect(
      anyOf([
        S.object({ y: S.required(S.literal(undefined)) }),
        // when()'s types take what its validator takes; it runs it for an object here, as the union tries it
        S.when((value: unknown) => typeof value === 'object' && value !== null, S.boolean()) as S.Validator<unknown>,
      ])({}),
    ).toEqual(
      err([
        { path: ['y'], message: 'Field is required' },
        { path: [], message: 'Must be a boolean' },
      ]),
    );
  });

  test('a place where members expected different things says what they expect now: a list of values changed, anew', () => {
    const list: unknown[] = ['a'];
    const either = S.union([S.oneOf(list), S.number()]);
    expect(either(true)).toEqual(err([{ path: [], message: "Expected 'a' or a number" }]));
    expect(either(true)).toEqual(err([{ path: [], message: "Expected 'a' or a number" }]));
    list.push('b');
    expect(either(true)).toEqual(err([{ path: [], message: "Expected 'a', 'b' or a number" }]));
    list[0] = 'c';
    expect(either(true)).toEqual(err([{ path: [], message: "Expected 'c', 'b' or a number" }]));
    // A list after the first thing the place's checks expected, changed
    const later: unknown[] = ['a'];
    const after = S.union([S.number(), S.oneOf(later)]);
    expect(after(true)).toEqual(err([{ path: [], message: "Expected a number or 'a'" }]));
    later.push('b');
    expect(after(true)).toEqual(err([{ path: [], message: "Expected a number, 'a' or 'b'" }]));
  });

  test('where one check set members aside, its own message: of its own, or its default', () => {
    expect(S.union([S.object({ kind: S.literal('a', 'Pick a') })])({ kind: 'b' })).toEqual(
      err([{ path: ['kind'], message: 'Pick a' }]),
    );
    expect(S.union([S.string('Pick text')])(1)).toEqual(err([{ path: [], message: 'Pick text' }]));
    expect(S.union([S.object({ kind: S.required(S.literal('a')) })])({})).toEqual(
      err([{ path: ['kind'], message: 'Field is required' }]),
    );
    expect(S.union([S.stringEnum(['a', 'b'])])(1)).toEqual(err([{ path: [], message: 'Value must be a string' }]));
    // Two members that expect the same: one expectation, the first one's message
    expect(S.union([S.string('Pick text'), S.string(), S.chain(S.string(), S.minLength(2))])(1)).toEqual(
      err([{ path: [], message: 'Pick text' }]),
    );
    expect(S.union([kindA, S.object({ kind: S.literal('a', 'Pick a') })])({ kind: 'b' })).toEqual(
      err([{ path: ['kind'], message: "Value must be 'a'" }]),
    );
  });

  test('members’ own messages are not joined', () => {
    expect(S.union([S.object({ kind: S.literal('a', 'Pick a') }), kindB])({ kind: 'c' })).toEqual(
      err([{ path: ['kind'], message: 'Value must be one of: a, b' }]),
    );
    expect(S.union([S.string('Pick text'), S.number('Pick a number')])(true)).toEqual(
      err([{ path: [], message: 'Expected a string or a number' }]),
    );
  });

  test('a union whose members are all set aside counts as its members, however deep', () => {
    expect(S.union([S.union([kindA, kindB]), S.object({ kind: S.literal('c') })])({ kind: 'd' })).toEqual(
      err([{ path: ['kind'], message: 'Value must be one of: a, b, c' }]),
    );
    expect(S.union([S.union([S.union([S.literal('a')]), S.number()]), S.string()])(true)).toEqual(
      err([{ path: [], message: "Expected 'a', a number or a string" }]),
    );
    // Beside a member that expects something else at the same place, its own message and prefix are not said, as a
    // check's own message is not: the place says what each expects
    expect(
      S.union([S.union([kindA], { errorPrefix: 'Inner', message: 'Inner message' }), kindB], { errorPrefix: 'Outer' })({
        kind: 'c',
      }),
    ).toEqual(err([{ path: ['kind'], message: 'Outer: Value must be one of: a, b' }]));
  });

  describe('a union set aside inside another says its own message and errorPrefix at its places', () => {
    const named = S.union([circle, square], { message: 'Pick a shape', errorPrefix: 'Shape' });

    test('as a check with its own message does: X or null', () => {
      expect(S.validate({ kind: 'triangle' }, S.union([named, S.nullable()]))).toEqual(
        err([{ path: ['kind'], message: 'Shape: Pick a shape' }]),
      );
      expect(
        S.validate({ s: { kind: 'triangle' } }, S.object({ s: S.optional(S.union([named, S.nullable()])) })),
      ).toEqual(err([{ path: ['s', 'kind'], message: 'Shape: Pick a shape' }]));
      // Its prefix alone, before what its places say
      expect(
        S.union([S.union([circle, square], { errorPrefix: 'Shape' }), S.nullable()])({ kind: 'triangle' }),
      ).toEqual(err([{ path: ['kind'], message: 'Shape: Value must be one of: circle, square' }]));
      // Read, not tried: the first step of a chain
      expect(
        S.union([
          S.chain(
            named,
            S.refine(() => true),
          ),
          S.nullable(),
        ])({ kind: 'triangle' }),
      ).toEqual(err([{ path: ['kind'], message: 'Shape: Pick a shape' }]));
    });

    test('the union above says its own message in its place, and puts its prefix before', () => {
      expect(S.union([named, S.nullable()], { message: 'Pick one' })({ kind: 'triangle' })).toEqual(
        err([{ path: ['kind'], message: 'Pick one' }]),
      );
      expect(S.union([named, S.nullable()], { errorPrefix: 'Outer' })({ kind: 'triangle' })).toEqual(
        err([{ path: ['kind'], message: 'Outer: Shape: Pick a shape' }]),
      );
    });

    test('each union between says its own, the outermost first', () => {
      expect(S.union([S.union([named], { errorPrefix: 'Mid' }), S.nullable()])({ kind: 'triangle' })).toEqual(
        err([{ path: ['kind'], message: 'Mid: Shape: Pick a shape' }]),
      );
      expect(S.union([S.union([named], { message: 'Mid message' }), S.nullable()])({ kind: 'triangle' })).toEqual(
        err([{ path: ['kind'], message: 'Mid message' }]),
      );
    });

    test('beside a member that expects something else, the place says what each expects', () => {
      // A value that is no record: the shapes expect an object, nullable() null
      expect(S.union([named, S.nullable()])('x')).toEqual(err([{ path: [], message: 'Expected an object or null' }]));
      // Alone above it, its own
      expect(S.union([named])('x')).toEqual(err([{ path: [], message: 'Shape: Pick a shape' }]));
    });
  });

  describe('the places come from the members set aside after matching the most fields of fixed values', () => {
    const card = S.object({ method: S.required(S.literal('card')), network: S.required(S.stringEnum(['visa', 'mc'])) });
    const bank = S.object({
      method: S.required(S.literal('bank')),
      account: S.required(S.stringEnum(['checking', 'savings'])),
    });
    const payment = S.union([card, bank]);

    test('a field the value got right gets no error', () => {
      expect(payment({ method: 'card', network: 'amex' })).toEqual(
        err([{ path: ['network'], message: 'Value must be one of: visa, mc' }]),
      );
      expect(payment({ method: 'card' })).toEqual(err([{ path: ['network'], message: 'Field is required' }]));
      // As discriminatedUnion() says it
      expect(S.discriminatedUnion('method', { card, bank })({ method: 'card', network: 'amex' })).toEqual(
        err([{ path: ['network'], message: 'Value must be one of: visa, mc' }]),
      );
    });

    test('all of them on a tie, and every member’s first tag for a value that matches none', () => {
      const brand = S.object({ method: S.required(S.literal('card')), brand: S.required(S.literal('x')) });
      expect(S.union([card, brand, bank])({ method: 'card', network: 'amex', brand: 'y' })).toEqual(
        err([
          { path: ['network'], message: 'Value must be one of: visa, mc' },
          { path: ['brand'], message: "Value must be 'x'" },
        ]),
      );
      expect(payment({ method: 'cash' })).toEqual(
        err([{ path: ['method'], message: 'Value must be one of: card, bank' }]),
      );
      // A field whose list holds an object takes any property, and counts for nothing: still a tie
      const anyNote = S.object({
        method: S.required(S.literal('card')),
        note: S.oneOf<unknown>([{}]),
        network: S.required(S.stringEnum(['visa', 'mc'])),
      });
      expect(S.union([anyNote, brand])({ method: 'card', network: 'amex', brand: 'y' })).toEqual(
        err([
          { path: ['network'], message: 'Value must be one of: visa, mc' },
          { path: ['brand'], message: "Value must be 'x'" },
        ]),
      );
    });

    test('a union set aside inside another counts its members’ fields as the union above does', () => {
      expect(S.union([S.union([bank]), card])({ method: 'card', network: 'amex' })).toEqual(
        err([{ path: ['network'], message: 'Value must be one of: visa, mc' }]),
      );
    });
  });

  test('a value that fits none of many members costs time in proportion to their count', () => {
    const tagged = (count: number) =>
      S.union(Array.from({ length: count }, (_, i) => S.object({ type: S.literal(`e${i}`), n: S.number() })));
    const few = tagged(100);
    const many = tagged(200);
    const rows = Array.from({ length: 20 }, (_, i) => ({ type: `x${i}`, n: 1 }));
    expect(many(rows[0]).ok).toBe(false);
    // Twice the members once, against the members once for each of twice the values: as much to read
    const ratio = costRatio(
      () => {
        for (const row of rows) many(row);
      },
      () => {
        for (const row of rows) {
          few(row);
          few(row);
        }
      },
      5,
    );
    // 0.18's first build compared what each member expected with each before it: 1.7 to 2.0
    expect(ratio).toBeLessThan(1.4);
  });

  test('so does the first value a union fails, before it has made any place', () => {
    const members = (count: number) =>
      Array.from({ length: count }, (_, i) => S.object({ type: S.literal(`e${i}`), n: S.number() }));
    const hundred = members(100);
    const twoHundred = members(200);
    const row = { type: 'x', n: 1 };
    // A new union each time, so each tells what its members expected apart: twice the members against twice the unions
    const ratio = costRatio(
      () => {
        for (let i = 0; i < 10; i += 1) S.union(twoHundred)(row);
      },
      () => {
        for (let i = 0; i < 10; i += 1) {
          S.union(hundred)(row);
          S.union(hundred)(row);
        }
      },
      5,
    );
    // Compared what each member expected with each before it: 1.7 to 2.0
    expect(ratio).toBeLessThan(1.4);
  });

  test('a union that fails the same way again costs no more past eight members than below, but each one’s share', () => {
    const literals = (count: number) => S.union(Array.from({ length: count }, (_, i) => S.literal(`e${i}`)));
    const eight = literals(8);
    const nine = literals(9);
    const rows = Array.from({ length: 50 }, (_, i) => `x${i}`);
    const ratio = costRatio(
      () => {
        for (const row of rows) nine(row);
      },
      () => {
        for (const row of rows) eight(row);
      },
      20,
    );
    // A ninth member's share is 1.1. Telling what the members expected apart anew for each value, as the union did
    // before it kept what each place expected, took 1.4 to 1.6 when it compared them past eight with a Map made for it
    expect(ratio).toBeLessThan(1.25);
  });

  test('a place whose checks take turns among sets costs what one whose checks stay the same does', () => {
    // Five groups of six members, each tagged by its group and its own type: a value of a group with a wrong type is
    // set aside at `type` by that group's six checks
    const members = [];
    for (let g = 0; g < 5; g += 1) {
      for (let m = 0; m < 6; m += 1) members.push(S.object({ g: S.literal(`g${g}`), type: S.literal(`t${g}x${m}`) }));
    }
    const union = S.union(members);
    const turns = Array.from({ length: 60 }, (_, i) => ({ g: `g${i % 5}`, type: 'x' }));
    const same = Array.from({ length: 60 }, () => ({ g: 'g0', type: 'x' }));
    const ratio = costRatio(
      () => {
        for (const row of turns) union(row);
      },
      () => {
        for (const row of same) union(row);
      },
      20,
    );
    // 1.01 to 1.07. Keeping one set of checks for each field made each place anew: 1.47
    expect(ratio).toBeLessThan(1.2);
  });

  /** Checks at a field, each expecting a list of values of its own. */
  const atField = (key: string, ...lists: readonly (readonly string[])[]): own.CheckMisfit[] =>
    lists.map((expected) => ({ by: 'field', key, expected, matched: 0, message: () => 'own' }));

  test('sets of checks that take turns at a place are each kept, by what the first of them expected', () => {
    const voice = voiceOf(undefined, undefined);
    // More sets than are kept under one first, each with a first of its own, in turn, twice
    const sets = Array.from({ length: SETS_KEPT + 2 }, (_, i) => [Object.freeze([`a${i}`]), Object.freeze([`b${i}`])]);
    for (let round = 0; round < 2; round += 1)
      for (const [a, b] of sets) placesOf(atField('type', a!, b!), {}, [], voice);
    expect(voice.seen?.size).toBe(sets.length);
    expect(sets.map(([a]) => voice.seen?.get(a!)?.length)).toEqual(sets.map(() => 1));
  });

  test('a full list of sets of checks with one first expectation keeps no more, and drops none', () => {
    const voice = voiceOf(undefined, undefined);
    const shared = Object.freeze(['s']);
    const seconds = Array.from({ length: SETS_KEPT * 2 }, (_, i) => Object.freeze([`c${i}`]));
    for (const second of seconds) placesOf(atField('g', shared, second), {}, [], voice);
    // The first sets kept, and kept again: the later ones were made each time
    for (const second of seconds) placesOf(atField('g', shared, second), {}, [], voice);
    expect(voice.seen?.get(shared)?.map((seen) => seen.given[1])).toEqual(seconds.slice(0, SETS_KEPT));
    // What a place says is the same, kept or not
    expect(placesOf(atField('g', shared, seconds[0]!), {}, [], voice)).toEqual([
      { path: ['g'], message: 'Value must be one of: s, c0' },
    ]);
    const last = seconds.length - 1;
    expect(placesOf(atField('g', shared, seconds[last]!), {}, [], voice)).toEqual([
      { path: ['g'], message: `Value must be one of: s, c${last}` },
    ]);
  });

  test('a full table of first expectations keeps no more, and drops none', () => {
    const voice = voiceOf(undefined, undefined);
    const firsts = Array.from({ length: FIRSTS_KEPT * 2 }, (_, i) => Object.freeze([`a${i}`]));
    // Members swapped for others, set aside at fields of their own: twice as many first lists as a union keeps, twice
    const fail = (first: readonly string[], i: number) =>
      placesOf(atField(`f${i}`, first, Object.freeze([`b${i}`])), {}, [], voice);
    firsts.forEach(fail);
    firsts.forEach(fail);
    expect(voice.seen?.size).toBe(FIRSTS_KEPT);
    expect(firsts.map((first) => voice.seen?.has(first))).toEqual(firsts.map((_, i) => i < FIRSTS_KEPT));
    // A place past the table is said as one kept is
    const last = firsts.length - 1;
    expect(fail(firsts[last]!, last)).toEqual([
      { path: [`f${last}`], message: `Value must be one of: a${last}, b${last}` },
    ]);
    expect(fail(firsts[0]!, 0)).toEqual([{ path: ['f0'], message: 'Value must be one of: a0, b0' }]);
  });

  test('message replaces what each place says, keeping the places; members that fit and fail report their own', () => {
    const named = S.union([circle, square, S.object({ type: S.literal('t') })], { message: 'Pick a shape' });
    expect(named({ kind: 'triangle', type: 'u' })).toEqual(
      err([
        { path: ['kind'], message: 'Pick a shape' },
        { path: ['type'], message: 'Pick a shape' },
      ]),
    );
    expect(named('circle', ['shapes', '0'])).toEqual(err([{ path: ['shapes', '0'], message: 'Pick a shape' }]));
    expect(named({ kind: 'circle', radius: 'big' })).toEqual(err([{ path: ['radius'], message: 'Must be a number' }]));
  });

  test('errorPrefix goes before each place’s message', () => {
    expect(S.union([circle, square], { errorPrefix: 'Shape' })({ kind: 'triangle' })).toEqual(
      err([{ path: ['kind'], message: 'Shape: Value must be one of: circle, square' }]),
    );
    expect(S.union([circle, square], { errorPrefix: 'Shape', message: 'Pick one' })(1)).toEqual(
      err([{ path: [], message: 'Shape: Pick one' }]),
    );
  });

  test('abortEarly gives the first error of the list', () => {
    const twoPlaces = S.union([kindA, S.object({ type: S.literal('t') })]);
    expect(S.validate({ kind: 'c', type: 'u' }, twoPlaces)).toEqual(
      err([
        { path: ['kind'], message: "Value must be 'a'" },
        { path: ['type'], message: "Value must be 't'" },
      ]),
    );
    expect(S.validate({ kind: 'c', type: 'u' }, twoPlaces, { abortEarly: true })).toEqual(
      err([{ path: ['kind'], message: "Value must be 'a'" }]),
    );
  });

  test('collectAllErrors: false has no effect', () => {
    const twoPlaces = S.union([kindA, S.object({ type: S.literal('t') }), kindB], { collectAllErrors: false });
    expect(twoPlaces({ kind: 'c', type: 'u' })).toEqual(
      err([
        { path: ['kind'], message: 'Value must be one of: a, b' },
        { path: ['type'], message: "Value must be 't'" },
      ]),
    );
  });

  test('no member runs, and a union whose async members are all set aside answers at once', () => {
    let ran = 0;
    const counted = S.refine((_value: unknown) => {
      ran += 1;
      return true;
    });
    const later = S.union([
      S.object({ k: S.literal('a'), x: S.refineAsync(async () => true), y: counted }),
      S.object({ k: S.literal('b'), x: S.refineAsync(async () => true), y: counted }),
    ]);
    const now = later({ k: 'c', y: 1 });
    expect(now).not.toBeInstanceOf(Promise);
    expect(now).toEqual(err([{ path: ['k'], message: 'Value must be one of: a, b' }]));
    expect(ran).toBe(0);
  });
});

describe('discriminatedUnion() says what union() says at its field', () => {
  const text = S.object({ type: S.literal('text'), content: S.string() });
  const image = S.object({ type: S.literal('image'), url: S.string() });
  const post = S.discriminatedUnion('type', { text, image });

  test.each<[string, unknown]>([
    ['a field that holds no variant’s key', { type: 'video' }],
    ['a field that holds no string', { type: 1 }],
    ['a missing field', {}],
    ['a field the value only inherits', Object.create({ type: 'text' })],
    ['a key of Object.prototype', { type: 'constructor' }],
  ])('%s: the variants, as oneOf() names them', (_name, value) => {
    expect(post(value)).toEqual(err([{ path: ['type'], message: 'Value must be one of: text, image' }]));
    expect(post(value, ['posts', '0'])).toEqual(
      err([{ path: ['posts', '0', 'type'], message: 'Value must be one of: text, image' }]),
    );
  });

  test('its variants are the keys Object.keys gives of its map whose entries are validators', () => {
    const map: Record<string, S.Validator<unknown, unknown>> = Object.create({ inherited: text });
    map['text'] = text;
    // An entry that is undefined, which its types reject: no variant
    Object.defineProperty(map, 'none', { value: undefined, enumerable: true });
    Object.defineProperty(map, 'hidden', { value: image, enumerable: false });
    map['image'] = image;
    const validator = S.discriminatedUnion('type', map);
    for (const type of ['none', 'hidden', 'inherited', 'other']) {
      expect(validator({ type })).toEqual(err([{ path: ['type'], message: 'Value must be one of: text, image' }]));
    }
    expect(S.discriminatedUnion('type', {})({ type: 'text' })).toEqual(
      err([{ path: ['type'], message: 'No value is allowed' }]),
    );
  });

  test('a variant held through a getter is named without running it; the value whose tag names it runs it', () => {
    let reads = 0;
    const validator = S.discriminatedUnion('type', {
      text,
      get image() {
        reads += 1;
        return image;
      },
    });
    for (const value of [{ type: 'video' }, { type: 1 }, {}]) {
      expect(validator(value)).toEqual(err([{ path: ['type'], message: 'Value must be one of: text, image' }]));
    }
    expect(reads).toBe(0);
    expect(validator({ type: 'image', url: 'u' })).toEqual(ok({ type: 'image', url: 'u' }));
    expect(reads).toBe(1);
  });

  test('a variant held through a getter that throws doesn’t throw for a value whose tag names another', () => {
    const validator = S.discriminatedUnion('type', {
      text,
      get image(): typeof image {
        throw new Error('image');
      },
    });
    expect(validator({ type: 'video' })).toEqual(
      err([{ path: ['type'], message: 'Value must be one of: text, image' }]),
    );
    expect(validator({ type: 'text', content: 'c' })).toEqual(ok({ type: 'text', content: 'c' }));
    expect(() => validator({ type: 'image', url: 'u' })).toThrow('image');
  });

  test('its map is scanned once for many failing values while its keys stay the same, counted through a Proxy', () => {
    const reads = { keys: 0, descriptors: 0, entries: 0 };
    const map = new Proxy<Record<string, S.Validator<unknown, unknown>>>(
      { text, image },
      {
        ownKeys(target) {
          reads.keys += 1;
          return Reflect.ownKeys(target);
        },
        getOwnPropertyDescriptor(target, key) {
          reads.descriptors += 1;
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
        get(target, key, receiver) {
          reads.entries += 1;
          return Reflect.get(target, key, receiver);
        },
      },
    );
    const validator = S.discriminatedUnion('type', map);
    expect(validator({ type: 'video' })).toEqual(
      err([{ path: ['type'], message: 'Value must be one of: text, image' }]),
    );
    // The first scan reads each entry through its descriptor, and no entry again
    expect(reads.entries).toBe(0);
    for (let i = 0; i < 4; i += 1) {
      expect(validator({ type: 'video' })).toEqual(
        err([{ path: ['type'], message: 'Value must be one of: text, image' }]),
      );
    }
    // Object.keys once a value, which reads each key's descriptor to tell whether it is enumerable, and a variant's
    // own property each time its tag is looked up, which is no variant here; the scan's own reads, for the first value
    // only. Then each variant held as data is read once a value, to tell one taken out
    expect(reads.keys).toBe(5);
    expect(reads.descriptors - 3 * reads.keys).toBe(2);
    expect(reads.entries).toBe(8);
  });

  test('a variant added, taken out, or set to undefined under the same keys after a failure is seen', () => {
    const map: Record<string, S.Validator<unknown, unknown> | undefined> = { text };
    const validator = S.discriminatedUnion('type', map as Record<string, S.Validator<unknown, unknown>>);
    expect(validator({ type: 'video' })).toEqual(err([{ path: ['type'], message: 'Value must be one of: text' }]));
    map['image'] = image;
    expect(validator({ type: 'video' })).toEqual(
      err([{ path: ['type'], message: 'Value must be one of: text, image' }]),
    );
    map['text'] = undefined;
    expect(validator({ type: 'video' })).toEqual(err([{ path: ['type'], message: 'Value must be one of: image' }]));
    Reflect.deleteProperty(map, 'text');
    expect(validator({ type: 'video' })).toEqual(err([{ path: ['type'], message: 'Value must be one of: image' }]));
  });

  test('fallbackMessage replaces that message as given; a value that is no record still gets Expected an object', () => {
    const named = S.discriminatedUnion('type', { text, image }, 'Pick a post type');
    for (const value of [{ type: 'video' }, { type: 1 }, {}]) {
      expect(named(value)).toEqual(err([{ path: ['type'], message: 'Pick a post type' }]));
    }
    expect(named('text')).toEqual(err([{ path: [], message: 'Expected an object' }]));
    expect(post([])).toEqual(err([{ path: [], message: 'Expected an object' }]));
  });

  test('a variant that fails reports its own errors', () => {
    expect(post({ type: 'image', url: 1 })).toEqual(err([{ path: ['url'], message: 'Must be a string' }]));
  });
});

describe('a discriminatedUnion() member is set aside at its field for a tag that names no variant', () => {
  const b = S.object({ type: S.literal('b') });
  const c = S.object({ type: S.literal('c') });
  const typeA = S.object({ type: S.literal('a') });
  const union = S.union([typeA, S.discriminatedUnion('type', { b, c })]);

  test.each<[string, unknown]>([
    ['a tag that names no variant', { type: 'z' }],
    ['a missing tag', {}],
    ['a tag that is no string', { type: 1 }],
    ['a tag the value only inherits', Object.create({ type: 'b' })],
    ['a key of Object.prototype', { type: 'constructor' }],
  ])('%s: the union names every member’s tag there', (_name, value) => {
    expect(union(value)).toEqual(err([{ path: ['type'], message: 'Value must be one of: a, b, c' }]));
  });

  test('a tag that names a variant fits, and the variant runs', () => {
    expect(union({ type: 'b' })).toEqual(ok({ type: 'b' }));
    expect(union({ type: 'c', x: 1 })).toEqual(err([{ path: ['x'], message: "Unexpected field: 'x'" }]));
  });

  test('its fallbackMessage where it alone was set aside at the field, and the tags where others were too', () => {
    const named = S.discriminatedUnion('type', { b, c }, 'Pick a type');
    expect(S.union([named, S.string()])({ type: 'z' })).toEqual(err([{ path: ['type'], message: 'Pick a type' }]));
    expect(S.union([typeA, named])({ type: 'z' })).toEqual(
      err([{ path: ['type'], message: 'Value must be one of: a, b, c' }]),
    );
  });

  test('it matched no field of fixed values: a member set aside further on is the place', () => {
    const counted = S.object({ type: S.literal('a'), n: S.literal(1) });
    expect(S.union([counted, S.discriminatedUnion('type', { b, c })])({ type: 'a', n: 2 })).toEqual(
      err([{ path: ['n'], message: "Value must be '1'" }]),
    );
  });

  test('the fit check runs no getter of the map: a variant held through one runs as the tag names it', () => {
    let reads = 0;
    const counted = S.union([
      typeA,
      S.discriminatedUnion('type', {
        b,
        get c() {
          reads += 1;
          return c;
        },
      }),
    ]);
    expect(counted({ type: 'z' })).toEqual(err([{ path: ['type'], message: 'Value must be one of: a, b, c' }]));
    expect(reads).toBe(0);
    expect(counted({ type: 'c' })).toEqual(ok({ type: 'c' }));
    expect(reads).toBe(1);
  });

  test('a key whose entry is falsy names no variant; one whose entry is no validator fits, and throws as it runs', () => {
    const map: Record<string, S.Validator<unknown, unknown>> = { b };
    // An entry that is undefined, or that is no validator, which its types reject
    Object.defineProperty(map, 'none', { value: undefined, enumerable: true });
    Object.defineProperty(map, 'five', { value: 5, enumerable: true });
    const odd = S.union([typeA, S.discriminatedUnion('type', map)]);
    expect(odd({ type: 'none' })).toEqual(err([{ path: ['type'], message: 'Value must be one of: a, b, five' }]));
    expect(() => odd({ type: 'five' })).toThrow(TypeError);
  });

  test('its variants are read as the union reports them: one added after a failure is named, and its tag fits', () => {
    const map: Record<string, S.Validator<unknown, unknown>> = { b };
    const growing = S.union([typeA, S.discriminatedUnion('type', map)]);
    expect(growing({ type: 'c' })).toEqual(err([{ path: ['type'], message: 'Value must be one of: a, b' }]));
    map['c'] = c;
    expect(growing({ type: 'z' })).toEqual(err([{ path: ['type'], message: 'Value must be one of: a, b, c' }]));
    expect(growing({ type: 'c' })).toEqual(ok({ type: 'c' }));
  });
});

describe('a field of fixed values is read through union(), lazy(), chain(), required(), optional() and emptyAsOptional()', () => {
  const kindC = S.object({ kind: S.literal('c') });
  /** A union of an object whose `kind` is `tag` and one whose `kind` is 'c'. */
  const tagged = (tag: S.MaybeAsyncValidator<unknown, unknown>) => S.union([S.object({ kind: tag }), kindC]);

  test.each<[string, S.MaybeAsyncValidator<unknown, unknown>, string]>([
    ['union()', S.union([S.literal('a'), S.literal('b')]), 'a, b, c'],
    ['lazy()', S.lazy(() => S.literal('a')), 'a, c'],
    ['lazy() of union()', S.lazy(() => S.union([S.literal('a'), S.literal('b')])), 'a, b, c'],
    [
      'chain(), by its first step',
      S.chain(
        S.literal('a'),
        S.refine(() => true),
      ),
      'a, c',
    ],
    ['chainAsync(), by its first step', S.chainAsync(S.literal('a')), 'a, c'],
    ['chain(), past a leading kind check', S.chain(S.string(), S.literal('a')), 'a, c'],
    [
      'chain(), past leading kind checks, to a union()',
      S.chain(S.string(), S.string(), S.union([S.literal('a'), S.literal('b')])),
      'a, b, c',
    ],
    ['chainAsync(), past a leading kind check', S.chainAsync(S.string(), S.literal('a')), 'a, c'],
    ['emptyAsOptional()', S.emptyAsOptional(S.literal('a')), 'a, c'],
    ['optional() of a chain() past a kind check', S.optional(S.chain(S.string(), S.literal('a'))), 'a, c'],
    ['optional()', S.optional(S.literal('a')), 'a, c'],
    ['optional() of oneOf()', S.optional(S.oneOf<unknown>(['a', 'b'])), 'a, b, c'],
    ['required() of union()', S.required(S.union([S.literal('a'), S.literal('b')])), 'a, b, c'],
    [
      'union() of lazy(), optional() and stringEnum()',
      S.union([S.lazy(() => S.literal('a')), S.optional(S.literal('b')), S.stringEnum(['d'])]),
      'a, b, d, c',
    ],
  ])('%s: the union names every member’s values there', (_name, tag, values) => {
    expect(tagged(tag)({ kind: 'z' })).toEqual(err([{ path: ['kind'], message: `Value must be one of: ${values}` }]));
  });

  test('a member whose field may take the property is tried', () => {
    // optional() takes a missing property, and emptyAsOptional() an empty one too
    expect(tagged(S.optional(S.literal('a')))({})).toEqual(ok({}));
    expect(tagged(S.emptyAsOptional(S.literal('a')))({})).toEqual(ok({}));
    expect(tagged(S.emptyAsOptional(S.literal('a')))({ kind: '' })).toEqual(ok({ kind: undefined }));
    // A member of the union that takes any string
    expect(tagged(S.union([S.literal('a'), S.string()]))({ kind: 'z' })).toEqual(ok({ kind: 'z' }));
    // A member of a union of fixed values that takes a missing property itself, as optional() does
    expect(tagged(S.union([S.literal('a'), S.optional(S.literal('b'))]))({})).toEqual(ok({}));
    expect(tagged(S.union([S.literal('a'), S.literal('b')]))({ kind: 'b' })).toEqual(ok({ kind: 'b' }));
  });

  test('a union at a field says its own message and errorPrefix there, as a union member does', () => {
    const prefixed = S.union([S.literal('a'), S.literal('b')], { errorPrefix: 'Tag' });
    expect(S.union([S.object({ kind: prefixed }), S.string()])({ kind: 'z' })).toEqual(
      err([{ path: ['kind'], message: 'Tag: Value must be one of: a, b' }]),
    );
    const named = S.union([S.literal('a'), S.literal('b')], { message: 'Pick a kind' });
    expect(S.union([S.object({ kind: named }), S.string()])({ kind: 'z' })).toEqual(
      err([{ path: ['kind'], message: 'Pick a kind' }]),
    );
    // Beside a member that expects other values there, what each expects
    expect(tagged(named)({ kind: 'z' })).toEqual(err([{ path: ['kind'], message: 'Value must be one of: a, b, c' }]));
  });

  test('a property that is one of the values read through a field counts as a field it matched', () => {
    const first = S.object({ kind: S.union([S.literal('a'), S.literal('b')]), n: S.literal(1) });
    const second = S.object({ kind: S.literal('c'), n: S.literal(2) });
    expect(S.union([first, second])({ kind: 'a', n: 3 })).toEqual(err([{ path: ['n'], message: "Value must be '1'" }]));
  });

  test('chain() is read past its leading kind checks: a property not of a kind is set aside there by that check', () => {
    expect(tagged(S.chain(S.string(), S.literal('a')))({ kind: 5 })).toEqual(
      err([{ path: ['kind'], message: "Expected a string or 'c'" }]),
    );
    expect(tagged(S.chain(S.number(), S.literal(1)))({ kind: Number.NaN })).toEqual(
      err([{ path: ['kind'], message: "Expected a number or 'c'" }]),
    );
    // Alone there, the check's own message
    expect(S.union([S.object({ kind: S.chain(S.string('Text'), S.literal('a')) }), S.string()])({ kind: 5 })).toEqual(
      err([{ path: ['kind'], message: 'Text' }]),
    );
    expect(tagged(S.chain(S.string(), S.boolean(), S.literal('a')))({ kind: 'a' })).toEqual(
      err([{ path: ['kind'], message: "Expected a boolean or 'c'" }]),
    );
  });

  test('a chain is not read past a parser that says a kind, nor a field through when(), withParts() or a validator of your own', () => {
    let reads = 0;
    const value = {
      get kind(): string {
        reads += 1;
        return 'z';
      },
    };
    const tags: [S.MaybeAsyncValidator<unknown, unknown>, string][] = [
      [S.chain(S.parseISODate(), S.literal('a')), 'Must be a valid ISO date string'],
      [
        S.chain(
          S.string(),
          S.transform((text: string) => text.trim()),
          S.literal('a'),
        ),
        "Value must be 'a'",
      ],
      [S.when<unknown>(() => true, S.literal('a')), "Value must be 'a'"],
      [
        S.chain(
          S.string(),
          S.when<unknown>(() => true, S.literal('a')),
        ),
        "Value must be 'a'",
      ],
      [S.withParts(S.literal('a'), { kind: 'value', takes: 'string', values: ['a'] }), "Value must be 'a'"],
      [(given: unknown, path?: string[]) => S.literal('a')(given, path), "Value must be 'a'"],
    ];
    for (const [tag, message] of tags) {
      reads = 0;
      // The member is tried, and reads its property as it runs: the union reads it once, for the other member
      expect(tagged(tag)(value)).toEqual(err([{ path: ['kind'], message }]));
      expect(reads).toBe(2);
    }
  });

  test('lazy()’s get is called to read through it at a field, and a get that throws makes the member fit', () => {
    let calls = 0;
    const counted = tagged(
      S.lazy(() => {
        calls += 1;
        return S.literal('a');
      }),
    );
    expect(counted({ kind: 'z' })).toEqual(err([{ path: ['kind'], message: 'Value must be one of: a, c' }]));
    // Once at each check, to read through it
    expect(calls).toBe(1);
    expect(counted({ kind: 'z' })).toEqual(err([{ path: ['kind'], message: 'Value must be one of: a, c' }]));
    expect(calls).toBe(2);
    const throwing = tagged(
      S.lazy((): S.Validator<unknown, string> => {
        throw new Error('get');
      }),
    );
    expect(() => throwing({ kind: 'z' })).toThrow('get');
  });

  test('a union at a field is read as it is then: a member added after a failure is named', () => {
    const members: S.Validator<unknown, string>[] = [S.literal('a')];
    const growing = tagged(S.union(members));
    expect(growing({ kind: 'z' })).toEqual(err([{ path: ['kind'], message: 'Value must be one of: a, c' }]));
    members.push(S.literal('b'));
    expect(growing({ kind: 'z' })).toEqual(err([{ path: ['kind'], message: 'Value must be one of: a, b, c' }]));
  });
});

describe('under required() of a field that reads fixed values, a missing or null tag sets the member aside, expecting them', () => {
  const kindC = S.object({ kind: S.literal('c') });
  /** A union of an object whose `kind` is `tag` and one whose `kind` is 'c'. */
  const tagged = (tag: S.MaybeAsyncValidator<unknown, unknown>) => S.union([S.object({ kind: tag }), kindC]);

  test.each<[string, S.MaybeAsyncValidator<unknown, unknown>, string]>([
    ['required(union())', S.required(S.union([S.literal('a'), S.literal('b')])), 'a, b, c'],
    ['required(lazy())', S.required(S.lazy(() => S.literal('a'))), 'a, c'],
    ['required(chain()) past a kind check', S.required(S.chain(S.string(), S.literal('a'))), 'a, c'],
    ['required(optional()), which refuses what optional() takes', S.required(S.optional(S.literal('a'))), 'a, c'],
    ['required(emptyAsOptional())', S.required(S.emptyAsOptional(S.oneOf<unknown>(['a', 'b']))), 'a, b, c'],
  ])('%s: missing, undefined or null, the union names every member’s values there', (_name, tag, values) => {
    const expected = err([{ path: ['kind'], message: `Value must be one of: ${values}` }]);
    expect(tagged(tag)({})).toEqual(expected);
    expect(tagged(tag)({ kind: undefined })).toEqual(expected);
    expect(tagged(tag)({ kind: null })).toEqual(expected);
  });

  test('alone at its field, required()’s own message', () => {
    const tag = S.required(S.union([S.literal('a'), S.literal('b')], { message: 'Pick a kind' }), 'Give a kind');
    expect(S.union([S.object({ kind: tag }), S.string()])({})).toEqual(
      err([{ path: ['kind'], message: 'Give a kind' }]),
    );
  });

  test('a value that is one of the values it reads fits, and the member runs as it does', () => {
    expect(tagged(S.required(S.union([S.literal(null), S.literal('a')])))({ kind: null })).toEqual(
      err([{ path: ['kind'], message: 'Field is required' }]),
    );
  });

  test('a property it hands on is told by the check alone: no step after it in a chain runs as the union tells', async () => {
    let runs = 0;
    const counted = S.transform((text: unknown) => {
      runs += 1;
      return text;
    });
    const ab = S.oneOf<unknown>(['a', 'b']);
    // The transform runs once, as the member runs
    for (const tag of [
      S.required(S.chain(ab, counted)),
      S.required(S.lazy(() => S.chain(ab, counted))),
      S.optional(S.required(S.chain(ab, counted))),
    ]) {
      runs = 0;
      expect(tagged(tag)({ kind: 'a' })).toEqual(ok({ kind: 'a' }));
      expect(runs).toBe(1);
    }
    // A step after it that fails gives the member's own error, as the member fits by its tag
    const onlyB = S.required(
      S.chain(
        ab,
        S.refine((text: unknown) => text === 'b', 'Only b for now'),
      ),
    );
    expect(tagged(onlyB)({ kind: 'a' })).toEqual(err([{ path: ['kind'], message: 'Only b for now' }]));
    // An async step runs once, and one that rejects rejects the answer alone
    let calls = 0;
    const rejecting = S.required(
      S.chainAsync(ab, async () => {
        calls += 1;
        throw new Error('down');
      }),
    );
    await expect(Promise.resolve(tagged(rejecting)({ kind: 'a' }))).rejects.toThrow('down');
    expect(calls).toBe(1);
    // A missing tag still says required()'s message
    const giveOne = S.required(S.chain(S.oneOf<unknown>(['a']), counted), 'Give one');
    expect(S.union([S.object({ kind: giveOne }), S.string()])({})).toEqual(
      err([{ path: ['kind'], message: 'Give one' }]),
    );
  });

  test('required() of a field that reads no fixed values is tried for a missing property, as it was', () => {
    expect(tagged(S.required(S.union([S.literal('a'), S.string()])))({})).toEqual(
      err([{ path: ['kind'], message: 'Field is required' }]),
    );
  });

  test('as a member: undefined or null sets required() of a validator that reads fixed values aside, expecting them', () => {
    expect(S.union([S.required(S.union([S.literal('a'), S.literal('b')])), S.literal('c')])(undefined)).toEqual(
      err([{ path: [], message: 'Value must be one of: a, b, c' }]),
    );
    expect(S.union([S.required(S.literal('a')), S.number()])(null)).toEqual(
      err([{ path: [], message: "Expected 'a' or a number" }]),
    );
    expect(
      S.union([
        S.required(
          S.lazy(() => S.literal('a')),
          'Give one',
        ),
      ])(undefined),
    ).toEqual(err([{ path: [], message: 'Give one' }]));
    // One that reads none is tried, as it was
    expect(S.union([S.required(S.string()), S.literal('c')])(undefined)).toEqual(
      err([{ path: [], message: 'Field is required' }]),
    );
  });

  test('what it expects is the same list while its validator reads the same values, so a union finds what it kept', () => {
    /** What a member set aside by a check expected, as the union reads it. */
    const expectedOf = (validator: unknown, value: unknown): own.Expected | undefined => {
      const misfit = own.decided(
        own.knownOf(validator as S.Validator<unknown, unknown>),
        value,
        { record: undefined },
        false,
        true,
      );
      return misfit === undefined || misfit.by === 'members' ? undefined : misfit.expected;
    };
    const members: S.Validator<unknown, string>[] = [S.literal('a'), S.literal('b')];
    const member = S.object({ kind: S.required(S.union(members)) });
    expect(misfitOf(member, {})).toEqual({
      by: 'field',
      key: 'kind',
      expected: ['a', 'b'],
      message: 'Field is required',
    });
    expect(expectedOf(member, {})).toBe(expectedOf(member, { kind: null }));
    members.push(S.literal('d'));
    expect(misfitOf(member, {})).toEqual({
      by: 'field',
      key: 'kind',
      expected: ['a', 'b', 'd'],
      message: 'Field is required',
    });
    const asMember = S.required(S.union(members));
    expect(expectedOf(asMember, undefined)).toEqual(['a', 'b', 'd']);
    expect(expectedOf(asMember, undefined)).toBe(expectedOf(asMember, null));
  });
});

describe('a union reads a property only under a field that reads fixed values', () => {
  const inner = S.object({ x: S.number() });
  let reads = 0;
  let gets = 0;
  /** A value whose `field` is read through a getter, counted. */
  const counted = (field: string, held: unknown) => ({
    kind: 'a',
    get [field](): unknown {
      reads += 1;
      return held;
    },
  });
  /** `get` for lazy(), counted. */
  const got =
    <T>(validator: T) =>
    (): T => {
      gets += 1;
      return validator;
    };
  /** Reads and get calls as the union checks the value. */
  const countsOf = (field: S.Validator<unknown, unknown>, name: string, held: unknown) => {
    const union = S.union([S.object({ kind: S.literal('a'), [name]: field }), S.string()]);
    reads = 0;
    gets = 0;
    const result = union(counted(name, held));
    return { result: result.ok, reads, gets };
  };

  test.each<[string, () => S.Validator<unknown, unknown>, unknown, number]>([
    // The scoped review's probes: 0.17.1 read each once, as the member ran
    ['lazy() of an object()', () => S.lazy(got(inner)), { x: 1 }, 2],
    ['optional(lazy()) of an object()', () => S.optional(S.lazy(got(inner))), { x: 1 }, 2],
    ['union() of kinds', () => S.union([S.string(), S.number()]), 1, 0],
    ['optional(union()) of kinds', () => S.optional(S.union([S.string(), S.number()])), 1, 0],
    ['required() of a kind', () => S.required(S.string()), 's', 0],
    ['emptyAsOptional() of a kind', () => S.emptyAsOptional(S.string()), 's', 0],
    ['chain() of kinds and a rule', () => S.chain(S.string(), S.minLength(1)), 's', 0],
    // get is called once to make the field's rule, and the member's union calls it as it decides and runs it
    ['union() of a lazy() and a kind', () => S.union([S.lazy(got(S.literal('a'))), S.string()]), 'a', 3],
    [
      'optional(union()) of a kind and a lazy() after it',
      () => S.optional(S.union([S.number(), S.lazy(got(S.literal(1)))])),
      1,
      0,
    ],
  ])('%s: the property is read once, as the member runs', (_name, field, held, getCalls) => {
    expect(countsOf(field(), 'val', held)).toEqual({ result: true, reads: 1, gets: getCalls });
  });

  test('lazy()’s get is called once at each check to know what it reads, and the property is read as the member runs', () => {
    const field = S.lazy(got(inner));
    // The check, then the member as it runs
    expect(countsOf(field, 'val', { x: 1 })).toEqual({ result: true, reads: 1, gets: 2 });
    expect(countsOf(field, 'val', { x: 1 })).toEqual({ result: true, reads: 1, gets: 2 });
  });

  test('a union at a field whose list comes to read fixed values is read at the next check', () => {
    const members: S.Validator<unknown, unknown>[] = [S.string()];
    const field = S.union(members);
    const union = S.union([S.object({ kind: field }), S.object({ kind: S.literal('c') })]);
    expect(countsOf(field, 'kind', 'z')).toEqual({ result: true, reads: 1, gets: 0 });
    members[0] = S.literal('b');
    expect(union({ kind: 'z' })).toEqual(err([{ path: ['kind'], message: 'Value must be one of: b, c' }]));
    // The property read once, by the check, which sets the member aside
    expect(countsOf(field, 'kind', 'z')).toEqual({ result: false, reads: 1, gets: 0 });
  });

  test('lazy() at a field whose get comes to give a validator that reads fixed values is read at the next check', () => {
    let given: S.Validator<unknown, unknown> = S.string();
    const field = S.lazy(() => given);
    const union = S.union([S.object({ kind: field }), S.object({ kind: S.literal('c') })]);
    expect(union({ kind: 'z' })).toEqual(ok({ kind: 'z' }));
    given = S.literal('a');
    expect(union({ kind: 'z' })).toEqual(err([{ path: ['kind'], message: 'Value must be one of: a, c' }]));
    given = S.object({});
    expect(countsOf(field, 'kind', 'z')).toEqual({ result: false, reads: 1, gets: 0 });
  });

  test('a union at a field whose members read fixed values is read at each check: one that reads none after is never read past', () => {
    const members: S.Validator<unknown, unknown>[] = [S.literal('a')];
    const field = S.union(members);
    const union = S.union([S.object({ kind: field }), S.object({ kind: S.literal('c') })]);
    expect(union({ kind: 'z' })).toEqual(err([{ path: ['kind'], message: 'Value must be one of: a, c' }]));
    members.push(S.string());
    expect(countsOf(field, 'kind', 'z')).toEqual({ result: true, reads: 1, gets: 0 });
    expect(union({ kind: 'z' })).toEqual(ok({ kind: 'z' }));
  });

  test('a field that names itself through lazy() reads no fixed values there, and its get is called once to know it', () => {
    let calls = 0;
    const self: S.Validator<unknown, unknown> = S.lazy(() => {
      calls += 1;
      return self;
    });
    expect(misfitOf(S.object({ kind: self }), { kind: 'z' })).toBeUndefined();
    expect(calls).toBe(1);
    const tag: S.Validator<unknown, unknown> = S.union([S.literal('a'), S.lazy(() => tag)]);
    expect(S.union([S.object({ kind: tag }), S.object({ kind: S.literal('c') })])({ kind: 'a' })).toEqual(
      ok({ kind: 'a' }),
    );
  });

  test('a union at a field that holds itself reads none there, and the reading ends', () => {
    let reads = 0;
    const list: S.Validator<unknown, unknown>[] = [S.literal('a')];
    const counted = new Proxy(list, {
      get(target, key, receiver) {
        if (key !== 'length') reads += 1;
        return Reflect.get(target, key, receiver);
      },
    });
    const tag: S.Validator<unknown, unknown> = S.union(counted);
    list.push(tag);
    const member = S.object({ kind: tag });
    // Its first member reads fixed values; the second is the union itself, which reads none while it is read: its list
    // is read a few times, where reading it again until the stack ran out read it thousands of times
    expect(misfitOf(member, { kind: 'z' })).toBeUndefined();
    expect(reads).toBeLessThan(10);
    expect(S.union([member, S.object({ kind: S.literal('c') })])({ kind: 'a' })).toEqual(ok({ kind: 'a' }));
  });

  test('lazy() at a field whose get throws, as one that names a schema not yet built does, is read again at the next check', () => {
    let ready = false;
    const field = S.lazy(() => {
      if (!ready) throw new Error('not yet');
      return S.literal('a');
    });
    const union = S.union([S.object({ kind: field }), S.object({ kind: S.literal('c') })]);
    expect(() => union({ kind: 'z' })).toThrow('not yet');
    ready = true;
    expect(union({ kind: 'z' })).toEqual(err([{ path: ['kind'], message: 'Value must be one of: a, c' }]));
  });
});

describe('which members a value fits', () => {
  // chain() given no steps, which its types reject: it passes any value
  const noSteps: unknown = Reflect.apply(S.chain, undefined, []);
  // Each row: a member, a value, and why the value certainly fails it, or undefined when it fits
  const rows: [string, unknown, unknown, unknown][] = [
    // A check of one value, by the kind it says it takes
    ['string() given a number', S.string(), 1, byKind('string')],
    ['number() given a string', S.number(), '1', byKind('number')],
    ['integer() given a string', S.integer(), '1', byKind('number')],
    ['boolean() given 0', S.boolean(), 0, byKind('boolean')],
    ['bigint() given a number', S.bigint(), 1, byKind('bigint')],
    ['nullable() given undefined', S.nullable(), undefined, byKind('null')],
    ['date() given a string', S.date(), '2020-01-01', byKind('date')],
    ['literal() given a value of another kind', S.literal('auto'), true, byKind(['auto'])],
    ['stringEnum() given a number', S.stringEnum(['a', 'b']), 1, byKind(['a', 'b'])],
    // A list of values that is empty beside a kind expects that kind
    ['stringEnum([]) given a number', S.stringEnum([]), 1, byKind('string')],
    [
      'stringEnum([]) given a string',
      S.stringEnum([]),
      'a',
      { by: 'value', expected: 'string', message: 'No value is allowed' },
    ],
    ['oneOf([]) given a string', S.oneOf([]), 'a', { by: 'value', expected: [], message: 'No value is allowed' }],
    // By its values, its own test deciding
    [
      'literal() given another value',
      S.literal('a'),
      'b',
      { by: 'value', expected: ['a'], message: "Value must be 'a'" },
    ],
    [
      'literal() with a message of its own',
      S.literal('a', 'Pick a'),
      'b',
      { by: 'value', expected: ['a'], message: 'Pick a' },
    ],
    [
      'oneOf() given a value not in its list',
      S.oneOf(['a', 'b']),
      'c',
      { by: 'value', expected: ['a', 'b'], message: 'Value must be one of: a, b' },
    ],
    [
      'stringEnum() given a string not in its list',
      S.stringEnum(['a']),
      'b',
      { by: 'value', expected: ['a'], message: 'Value must be one of: a' },
    ],
    [
      'literal(undefined), which says no kind, given null',
      S.literal(undefined),
      null,
      { by: 'value', expected: [undefined], message: "Value must be 'undefined'" },
    ],
    ['literal(NaN) given NaN', S.literal(Number.NaN), Number.NaN, undefined],
    ['literal(0) given -0', S.literal(0), -0, undefined],
    // number() takes a number that isn't NaN, and so does every check that says 'number' and no values
    ['number() given NaN', S.number(), Number.NaN, byKind('number')],
    ['integer() given NaN', S.integer(), Number.NaN, byKind('number')],
    ['finite() given NaN', S.finite(), Number.NaN, byKind('number')],
    [
      'literal(5) given NaN, of its kind, not its value',
      S.literal(5),
      Number.NaN,
      { by: 'value', expected: [5], message: "Value must be '5'" },
    ],
    ['date() given an invalid Date, of its kind', S.date(), new Date(Number.NaN), undefined],
    ['parseNumber(), which says no kind, given an object', S.parseNumber(), {}, undefined],
    ['minLength(), which says nothing, given a number', S.minLength(2), 1, undefined],
    ['refine() given anything', S.refine(() => false), 1, undefined],
    // object(): by kind, then at its first field that takes only some values and fails the value's own property
    ['object() given a string', circle, 'circle', byKind('object')],
    ['object() given a list', circle, [], byKind('object')],
    ['object() given a Date', circle, new Date(0), byKind('object')],
    [
      'object() at a literal() field',
      circle,
      { kind: 'square' },
      { by: 'field', key: 'kind', expected: ['circle'], message: "Value must be 'circle'" },
    ],
    [
      'object() at a required(literal()) field the value lacks',
      S.object({ kind: S.required(S.literal('a')) }),
      {},
      { by: 'field', key: 'kind', expected: ['a'], message: 'Field is required' },
    ],
    [
      'object() at a required(literal()) field',
      S.object({ kind: S.required(S.literal('a')) }),
      { kind: 'b' },
      { by: 'field', key: 'kind', expected: ['a'], message: "Value must be 'a'" },
    ],
    // Under required(), null and undefined too are told by the check's values: one of them fits, and the member runs
    [
      'object() at a required(oneOf()) field holding null, one of its values',
      S.object({ y: S.required(S.oneOf<unknown>([null, 1])) }),
      { y: null },
      undefined,
    ],
    [
      'object() at a required(literal(undefined)) field the value lacks',
      S.object({ y: S.required(S.literal(undefined)) }),
      {},
      undefined,
    ],
    [
      'object() at a required(oneOf()) field the value lacks, not one of its values',
      S.object({ y: S.required(S.oneOf<unknown>([null, 1]), 'Give y') }),
      {},
      { by: 'field', key: 'y', expected: [null, 1], message: 'Give y' },
    ],
    [
      'object() at a stringEnum([]) field',
      S.object({ kind: S.stringEnum([]) }),
      { kind: 1 },
      { by: 'field', key: 'kind', expected: 'string', message: 'Value must be a string' },
    ],
    [
      'object() at a oneOf() field',
      S.object({ kind: S.oneOf<unknown>(['a', 'b']) }),
      { kind: 'c' },
      { by: 'field', key: 'kind', expected: ['a', 'b'], message: 'Value must be one of: a, b' },
    ],
    [
      'object() at a stringEnum() field given a number',
      S.object({ kind: S.stringEnum(['a', 'b']) }),
      { kind: 1 },
      { by: 'field', key: 'kind', expected: ['a', 'b'], message: 'Value must be a string' },
    ],
    [
      'object() at its first such field that fails, in the schema’s order',
      S.object({ a: S.literal('x'), b: S.literal('y') }),
      { a: 'q', b: 'z' },
      { by: 'field', key: 'a', expected: ['x'], message: "Value must be 'x'" },
    ],
    [
      'object() at a later such field, when the first passes',
      S.object({ a: S.literal('x'), b: S.literal('y') }),
      { a: 'x', b: 'z' },
      { by: 'field', key: 'b', expected: ['y'], message: "Value must be 'y'" },
    ],
    [
      'object() at a field the value only inherits',
      S.object({ kind: S.literal('a') }),
      Object.create({ kind: 'a' }),
      { by: 'field', key: 'kind', expected: ['a'], message: "Value must be 'a'" },
    ],
    ['object() whose fields all pass, though it fails elsewhere', circle, { kind: 'circle', x: 1 }, undefined],
    // A field read through union(), lazy(), a chain past its leading kind checks, required(), optional() and
    // emptyAsOptional()
    [
      'object() at an optional(literal()) field',
      S.object({ k: S.optional(S.literal('a')) }),
      { k: 'b' },
      { by: 'field', key: 'k', expected: ['a'], message: "Value must be 'a'" },
    ],
    [
      'object() at an optional(literal()) field the value lacks',
      S.object({ k: S.optional(S.literal('a')) }),
      {},
      undefined,
    ],
    [
      'object() at a union() field',
      S.object({ kind: S.union([S.literal('a'), S.literal('b')]) }),
      { kind: 'c' },
      {
        by: 'members',
        misfits: [
          { by: 'field', key: 'kind', expected: ['a'], message: "Value must be 'a'" },
          { by: 'field', key: 'kind', expected: ['b'], message: "Value must be 'b'" },
        ],
      },
    ],
    [
      'object() at a union() field whose member takes a missing property itself',
      S.object({ kind: S.union([S.literal('a'), S.optional(S.literal('b'))]) }),
      {},
      undefined,
    ],
    [
      'object() at a union() field with a member that may take the property',
      S.object({ kind: S.union([S.literal('a'), S.string()]) }),
      { kind: 'c' },
      undefined,
    ],
    [
      'object() at a lazy() field',
      S.object({ kind: S.lazy(() => S.literal('a')) }),
      { kind: 'c' },
      { by: 'field', key: 'kind', expected: ['a'], message: "Value must be 'a'" },
    ],
    [
      'object() at a chain() field, by its first step',
      S.object({ kind: S.chain(S.literal('a'), S.string()) }),
      { kind: 'c' },
      { by: 'field', key: 'kind', expected: ['a'], message: "Value must be 'a'" },
    ],
    [
      'object() at a chain() field, past its leading kind check',
      S.object({ kind: S.chain(S.string(), S.literal('a')) }),
      { kind: 'c' },
      { by: 'field', key: 'kind', expected: ['a'], message: "Value must be 'a'" },
    ],
    [
      'object() at a chain() field, a property not of its leading kind',
      S.object({ kind: S.chain(S.string(), S.literal('a')) }),
      { kind: 1 },
      { by: 'field', key: 'kind', expected: 'string', message: 'Must be a string' },
    ],
    [
      'object() at a chain() field whose first step is a parser that says a kind',
      S.object({ kind: S.chain(S.parseISODate(), S.literal('a')) }),
      { kind: 'c' },
      undefined,
    ],
    [
      'object() at a chain() field of kind checks only',
      S.object({ kind: S.chain(S.string(), S.string()) }),
      { kind: 1 },
      undefined,
    ],
    [
      'object() at an emptyAsOptional() field',
      S.object({ k: S.emptyAsOptional(S.literal('a')) }),
      { k: 'b' },
      { by: 'field', key: 'k', expected: ['a'], message: "Value must be 'a'" },
    ],
    [
      'object() at an emptyAsOptional() field holding an empty string',
      S.object({ k: S.emptyAsOptional(S.literal('a')) }),
      { k: '' },
      undefined,
    ],
    [
      'object() at a required(union()) field',
      S.object({ kind: S.required(S.union([S.literal('a')])) }),
      { kind: 'c' },
      { by: 'members', misfits: [{ by: 'field', key: 'kind', expected: ['a'], message: "Value must be 'a'" }] },
    ],
    [
      'object() at a required(union()) field the value lacks, by the values its union reads',
      S.object({ kind: S.required(S.union([S.literal('a')])) }),
      {},
      { by: 'field', key: 'kind', expected: ['a'], message: 'Field is required' },
    ],
    // A list, and a record for discriminatedUnion(): by kind only
    ['array() given an object', S.array(S.string()), {}, byKind('array')],
    ['tuple() given a string', S.tuple([S.string()]), 'x', byKind('array')],
    ['tupleOf() given an object', S.tupleOf(S.string(), 2), {}, byKind('array')],
    ['tuple() given a list of another length', S.tuple([S.string()]), [1, 2], undefined],
    ['discriminatedUnion() given a list', S.discriminatedUnion('type', { a: circle }), [], byKind('object')],
    // discriminatedUnion(): at its field, for a tag that names no variant, expecting its variants
    [
      'discriminatedUnion() given a record of no variant',
      S.discriminatedUnion('type', { a: circle, b: square }),
      { type: 'c' },
      { by: 'field', key: 'type', expected: ['a', 'b'], message: 'Value must be one of: a, b' },
    ],
    [
      'discriminatedUnion() given a record with no tag',
      S.discriminatedUnion('type', { a: circle }, 'Pick a type'),
      {},
      { by: 'field', key: 'type', expected: ['a'], message: 'Pick a type' },
    ],
    [
      'discriminatedUnion() given a record of a variant',
      S.discriminatedUnion('type', { a: circle }),
      { type: 'a' },
      undefined,
    ],
    // union(): when the value fits none of its members
    [
      'union() of two literals given neither',
      S.union([S.literal('a'), S.literal('b')]),
      'c',
      {
        by: 'members',
        misfits: [
          { by: 'value', expected: ['a'], message: "Value must be 'a'" },
          { by: 'value', expected: ['b'], message: "Value must be 'b'" },
        ],
      },
    ],
    ['union() with a member that fits', S.union([S.literal('a'), S.string()]), 'c', undefined],
    ['union() of no members, which runs and says so', S.union([]), 'c', undefined],
    // Looked through: lazy(), a chain past its leading kind checks, required(), optional() and emptyAsOptional()
    ['lazy()', S.lazy(() => S.string()), 1, byKind('string')],
    ['chain(), by its first step', S.chain(S.string(), S.minLength(2)), 1, byKind('string')],
    ['chainAsync(), by its first step', S.chainAsync(S.string()), 1, byKind('string')],
    [
      'chain(), past a leading kind check',
      S.chain(S.string(), S.literal('a')),
      'b',
      { by: 'value', expected: ['a'], message: "Value must be 'a'" },
    ],
    [
      'chain(), past a leading kind check, given a value not of its kind',
      S.chain(S.string(), S.literal('a')),
      1,
      byKind('string'),
    ],
    ['chain(), past leading kind checks, at the second', S.chain(S.string(), S.number()), 'x', byKind('number')],
    ['chain() of kind checks only, given a value of their kind', S.chain(S.string(), S.string()), 'x', undefined],
    [
      'chain() whose first step is a parser that says a kind',
      S.chain(S.parseISODate(), S.literal('a')),
      'b',
      undefined,
    ],
    ['chain() of no steps', noSteps, 1, undefined],
    ['required()', S.required(S.string()), 1, byKind('string')],
    ['required() given null', S.required(S.string()), null, undefined],
    [
      'required() of a literal() given undefined',
      S.required(S.literal('a')),
      undefined,
      { by: 'value', expected: ['a'], message: 'Field is required' },
    ],
    [
      'required() of a union() given null',
      S.required(S.union([S.literal('a'), S.literal('b')]), 'Give one'),
      null,
      { by: 'value', expected: ['a', 'b'], message: 'Give one' },
    ],
    ['required() of oneOf() given null, one of its values', S.required(S.oneOf<unknown>([null, 1])), null, undefined],
    ['optional()', S.optional(S.string()), 1, byKind('string')],
    ['optional() given undefined', S.optional(S.string()), undefined, undefined],
    ['emptyAsOptional()', S.emptyAsOptional(S.string()), 1, byKind('string')],
    [
      'emptyAsOptional() given a value it doesn’t take for empty',
      S.emptyAsOptional(S.literal('a')),
      'b',
      { by: 'value', expected: ['a'], message: "Value must be 'a'" },
    ],
    ['emptyAsOptional() given an empty string', S.emptyAsOptional(S.literal('a')), '', undefined],
    ['emptyAsOptional() given null', S.emptyAsOptional(S.literal('a')), null, undefined],
    [
      'required() of an object() at its field',
      S.required(circle),
      { kind: 'square' },
      { by: 'field', key: 'kind', expected: ['circle'], message: "Value must be 'circle'" },
    ],
    // Every other member fits
    ['when()', S.when(() => true, S.string()), 1, undefined],
    ['whenAsync()', S.whenAsync(() => true, S.string()), 1, undefined],
    ['withParts(), whatever it says', S.withParts(S.string(), { kind: 'value', takes: 'string' }), 1, undefined],
    ['a validator of your own', (value: unknown) => ok(value), 1, undefined],
    ['a Proxy around a check', new Proxy(S.string(), {}), 1, undefined],
    ['a bound check', S.string().bind(undefined), 1, undefined],
    ['another copy’s check', Old.string(), 1, undefined],
  ];

  test.each(rows)('%s', (_name, validator, value, expected) => {
    expect(misfitOf(validator, value)).toEqual(expected as never);
  });

  test('a misfit gives the message of the check that set it aside, made when asked', () => {
    expect(
      [
        misfitOf(S.string('Pick text'), 1),
        misfitOf(circle, 'x'),
        misfitOf(S.array(S.string()), 'x'),
        misfitOf(S.literal('a', 'Pick a'), 'b'),
        misfitOf(S.object({ kind: S.required(S.literal('a'), 'Give a kind') }), {}),
      ].map((misfit) => (misfit?.by === 'members' ? undefined : misfit?.message)),
    ).toEqual(['Pick text', 'Expected an object', 'Expected an array', 'Pick a', 'Give a kind']);
  });

  test('a member whose record throws as it is read fits, and runs and throws as it does', () => {
    const throwing = S.object(
      new Proxy(
        { kind: S.literal('a') },
        {
          ownKeys() {
            throw new Error('read');
          },
        },
      ),
    );
    expect(misfitOf(throwing, { kind: 'b' })).toBeUndefined();
    expect(() => S.union([S.string(), throwing])({ kind: 'b' })).toThrow('read');
  });

  test('a value whose property throws as the fit check reads it fits, and the member runs as it does', () => {
    const value = {
      get kind(): string {
        throw new Error('kind');
      },
    };
    expect(misfitOf(circle, value)).toBeUndefined();
    // An earlier member passes, as on 0.17.1, before any reads the property
    expect(S.union([S.object({}, { strict: false }), circle])(value)).toEqual(ok({}));
  });
});

describe('the fit check runs no code of a member', () => {
  test.each([
    'said',
    'taken',
    'byKind',
    'byValue',
    'misfit',
    'rule',
    'handsOn',
    'check',
    'tell',
    'now',
    'refuses',
    'values',
  ])('what the registry holds is read as its own: %s planted on Object.prototype changes no answer', (key) => {
    // Each union with the values it is given: built anew, so the registry's entries are made while the key is planted
    const cases = (): [S.Validator<unknown, unknown>, unknown[]][] => [
      [
        S.union([
          S.string(),
          S.refine((value: unknown) => typeof value === 'boolean', 'A boolean'),
          S.object({ kind: S.minLength(1) as S.Validator<unknown, unknown> }),
          S.number(),
        ]),
        ['x', true, { kind: 'a' }, 1, 2n],
      ],
      [S.union([S.literal('a'), S.stringEnum(['b']), S.number()]), ['a', 'b', 1, 'c', true]],
      [
        S.union([
          S.object({ kind: S.required(S.literal('circle')), radius: S.number() }),
          S.object({ kind: S.stringEnum(['square']), side: S.number() }),
        ]),
        [{ kind: 'circle', radius: 1 }, { kind: 'square', side: 'big' }, { kind: 'triangle' }],
      ],
      [
        S.union([
          S.object({ kind: S.literal('a') }),
          S.discriminatedUnion('kind', { b: S.object({ kind: S.literal('b') }) }),
        ]),
        [{ kind: 'a' }, { kind: 'b' }, { kind: 'z' }, {}],
      ],
      [
        S.union([
          S.object({ name: S.string(), kind: S.optional(S.union([S.literal('a'), S.lazy(() => S.literal('b'))])) }),
          S.object({ kind: S.chain(S.literal('c'), S.string()) }),
        ]),
        [{ name: 'n', kind: 'a' }, { name: 'n', kind: 'b' }, { kind: 'c' }, { name: 'n', kind: 'z' }, { name: 'n' }],
      ],
      [
        S.union([
          S.object({ kind: S.required(S.union([S.literal('a'), S.lazy(() => S.literal('b'))])) }),
          S.object({ kind: S.chain(S.string(), S.literal('c')) }),
          S.object({ kind: S.emptyAsOptional(S.literal('d')), n: S.number() }),
          S.required(S.literal('e')),
          S.chain(S.string(), S.literal('f')),
        ]),
        [{ kind: 'a' }, { kind: 'c' }, { kind: 'd', n: 1 }, {}, { kind: 5 }, { kind: '' }, undefined, 'f', 'g', 1],
      ],
    ];
    const answersOf = () => cases().map(([union, values]) => values.map((value) => union(value)));
    const unplanted = answersOf();
    // As a merge of JSON's __proto__ plants it: data, no function
    const planted = { kind: 'value', takes: 'number', values: [1], expected: 'number', once: true, by: 'kind' };
    try {
      Reflect.defineProperty(Object.prototype, key, { value: planted, configurable: true, writable: true });
      expect(answersOf()).toEqual(unplanted);
    } finally {
      Reflect.deleteProperty(Object.prototype, key);
    }
  });

  test('a getter in a member’s record is not read for a value it is set aside for, and the fields before it either', () => {
    let reads = 0;
    const counted = S.object({
      get note(): S.Validator<unknown, string | undefined> {
        reads += 1;
        return S.optional(S.string());
      },
      kind: S.literal('square'),
      side: S.number(),
    });
    const union = S.union([circle, counted]);
    expect(S.validate({ kind: 'circle', radius: 'big' }, union)).toEqual(
      err([{ path: ['radius'], message: 'Must be a number' }]),
    );
    expect(reads).toBe(0);
    // A member the value fits runs as it does, its getter read as it runs
    expect(S.validate({ kind: 'square', side: 1 }, union)).toEqual(ok({ kind: 'square', side: 1 }));
    expect(reads).toBe(1);
  });

  test('a field held through a getter is passed over: the member fits, and runs', () => {
    let reads = 0;
    const counted = S.object({
      get kind(): S.Validator<unknown, string> {
        reads += 1;
        return S.literal('square');
      },
    });
    expect(misfitOf(counted, { kind: 'circle' })).toBeUndefined();
    expect(reads).toBe(0);
    expect(S.union([counted])({ kind: 'circle' })).toEqual(
      err([{ path: ['kind'], message: "Value must be 'square'" }]),
    );
    expect(reads).toBe(1);
  });

  test('a getter on the value’s tag runs once for the fit and once for the member', () => {
    let reads = 0;
    const value = {
      get kind(): string {
        reads += 1;
        return 'square';
      },
      side: 1,
    };
    expect(S.validate(value, S.union([square]))).toEqual(ok({ kind: 'square', side: 1 }));
    // 0.17.1: 1, as the member ran
    expect(reads).toBe(2);
    reads = 0;
    expect(S.validate(value, shape)).toEqual(ok({ kind: 'square', side: 1 }));
    // The circle's fit check, the square's, and the square as it runs. 0.17.1: 2, the circle and the square as they ran
    expect(reads).toBe(3);
  });
});

describe('the fit check reads which fields of a record hold data again only when its keys change', () => {
  /** Why a member whose field `kind` takes only `'a'` is set aside for `{ kind: 'b' }`. */
  const atKind: Said = { by: 'field', key: 'kind', expected: ['a'], message: "Value must be 'a'" };

  test('a record’s descriptors are read once for many values, counted through a Proxy', () => {
    let keys = 0;
    let descriptors = 0;
    const record = new Proxy(
      { kind: S.literal('a'), x: S.number() },
      {
        ownKeys(target) {
          keys += 1;
          return Reflect.ownKeys(target);
        },
        getOwnPropertyDescriptor(target, key) {
          descriptors += 1;
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
      },
    );
    const union = S.union([S.object(record), S.object({ kind: S.literal('b') })]);
    for (let i = 0; i < 5; i += 1) expect(union({ kind: 'b' })).toEqual(ok({ kind: 'b' }));
    // The first member is set aside at kind for each value, so only the fit check reads its record: Object.keys once a
    // value, which reads each key's descriptor to tell whether it is enumerable, and the fit check's own reads, one for
    // each field, for the first value only
    expect(keys).toBe(5);
    expect(descriptors - 2 * keys).toBe(2);
  });

  test('a field added, renamed or removed after a check is seen', () => {
    const record: Record<string, S.Validator<unknown, unknown>> = { x: S.number() };
    const member = S.object(record, { strict: false });
    expect(misfitOf(member, { kind: 'b', tag: 'u', x: 1 })).toBeUndefined();
    record['kind'] = S.literal('a');
    expect(misfitOf(member, { kind: 'b', tag: 'u', x: 1 })).toEqual(atKind);
    // As many keys as before, one of them new
    Reflect.deleteProperty(record, 'kind');
    record['tag'] = S.literal('t');
    expect(misfitOf(member, { kind: 'b', tag: 'u', x: 1 })).toEqual({
      by: 'field',
      key: 'tag',
      expected: ['t'],
      message: "Value must be 't'",
    });
    Reflect.deleteProperty(record, 'tag');
    expect(misfitOf(member, { kind: 'b', tag: 'u', x: 1 })).toBeUndefined();
  });

  test('a field redefined from data to a getter under the same keys has its getter run by the fit check', () => {
    const record: Record<string, S.Validator<unknown, unknown>> = { kind: S.literal('a'), x: S.number() };
    const member = S.object(record);
    expect(misfitOf(member, { kind: 'b' })).toEqual(atKind);
    let reads = 0;
    Object.defineProperty(record, 'kind', {
      get: () => {
        reads += 1;
        return S.literal('a');
      },
      enumerable: true,
      configurable: true,
    });
    // The keys are the same, so the field is read as the data it held: the getter runs, and what it gives sets the
    // member aside
    expect(misfitOf(member, { kind: 'b' })).toEqual(atKind);
    expect(reads).toBe(1);
    // Once the keys change, the record is read again, and the getter is passed over: the member fits
    record['note'] = S.optional(S.string());
    expect(misfitOf(member, { kind: 'b' })).toBeUndefined();
    expect(reads).toBe(1);
  });

  test('a data field’s validator is read at each check', () => {
    const record: Record<string, S.Validator<unknown, unknown>> = { kind: S.literal('a') };
    const member = S.object(record);
    expect(misfitOf(member, { kind: 'b' })).toEqual(atKind);
    record['kind'] = S.literal('b');
    expect(misfitOf(member, { kind: 'b' })).toBeUndefined();
    record['kind'] = S.string();
    expect(misfitOf(member, { kind: 1 })).toBeUndefined();
  });
});

describe('a union keeps its answers only where two members the value fits could both reach a part of it', () => {
  /** A tree `levels` deep: each level an `op` node holding the level below on the left and a leaf on the right. */
  const tree = (levels: number, op: (level: number) => string, bottom: unknown): unknown => {
    let value: unknown = { op: 'leaf', value: bottom };
    for (let level = 0; level < levels; level += 1) {
      value = { op: op(level), left: value, right: { op: 'leaf', value: 'y' } };
    }
    return value;
  };

  /** Each run a leaf of the tree checked its value in: a validator of your own that reads the run. */
  const runsSeen = () => {
    const runs: Run[] = [];
    const seen: S.Validator<unknown, unknown> = (value, path) => {
      runs.push(currentRun());
      return S.string()(value, path);
    };
    return { runs, seen };
  };

  test('a tagged tree keeps no answers: one member fits each node', () => {
    const { runs, seen } = runsSeen();
    const expr: S.Validator<unknown, unknown> = S.union([
      S.object({ op: S.literal('and'), left: S.lazy(() => expr), right: S.lazy(() => expr) }),
      S.object({ op: S.literal('or'), left: S.lazy(() => expr), right: S.lazy(() => expr) }),
      S.object({ op: S.literal('leaf'), value: seen }),
    ]);
    expect(
      S.validate(
        tree(16, (level) => (level % 2 ? 'and' : 'or'), 'x'),
        expr,
      ).ok,
    ).toBe(true);
    const failing = S.validate(
      tree(16, (level) => (level % 2 ? 'and' : 'or'), 1),
      expr,
    );
    expect(failing.ok ? [] : failing.error).toEqual([
      { path: [...Array.from({ length: 16 }, () => 'left'), 'value'], message: 'Must be a string' },
    ]);
    // 17 leaves in each run, each checked once, in runs whose unions kept nothing
    expect(runs).toHaveLength(34);
    expect(runs.map((run) => run.answers.count)).toEqual(runs.map(() => 0));
  });

  /** Kinds nested `levels` deep, `{ kind: 'a', child: … }`, with `{ kind: 'a', child: 5 }` at the bottom. */
  const kinds = (levels: number): unknown => {
    let value: unknown = { kind: 'a', child: 5 };
    for (let level = 0; level < levels; level += 1) value = { kind: 'a', child: value };
    return value;
  };

  /** Two members that both take kind `a`, each trying the child through a getter that counts each try. */
  const overlapping = () => {
    const counted = { tries: 0 };
    const node: S.Validator<unknown, unknown> = S.union([
      S.object({
        kind: S.literal('a'),
        get child(): S.Validator<unknown, unknown> {
          counted.tries += 1;
          return S.optional(node);
        },
      }),
      S.object({
        kind: S.optional(S.string()),
        get child(): S.Validator<unknown, unknown> {
          counted.tries += 1;
          return S.optional(node);
        },
      }),
    ]);
    return { counted, node };
  };

  test('overlapping members keep answers, and each object is tried by each member once', () => {
    const { counted, node } = overlapping();
    expect(S.validate(kinds(16), node).ok).toBe(false);
    // 17 objects, 2 members each, as 0.17.1's kinds(16)
    expect(counted.tries).toBe(34);
    counted.tries = 0;
    expect(S.validate(kinds(32), node).ok).toBe(false);
    expect(counted.tries).toBe(66);
  });

  test('a union called outside any run keeps nothing once it returns, though a union above handed it what it read', () => {
    let passes = false;
    const leaf = S.union([S.refine((_value: unknown) => passes, 'no')]);
    // Members that overlap, so leaf keeps its answer while the first is tried; the union above hands over what it read
    const overlap = S.union([S.object({ c: leaf }), S.object({ c: leaf, d: S.optional(S.string()) })]);
    const above = S.union([overlap]);
    const value = { c: {} };
    expect(above(value)).toEqual(err([{ path: ['c'], message: 'no' }]));
    passes = true;
    // A second call tries the value again: what the first kept went with it
    expect(above(value)).toEqual(ok({ c: {} }));
  });

  test('an answer kept where no union asked why, reached again by a union that tries it, is set aside as its members', () => {
    const tag = S.union([S.object({ kind: S.literal('a') }), S.object({ kind: S.literal('b') })]);
    // The value fits both members, so tag keeps its answer as the first is tried, where nothing asks it why; the second
    // tries it to tell, beside a member set aside at the same field
    const either = S.union([
      S.object({ inner: tag, n: S.number() }),
      S.object({ inner: S.union([tag, S.object({ kind: S.literal('d') })]), n: S.string() }),
    ]);
    expect(either({ inner: { kind: 'c' }, n: 1 })).toEqual(
      err([
        { path: ['inner', 'kind'], message: 'Value must be one of: a, b' },
        { path: ['inner', 'kind'], message: 'Value must be one of: a, b, d' },
        { path: ['n'], message: 'Must be a string' },
      ]),
    );
  });

  test('a later member of your own could reach any part: the members before it keep answers', () => {
    const { runs, seen } = runsSeen();
    const leaf = S.union([S.object({ v: seen })]);
    const mine: S.Validator<unknown, unknown> = (value, path) => leaf(value, path);
    // The value fits both members, and the first fails
    const union = S.union([S.object({ v: S.number() }, { strict: false }), S.union([leaf]), mine]);
    expect(S.validate({ v: 'x' }, union)).toEqual(ok({ v: 'x' }));
    // leaf ran in the second member's run, where the union keeps: the third member is a validator of your own
    expect(runs).toHaveLength(1);
    expect(runs[0]!.keeping).toBe(true);
  });
});

describe('what passes and the output are 0.17.1’s', () => {
  /**
   * main's error, as discriminatedUnion() says it now: the fixture's are all `discriminatedUnion('kind', { a, b })`,
   * which gives oneOf()'s message for its variants at its field, after any union's prefix.
   */
  const reworded = (error: string): string =>
    error.replace(
      /\|((?:P: )*)(?:Invalid discriminant value for 'kind': '.*'|Missing or invalid discriminant field 'kind')$/,
      '|$1Value must be one of: a, b',
    );

  /** main's outcome for each value of each case, decoded, discriminatedUnion()'s messages as it says them now. */
  const recorded: Outcome[] = main.outcomes.map(([passed, said]) =>
    passed === 1
      ? { ok: true, output: main.strings[said as number]!, errors: [] }
      : { ok: false, output: '', errors: (said as number[]).map((at) => reworded(main.strings[at]!)) },
  );

  /** The errors of `some` that `all` doesn't list, each of `all` matched once. */
  const beyond = (some: readonly string[], all: readonly string[]): string[] => {
    const left = [...all];
    return some.filter((one) => {
      const at = left.indexOf(one);
      if (at === -1) return true;
      left.splice(at, 1);
      return false;
    });
  };

  /** An error's path. */
  const pathOf = (error: string): string => error.slice(0, error.indexOf('|'));

  /**
   * Whether an error main didn't list is one a union that no member fits reports at a place where members set aside
   * expected different things: at a path main listed an error at, after any union's prefix, `Value must be one of: `
   * the values they took, or `Expected ` what each took, joined with a last `or`.
   */
  const isPlace = (error: string, all: readonly string[]): boolean =>
    /^[^|]*\|(?:P: )*(?:Value must be one of: |Expected .+ or )/.test(error) &&
    all.some((one) => pathOf(one) === pathOf(error));

  test(`${main.count} generated schemas, four values each: as on main, and the errors too where no member was set aside`, async () => {
    const plain = fitCases(S, main.count, main.seed, false);
    const wrapped = fitCases(S, main.count, main.seed, true);
    const wrong: string[] = [];
    let setAside = 0;
    let placed = 0;
    let k = 0;
    for (let i = 0; i < main.count; i += 1) {
      for (let j = 0; j < plain[i]!.values.length; j += 1) {
        const expected = recorded[k]!;
        k += 1;
        const got = await outcomeOf(S, plain[i]!, plain[i]!.values[j], false);
        const first = await outcomeOf(S, plain[i]!, plain[i]!.values[j], true);
        // Each member wrapped in a validator of your own, which no union sets aside: every member runs, as on 0.17.1
        const every = await outcomeOf(S, wrapped[i]!, wrapped[i]!.values[j], false);
        const at = `case ${i} value ${j}`;
        if (JSON.stringify(every) !== JSON.stringify(expected)) wrong.push(`${at}: every member tried`);
        if (got.ok !== expected.ok || got.output !== expected.output) wrong.push(`${at}: pass or output`);
        if (JSON.stringify(first) !== JSON.stringify({ ...got, errors: got.errors.slice(0, 1) })) {
          wrong.push(`${at}: abortEarly`);
        }
        if (JSON.stringify(got.errors) === JSON.stringify(expected.errors)) continue;
        // Members set aside add nothing: the errors are some of 0.17.1's, one at least, but for what a union that no
        // member fits says at a place; and a union that reports its first member alone reports the first the value fits
        setAside += 1;
        const unlisted = plain[i]!.firstOnly ? [] : beyond(got.errors, expected.errors);
        if (unlisted.length > 0) placed += 1;
        if (got.errors.length === 0 || !unlisted.every((error) => isPlace(error, expected.errors))) {
          wrong.push(`${at}: errors`);
        }
      }
    }
    expect(k).toBe(recorded.length);
    expect(wrong).toEqual([]);
    expect(setAside).toBeGreaterThan(100);
    // 78 values here have a place where members set aside expected different things
    expect(placed).toBeGreaterThan(50);
  });
});
