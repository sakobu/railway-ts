import { describe, expect, test } from 'bun:test';

import * as S from '@/schema';

// Every runtime export of the schema entry, and what the validator it builds says about itself (partsOf).
// A new export fails the first test until it is added here: what a validator says is decided, not left out.

/**
 * What a built validator says: its parts' kind, or `nothing`. `other` is an export that is not a validator factory with
 * fixed parts.
 */
type Says = NonNullable<ReturnType<typeof S.partsOf>>['kind'] | 'nothing' | 'other';

/** The exports that are not validator factories with fixed parts. */
type OtherExports =
  | 'validate'
  | 'is'
  | 'formatErrors'
  | 'validateAndFormatResult'
  | 'toStandardSchema'
  | 'decodeResult'
  | 'partsOf'
  | 'withParts'
  | 'isObjectRecord'
  | 'isPlainObject'
  | 'isDate'
  | 'timeOf'
  | 'dayOf'
  | 'ROOT_ERROR_KEY'
  | '_getAbortEarly'
  | '_withAbortEarly';

// A missing or extra key is a compile error
const SAYS: Record<keyof typeof S, Says> = {
  // Built from other validators: it says which combinator built it
  object: 'object',
  array: 'array',
  tuple: 'tuple',
  tupleOf: 'array',
  union: 'union',
  discriminatedUnion: 'discriminatedUnion',
  required: 'required',
  optional: 'optional',
  emptyAsOptional: 'emptyAsOptional',
  chain: 'chain',
  chainAsync: 'chain',
  // Says it wraps what its get gives
  lazy: 'wrapper',
  // Checks one value (literal, of a primitive)
  string: 'value',
  number: 'value',
  boolean: 'value',
  date: 'value',
  bigint: 'value',
  literal: 'value',
  nullable: 'value',
  enumValue: 'value',
  stringEnum: 'value',
  parseNumber: 'value',
  parseBigInt: 'value',
  parseEnum: 'value',
  parseDate: 'value',
  parseBool: 'value',
  parseISODate: 'value',
  parseISODateTime: 'value',
  parseURL: 'value',
  // A rule that every value of another kind fails: it says the kind it takes
  integer: 'value',
  finite: 'value',
  isoDate: 'value',
  dateRange: 'value',
  pastDate: 'value',
  futureDate: 'value',
  todayOrFuture: 'value',
  todayOrPast: 'value',
  beforeToday: 'value',
  afterToday: 'value',
  // A rule that takes fixed values: it says them, of primitives
  matches: 'value',
  oneOf: 'value',
  // A rule: a step of a chain
  between: 'nothing',
  divisibleBy: 'nothing',
  email: 'nothing',
  isoDateTime: 'nothing',
  isoDuration: 'nothing',
  isoTime: 'nothing',
  max: 'nothing',
  maxItems: 'nothing',
  maxLength: 'nothing',
  min: 'nothing',
  minItems: 'nothing',
  minLength: 'nothing',
  negative: 'nothing',
  nonEmpty: 'nothing',
  nonZero: 'nothing',
  notEmpty: 'nothing',
  pattern: 'nothing',
  phoneNumber: 'nothing',
  positive: 'nothing',
  precision: 'nothing',
  refine: 'nothing',
  refineAsync: 'nothing',
  refineAt: 'nothing',
  refineAtAsync: 'nothing',
  transform: 'nothing',
  unique: 'nothing',
  url: 'nothing',
  uuid: 'nothing',
  when: 'nothing',
  whenAsync: 'nothing',
  // Its result can be an object, so it doesn't say it checks one value
  parseJSON: 'nothing',
  // It accepts a list or an object too, so it doesn't say it checks one value
  parseString: 'nothing',
  // Not a validator factory with fixed parts
  validate: 'other',
  is: 'other',
  formatErrors: 'other',
  validateAndFormatResult: 'other',
  toStandardSchema: 'other',
  decodeResult: 'other',
  partsOf: 'other',
  withParts: 'other',
  isObjectRecord: 'other',
  isPlainObject: 'other',
  isDate: 'other',
  timeOf: 'other',
  dayOf: 'other',
  ROOT_ERROR_KEY: 'other',
  _getAbortEarly: 'other',
  _withAbortEarly: 'other',
};

enum Level {
  Low = 'low',
}

