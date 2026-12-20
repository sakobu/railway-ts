import { describeAs } from '../internal/own';
import { pathOf } from '../internal/paths';

import { isPrimitive } from './plain';

import type { At } from '../internal/paths';
import type { Result } from '../result';
import type { AsyncValidator, MaybeAsyncValidator, ValidationError, Validator } from './core';

/**
 * A check of one value the library just built, which its marker registers as `own()` registers one: it takes its path
 * as a link, and gives its errors as a list, now or later. Typed by what it takes and what it answers, so the function written in the call
 * takes the type of its value from where it is returned.
 */
type Check<I, A extends Result<unknown, ValidationError[]> | Promise<Result<unknown, ValidationError[]>>> = (
  value: I,
  at?: At,
) => A;

/** A validator another one is made of, whatever it takes and returns. */
type Part = MaybeAsyncValidator<never, unknown>;

/** A validator that takes anything, as an object's field or a tuple's item does: it can be called directly. */
type FieldPart = MaybeAsyncValidator<unknown, unknown>;

/**
 * What a validator says about itself: which combinator built it, and the validators that combinator was given.
 * `kind` is the combinator's name, but for `tupleOf`, which says an `array` with a `length`, and `chainAsync`, which
 * says a `chain`.
 *
 * A validator that checks one value says `value`: `string()`, `parseNumber()`, `literal()` of a primitive and the like.
 * One that every value of another kind fails says the kind it takes, `takes` ({@link ValueKind}), and one that takes
 * only fixed values says them, `values`: `literal()` and `matches()` of a primitive, the one they take, and `oneOf()`
 * and `stringEnum()` of primitives, the values their list holds, read by its indexes each time they are asked, as they
 * read it each time they run (a list that holds an object, a list or a function makes `oneOf()` say nothing, as
 * `literal()` of one says nothing). Each kind is said by one frozen object, and so is a check of one value that says
 * neither, such as `parseNumber()`, which takes a string or a number. A validator that {@link withParts} built around a function of your own, such as one that debounces a schema,
 * says what you gave it: `wrapper` for a function that runs another validator. `lazy()` says `wrapper` too, with what
 * its `get` gives when it is asked.
 *
 * What `object()`, `discriminatedUnion()`, `union()`, `tuple()`, `chain()` and `chainAsync()` say is read from the
 * record or the list they were given each time they are asked, as they read it each time they run, so it is what they
 * run then: a field added to the record after the schema was built is said from then on. The `fields` of an `object`
 * and the `variants` of a `discriminatedUnion` are records with no prototype, so `fields[key]` and `key in fields`
 * answer for the schema's own fields only: `fields['constructor']` is undefined unless the schema has a field named so.
 * They hold the keys `Object.keys` gives of the record, each entry read once as it is asked, so a getter runs then, as
 * it does each time the schema runs. An entry that is `undefined`, `null` or otherwise falsy, which the schema skips
 * when it runs, is left out, and so is the key of a getter while it gives one. A schema that names itself through
 * `lazy()` or a getter says parts that lead back to it: a walk over everything it says needs a bound of its own.
 *
 * A validator that says nothing has no parts. These say nothing: a rule such as `minLength()`, which is a step of a
 * chain, but for one that every value of another kind fails, such as `integer()`, which says the kind it takes;
 * `parseJSON()`; a `literal()` of an object, an array or a function; `parseString()`; a combinator given what the
 * types reject in place of the list, the record or the one validator it takes, such as `union(5)`, or as an entry of
 * that list or record, such as `union([5])` or `object({ a: 5 })`, since parts name validators only (but for an entry
 * `object()` and `discriminatedUnion()` skip, which is left out); a combinator whose list or record throws as it is
 * read, while it throws (a getter that names a schema that isn't there yet, a Proxy whose trap throws); a validator of
 * your own; a `lazy()` whose `get` throws as it is asked, or gives something that is no validator; and a schema from
 * another library.
 */
export type SchemaParts =
  | { readonly kind: 'object'; readonly fields: Readonly<Record<string, FieldPart>>; readonly strict: boolean }
  | {
      readonly kind: 'array';
      readonly item: Part;
      /**
       * Set only by `tupleOf`: the exact length of the array, which is `n` for `tupleOf(item, n)`. It is 0 as well when
       * `n` is no valid array length, which no array has. `array(item)` says no length: it takes any.
       */
      readonly length?: number;
    }
  | { readonly kind: 'tuple'; readonly items: readonly FieldPart[] }
  | { readonly kind: 'union'; readonly members: readonly Part[] }
  | { readonly kind: 'discriminatedUnion'; readonly field: string; readonly variants: Readonly<Record<string, Part>> }
  | { readonly kind: 'required' | 'optional' | 'emptyAsOptional' | 'wrapper'; readonly inner: Part }
  | { readonly kind: 'chain'; readonly steps: readonly Part[] }
  | {
      readonly kind: 'value';
      /** The kind every value it takes is: every value of another kind fails it ({@link ValueKind}). */
      readonly takes?: ValueKind;
      /**
       * The values it takes, compared as `includes` compares them: `NaN` matches `NaN`, and `0` matches `-0`. For
       * `oneOf()` and `stringEnum()`, the values their list holds, read by its indexes: a list with an `includes` of
       * its own may take others, which is why a union decides such a check by running it, and reads the list of a
       * member it decides so only for a value the check fails.
       */
      readonly values?: readonly ValuePrimitive[];
    };

