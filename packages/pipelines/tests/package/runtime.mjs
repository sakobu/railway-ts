// Runtime checks against the built package, loaded by name through package.json
// "exports" in Node, as consumers load it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import * as option from '@railway-ts/pipelines/option';
import * as result from '@railway-ts/pipelines/result';
import * as schema from '@railway-ts/pipelines/schema';

const require = createRequire(import.meta.url);

// A Result built by the option entry equals one built by the result entry,
// and likewise for Options: both entry points must share the same brand symbols.
assert.deepStrictEqual(option.mapToResult(option.some(1), 'missing'), result.ok(1));
assert.deepStrictEqual(result.mapToOption(result.ok(1)), option.some(1));
assert.ok(result.isResult(option.mapToResult(option.some(1), 'missing')));

// The package is ESM-only: require() goes through Node's require(esm) (Node 22.12+)
// and returns the same module instance as import, so there is no second copy to disagree with.
assert.equal(require('@railway-ts/pipelines/result'), result);
assert.equal(require('@railway-ts/pipelines/option'), option);

// No emitted JS file carries more than one source map comment (tsup used to emit two).
const dist = path.resolve(import.meta.dirname, '../../dist');
const files = readdirSync(dist, { recursive: true }).map(String);
// No CommonJS output or CommonJS declarations.
const commonJs = files.filter((file) => /\.(cjs|d\.cts)$/.test(file));
assert.deepStrictEqual(commonJs, [], `dist/ has CommonJS files: ${commonJs.join(', ')}`);
const jsFiles = files.filter((file) => file.endsWith('.mjs'));
for (const file of jsFiles) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths come from listing our own dist/
  const comments = readFileSync(path.join(dist, file), 'utf8').match(/\/\/# sourceMappingURL=/g) ?? [];
  assert.ok(comments.length <= 1, `${file} has ${comments.length} sourceMappingURL comments`);
}

