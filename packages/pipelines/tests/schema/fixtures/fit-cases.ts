// Generated schemas and values for the differential in fit.test.ts: what passes and the output stay 0.17.1's, and the
// errors too where no union member was set aside. Built from a seed, through the schema module it is given, so the
// same cases are built from main's source (`fit-main.json`, recorded by
// railway-ts-records/union-fit-0.18-2026-12-17/task6/record-fit.ts) and from this branch's. Only what 0.17.1 has is
// used: no lazy().

import type * as Schema from '@/schema';

type S = typeof Schema;
type V = Schema.MaybeAsyncValidator<unknown, unknown>;

/** A schema, and how to make a value for it: often one it may take, sometimes one of another kind. */
type Node = { readonly schema: V; readonly make: () => unknown };

/**
 * One case: a schema, the values it is given, and whether a union in it reports the first member's errors alone
 * (`collectAllErrors: false`), which is the first member the value fits where 0.17.1 reported the first member.
 */
export type FitCase = { readonly schema: V; readonly values: readonly unknown[]; readonly firstOnly: boolean };

/** What a run gives, written so two runs compare: whether it passed, its output, and each error, path and message. */
export type Outcome = { readonly ok: boolean; readonly output: string; readonly errors: readonly string[] };

/** mulberry32: a seeded generator of numbers in [0, 1). */
const seeded = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 1_831_565_813) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
};

const TAGS = ['a', 'b', 'c'] as const;

/**
 * The cases: `count` schemas, each with four values. With `wrap`, each union's members are wrapped in a validator of
 * your own, which no union sets aside: then every member runs, as on 0.17.1, and the errors are 0.17.1's.
 *
 * @param S - The schema module
 * @param count - How many schemas
 * @param seed - The seed
 * @param wrap - Whether each union member is wrapped in a validator of your own
 * @returns The cases
 */