/**
 * A kind of value a check of one value can say it takes, each told as the checks that say it tell it: `typeof` for
 * `'string'`, `'number'`, `'boolean'` and `'bigint'`, `=== null` for `'null'`, and `isDate` for `'date'`. A check says
 * one when every value of another kind fails it, a value of no kind included, such as `undefined` or a plain object; a
 * value of its kind can still fail it, as `NaN` fails `number()` and an invalid `Date` fails `date()`.
 *
 * - `'string'`: `string()`, `stringEnum()`, `isoDate()`, `parseISODate()`, `parseISODateTime()`, `parseURL()`
 * - `'number'`: `number()`, `integer()`, `finite()`
 * - `'boolean'`: `boolean()`
 * - `'bigint'`: `bigint()`
 * - `'null'`: `nullable()`
 * - `'date'`: `date()`, `dateRange()`, `pastDate()`, `futureDate()`, `todayOrFuture()`, `todayOrPast()`,
 *   `beforeToday()`, `afterToday()`
 *
 * and `literal()` and `matches()` of a value of one of these kinds.
 */
export type ValueKind = 'string' | 'number' | 'boolean' | 'bigint' | 'null' | 'date';

/** A value a check of one value can say it takes alone ({@link SchemaParts}): a primitive. */
export type ValuePrimitive = string | number | boolean | bigint | null | undefined | symbol;

/** What a check of one value says. */
type ValueParts = Extract<SchemaParts, { kind: 'value' }>;

/** From the global registry, so a second copy of the package still reads the parts another copy set. */
const PARTS = Symbol.for('@railway-ts/pipelines/parts');

/** What a validator that checks one value and says no kind or values says, `parseNumber()` and the like: one object. */
export const VALUE: ValueParts = /* @__PURE__ */ Object.freeze({ kind: 'value' });

/** What every check of one value that takes strings only says, and no values: this one frozen object. */
export const TAKES_STRING: ValueParts = /* @__PURE__ */ Object.freeze({ kind: 'value', takes: 'string' });

/** What every check of one value that takes numbers only says, and no values: this one frozen object. */
export const TAKES_NUMBER: ValueParts = /* @__PURE__ */ Object.freeze({ kind: 'value', takes: 'number' });

/** What every check of one value that takes booleans only says, and no values: this one frozen object. */
export const TAKES_BOOLEAN: ValueParts = /* @__PURE__ */ Object.freeze({ kind: 'value', takes: 'boolean' });

/** What every check of one value that takes bigints only says, and no values: this one frozen object. */
export const TAKES_BIGINT: ValueParts = /* @__PURE__ */ Object.freeze({ kind: 'value', takes: 'bigint' });

/** What every check of one value that takes `null` only says, and no values: this one frozen object. */
export const TAKES_NULL: ValueParts = /* @__PURE__ */ Object.freeze({ kind: 'value', takes: 'null' });

/** What every check of one value that takes `Date`s only says, and no values: this one frozen object. */
export const TAKES_DATE: ValueParts = /* @__PURE__ */ Object.freeze({ kind: 'value', takes: 'date' });

/**
 * Records on a validator that checks one value, as it is built, what it says, {@link VALUE} or the object of the kind it
 * takes, such as {@link TAKES_STRING}, and registers it with that for the library's own ({@link describeAs}). It
 * reaches nothing else of this module, so a bundle that imports only such validators leaves out what reads parts. Other
 * parts are recorded by {@link mark}, {@link markAsked}, {@link markFixed} and {@link markValuesAsked}; a validator that
 * says nothing, such as `literal()` of an object, isn't marked.
 *
 * The function is never written as the value of a `const`: a function written so takes the `const`'s name, and a
 * validator has none.
 *
 * Not part of the package's API: {@link withParts} is.
 *
 * @param validator - The function the combinator just built
 * @param said - What it says: {@link VALUE}, or one of the objects above for the kind it takes. Given at each call, and
 * not by default, so a bundle of a check of one kind holds that kind's object alone
 * @returns The same function
 */
export const markValue = <I, A extends Result<unknown, ValidationError[]>>(
  validator: Check<I, A>,
  said: ValueParts,
): Check<I, A> => {
  describeAs(validator, said, false);
  return Object.defineProperty(validator, PARTS, { value: said });
};

/**
 * Records on a check of one kind, as {@link markValue} does, that it says the kind it takes, and registers it with that
 * for the library's own, as a check that takes every value of its kind and hands it on as it is: `string()`,
 * `number()`, `boolean()` and `bigint()`, and no other, so a union reads a chain past it. A parser that says a kind, such
 * as `parseISODate()`, hands on another value, and is marked by `markValue`.
 *
 * Not part of the package's API.
 *
 * @param validator - The function the combinator just built
 * @param said - The object of the kind it takes, such as {@link TAKES_STRING}
 * @returns The same function
 */
export const markKind = <I, A extends Result<unknown, ValidationError[]>>(
  validator: Check<I, A>,
  said: ValueParts,
): Check<I, A> => {
  describeAs(validator, said, true);
  return Object.defineProperty(validator, PARTS, { value: said });
};

/**
 * The kind a primitive is, as a check of one value says it ({@link ValueKind}), or undefined for `undefined` and a
 * symbol, which are of none.
 */
const kindOf = (value: ValuePrimitive): ValueKind | undefined => {
  if (value === null) return 'null';
  const type = typeof value;
  return type === 'string' || type === 'number' || type === 'boolean' || type === 'bigint' ? type : undefined;
};