// No validator has a `name` from the implementation, and each has a length of 1, so curry() runs it on one argument.
// This is checked here and not in `bun test`: a validator comes to have a name by being assigned to a `const`, and
// Bun's transpiler inlines a `const` that is used once where it can, so the name goes with it.
// It is `name` that is read, which is what a log or a snapshot of a schema shows. What a stack trace calls a
// validator's frame is the engine's own guess from where the function is written, `mark.kind` or `markAsked.kind`
// under V8 for a combinator, and is not checked.
const text = () => schema.string();
const holdsLater = () => Promise.resolve(true);
// A call for every export of the schema entry that returns a validator
const builds = {
  array: () => schema.array(text()),
  between: () => schema.between(1, 2),
  bigint: () => schema.bigint(),
  boolean: () => schema.boolean(),
  chain: () => schema.chain(text(), schema.minLength(1)),
  chainAsync: () => schema.chainAsync(text()),
  date: () => schema.date(),
  dateRange: () => schema.dateRange(new Date(0), new Date(1)),
  discriminatedUnion: () => schema.discriminatedUnion('kind', { a: schema.object({ kind: schema.literal('a') }) }),
  divisibleBy: () => schema.divisibleBy(2),
  email: () => schema.email(),
  emptyAsOptional: () => schema.emptyAsOptional(text()),
  enumValue: () => schema.enumValue({ A: 'a' }),
  finite: () => schema.finite(),
  futureDate: () => schema.futureDate(),
  integer: () => schema.integer(),
  isoDate: () => schema.isoDate(),
  isoDateTime: () => schema.isoDateTime(),
  isoDuration: () => schema.isoDuration(),
  isoTime: () => schema.isoTime(),
  lazy: () => schema.lazy(() => text()),
  literal: () => schema.literal('a'),
  matches: () => schema.matches(true),
  max: () => schema.max(1),
  maxItems: () => schema.maxItems(1),
  maxLength: () => schema.maxLength(1),
  min: () => schema.min(1),
  minItems: () => schema.minItems(1),
  minLength: () => schema.minLength(1),
  negative: () => schema.negative(),
  nonEmpty: () => schema.nonEmpty(),
  nonZero: () => schema.nonZero(),
  notEmpty: () => schema.notEmpty(),
  nullable: () => schema.nullable(),
  number: () => schema.number(),
  object: () => schema.object({ a: text() }),
  oneOf: () => schema.oneOf(['a']),
  optional: () => schema.optional(text()),
  parseBigInt: () => schema.parseBigInt(),
  parseBool: () => schema.parseBool(),
  parseDate: () => schema.parseDate(),
  parseEnum: () => schema.parseEnum({ A: 'a' }),
  parseISODate: () => schema.parseISODate(),
  parseISODateTime: () => schema.parseISODateTime(),
  parseJSON: () => schema.parseJSON(),
  parseNumber: () => schema.parseNumber(),
  parseString: () => schema.parseString(),
  parseURL: () => schema.parseURL(),
  pastDate: () => schema.pastDate(),
  pattern: () => schema.pattern(/a/),
  phoneNumber: () => schema.phoneNumber(),
  positive: () => schema.positive(),
  precision: () => schema.precision(2),
  refine: () => schema.refine(() => true, 'no'),
  refineAsync: () => schema.refineAsync(holdsLater, 'no'),
  refineAt: () => schema.refineAt('a', () => true, 'no'),
  refineAtAsync: () => schema.refineAtAsync('a', holdsLater, 'no'),
  required: () => schema.required(text()),
  string: () => schema.string(),
  stringEnum: () => schema.stringEnum(['a', 'b']),
  todayOrFuture: () => schema.todayOrFuture(),
  todayOrPast: () => schema.todayOrPast(),
  beforeToday: () => schema.beforeToday(),
  afterToday: () => schema.afterToday(),
  transform: () => schema.transform((value) => value),
  tuple: () => schema.tuple([text()]),
  tupleOf: () => schema.tupleOf(text(), 2),
  union: () => schema.union([text(), schema.number()]),
  unique: () => schema.unique(),
  url: () => schema.url(),
  uuid: () => schema.uuid(),
  when: () => schema.when(() => true, schema.minLength(1)),
  whenAsync: () => schema.whenAsync(() => true, schema.minLength(1)),
  withParts: () => schema.withParts(text(), { kind: 'value' }),
};
// The exports of the schema entry that return no validator
const others = [
  'ROOT_ERROR_KEY',
  '_getAbortEarly',
  '_withAbortEarly',
  'dayOf',
  'decodeResult',
  'formatErrors',
  'is',
  'isDate',
  'isObjectRecord',
  'isPlainObject',
  'partsOf',
  'timeOf',
  'toStandardSchema',
  'validate',
  'validateAndFormatResult',
];
// A new export fails here until it is placed in one of the two
assert.deepStrictEqual([...Object.keys(builds), ...others].toSorted(), Object.keys(schema).toSorted());

// Validators that no export returns on its own, or that are built another way
const more = {
  'literal() of an object': () => schema.literal({}),
  'withParts() around a named function of two parameters': () =>
    schema.withParts(
      function debounced(value, path) {
        return text()(value, path);
      },
      { kind: 'wrapper', inner: text() },
    ),
  'withParts() around an async validator': () => schema.withParts(schema.chainAsync(text()), { kind: 'value' }),
  'the validator said for a field that is a getter': () =>
    schema.partsOf(
      schema.object({
        get a() {
          return text();
        },
      }),
    ).fields.a,
  'the validator said for a variant that is a getter': () =>
    schema.partsOf(
      schema.discriminatedUnion('kind', {
        get a() {
          return schema.object({ kind: schema.literal('a') });
        },
      }),
    ).variants.a,
};
const wrong = Object.entries({ ...builds, ...more }).flatMap(([built, build]) => {
  const { name, length } = build();
  return name === '' && length === 1 ? [] : [`${built}: name ${JSON.stringify(name)}, length ${length}`];
});
assert.deepStrictEqual(wrong, [], 'a validator has a name, or a length other than 1');

