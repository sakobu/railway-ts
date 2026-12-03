import type { AsyncValidator, MaybeAsyncValidator, Validator } from './core';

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
 * They all say the same frozen object. A validator that {@link withParts} built around a function of your own, such as
 * one that debounces a schema, says what you gave it: `wrapper` for a function that runs another validator.
 *
 * The `fields` of an `object` and the `variants` of a `discriminatedUnion` are records with no prototype, so
 * `fields[key]` and `key in fields` answer for the schema's own fields only: `fields['constructor']` is undefined unless
 * the schema has a field named so. They hold the validators the schema runs. An entry of the record it was given that
 * is `undefined`, `null` or otherwise falsy, which the schema skips when it runs, is left out. An entry that is a getter
 * isn't run as the schema is built: its key is held whatever the getter gives, with a validator that runs what the
 * getter gives when it is called, and says nothing. Called while the getter gives no validator, it throws a `TypeError`.
 *
 * A validator that says nothing has no parts. These say nothing: a rule such as `minLength()`, which is a step of a
 * chain; `parseJSON()`; a `literal()` of an object, an array or a function; `parseString()`; a combinator given what the
 * types reject in place of the list, the record or the one validator it takes, such as `union(5)`, or as an entry of
 * that list or record, such as `union([5])` or `object({ a: 5 })`, since parts name validators only (but for an entry
 * `object()` and `discriminatedUnion()` skip, which is left out); a validator of your own; and a schema from another
 * library. The entries of a record are those under the keys `Object.keys` gives.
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
  | { readonly kind: 'value' };

/** From the global registry, so a second copy of the package still reads the parts another copy set. */
const PARTS = Symbol.for('@railway-ts/pipelines/parts');

/** What every validator that checks one value says: this one frozen object. */
export const VALUE: SchemaParts = Object.freeze({ kind: 'value' });

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null;

/** Whether a member is a validator. What it returns is checked where it is called. */
const isPart = (value: unknown): value is Part => typeof value === 'function';

/** Whether something is a validator that takes any value, as an object's field does. */
const isFieldPart = (value: unknown): value is FieldPart => isPart(value);

/** Whether a member is a list. Its entries are checked by {@link namesValidators}. */
const isListOf = <T>(value: unknown): value is readonly T[] => Array.isArray(value);

/** Whether a member is a record. Its entries are checked by {@link namesValidators}. */
const isRecordOf = <T>(value: unknown): value is Readonly<Record<string, T>> => isObject(value);

/**
 * A frozen shallow copy of a list of validators: the entry at each index from 0 up to its length, each read once. No
 * method of the list is called, so a list with an iterator or an `entries` of its own is copied by its indexes, as
 * `union` reads it when it runs. A hole is copied as `undefined`. The validators in it are kept as they are.
 */
const frozenList = <T>(list: readonly T[]): readonly T[] => {
  // What an index holds is typed `any`, which the compiler doesn't check, so the copy is read as unknown and checked to
  // be a list. It always is one.
  const copy: unknown = Array.from({ length: list.length }, (_, index): unknown => Reflect.get(list, index));
  return isListOf<T>(copy) ? Object.freeze(copy) : list;
};

/** How {@link frozen} copies a record of validators: {@link frozenRecord}, or {@link frozenRunRecord}. */
type RecordCopy = <T extends Part>(record: Readonly<Record<string, T>>) => Readonly<Record<string, T | FieldPart>>;

/**
 * A record with no prototype, to copy validators into: a key it doesn't hold reads as undefined however it is spelled,
 * and a key named `__proto__` is one of its own.
 */
const bareRecord = <T>(): Readonly<Record<string, T>> => {
  // Object.create's result is typed `any`, which the compiler doesn't check, so it is read as unknown and checked to be
  // an object. It always is one, with no prototype.
  const bare: unknown = Object.create(null);
  return isRecordOf<T>(bare) ? bare : {};
};

/**
 * A frozen shallow copy of a record of validators, with no prototype ({@link bareRecord}). It holds the record's own
 * enumerable keys, each entry read once and kept as it is.
 */
const frozenRecord = <T extends Part>(record: Readonly<Record<string, T>>): Readonly<Record<string, T>> =>
  Object.freeze(Object.assign(bareRecord<T>(), record));

/**
 * The validator said for a key of a record whose entry is a getter. `object()` and `discriminatedUnion()` don't run
 * such a getter as they are built: it may name a schema that isn't there yet, as a schema that names itself does. This
 * runs the validator the getter gives at the time it is called, as the schema does each time it runs, and it says
 * nothing, so nothing is said below the key. Called while the getter gives no validator, it throws a `TypeError`.
 */