/**
 * What a check of one value says of the values it takes, and their kind when it says one: a kind that is undefined is
 * left out, as the parts a check says have no `takes` then.
 *
 * @param takes - The kind every value it takes is, or undefined
 * @param values - The values it takes
 * @returns What it says
 */
const valueParts = (takes: ValueKind | undefined, values: readonly ValuePrimitive[]): ValueParts =>
  takes === undefined ? { kind: 'value', values } : { kind: 'value', takes, values };

/**
 * Records on a check that takes one fixed value, as `literal()` and `matches()` do, that it says that value and the kind
 * it is, when it is a primitive: a new frozen object, made once, which {@link partsOf} gives at each ask, as it was read
 * by the rule as it was made. A check of an object, a list or a function, which matches by reference, says nothing, and
 * is returned unmarked.
 *
 * Not part of the package's API.
 *
 * @param validator - The function the combinator just built
 * @param value - The one value it takes
 * @returns The same function
 */
export const markFixed = <I, A extends Result<unknown, ValidationError[]>>(
  validator: Check<I, A>,
  value: unknown,
): Check<I, A> => {
  if (!isPrimitive(value)) return validator;
  const takes = kindOf(value);
  const values = Object.freeze([value]);
  const said = Object.freeze(valueParts(takes, values));
  describeAs(validator, said, false);
  // Its one value spent from the budget of the ask, as reading a list of values spends one for each
  return Object.defineProperty(validator, PARTS, { get: () => (lastAnswer = spend(budgetNow, 1) ? said : undefined) });
};

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null;

/** Whether a member is a validator. What it returns is checked where it is called. */
const isPart = (value: unknown): value is Part => typeof value === 'function';

/** Whether an entry of a list of validators is one: what {@link listOf} reads such a list by. */
const isPartOf = <T>(entry: T | undefined): entry is T => isPart(entry);

/** Whether a member is a list. Its entries are read by {@link listOf}. */
const isListOf = <T>(value: unknown): value is readonly T[] => Array.isArray(value);

/** Whether a member is a record. Its entries are read by {@link recordOf}. */
const isRecordOf = <T>(value: unknown): value is Record<string, T> => isObject(value);

/** What a record gave at an ask: each key and its entry, in the order read, and the frozen copy made of them. */
type RecordSaid = { readonly entries: readonly (readonly [string, unknown])[]; readonly copy: object };

/**
 * What a validator's last ask said of its list or its record, kept for its next ask ({@link markAsked}). It lives as
 * long as the validator does, and holds the entries that ask read until the next one. Both members are its own from
 * the start, so neither is read from `Object.prototype`, whatever has been set there.
 */
type Memo = { list: readonly unknown[] | undefined; record: RecordSaid | undefined };

/**
 * Where an ask keeps the copy it makes of a list or a record, for the next ask to return while what it reads there is
 * the same: in the memo of the validator that asked ({@link Memo}), or by the list or the record read (`true`), for
 * parts found under the key as a value, which have no memo of their own.
 */
type Keep = Memo | true;

/**
 * How much {@link partsOf} may still read, for code that walks what a schema says and needs a bound on its work: a
 * schema says what it is made of when it is asked, so it can come to name itself, and a list or a record in it can
 * build new validators each time it is read. Pass the same budget to every call it should bound. Each call spends one
 * for the validator it is given, one for each index of a list it reads, the one whose entry ends the read included, and
 * one for each key `Object.keys` gives of a record, every key, before its first entry is read, whether an entry is
 * kept, left out as falsy, or ends the read. A call that would spend more than is `left` reads no further, sets `left`
 * to 0 and returns undefined. So every call made once it is spent says nothing, and so does a call under way whose
 * getter spends it while the call has more of its own to pay for, such as an index of its list; one with nothing more
 * to pay for reads on and says what it read, as a record does, whose keys are all paid for before its first entry is
 * read. A record with more keys than are left isn't read at all, so no getter in it runs. What a getter reads during a
 * call, by `partsOf` with the same budget or by reading a validator's key, is spent from it too. `partsOf` writes what
 * is left to `left`, so a budget it can't write, such as a frozen one, lets the `TypeError` out as the call starts.
 *
 * A budget is for one walk. It lists a record's keys once: a later read of that record on the same budget takes the
 * keys from the first, still spends one for each, and still reads every entry, so a getter in it runs on each read. So
 * a walk costs its budget and one `Object.keys` for each record it reads, however many keys of its own a record holds
 * that `Object.keys` steps over, such as ones set not enumerable and symbols. A key added to a record after a budget
 * listed it isn't seen on that budget, so a budget kept after its walk doesn't see one; a new walk takes a new budget.
 * A budget whose `left` is `Infinity` bounds nothing, and lists the keys on every read.
 *
 * @example
 * // At most 100,000 validators and entries, however the schema reads
 * const budget: PartsBudget = { left: 100_000 };
 * const parts = partsOf(schema, budget);
 */
export type PartsBudget = { left: number };

/**
 * Spends `cost` of a budget, or nothing when there is none: whether the read may go on. A budget that can't pay is
 * spent whole, so no later read goes on either.
 */
const spend = (budget: PartsBudget | undefined, cost: number): boolean => {
  if (budget === undefined) return true;
  if (budget.left >= cost) {
    budget.left -= cost;
    return true;
  }
  budget.left = 0;
  return false;
};