// Both tests take an object literal another realm made, and no list or Date from one: they read the tag and the
// prototype, not this realm's Object.
for (const isIt of [schema.isObjectRecord, schema.isPlainObject]) {
  assert.equal(isIt(runInNewContext('({ name: "Ada" })')), true);
  assert.equal(isIt(runInNewContext('[]')), false);
  assert.equal(isIt(runInNewContext('new Date(0)')), false);
}

// Under Node, process.env is no plain object: its prototype is one of Node's own. It is a record, as a class
// instance is. Under Bun it is plain, so only this run sees the difference.
assert.equal(schema.isObjectRecord(process.env), true);
assert.equal(schema.isPlainObject(process.env), false);

// A copy an ask kept of a list or a record lives no longer than the validator that asked: the list or the record it
// read keeps none. Checked here and not in `bun test`: Bun's collector reads the stack as it is, so it can keep any
// object alive a while, where Node's collects what nothing holds.
setFlagsFromString('--expose-gc');
const collect = runInNewContext('gc');
setFlagsFromString('--no-expose-gc');
const heldBy = (said) => said.fields ?? said.variants ?? said.members ?? said.items ?? said.steps;
{
  const text = schema.string();
  // A list or a record of its own for each validator, read again after collecting, so it is alive then and nothing
  // another validator read keeps a copy
  const given = {
    union: [text, schema.number()],
    tuple: [text, schema.number()],
    object: { a: text, b: schema.number() },
    discriminatedUnion: { a: schema.object({}), b: schema.object({}) },
    withParts: [text, schema.number()],
  };
  // Built and asked in a function of their own, so nothing here holds the validators
  const copies = (() =>
    [
      schema.union(given.union),
      schema.tuple(given.tuple),
      schema.object(given.object),
      schema.discriminatedUnion('k', given.discriminatedUnion),
      schema.withParts(text, { kind: 'union', members: given.withParts }),
      // A chain's list of steps is its own, so these two show only that nothing else holds a chain's copy: they can't
      // tell a copy kept in the validator from one kept by its list
      schema.chain(text, text),
      schema.chainAsync(text, text),
    ].map((validator) => new WeakRef(heldBy(schema.partsOf(validator)))))();
  // A WeakRef keeps what it was made with alive until the job that made it ends
  await new Promise((resolve) => setTimeout(resolve, 0));
  collect();
  assert.deepStrictEqual(
    copies.map((copy) => copy.deref() === undefined),
    [true, true, true, true, true, true, true],
    'a copy an ask kept outlives the validator that asked',
  );
  assert.deepStrictEqual(
    Object.values(given).map((read) => Object.keys(read).length),
    [2, 2, 2, 2, 2],
  );
}