const standIn =
  (record: object, key: PropertyKey): FieldPart =>
  (value, path) => {
    const entry: unknown = Reflect.get(record, key);
    if (!isFieldPart(entry)) throw new TypeError(`The getter of ${String(key)} gives no validator`);
    return entry(value, path);
  };

/**
 * A frozen copy of a record as `object()` and `discriminatedUnion()` run it, with no prototype ({@link bareRecord}). It
 * holds the record's own enumerable keys, each entry read once. An entry that is a getter isn't run: its key holds a
 * {@link standIn}. An entry they skip when they run, which is one that is `undefined`, `null` or otherwise falsy, is
 * left out. So what they say names the validators they run, and building it runs no getter of the record.
 */
const frozenRunRecord = <T extends Part>(
  record: Readonly<Record<string, T>>,
): Readonly<Record<string, T | FieldPart>> => {
  const copy = bareRecord<T | FieldPart>();
  for (const key of Reflect.ownKeys(record)) {
    const described = Reflect.getOwnPropertyDescriptor(record, key);
    if (described?.enumerable !== true) continue;
    Reflect.set(copy, key, described.get === undefined ? Reflect.get(record, key) : standIn(record, key));
  }
  const entries: [string, unknown][] = Object.entries(copy);
  for (const [key, entry] of entries) {
    if (!entry) Reflect.deleteProperty(copy, key);
  }
  return Object.freeze(copy);
};

/**
 * The parts {@link bodyOf} read, frozen, with each list in them a frozen shallow copy, and each record the copy
 * `copyRecord` makes. `value` is always {@link VALUE}.
 */