/**
 * The budget of the {@link partsOf} call under way, for the getter it runs ({@link markAsked}) to read by. `partsOf`
 * puts its own here for the whole call, as it reads the key and the parts it finds there, and puts back what was
 * here as the call ends, so a call made from a getter in a list reads by its own budget, and the call around it by its
 * own again.
 */
let budgetNow: PartsBudget | undefined;

/**
 * For each list read at an ask of parts found under the key as a value, the frozen copy that ask made of it. A
 * WeakMap, so a copy lives as long as its list does.
 */
const listsSaid = new WeakMap<object, readonly unknown[]>();

/**
 * When a combinator's run reads the length of its list: before each index, as `union` and `chain` do, or once as it
 * starts, as `tuple` does. Its parts are read by the same rule ({@link listOf}).
 */
type LengthRead = 'each' | 'once';

/**
 * A list of validators read as its combinator reads it when it runs: the entry at each index from 0 up, each read
 * once, and the length as `lengthRead` says. No method of the list is called, so a list with an iterator or an
 * `entries` of its own is read by its indexes. A frozen copy, or `false` when an entry is no validator, a hole
 * included: no index after it is read, and such a list says nothing, however long it is. So it is `false` when the
 * budget can't pay for the next index ({@link PartsBudget}). A check's list of values is read the same way, `isEntry`
 * being what an entry must be, a primitive, so that a hole is read as `undefined`, as `includes` reads it.
 *
 * When every entry read is the one the last ask read at its index (`Object.is`, so `NaN` is `NaN`), and the list is as
 * long as it was, the copy that ask made is returned: freezing a list costs more than reading it on some engines.
 * Otherwise the copy is a new one, and the entries that matched are taken from the last copy, so no entry is read
 * twice. The copy is kept where `keep` says ({@link Keep}).
 */
const listOf = <T>(
  list: readonly T[],
  lengthRead: LengthRead,
  keep: Keep,
  budget: PartsBudget | undefined,
  isEntry: (entry: T | undefined) => entry is T = isPartOf,
): readonly T[] | false => {
  let said: unknown;
  if (keep === true) said = listsSaid.get(list);
  else said = keep.list;
  const last = isListOf<T>(said) ? said : undefined;
  const lengthAtStart = lengthRead === 'once' ? list.length : undefined;
  // Undefined while every entry read is the last copy's at its index
  let copy: T[] | undefined;
  let index = 0;
  for (; index < (lengthAtStart ?? list.length); index += 1) {
    if (!spend(budget, 1)) return false;
    // An entry taken out of a list read once is undefined here: no validator, and, in a list of values, the value
    // `undefined`, as `includes` reads a hole
    // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
    const entry = list[index];
    if (!isEntry(entry)) return false;
    if (copy === undefined) {
      // eslint-disable-next-line security/detect-object-injection -- an index the last copy holds: no prototype is read
      if (last !== undefined && index < last.length && Object.is(last[index], entry)) continue;
      copy = last?.slice(0, index) ?? [];
    }
    copy.push(entry);
  }
  if (copy === undefined) {
    if (last?.length === index) return last;
    copy = last?.slice(0, index) ?? [];
  }
  const fresh = Object.freeze(copy);
  if (keep === true) listsSaid.set(list, fresh);
  else keep.list = fresh;
  return fresh;
};

/**
 * A record with no prototype, to copy validators into: a key it doesn't hold reads as undefined however it is spelled,
 * and a key named `__proto__` is one of its own.
 */
const bareRecord = <T>(): Record<string, T> => {
  // Object.create's result is typed `any`, which the compiler doesn't check, so it is read as unknown and checked to be
  // an object. It always is one, with no prototype.
  const bare: unknown = Object.create(null);
  return isRecordOf<T>(bare) ? bare : {};
};

/**
 * For each record read at an ask of parts found under the key as a value, what it gave then ({@link RecordSaid}), as
 * {@link listsSaid} keeps a list's copy.
 */
const recordsSaid = new WeakMap<object, RecordSaid>();

/**
 * For each budget, the keys {@link keysOf} gave of each record read on it, so a walk lists a record's keys once
 * ({@link PartsBudget}). Keyed weakly, so a budget dropped, as a walk's is when it ends, takes them with it.
 */
const keysRead = new WeakMap<PartsBudget, WeakMap<object, readonly string[]>>();

/**
 * The keys `Object.keys` gives of a record, listed once for each budget: a later read of the record on the same budget
 * reuses them, so a record shared by many members costs one listing in a walk, however many keys of its own it holds
 * that `Object.keys` steps over. With no budget, or one whose `left` is `Infinity`, which bounds nothing, they are
 * listed on every read.
 */
const keysOf = (record: object, budget: PartsBudget | undefined): readonly string[] => {
  if (budget === undefined || budget.left === Infinity) return Object.keys(record);
  let read = keysRead.get(budget);
  if (read === undefined) {
    read = new WeakMap();
    keysRead.set(budget, read);
  }
  let keys = read.get(record);
  if (keys === undefined) {
    keys = Object.keys(record);
    read.set(record, keys);
  }
  return keys;
};