// What a validator's key read directly built is held until this copy's next call, and no longer: a call that returns
// as it starts lets it go, and so does a call whose parts, found under the key as a value, hold a getter that reads a
// key directly
{
  const PARTS = Symbol.for('@railway-ts/pipelines/parts');
  const readDirectly = () => new WeakRef(Reflect.get(schema.union([schema.string(), schema.number()]), PARTS));
  const calls = [
    ['a call whose budget is spent', () => schema.partsOf(schema.string(), { left: 0 })],
    ['a call given no function', () => schema.partsOf(5)],
    ['a call to a function that says nothing', () => schema.partsOf(() => {})],
  ];
  for (const [call, ends] of calls) {
    const directly = readDirectly();
    ends();
    await new Promise((resolve) => setTimeout(resolve, 0));
    collect();
    assert.equal(directly.deref(), undefined, `${call} holds what a key read directly built`);
  }
  let directly;
  const members = [schema.string()];
  Object.defineProperty(members, 1, {
    enumerable: true,
    get: () => {
      directly = readDirectly();
      return schema.number();
    },
  });
  schema.partsOf(Object.defineProperty((input) => input, PARTS, { value: { kind: 'union', members } }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  collect();
  assert.equal(directly.deref(), undefined, 'parts under the key as a value hold what a key read directly built');
}

// The date test and the time read, under Node: a Date from another realm, and one under a clock fake that replaces
// Date with a plain function
{
  const fromAnotherRealm = runInNewContext('new Date(86400000)');
  assert.equal(schema.isDate(fromAnotherRealm), true);
  assert.equal(schema.timeOf(fromAnotherRealm), 86_400_000);
  assert.equal(schema.dayOf(fromAnotherRealm), '1970-01-02');
  assert.equal(schema.isDate(Object.create(Date.prototype)), false);
  assert.ok(Number.isNaN(schema.timeOf(86_400_000)));
  const RealDate = Date;
  const real = new RealDate(86_400_000);
  globalThis.Date = function FakeDate() {
    return new RealDate(0);
  };
  try {
    assert.equal(schema.isDate(real), true);
    assert.equal(schema.timeOf(real), 86_400_000);
    assert.equal(schema.dayOf(real), '1970-01-02');
    assert.equal(schema.date()(real).ok, true);
    assert.equal(schema.timeOf(schema.parseISODate()('1970-01-02').value), 86_400_000);
  } finally {
    globalThis.Date = RealDate;
  }
}

/** Runs `check` with the process's time zone set to `zone`, and puts the one before back, unset if it was. */
const inZone = (zone, check) => {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    check();
  } finally {
    // Unset, then set again if it was: setting it to undefined would set the text 'undefined'
    delete process.env.TZ;
    if (before !== undefined) process.env.TZ = before;
  }
};

// Which day a Date stands for, under Node: a Date at midnight UTC is that day in every time zone, any other is a moment
// counted as its local day, todayOrFuture() given a time zone reads today there through Intl, its aliases included, an
// offset Intl takes throws, and the booking recipe takes today west of UTC
{
  const zone = process.env.TZ;
  const RealDate = Date;
  process.env.TZ = 'Asia/Tokyo';
  try {
    assert.equal(schema.dayOf(new Date('2024-03-15')), '2024-03-15');
    assert.equal(schema.dayOf(new Date(2024, 2, 15)), '2024-03-15');
    assert.equal(schema.dayOf(new Date('2024-03-15T20:00:00.000Z')), '2024-03-16');
    // 22:00 on 15 March in Chicago, 16 March in Tokyo
    const now = new RealDate('2024-03-16T03:00:00.000Z');
    globalThis.Date = function FakeDate() {
      return now;
    };
    try {
      const booking = schema.chain(schema.parseDate(), schema.todayOrFuture());
      assert.equal(booking('2024-03-16').ok, true);
      assert.equal(booking('2024-03-15').ok, false);
      for (const timeZone of ['America/Chicago', 'US/Central']) {
        const inChicago = schema.chain(schema.parseDate(), schema.todayOrFuture(undefined, { timeZone }));
        assert.equal(inChicago('2024-03-15').ok, true, timeZone);
        assert.equal(inChicago('2024-03-14').ok, false, timeZone);
      }
      for (const timeZone of ['Mars/Olympus', '+05:30', '-23:59']) {
        assert.throws(() => schema.todayOrFuture(undefined, { timeZone }), RangeError, timeZone);
        assert.throws(() => schema.beforeToday(undefined, { timeZone }), RangeError, timeZone);
      }
      // The day checks compare days: in Tokyo, 16 March is today, neither before nor after it
      const birthDate = schema.chain(schema.parseDate(), schema.todayOrPast());
      assert.equal(birthDate('2024-03-16').ok, true);
      assert.equal(birthDate('2024-03-17').ok, false);
      assert.equal(schema.chain(schema.parseDate(), schema.beforeToday())('2024-03-16').ok, false);
      assert.equal(schema.chain(schema.parseDate(), schema.afterToday())('2024-03-16').ok, false);
      assert.equal(
        schema.chain(schema.parseDate(), schema.afterToday(undefined, { timeZone: 'America/Chicago' }))('2024-03-16')
          .ok,
        true,
      );
      // Where the check runs in Chicago, today is still 15 March: the booking recipe takes it, where 0.10.0 refused it
      process.env.TZ = 'America/Chicago';
      assert.equal(booking('2024-03-15').ok, true);
      assert.equal(booking('2024-03-14').ok, false);
    } finally {
      globalThis.Date = RealDate;
    }
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
}

// On a server in UTC, dateRange() and dayOf() read a moment's day in the time zone given, as the day checks do
inZone('UTC', () => {
  // Midnight on 15 March in Tokyo, a date picker's toDate() there
  const sent = new Date('2024-03-14T15:00:00.000Z');
  const tokyo = { timeZone: 'Asia/Tokyo' };
  assert.equal(schema.dayOf(sent), '2024-03-14');
  assert.equal(schema.dayOf(sent, tokyo), '2024-03-15');
  assert.equal(schema.dateRange(new Date('2024-03-15'), new Date('2024-03-20'))(sent).ok, false);
  assert.equal(schema.dateRange(new Date('2024-03-15'), new Date('2024-03-20'), undefined, tokyo)(sent).ok, true);
  for (const timeZone of ['Mars/Olympus', '+05:30']) {
    assert.throws(() => schema.dayOf(sent, { timeZone }), RangeError, timeZone);
    assert.throws(() => schema.dateRange(sent, sent, undefined, { timeZone }), RangeError, timeZone);
  }
});

// parseDate() reads text by its own rule under Node: what a Date writes of itself reads back west and east of UTC, a
// day is midnight UTC, a datetime that names no zone is local time, and text each engine reads its own way fails
for (const timeZone of ['America/Chicago', 'Asia/Kolkata']) {
  inZone(timeZone, () => {
    const made = new Date(Date.UTC(2026, 11, 15, 1, 30));
    for (const text of [made.toString(), made.toUTCString(), made.toISOString(), '2026-12-14T19:30:00-06:00']) {
      assert.equal(schema.parseDate()(text).value?.getTime(), made.getTime(), `${timeZone} ${text}`);
    }
    assert.equal(schema.parseDate()('2026-12-14').value?.getTime(), Date.UTC(2026, 11, 14), timeZone);
    assert.equal(
      schema.parseDate()('2026-12-14T19:30').value?.getTime(),
      new Date(2026, 11, 14, 19, 30).getTime(),
      timeZone,
    );
    for (const text of ['2026-02-30', 'nope 1', '1', '01/02/2026', 'May 15 2021', '2026-12-14 19:30:00', '2026']) {
      assert.equal(schema.parseDate()(text).ok, false, `${timeZone} ${text}`);
    }
  });
}

// Under Node, a value nested deep enough to run the stack out fails with an error at a path of 500 keys, as data a
// sender nests would: the docs' category schema on JSON nested 2,000 levels, 50.8 KB, threw a RangeError before
{
  let categoryChildren;
  const category = schema.object({
    name: schema.required(schema.string()),
    get children() {
      return (categoryChildren ??= schema.required(schema.array(category)));
    },
  });
  const levels = 2000;
  const body = '{"name":"a","children":['.repeat(levels) + '{"name":"a","children":[]}' + ']}'.repeat(levels);
  const deepest = Array.from({ length: 250 }, () => ['children', '0']).flat();
  assert.deepStrictEqual(
    schema.validate(JSON.parse(body), category),
    result.err([{ path: deepest, message: 'Nested too deep: 500 keys or more' }]),
  );
}

console.log('package runtime checks passed');