/** One call for every export that is a validator factory, each with the least it needs. */
const BUILD: Record<Exclude<keyof typeof S, OtherExports>, () => unknown> = {
  object: () => S.object({ a: S.string() }),
  array: () => S.array(S.string()),
  tuple: () => S.tuple([S.string()]),
  tupleOf: () => S.tupleOf(S.string(), 2),
  union: () => S.union([S.string()]),
  discriminatedUnion: () => S.discriminatedUnion('kind', { a: S.object({ kind: S.literal('a') }) }),
  required: () => S.required(S.string()),
  optional: () => S.optional(S.string()),
  emptyAsOptional: () => S.emptyAsOptional(S.string()),
  chain: () => S.chain(S.string()),
  chainAsync: () => S.chainAsync(S.string()),
  lazy: () => S.lazy(() => S.string()),
  string: () => S.string(),
  number: () => S.number(),
  boolean: () => S.boolean(),
  date: () => S.date(),
  bigint: () => S.bigint(),
  literal: () => S.literal('a'),
  nullable: () => S.nullable(),
  enumValue: () => S.enumValue(Level),
  stringEnum: () => S.stringEnum(['a']),
  parseNumber: () => S.parseNumber(),
  parseBigInt: () => S.parseBigInt(),
  parseEnum: () => S.parseEnum(Level),
  parseDate: () => S.parseDate(),
  parseBool: () => S.parseBool(),
  parseString: () => S.parseString(),
  parseISODate: () => S.parseISODate(),
  parseISODateTime: () => S.parseISODateTime(),
  parseURL: () => S.parseURL(),
  parseJSON: () => S.parseJSON(),
  between: () => S.between(1, 2),
  dateRange: () => S.dateRange(new Date(0), new Date(1)),
  divisibleBy: () => S.divisibleBy(2),
  email: () => S.email(),
  finite: () => S.finite(),
  futureDate: () => S.futureDate(),
  integer: () => S.integer(),
  isoDate: () => S.isoDate(),
  isoDateTime: () => S.isoDateTime(),
  isoDuration: () => S.isoDuration(),
  isoTime: () => S.isoTime(),
  matches: () => S.matches(true),
  max: () => S.max(1),
  maxItems: () => S.maxItems(1),
  maxLength: () => S.maxLength(1),
  min: () => S.min(1),
  minItems: () => S.minItems(1),
  minLength: () => S.minLength(1),
  negative: () => S.negative(),
  nonEmpty: () => S.nonEmpty(),
  nonZero: () => S.nonZero(),
  notEmpty: () => S.notEmpty(),
  oneOf: () => S.oneOf(['a']),
  pastDate: () => S.pastDate(),
  pattern: () => S.pattern(/a/),
  phoneNumber: () => S.phoneNumber(),
  positive: () => S.positive(),
  precision: () => S.precision(2),
  refine: () => S.refine(() => true),
  refineAsync: () => S.refineAsync(() => Promise.resolve(true)),
  refineAt: () => S.refineAt('a', () => true, 'message'),
  refineAtAsync: () => S.refineAtAsync('a', () => Promise.resolve(true), 'message'),
  todayOrFuture: () => S.todayOrFuture(),
  todayOrPast: () => S.todayOrPast(),
  beforeToday: () => S.beforeToday(),
  afterToday: () => S.afterToday(),
  transform: () => S.transform((value: string) => value),
  unique: () => S.unique(),
  url: () => S.url(),
  uuid: () => S.uuid(),
  when: () => S.when(() => true, S.minLength(1)),
  whenAsync: () => S.whenAsync(() => true, S.minLength(1)),
};

const says = new Map<string, Says>(Object.entries(SAYS));

describe('what each export of the schema entry says', () => {
  test('every export is accounted for', () => {
    expect(Object.keys(S).toSorted()).toEqual(Object.keys(SAYS).toSorted());
  });

  test("a call is made for every export that is not 'other', and for no other", () => {
    const factories = Object.entries(SAYS)
      .filter(([, said]) => said !== 'other')
      .map(([name]) => name);

    expect(Object.keys(BUILD).toSorted()).toEqual(factories.toSorted());
  });

  const cases = Object.entries(BUILD).map(([name, build]): [string, Says | 'missing', () => unknown] => [
    name,
    says.get(name) ?? 'missing',
    build,
  ]);

  test.each(cases)('%s says %s', (_name, said, build) => {
    const built = build();

    expect(typeof built).toBe('function');
    expect(S.partsOf(built)?.kind ?? 'nothing').toBe(said);
  });

  test.each(cases)('%s says %s with the parts key defined on Function.prototype', (_name, said, build) => {
    const key = Symbol.for('@railway-ts/pipelines/parts');
    Object.defineProperty(Function.prototype, key, {
      value: { kind: 'wrapper', inner: S.string() },
      configurable: true,
    });
    try {
      expect(S.partsOf(build())?.kind ?? 'nothing').toBe(said);
    } finally {
      Reflect.deleteProperty(Function.prototype, key);
    }
  });

  const valueCases = cases.filter(([, said]) => said === 'value');

  test.each(valueCases)(
    '%s says a frozen object, the one its kind says at each ask when it says no fixed values',
    (_name, _said, build) => {
      const said = S.partsOf(build());

      expect(Object.isFrozen(said)).toBe(true);
      expect(S.partsOf(build()) === said).toBe(said?.kind === 'value' && said.values === undefined);
    },
  );
});