/**
 * A record of validators read as `object()` and `discriminatedUnion()` read it when they run: the keys `Object.keys`
 * gives, each entry read once with the record as its receiver, so a getter runs. An entry they skip, which is one that
 * is `undefined`, `null` or otherwise falsy, is left out. A frozen copy with no prototype ({@link bareRecord}), or
 * `false` when an entry is something else that is no validator, or when the budget can't pay for every key
 * ({@link PartsBudget}), and then no entry is read.
 *
 * When the keys kept and their entries are the ones the last ask read, in the same order, the copy that ask made is
 * returned, as {@link listOf} returns its last copy. They are compared with the entries that ask kept beside its copy,
 * so the copy itself isn't read. The copy is kept where `keep` says ({@link Keep}).
 */
const recordOf = <T>(
  record: Readonly<Record<string, T>>,
  keep: Keep,
  budget: PartsBudget | undefined,
): Readonly<Record<string, T>> | false => {
  let said: RecordSaid | undefined;
  if (keep === true) said = recordsSaid.get(record);
  else said = keep.record;
  const lastEntries = said !== undefined && isListOf<readonly [string, T]>(said.entries) ? said.entries : undefined;
  const lastCopy = said !== undefined && isRecordOf<T>(said.copy) ? said.copy : undefined;
  // Undefined while every key kept, and its entry, is the last ask's at its place
  let entries: (readonly [string, T])[] | undefined;
  let kept = 0;
  const keys = keysOf(record, budget);
  if (!spend(budget, keys.length)) return false;
  for (const key of keys) {
    // eslint-disable-next-line security/detect-object-injection -- a key Object.keys gives
    const entry = record[key];
    if (!entry) continue;
    if (!isPart(entry)) return false;
    if (entries === undefined) {
      // eslint-disable-next-line security/detect-object-injection -- an index lastEntries holds: no prototype is read
      const last = lastEntries !== undefined && kept < lastEntries.length ? lastEntries[kept] : undefined;
      if (last?.[0] === key && last[1] === entry) {
        kept += 1;
        continue;
      }
      entries = lastEntries?.slice(0, kept) ?? [];
    }
    entries.push([key, entry]);
    kept += 1;
  }
  if (entries === undefined) {
    if (lastCopy !== undefined && lastEntries?.length === kept) return lastCopy;
    entries = lastEntries?.slice(0, kept) ?? [];
  }
  const copy = bareRecord<T>();
  // eslint-disable-next-line security/detect-object-injection -- keys Object.keys gave, on a record with no prototype
  for (const [key, entry] of entries) copy[key] = entry;
  const fresh = Object.freeze(copy);
  if (keep === true) recordsSaid.set(record, { entries, copy: fresh });
  else keep.record = { entries, copy: fresh };
  return fresh;
};

/**
 * Every kind this copy of the package knows. A kind added to or taken from {@link SchemaParts} fails to compile here.
 */
const KINDS: Readonly<Record<SchemaParts['kind'], true>> = {
  object: true,
  array: true,
  tuple: true,
  union: true,
  discriminatedUnion: true,
  required: true,
  optional: true,
  emptyAsOptional: true,
  wrapper: true,
  chain: true,
  value: true,
};

const isKind = (kind: string): kind is SchemaParts['kind'] => Object.hasOwn(KINDS, kind);

/**
 * What a check of one value that takes each kind, and says no values, says: one frozen object a kind. A kind added to
 * or taken from {@link ValueKind} fails to compile here.
 */
const VALUES_TAKING: Readonly<Record<ValueKind, ValueParts>> = {
  string: TAKES_STRING,
  number: TAKES_NUMBER,
  boolean: TAKES_BOOLEAN,
  bigint: TAKES_BIGINT,
  null: TAKES_NULL,
  date: TAKES_DATE,
};

const isValueKind = (kind: unknown): kind is ValueKind =>
  typeof kind === 'string' && Object.hasOwn(VALUES_TAKING, kind);

/** What is under a key of a body. The parts sit under a global key, so a body can hold anything. */
const read = (body: object, key: string): unknown => Reflect.get(body, key);

/**
 * What is under an optional member's key of a body: read once, wherever it lives, as {@link read} reads, but while
 * `Object.prototype` holds the key, only as the body's own. A value planted there would be the member of every body
 * that lacks its own, so then nothing else is read: no prototype of the body is looked at, and a getter planted there
 * never runs. `Object.prototype` has no prototype and can't be given one, so `in` there asks only for its own keys, and
 * runs no getter.
 */
const readOptional = (body: object, key: string): unknown =>
  key in Object.prototype && !Object.hasOwn(body, key) ? undefined : read(body, key);

/**
 * The parts of `kind` a body says: the kind and that kind's members, each read once, wherever it lives on the body (an
 * inherited member or a getter counts, but an optional member whose key `Object.prototype` holds counts only as the
 * body's own: {@link readOptional}), and nothing else. False when a member isn't the container its kind's parts must
 * have. It doesn't read the entries of a list or a record: {@link answerOf} reads them. A kind added to or taken from
 * {@link SchemaParts} fails to compile here until its members are read.
 */