export const fitCases = (S: S, count: number, seed: number, wrap: boolean): FitCase[] => {
  const random = seeded(seed);
  const below = (n: number): number => Math.floor(random() * n);
  const pick = <T>(items: readonly T[]): T => items[below(items.length)]!;
  const chance = (p: number): boolean => random() < p;
  // Whether the schema being built holds a union with collectAllErrors: false
  let firstOnly = false;

  const junk = (): unknown =>
    pick<() => unknown>([
      () => undefined,
      () => null,
      () => 7,
      () => 'z',
      () => true,
      () => ({}),
      () => [],
      () => ({ kind: 'zz' }),
      () => Number.NaN,
      () => [1, 'a'],
    ])();
  const sometimesJunk =
    (make: () => unknown, p = 0.1): (() => unknown) =>
    () =>
      chance(p) ? junk() : make();

  const member = (node: Node): V => {
    if (!wrap) return node.schema;
    const { schema } = node;
    return (value, path) => schema(value, path);
  };

  /** The validator of a field `kind` for `tag`: one that takes only some values, or one that takes any string. */
  const tagField = (tag: string): V => {
    const other = pick(TAGS.filter((each) => each !== tag));
    return pick<() => V>([
      () => S.literal(tag),
      () => S.required(S.literal(tag)),
      () => S.oneOf<unknown>([tag, other]),
      () => S.stringEnum([tag]),
      () => S.optional(S.literal(tag)),
      () => S.string(),
    ])();
  };

  const leaf = (): Node =>
    pick<() => Node>([
      () => ({ schema: S.string(), make: sometimesJunk(() => pick(['x', 'yy', ''])) }),
      () => ({ schema: S.number(), make: sometimesJunk(() => pick([1, 2.5, Number.NaN])) }),
      () => ({ schema: S.boolean(), make: sometimesJunk(() => chance(0.5)) }),
      () => ({ schema: S.nullable(), make: sometimesJunk(() => null) }),
      () => {
        const tag = pick<string | number>([...TAGS, 1, 2]);
        return { schema: S.literal(tag), make: sometimesJunk(() => (chance(0.7) ? tag : pick([...TAGS, 1, 2]))) };
      },
      () => {
        const values = [pick(TAGS), pick(TAGS)];
        return { schema: S.oneOf<unknown>(values), make: sometimesJunk(() => pick([...TAGS, 3])) };
      },
      () => {
        const values = [pick(TAGS)];
        return { schema: S.stringEnum(values), make: sometimesJunk(() => pick([...TAGS, 3])) };
      },
      () => ({
        schema: S.refine((value: unknown) => typeof value === 'string' && value.length < 2, 'Short text'),
        make: sometimesJunk(() => pick(['x', 'yy'])),
      }),
      () => ({ schema: S.date(), make: sometimesJunk(() => pick([new Date(0), new Date(Number.NaN), '2020'])) }),
      () => ({ schema: S.chain(S.string(), S.minLength(2)), make: sometimesJunk(() => pick(['x', 'yy'])) }),
      () => ({
        schema: S.refineAsync(async (value: unknown) => typeof value === 'string', 'Later, a string'),
        make: sometimesJunk(() => 'x'),
      }),
    ])();

  const objectNode = (depth: number, tag: string): Node => {
    const fields: Record<string, V> = {};
    const makers: [string, () => unknown][] = [];
    const strict = chance(0.7);
    // The tag first, or after a field, so the fit check passes over fields before it
    const before = chance(0.3) ? node(depth - 1) : undefined;
    if (before !== undefined) {
      fields['x'] = chance(0.5) ? S.optional(before.schema) : before.schema;
      makers.push(['x', before.make]);
    }
    fields['kind'] = tagField(tag);
    makers.push([
      'kind',
      () => {
        if (chance(0.1)) return undefined;
        return chance(0.8) ? tag : pick(TAGS);
      },
    ]);
    const after = node(depth - 1);
    const twice = chance(0.2);
    fields['y'] = chance(0.5) ? S.required(after.schema) : S.optional(after.schema);
    if (twice) fields['z'] = fields['y'];
    const extra = chance(0.1);
    return {
      schema: S.object(fields, { strict }),
      make: sometimesJunk(() => {
        const value: Record<string, unknown> = {};
        for (const [key, make] of makers) {
          const made = make();
          if (made !== undefined || chance(0.5)) value[key] = made;
        }
        const madeY = after.make();
        value['y'] = madeY;
        // One value held at two places
        if (twice) value['z'] = chance(0.7) ? madeY : after.make();
        if (extra) value['w'] = 1;
        return value;
      }, 0.08),
    };
  };

  const unionNode = (depth: number): Node => {
    const size = 2 + below(3);
    const nodes: Node[] = [];
    for (let i = 0; i < size; i += 1) {
      nodes.push(
        chance(0.65)
          ? objectNode(depth - 1, pick(TAGS))
          : pick<() => Node>([
              () => leaf(),
              () => node(depth - 1),
              () => unionNode(depth - 1),
              () => {
                const inner = node(depth - 1);
                return { schema: S.required(inner.schema), make: inner.make };
              },
              () => {
                const inner = node(depth - 1);
                return { schema: S.optional(inner.schema), make: inner.make };
              },
              () => {
                const inner = objectNode(depth - 1, pick(TAGS));
                return {
                  schema: S.chain(
                    inner.schema,
                    S.refine(() => true),
                  ),
                  make: inner.make,
                };
              },
              () => {
                const inner = objectNode(depth - 1, pick(TAGS));
                return { schema: S.chainAsync(inner.schema), make: inner.make };
              },
              () => {
                const inner = node(depth - 1);
                return {
                  schema: S.when<unknown>((value) => typeof value === 'object', inner.schema),
                  make: inner.make,
                };
              },
              () => {
                const inner = node(depth - 1);
                return { schema: S.emptyAsOptional(inner.schema), make: inner.make };
              },
            ])(),
      );
    }
    const options = pick<Schema.UnionOptions | undefined>([
      undefined,
      undefined,
      undefined,
      { collectAllErrors: false },
      { errorPrefix: 'P' },
    ]);
    if (options?.collectAllErrors === false) firstOnly = true;
    // A union reached at two places of the value, or by two members, for the answers it keeps
    return {
      schema: S.union(
        nodes.map((each) => member(each)),
        options,
      ),
      make: () => pick(nodes).make(),
    };
  };

  function node(depth: number): Node {
    if (depth <= 0) return leaf();
    return pick<() => Node>([
      () => leaf(),
      () => unionNode(depth),
      () => unionNode(depth),
      () => objectNode(depth, pick(TAGS)),
      () => {
        const item = node(depth - 1);
        return {
          schema: S.array(item.schema),
          make: sometimesJunk(() => Array.from({ length: below(3) }, () => item.make())),
        };
      },
      () => {
        const first = node(depth - 1);
        const second = node(depth - 1);
        return chance(0.5)
          ? { schema: S.tuple([first.schema, second.schema]), make: sometimesJunk(() => [first.make(), second.make()]) }
          : { schema: S.tupleOf(first.schema, 2), make: sometimesJunk(() => [first.make(), first.make()]) };
      },
      () => {
        const a = objectNode(depth - 1, 'a');
        const b = objectNode(depth - 1, 'b');
        return { schema: S.discriminatedUnion('kind', { a: a.schema, b: b.schema }), make: () => pick([a, b]).make() };
      },
    ])();
  }

  const cases: FitCase[] = [];
  for (let i = 0; i < count; i += 1) {
    const top = chance(0.8) ? unionNode(3) : node(3);
    const values = [top.make(), top.make(), top.make(), top.make()];
    cases.push({ schema: top.schema, values, firstOnly });
    firstOnly = false;
  }
  return cases;
};

/** A value written so two runs compare: `undefined`, `NaN`, a `Date` and a bigint said apart, keys in their order. */
const written = (value: unknown): string => {
  if (value === undefined) return 'u';
  if (typeof value === 'number') return Number.isNaN(value) ? 'NaN' : String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  if (value instanceof Date) return `D${value.getTime()}`;
  if (Array.isArray(value)) return `[${value.map((item) => written(item)).join(',')}]`;
  return `{${Object.entries(value)
    .map(([key, item]) => `${JSON.stringify(key)}:${written(item)}`)
    .join(',')}}`;
};

/**
 * What a case gives for one value: whether it passed, its output, and each error, its path joined with `/` and its
 * message.
 *
 * @param S - The schema module
 * @param kase - The case
 * @param value - The value
 * @param abortEarly - Whether it runs with `abortEarly`
 * @returns What it gives
 */
export const outcomeOf = async (S: S, kase: FitCase, value: unknown, abortEarly: boolean): Promise<Outcome> => {
  const result = await S.validate(value, kase.schema, { abortEarly });
  return result.ok
    ? { ok: true, output: written(result.value), errors: [] }
    : { ok: false, output: '', errors: result.error.map((error) => `${error.path.join('/')}|${error.message}`) };
};