const frozen = (parts: SchemaParts, copyRecord: RecordCopy): SchemaParts => {
  switch (parts.kind) {
    case 'object': {
      return Object.freeze({ ...parts, fields: copyRecord(parts.fields) });
    }
    case 'tuple': {
      return Object.freeze({ ...parts, items: frozenList(parts.items) });
    }
    case 'union': {
      return Object.freeze({ ...parts, members: frozenList(parts.members) });
    }
    case 'discriminatedUnion': {
      return Object.freeze({ ...parts, variants: copyRecord(parts.variants) });
    }
    case 'chain': {
      return Object.freeze({ ...parts, steps: frozenList(parts.steps) });
    }
    case 'array':
    case 'required':
    case 'optional':
    case 'emptyAsOptional':
    case 'wrapper': {
      return Object.freeze({ ...parts });
    }
    case 'value': {
      return VALUE;
    }
  }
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

/** What is under a key of a body. The parts sit under a global key, so a body can hold anything. */
const read = (body: object, key: string): unknown => Reflect.get(body, key);

/**
 * The parts of `kind` a body says: the kind and that kind's members, each read once, wherever it lives on the body (an
 * inherited member or a getter counts), and nothing else. False when a member isn't the container its kind's parts
 * must have. It doesn't read the entries of a list or a record: {@link namesValidators} checks them on the copy
 * {@link mark} keeps and on what {@link partsOf} reads. A kind added to or taken from {@link SchemaParts} fails to
 * compile here until its members are read.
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
      const length = read(body, 'length');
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
      return VALUE;
    }
  }
};

/** Whether every entry of a list, read by index from 0 up to its length, is a validator. A hole is none. */
const isPartAtEveryIndex = (list: readonly unknown[]): boolean => {
  for (let index = 0; index < list.length; index += 1) {
    if (!isPart(Reflect.get(list, index))) return false;
  }
  return true;
};

/**
 * Whether every entry under one of a record's own enumerable string keys is a validator: the entries `Object.values`
 * reads, each once. No other key is looked at: one the record inherits, one it doesn't enumerate, or a symbol.
 */
const isPartUnderEveryKey = (record: Readonly<Record<string, unknown>>): boolean => {
  for (const entry of Object.values(record)) {
    if (!isPart(entry)) return false;
  }
  return true;
};

/**
 * Whether parts name validators only: every entry of the list or the record their kind holds (`fields`, `items`,
 * `members`, `variants`, `steps`) is a validator. Parts of the other kinds hold one validator or none, which
 * {@link bodyOf} has checked. A kind added to or taken from {@link SchemaParts} fails to compile here until it is
 * covered.
 */
const namesValidators = (parts: SchemaParts): boolean => {
  switch (parts.kind) {
    case 'object': {
      return isPartUnderEveryKey(parts.fields);
    }
    case 'tuple': {
      return isPartAtEveryIndex(parts.items);
    }
    case 'union': {
      return isPartAtEveryIndex(parts.members);
    }
    case 'discriminatedUnion': {
      return isPartUnderEveryKey(parts.variants);
    }
    case 'chain': {
      return isPartAtEveryIndex(parts.steps);
    }
    case 'array':
    case 'required':
    case 'optional':
    case 'emptyAsOptional':
    case 'wrapper':
    case 'value': {
      return true;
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
 * Whether something is parts of a kind this copy knows, with the body that kind has, that name validators only. The
 * entries checked are those of the list or the record {@link readParts} read, so no member is read twice.
 */
const isParts = (value: unknown): value is SchemaParts => {
  const said = readParts(value);
  return said !== undefined && namesValidators(said);
};

/**
 * Records on a validator a frozen copy of the parts it is given, its records copied by `copyRecord`. It reads the parts
 * with {@link readParts}, so what is recorded is what {@link partsOf} reads back, and nothing of a list or a record is
 * read unless the parts can be: the copy then reads each entry once, and it is the copy's entries that
 * {@link namesValidators} checks. Given parts that can't be read, or whose copy has an entry that is no validator, it
 * records nothing and returns the validator as it is, so the validator says nothing.
 */
const marked = <V extends object>(validator: V, parts: SchemaParts, copyRecord: RecordCopy): V => {
  const said = readParts(parts);
  if (said === undefined) return validator;
  const copy = frozen(said, copyRecord);
  return namesValidators(copy) ? Object.defineProperty(validator, PARTS, { value: copy }) : validator;
};

/**
 * Records what a validator says about itself, on the validator. For the function a combinator of this package has just
 * built, and for nothing else: a validator is marked once, as it is built, so what it says never changes, and it can
 * only name validators that were there before it. What it keeps is a frozen copy of the parts ({@link marked}), so a
 * list or a record changed afterwards changes nothing. Given parts that can't be read, or whose list or record has an
 * entry that is no validator, which the types reject, the validator says nothing.
 *
 * Not part of the package's API: {@link withParts} is.
 *
 * @param validator - The function the combinator just built
 * @param parts - What it says
 * @returns The same function
 */
export const mark = <V extends object>(validator: V, parts: SchemaParts): V => marked(validator, parts, frozenRecord);

/**
 * As {@link mark}, for `object()` and `discriminatedUnion()`, which read their record again each time they run. The
 * copy kept here runs no getter of the record, and says a getter's key with a validator that runs what the getter gives
 * when it is called. It leaves out an entry that is `undefined`, `null` or otherwise falsy, which the two skip when
 * they run. So what they say names the validators they run. The record they were given is left as it was.
 *
 * @param validator - The function the combinator just built
 * @param parts - What it says, its record as the combinator was given it
 * @returns The same function
 */
export const markSkipping = <V extends object>(validator: V, parts: SchemaParts): V =>
  marked(validator, parts, frozenRunRecord);

/**
 * A new validator that runs `validator` and says `parts`. As every combinator does, it returns a new function and
 * leaves the one it was given as it was, so it can be given any validator, any number of times, and throws nothing of
 * its own. An error thrown by a getter of the parts it is given reaches the caller. A `Validator` gives a `Validator`,
 * and an `AsyncValidator` an `AsyncValidator`.
 *
 * It records the kind of `parts` and that kind's members, each read once, wherever it lives on the object it was given
 * (an inherited member or a getter counts), and nothing else: a key that is no part of the kind isn't recorded. So it
 * records `parts` only when {@link partsOf} could read them back. Given parts that it couldn't, which the types reject
 * (`null`, a kind it doesn't know, a kind without its body, a list or a record with an entry that is no validator), the
 * new validator still runs `validator` and says nothing.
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
  const run = (value: I, path?: string[]) => validator(value, path);
  return mark(run, parts);
}

/**
 * What a validator says about itself, or undefined when it says nothing. It reads the parts only when the validator
 * holds them as its own: a function that inherits them, from its prototype or from `Function.prototype`, says nothing.
 * It returns the parts the validator holds, the same object, when they are parts of a kind this copy knows, with the
 * body that kind has, that name validators only: parts whose list or record has an entry that is no validator say
 * nothing.
 *
 * @example
 * const user = object({ name: required(string()) });
 * const parts = partsOf(user);
 * // { kind: 'object', fields: { name }, strict: true }: each field is a validator of its own
 * if (parts?.kind === 'object') parts.fields['name']?.('Ada'); // ok('Ada')
 *
 * @param validator - Any validator
 * @returns Its parts, or undefined
 */
export const partsOf = (validator: unknown): SchemaParts | undefined => {
  if (typeof validator !== 'function' || !Object.hasOwn(validator, PARTS)) return undefined;
  const said: unknown = Reflect.get(validator, PARTS);
  return isParts(said) ? said : undefined;
};