const bodyOf = (kind: SchemaParts['kind'], body: object): SchemaParts | false => {
  switch (kind) {
    case 'object': {
      const fields = read(body, 'fields');
      const strict = read(body, 'strict');
      return isRecordOf<FieldPart>(fields) && typeof strict === 'boolean' && { kind, fields, strict };
    }
    case 'array': {
      const item = read(body, 'item');
      const length = readOptional(body, 'length');
      if (!isPart(item)) return false;
      return length === undefined ? { kind, item } : typeof length === 'number' && { kind, item, length };
    }
    case 'tuple': {
      const items = read(body, 'items');
      return isListOf<FieldPart>(items) && { kind, items };
    }
    case 'union': {
      const members = read(body, 'members');
      return isListOf<Part>(members) && { kind, members };
    }
    case 'discriminatedUnion': {
      const field = read(body, 'field');
      const variants = read(body, 'variants');
      return typeof field === 'string' && isRecordOf<Part>(variants) && { kind, field, variants };
    }
    case 'required':
    case 'optional':
    case 'emptyAsOptional':
    case 'wrapper': {
      const inner = read(body, 'inner');
      return isPart(inner) && { kind, inner };
    }
    case 'chain': {
      const steps = read(body, 'steps');
      return isListOf<Part>(steps) && { kind, steps };
    }
    case 'value': {
      // A kind this copy knows, and a list, whose entries answerOf reads. With no values, the one object the library's
      // checks of that kind say, or of no kind
      const takes = readOptional(body, 'takes');
      const values = readOptional(body, 'values');
      if ((takes !== undefined && !isValueKind(takes)) || (values !== undefined && !isListOf<ValuePrimitive>(values))) {
        return false;
      }
      if (values !== undefined) return valueParts(takes, values);
      // eslint-disable-next-line security/detect-object-injection -- a kind VALUES_TAKING holds as its own
      return takes === undefined ? VALUE : VALUES_TAKING[takes];
    }
  }
};

/**
 * The parts something says, when they are parts of a kind this copy knows, with the body that kind has ({@link bodyOf}):
 * the kind and its members, as read, and nothing else. Undefined otherwise.
 */
const readParts = (value: unknown): SchemaParts | undefined => {
  if (!isObject(value)) return undefined;
  const kind = read(value, 'kind');
  if (typeof kind !== 'string' || !isKind(kind)) return undefined;
  return bodyOf(kind, value) || undefined;
};

/**
 * The answer a validator gives for the parts {@link bodyOf} read: frozen, with each list in them read by {@link listOf}
 * and each record by {@link recordOf}, their copies kept where `keep` says, each entry spent from `budget`. `value`
 * with no values is the one object of its kind ({@link VALUE}, {@link TAKES_STRING} and the like). `false` when a list
 * or a record in them has an entry that is no validator, or a list of values one that is no primitive. A kind added to
 * or taken from {@link SchemaParts} fails to compile here until it is covered.
 */
const answerOf = (parts: SchemaParts, keep: Keep, budget: PartsBudget | undefined): SchemaParts | false => {
  switch (parts.kind) {
    case 'object': {
      const fields = recordOf(parts.fields, keep, budget);
      return fields && Object.freeze({ kind: parts.kind, fields, strict: parts.strict });
    }
    case 'tuple': {
      const items = listOf(parts.items, 'once', keep, budget);
      return items && Object.freeze({ kind: parts.kind, items });
    }
    case 'union': {
      const members = listOf(parts.members, 'each', keep, budget);
      return members && Object.freeze({ kind: parts.kind, members });
    }
    case 'discriminatedUnion': {
      const variants = recordOf(parts.variants, keep, budget);
      return variants && Object.freeze({ kind: parts.kind, field: parts.field, variants });
    }
    case 'chain': {
      const steps = listOf(parts.steps, 'each', keep, budget);
      return steps && Object.freeze({ kind: parts.kind, steps });
    }
    case 'array':
    case 'required':
    case 'optional':
    case 'emptyAsOptional':
    case 'wrapper': {
      // The body read from the parts given is a new object, holding the kind's members only
      return Object.freeze(parts);
    }
    case 'value': {
      // Read as the body's own, as bodyOf gave them: a kind or values planted on Object.prototype are none
      const takes = Object.hasOwn(parts, 'takes') ? parts.takes : undefined;
      const given = Object.hasOwn(parts, 'values') ? parts.values : undefined;
      if (given === undefined) return parts;
      // Its length read once, as `includes` reads it
      const values = listOf(given, 'once', keep, budget, isPrimitive);
      return values && Object.freeze(valueParts(takes, values));
    }
  }
};

/**
 * What parts say, read now: the kind and its members ({@link readParts}), then each list and record in them
 * ({@link answerOf}). Undefined when they aren't parts of a kind this copy knows with that kind's body, when a list or
 * a record in them holds something that is no validator, when `budget` can't pay for reading them
 * ({@link PartsBudget}), or when reading them throws. It throws nothing. The copies it makes of a list or a record are
 * kept where `keep` says ({@link Keep}).
 */
const answerNow = (parts: unknown, keep: Keep, budget?: PartsBudget): SchemaParts | undefined => {
  try {
    const said = readParts(parts);
    return (said && answerOf(said, keep, budget)) || undefined;
  } catch {
    return undefined;
  }
};

/**
 * The answer this copy's getter built at its last ask ({@link markAsked}), which {@link partsOf} takes without reading
 * it again when it is what the validator it asked gave. It only ever holds an answer this copy built, which is frozen
 * and was read by the rule, so taking it is right however old it is. `partsOf` clears it as each call ends, whatever
 * the call says, so nothing is held between calls; a key read some other way, by another copy's `partsOf` or directly,
 * leaves its answer here until this copy's next call ends.
 */
let lastAnswer: SchemaParts | undefined;

/**
 * Parts that hold one validator and no list or record, the parts {@link mark} records: what nothing can change after
 * the combinator is built. The kinds are named one by one, so a kind added to {@link SchemaParts} isn't one of them
 * until it is added here, and a combinator that says it with `mark` fails to compile until then. What a check of one
 * value says is recorded by {@link markValue}, {@link markFixed} or {@link markValuesAsked}.
 */
