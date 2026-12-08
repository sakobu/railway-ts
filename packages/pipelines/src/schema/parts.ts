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
 * What `object()`, `discriminatedUnion()`, `union()` and `tuple()` say is read from the record or the list they were
 * given each time they are asked, as they read it each time they run, so it is what they run then: a field added to
 * the record after the schema was built is said from then on. The `fields` of an `object` and the `variants` of a
 * `discriminatedUnion` are records with no prototype, so `fields[key]` and `key in fields` answer for the schema's own
 * fields only: `fields['constructor']` is undefined unless the schema has a field named so. They hold the keys
 * `Object.keys` gives of the record, each entry read once as it is asked, so a getter runs then, as it does each time
 * the schema runs. An entry that is `undefined`, `null` or otherwise falsy, which the schema skips when it runs, is left
 * out, and so is the key of a getter while it gives one. A schema that names itself through a getter says parts that
 * lead back to it: a walk over everything it says needs a bound of its own.
 *
 * A validator that says nothing has no parts. These say nothing: a rule such as `minLength()`, which is a step of a
 * chain; `parseJSON()`; a `literal()` of an object, an array or a function; `parseString()`; a combinator given what the
 * types reject in place of the list, the record or the one validator it takes, such as `union(5)`, or as an entry of
 * that list or record, such as `union([5])` or `object({ a: 5 })`, since parts name validators only (but for an entry
 * `object()` and `discriminatedUnion()` skip, which is left out); a combinator whose list or record throws as it is
 * read, while it throws (a getter that names a schema that isn't there yet, a Proxy whose trap throws); a validator of
 * your own; and a schema from another library.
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

/** Whether a member is a list. Its entries are checked by {@link namesValidators}. */
const isListOf = <T>(value: unknown): value is readonly T[] => Array.isArray(value);

/** Whether a member is a record. Its entries are checked by {@link namesValidators}. */
const isRecordOf = <T>(value: unknown): value is Record<string, T> => isObject(value);

/**
 * A list of validators read as `union` reads it when it runs: the entry at each index from 0 up, each read once, and
 * the length before each. No method of the list is called, so a list with an iterator or an `entries` of its own is
 * read by its indexes. A frozen copy, or `false` when an entry is no validator, a hole included: no index after it is
 * read, and such a list says nothing, however long it is.
 */
const listOf = <T>(list: readonly T[]): readonly T[] | false => {
  const copy: T[] = [];
  for (let index = 0; index < list.length; index += 1) {
    // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
    const entry = list[index];
    if (!isPart(entry)) return false;
    copy.push(entry);
  }
  return Object.freeze(copy);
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
 * A record of validators read as `object()` and `discriminatedUnion()` read it when they run: the keys `Object.keys`
 * gives, each entry read once with the record as its receiver, so a getter runs. An entry they skip, which is one that
 * is `undefined`, `null` or otherwise falsy, is left out. A frozen copy with no prototype ({@link bareRecord}), or
 * `false` when an entry is something else that is no validator.
 */
const recordOf = <T>(record: Readonly<Record<string, T>>): Readonly<Record<string, T>> | false => {
  const copy = bareRecord<T>();
  for (const key of Object.keys(record)) {
    // eslint-disable-next-line security/detect-object-injection -- a key Object.keys gives
    const entry = record[key];
    if (!entry) continue;
    if (!isPart(entry)) return false;
    // eslint-disable-next-line security/detect-object-injection -- a key Object.keys gives, on a record with no prototype
    copy[key] = entry;
  }
  return Object.freeze(copy);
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
 * must have. It doesn't read the entries of a list or a record: {@link answerOf} reads them for an answer this copy
 * builds, and {@link namesValidators} checks them on what {@link partsOf} reads. A kind added to or taken from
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
 * The answer a validator gives for the parts {@link bodyOf} read: frozen, with each list in them read by
 * {@link listOf} and each record by {@link recordOf}. `value` is always {@link VALUE}. `false` when a list or a record
 * in them has an entry that is no validator. A kind added to or taken from {@link SchemaParts} fails to compile here
 * until it is covered.
 */
const answerOf = (parts: SchemaParts): SchemaParts | false => {
  switch (parts.kind) {
    case 'object': {
      const fields = recordOf(parts.fields);
      return fields && Object.freeze({ kind: parts.kind, fields, strict: parts.strict });
    }
    case 'tuple': {
      const items = listOf(parts.items);
      return items && Object.freeze({ kind: parts.kind, items });
    }
    case 'union': {
      const members = listOf(parts.members);
      return members && Object.freeze({ kind: parts.kind, members });
    }
    case 'discriminatedUnion': {
      const variants = recordOf(parts.variants);
      return variants && Object.freeze({ kind: parts.kind, field: parts.field, variants });
    }
    case 'chain': {
      const steps = listOf(parts.steps);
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
      return VALUE;
    }
  }
};

/**
 * What parts say, read now: the kind and its members ({@link readParts}), then each list and record in them
 * ({@link answerOf}). Undefined when they aren't parts of a kind this copy knows with that kind's body, when a list or
 * a record in them holds something that is no validator, or when reading them throws. It throws nothing.
 */
const answerNow = (parts: unknown): SchemaParts | undefined => {
  try {
    const said = readParts(parts);
    return (said && answerOf(said)) || undefined;
  } catch {
    return undefined;
  }
};

/**
 * The answer this copy built at its last ask, which {@link partsOf} takes without checking it again when it is what the
 * validator it asked gave. `partsOf` clears it before it asks and after. A key read some other way, by another copy's
 * `partsOf` or directly, leaves the answer built then here until this copy's next ask, which clears it before it reads.
 */
let lastAnswer: SchemaParts | undefined;

/**
 * Records what a validator says about itself, on the validator, read as it is built: for a combinator of this package,
 * on the function it has just built, when nothing can change what it says afterwards. That is a validator that checks
 * one value, which says {@link VALUE}, and one whose parts hold the validators it was given and no list or record
 * another can change: `required()`, `optional()`, `emptyAsOptional()`, `array()` and `tupleOf()` hold the one validator
 * they run, and a chain holds its own list of steps. A combinator whose list or record its caller holds reads it when
 * asked ({@link markAsked}).
 *
 * Given parts that can't be read, or whose list has an entry that is no validator, which the types reject, the
 * validator says nothing. Given `undefined`, it records nothing: that is for a combinator that says something for some
 * of its arguments and nothing for others, as `literal()` says nothing for an object. One that never says anything
 * returns its function unmarked.
 *
 * The function is written where it is passed, never assigned to a name first: a function assigned to a `const` takes
 * that name, and a validator has none.
 *
 * Not part of the package's API: {@link withParts} is.
 *
 * @param validator - The function the combinator just built
 * @param parts - What it says, or `undefined` when it says nothing
 * @returns The same function
 */
export const mark = <V extends object>(validator: V, parts: SchemaParts | undefined): V => {
  const answer = parts === undefined ? undefined : answerNow(parts);
  return answer === undefined ? validator : Object.defineProperty(validator, PARTS, { value: answer });
};

/**
 * Records where a validator reads what it says, on the validator, and reads nothing as it is built. For
 * `object()`, `discriminatedUnion()`, `union()` and `tuple()`, which read the record or the list their caller holds
 * again each time they run, and for {@link withParts}. Each time the validator is asked ({@link partsOf}), the parts
 * are read again, as {@link answerNow} reads them, so what it says is what it runs then: a list or a record changed
 * afterwards is said as it is then, a getter in it runs then, and while reading throws, the validator says nothing.
 *
 * Not part of the package's API: {@link withParts} is.
 *
 * @param validator - The function the combinator just built
 * @param parts - What it says, its list or its record as the combinator was given it
 * @returns The same function
 */
export const markAsked = <V extends object>(validator: V, parts: SchemaParts): V =>
  Object.defineProperty(validator, PARTS, { get: () => (lastAnswer = answerNow(parts)) });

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
  // hands on the value and the path, and nothing that comes after them.
  return markAsked((value, ...[path]) => validator(value, path), parts);
}

/**
 * What a validator says about itself, or undefined when it says nothing. It reads the parts only when the validator
 * holds them as its own: a function that inherits them, from its prototype or from `Function.prototype`, says nothing.
 * It returns parts of a kind this copy knows, with the body that kind has, that name validators only: parts whose list
 * or record has an entry that is no validator say nothing.
 *
 * What `object()`, `discriminatedUnion()`, `union()`, `tuple()` and `withParts` say is read as it is asked, from what
 * they were given, so each call returns a new object, and the answer can differ from one call to the next: a field
 * added to the record after the schema was built is said from then on, and a getter in the record runs at each call.
 * Every other validator says what it said when it was built, the same object at each call.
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
  lastAnswer = undefined;
  const said: unknown = Reflect.get(validator, PARTS);
  const built = lastAnswer;
  lastAnswer = undefined;
  // An answer this copy built as the validator was read is its own, frozen, and was checked as it was built
  if (built !== undefined && said === built) return built;
  return isParts(said) ? said : undefined;
};
