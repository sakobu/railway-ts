import { describe, expect, test } from 'bun:test';

import * as S from '@/schema';

// Every runtime export of the schema entry, and what the validator it builds says about itself (partsOf).
// A new export fails the first test until it is added here: what a validator says is decided, not left out.

/** What a built validator says: its parts' kind, or `nothing`. `other` is an export that builds no validator. */
type Says = NonNullable<ReturnType<typeof S.partsOf>>['kind'] | 'nothing' | 'other';

const SAYS: Record<string, Says> = {
  // Built from other validators: it says which combinator built it
  object: 'object',
  array: 'array',
  tuple: 'tuple',
  tupleOf: 'tuple',
  union: 'union',
  discriminatedUnion: 'discriminatedUnion',
  required: 'required',
  optional: 'optional',
  emptyAsOptional: 'emptyAsOptional',
  chain: 'chain',
  chainAsync: 'chain',
  // Checks one value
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
  parseString: 'value',
  parseISODate: 'value',
  parseURL: 'value',
  // A rule: a step of a chain
  between: 'nothing',
  dateRange: 'nothing',
  divisibleBy: 'nothing',
  email: 'nothing',
  finite: 'nothing',
  futureDate: 'nothing',
  integer: 'nothing',
  isoDate: 'nothing',
  isoDateTime: 'nothing',
  isoDuration: 'nothing',
  isoTime: 'nothing',
  matches: 'nothing',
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
  oneOf: 'nothing',
  pastDate: 'nothing',
  pattern: 'nothing',
  phoneNumber: 'nothing',
  positive: 'nothing',
  precision: 'nothing',
  refine: 'nothing',
  refineAsync: 'nothing',
  refineAt: 'nothing',
  refineAtAsync: 'nothing',
  todayOrFuture: 'nothing',
  transform: 'nothing',
  unique: 'nothing',
  url: 'nothing',
  uuid: 'nothing',
  when: 'nothing',
  whenAsync: 'nothing',
  // Its result can be an object, so it doesn't say it checks one value
  parseJSON: 'nothing',
  // Builds no validator
  validate: 'other',
  is: 'other',
  formatErrors: 'other',
  validateAndFormatResult: 'other',
  toStandardSchema: 'other',
  decodeResult: 'other',
  partsOf: 'other',
  withParts: 'other',
  ROOT_ERROR_KEY: 'other',
  _getAbortEarly: 'other',
  _withAbortEarly: 'other',
};

enum Level {
  Low = 'low',
}

/** The exports that need an argument to build a validator, each with the least it needs. */
const BUILD: Record<string, () => unknown> = {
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
  literal: () => S.literal('a'),
  enumValue: () => S.enumValue(Level),
  parseEnum: () => S.parseEnum(Level),
  stringEnum: () => S.stringEnum(['a']),
  oneOf: () => S.oneOf(['a']),
  dateRange: () => S.dateRange(new Date(0), new Date(1)),
  when: () => S.when(() => true, S.minLength(1)),
  whenAsync: () => S.whenAsync(() => true, S.minLength(1)),
};

const exported = new Map<string, unknown>(Object.entries(S));

describe('what each export of the schema entry says', () => {
  test('every export is accounted for', () => {
    expect([...exported.keys()].toSorted()).toEqual(Object.keys(SAYS).toSorted());
  });

  test.each(Object.entries(SAYS).filter(([, says]) => says !== 'other'))('%s says %s', (name, says) => {
    const build = BUILD[name] ?? (exported.get(name) as () => unknown);
    const built = build();

    expect(typeof built).toBe('function');
    expect(S.partsOf(built)?.kind ?? 'nothing').toBe(says);
  });
});