type PartsWithNoList = Extract<
  SchemaParts,
  { kind: 'array' | 'required' | 'optional' | 'emptyAsOptional' | 'wrapper' }
>;

/**
 * Records what a validator says about itself, on the validator, read as it is built: for a combinator of this package,
 * on the function it has just built, when its parts hold the one validator it runs and no list or record: `required()`,
 * `optional()`, `emptyAsOptional()`, `array()` and `tupleOf()`. A validator that checks one value says what it takes,
 * recorded by {@link markValue}, {@link markFixed} or {@link markValuesAsked}. A combinator whose parts hold a list or a
 * record reads them when asked
 * ({@link markAsked}). {@link partsOf} reads what `mark` records again at each ask, as it reads any parts it
 * finds under the key as a value.
 *
 * Given parts that can't be read, such as a wrapper of something that is no validator, which the types reject, the
 * validator says nothing. A combinator that never says anything returns its function unmarked.
 *
 * The function is written where it is passed, never assigned to a name first: a function assigned to a `const` takes
 * that name, and a validator has none.
 *
 * Not part of the package's API: {@link withParts} is.
 *
 * @param validator - The function the combinator just built
 * @param parts - What it says
 * @returns The same function
 */
export const mark = <V extends object>(validator: V, parts: PartsWithNoList): V => {
  // The parts hold no list or record, so no copy is made to keep, wherever `keep` says
  const answer = answerNow(parts, true);
  return answer === undefined ? validator : Object.defineProperty(validator, PARTS, { value: answer });
};

/**
 * What reads parts at each ask, as {@link answerNow} reads them, keeping what the last ask said of their list or record
 * in a memo of its own ({@link Memo}), made at the first ask, so a validator never asked keeps nothing.
 *
 * @param parts - What a validator says
 * @returns What reads them, spending from a budget when given one
 */
const askerOf = (parts: unknown): ((budget: PartsBudget | undefined) => SchemaParts | undefined) => {
  let memo: Memo | undefined;
  return (budget) => answerNow(parts, (memo ??= { list: undefined, record: undefined }), budget);
};

/**
 * Records where a validator reads what it says, on the validator, and reads nothing as it is built. For a combinator
 * whose parts hold a list or a record: `object()`, `discriminatedUnion()`, `union()` and `tuple()`, which read the
 * record or the list their caller holds again each time they run, `chain()` and `chainAsync()`, whose list of steps
 * is their own, so it is copied once, at the first ask, and never as they are built, and {@link withParts}; and for
 * `lazy()`, whose parts read the validator its `get` gives through a getter, as it reads it each time it runs. Each time
 * the validator is asked ({@link partsOf}), the parts are read again, as {@link answerNow} reads them, so what it says
 * is what it runs then: a list or a record changed afterwards is said as it is then, a getter in it runs then, and
 * while reading throws, the validator says nothing. The validator keeps what its last ask said of its list or its
 * record ({@link Memo}), for its next ask to return while what it reads there is the same.
 *
 * Not part of the package's API: {@link withParts} is.
 *
 * @param validator - The function the combinator just built
 * @param parts - What it says, its list or its record as the combinator was given it
 * @returns The same function
 */
export const markAsked = <V extends object>(validator: V, parts: SchemaParts): V => {
  const ask = askerOf(parts);
  return Object.defineProperty(validator, PARTS, { get: () => (lastAnswer = ask(budgetNow)) });
};

/**
 * Records on a check of fixed values read from a list, as `oneOf()` and `stringEnum()` are, that it says them, read
 * from the list each time it is asked, as the check reads it each time it runs ({@link markAsked}), and registers it
 * with that for the library's own, read at each call ({@link describeAs}). With `takes`, it says that kind too. While the list
 * holds something that is no primitive, it says nothing.
 *
 * Not part of the package's API.
 *
 * @param validator - The function the combinator just built
 * @param values - The list the check reads
 * @param takes - The kind every value it takes is, when its first test is that kind's
 * @returns The same function
 */
export const markValuesAsked = <I, A extends Result<unknown, ValidationError[]>>(
  validator: Check<I, A>,
  values: readonly unknown[],
  takes?: ValueKind,
): Check<I, A> => {
  const ask = askerOf({ kind: 'value', takes, values });
  // What the library's own read as a union decides the check: the list read by its indexes, as an ask reads it, into a
  // copy kept apart from what asks keep, and one frozen object given again while that copy is the same
  let memo: Memo | undefined;
  let said: ValueParts | undefined;
  describeAs(
    validator,
    () => {
      let copy: readonly ValuePrimitive[] | false;
      try {
        copy =
          isListOf<ValuePrimitive>(values) &&
          listOf(values, 'once', (memo ??= { list: undefined, record: undefined }), undefined, isPrimitive);
      } catch {
        return;
      }
      if (copy === false) return;
      if (said?.values !== copy) said = Object.freeze(valueParts(takes, copy));
      return said;
    },
    false,
  );
  return Object.defineProperty(validator, PARTS, { get: () => (lastAnswer = ask(budgetNow)) });
};

/**
 * A new validator that runs `validator` and says `parts`. As every combinator does, it returns a new function and
 * leaves the one it was given as it was, so it can be given any validator, any number of times, and throws nothing of
 * its own. A `Validator` gives a `Validator`, and an `AsyncValidator` an `AsyncValidator`.
 *
 * It reads `parts` each time it is asked ({@link partsOf}), and never as it is built: the kind of `parts` and that
 * kind's members, each read once, wherever it lives on the object it was given (an inherited member or a getter
 * counts), and nothing else: a key that is no part of the kind isn't said. A list in them is read as `union` reads its
 * list, and a record as `object()` reads its record, so an entry that is `undefined`, `null` or otherwise falsy is left
 * out of a record. Given parts that it can't read back, which the types reject (`null`, a kind it doesn't know, a kind
 * without its body, a list or a record with an entry that is no validator), the new validator still runs `validator`
 * and says nothing. While a getter of the parts, or their list or record, throws as it is read, it says nothing either.
 *
 * Use it where a function of your own stands between a schema and whoever asks it what it is made of
 * ({@link partsOf}), as `@railway-ts/use-form` does.
 *
 * @example
 * // A debounced schema says nothing, being a function of your own. This one says it holds what the schema holds.
 * const debounced = debounce(userSchema, 300);
 * const schema = withParts(debounced, { kind: 'wrapper', inner: userSchema });
 * // `schema` is a new function: `debounced` keeps its own members, such as `cancel`
 *
 * @example
 * // A combinator of your own, built from chain, that checks one value
 * const slug = (): Validator<unknown, string> =>
 *   withParts(chain(string(), pattern(/^[a-z-]+$/)), { kind: 'value' });
 *
 * @param validator - The validator to run
 * @param parts - What the new validator says
 * @returns A new validator, async when `validator` is
 */
export function withParts<I, O>(validator: Validator<I, O>, parts: SchemaParts): Validator<I, O>;
export function withParts<I, O>(validator: AsyncValidator<I, O>, parts: SchemaParts): AsyncValidator<I, O>;
export function withParts<I, O>(validator: MaybeAsyncValidator<I, O>, parts: SchemaParts): MaybeAsyncValidator<I, O>;
export function withParts<I, O>(validator: MaybeAsyncValidator<I, O>, parts: SchemaParts): MaybeAsyncValidator<I, O> {
  // The path is read from the rest and not declared, so the function has a length of 1, as every validator has. It
  // hands on the value and the path, and nothing that comes after them: a path that is no array as `[]`, as the
  // library's own take it, and none as none
  return markAsked((value, ...[path]) => validator(value, path === undefined ? path : pathOf(path)), parts);
}

/**
 * What {@link partsOf} says of a function, once the budget has paid for the call: its parts, read as the rule reads
 * them, with {@link budgetNow} the call's budget throughout.
 */
const asked = (validator: object, budget: PartsBudget | undefined): SchemaParts | undefined => {
  let said: unknown;
  try {
    if (!Object.hasOwn(validator, PARTS)) return undefined;
    said = Reflect.get(validator, PARTS);
  } catch {
    return undefined;
  }
  const built = lastAnswer;
  // An answer this copy's getter built as the key was read was read by the rule as it was built
  if (built !== undefined && said === built) return built;
  return answerNow(said, true, budget);
};

/**
 * What a validator says about itself, or undefined when it says nothing. It reads the parts only when the validator
 * holds them as its own: a function that inherits them, from its prototype or from `Function.prototype`, says nothing.
 * Whatever set them, this copy of the package or another, they are read by one rule, the rule a schema runs by: parts
 * of a kind this copy knows, with the body that kind has, whose list is read by index and whose record by the keys
 * `Object.keys` gives, an entry that is `undefined`, `null` or otherwise falsy left out of a record. Parts with any
 * other entry that is no validator say nothing, and so does a validator whose parts throw as they are looked for or
 * read, such as a revoked Proxy, whatever throws.
 *
 * What `object()`, `discriminatedUnion()`, `union()`, `tuple()`, `chain()`, `chainAsync()`, `lazy()` and `withParts`
 * say is read as it is asked, from what they were given, so the answer can differ from one call to the next: a field
 * added to the record after the schema was built is said from then on, and a getter in the record, or `lazy()`'s
 * `get`, runs at each call. Each call returns a new object, frozen, but for a check of one value that doesn't read its
 * values from a list: every check that says the same kind and no values says one frozen object, such as
 * `{ kind: 'value', takes: 'string' }`, and a `literal()` or a `matches()` says the one frozen object it made as it was
 * built. A list or a record in the answer is one an earlier call said while what it holds is the same. A validator of this copy
 * keeps that copy no longer than it lives itself, and parts `partsOf` finds under the key as a value keep theirs no
 * longer than the list or the record they hold. When a validator's key is read some other way, by another copy's
 * `partsOf` or directly, the answer it built then is also held until this copy's next call.
 *
 * @example
 * const user = object({ name: required(string()) });
 * const parts = partsOf(user);
 * // { kind: 'object', fields: { name }, strict: true }: each field is a validator of its own
 * if (parts?.kind === 'object') parts.fields['name']?.('Ada'); // ok('Ada')
 *
 * @param validator - Any validator
 * @param budget - How much it may read ({@link PartsBudget}), shared with other calls; with none, all there is
 * @returns Its parts, or undefined
 */
export const partsOf = (validator: unknown, budget?: PartsBudget): SchemaParts | undefined => {
  const around = budgetNow;
  budgetNow = budget;
  try {
    return spend(budget, 1) && typeof validator === 'function' ? asked(validator, budget) : undefined;
  } finally {
    budgetNow = around;
    lastAnswer = undefined;
  }
};
