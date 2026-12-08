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
 * What `object()`, `discriminatedUnion()`, `union()`, `tuple()`, `chain()` and `chainAsync()` say is read from the
 * record or the list they were given each time they are asked, as they read it each time they run, so it is what they
 * run then: a field added to the record after the schema was built is said from then on. The `fields` of an `object`
 * and the `variants` of a `discriminatedUnion` are records with no prototype, so `fields[key]` and `key in fields`
 * answer for the schema's own fields only: `fields['constructor']` is undefined unless the schema has a field named so.
 * They hold the keys `Object.keys` gives of the record, each entry read once as it is asked, so a getter runs then, as
 * it does each time the schema runs. An entry that is `undefined`, `null` or otherwise falsy, which the schema skips
 * when it runs, is left out, and so is the key of a getter while it gives one. A schema that names itself through a
 * getter says parts that lead back to it: a walk over everything it says needs a bound of its own.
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
 * the same: in the memo of the validator that asked ({@link Memo}); by the list or the record read (`true`), for parts
 * found under the key as a value, which have no memo of their own; or nowhere (`false`), as a combinator is built.
 */
type Keep = Memo | boolean;

/**
 * For each list read at an ask of parts found under the key as a value, the frozen copy that ask made of it. A
 * WeakMap, so a copy lives as long as its list does.
 */
const listsSaid = new WeakMap<object, readonly unknown[]>();

/**
 * A list of validators read as `union` reads it when it runs: the entry at each index from 0 up, each read once, and
 * the length before each. No method of the list is called, so a list with an iterator or an `entries` of its own is
 * read by its indexes. A frozen copy, or `false` when an entry is no validator, a hole included: no index after it is
 * read, and such a list says nothing, however long it is.
 *
 * When every entry read is the one the last ask read at its index, and the list is as long as it was, the copy that
 * ask made is returned: freezing a list costs more than reading it on some engines. Otherwise the copy is a new one,
 * and the entries that matched are taken from the last copy, so no entry is read twice. The copy is kept where `keep`
 * says ({@link Keep}).
 */
const listOf = <T>(list: readonly T[], keep: Keep): readonly T[] | false => {
  let said: unknown;
  if (keep === true) said = listsSaid.get(list);
  else if (keep !== false) said = keep.list;
  const last = isListOf<T>(said) ? said : undefined;
  // Undefined while every entry read is the last copy's at its index
  let copy: T[] | undefined;
  let index = 0;
  for (; index < list.length; index += 1) {
    // eslint-disable-next-line security/detect-object-injection -- an index below the list's length
    const entry = list[index];
    if (!isPart(entry)) return false;
    if (copy === undefined) {
      // eslint-disable-next-line security/detect-object-injection -- an index the last copy holds, so no prototype is read
      if (last !== undefined && index < last.length && last[index] === entry) continue;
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
  else if (keep !== false) keep.list = fresh;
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
 * A record of validators read as `object()` and `discriminatedUnion()` read it when they run: the keys `Object.keys`
 * gives, each entry read once with the record as its receiver, so a getter runs. An entry they skip, which is one that
 * is `undefined`, `null` or otherwise falsy, is left out. A frozen copy with no prototype ({@link bareRecord}), or
 * `false` when an entry is something else that is no validator.
 *
 * When the keys kept and their entries are the ones the last ask read, in the same order, the copy that ask made is
 * returned, as {@link listOf} returns its last copy. They are compared with the entries that ask kept beside its copy,
 * so the copy itself isn't read. The copy is kept where `keep` says ({@link Keep}).
 */
const recordOf = <T>(record: Readonly<Record<string, T>>, keep: Keep): Readonly<Record<string, T>> | false => {
  let said: RecordSaid | undefined;
  if (keep === true) said = recordsSaid.get(record);
  else if (keep !== false) said = keep.record;
  const lastEntries = said !== undefined && isListOf<readonly [string, T]>(said.entries) ? said.entries : undefined;
  const lastCopy = said !== undefined && isRecordOf<T>(said.copy) ? said.copy : undefined;
  // Undefined while every key kept, and its entry, is the last ask's at its place
  let entries: (readonly [string, T])[] | undefined;
  let kept = 0;
  for (const key of Object.keys(record)) {
    // eslint-disable-next-line security/detect-object-injection -- a key Object.keys gives
    const entry = record[key];
    if (!entry) continue;
    if (!isPart(entry)) return false;
    if (entries === undefined) {
      // eslint-disable-next-line security/detect-object-injection -- an index the last entries hold, so no prototype is read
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
  else if (keep !== false) keep.record = { entries, copy: fresh };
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

/** What is under a key of a body. The parts sit under a global key, so a body can hold anything. */
const read = (body: object, key: string): unknown => Reflect.get(body, key);

/**
 * The parts of `kind` a body says: the kind and that kind's members, each read once, wherever it lives on the body (an
 * inherited member or a getter counts), and nothing else. False when a member isn't the container its kind's parts
 * must have. It doesn't read the entries of a list or a record: {@link answerOf} reads them. A kind added to or taken from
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
 * The answer a validator gives for the parts {@link bodyOf} read: frozen, with each list in them read by
 * {@link listOf} and each record by {@link recordOf}, their copies kept where `keep` says. `value` is always
 * {@link VALUE}. `false` when a list or a record in them has an entry that is no validator. A kind added to or taken
 * from {@link SchemaParts} fails to compile here until it is covered.
 */
const answerOf = (parts: SchemaParts, keep: Keep): SchemaParts | false => {
  switch (parts.kind) {
    case 'object': {
      const fields = recordOf(parts.fields, keep);
      return fields && Object.freeze({ kind: parts.kind, fields, strict: parts.strict });
    }
    case 'tuple': {
      const items = listOf(parts.items, keep);
      return items && Object.freeze({ kind: parts.kind, items });
    }
    case 'union': {
      const members = listOf(parts.members, keep);
      return members && Object.freeze({ kind: parts.kind, members });
    }
    case 'discriminatedUnion': {
      const variants = recordOf(parts.variants, keep);
      return variants && Object.freeze({ kind: parts.kind, field: parts.field, variants });
    }
    case 'chain': {
      const steps = listOf(parts.steps, keep);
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
 * a record in them holds something that is no validator, or when reading them throws. It throws nothing. The copies it
 * makes of a list or a record are kept where `keep` says ({@link Keep}).
 */
const answerNow = (parts: unknown, keep: Keep): SchemaParts | undefined => {
  try {
    const said = readParts(parts);
    return (said && answerOf(said, keep)) || undefined;
  } catch {
    return undefined;
  }
};

/**
 * The answer this copy's getter built at its last ask ({@link markAsked}), which {@link partsOf} takes without reading
 * it again when it is what the validator it asked gave. It only ever holds an answer this copy built, which is frozen
 * and was read by the rule, so taking it is right however old it is. `partsOf` clears it after it asks, so nothing is
 * held between asks; a key read some other way, by another copy's `partsOf` or directly, leaves its answer here until
 * this copy's next ask.
 */
let lastAnswer: SchemaParts | undefined;

/**
 * Records what a validator says about itself, on the validator, read as it is built: for a combinator of this package,
 * on the function it has just built, when its parts hold no list or record. That is a validator that checks one value,
 * which says {@link VALUE}, and one whose parts hold the one validator it runs: `required()`, `optional()`,
 * `emptyAsOptional()`, `array()` and `tupleOf()`. A combinator whose parts hold a list or a record reads them when
 * asked ({@link markAsked}). {@link partsOf} reads what `mark` records again at each ask, as it reads any parts it
 * finds under the key as a value.
 *
 * Given parts that can't be read, such as a wrapper of something that is no validator, which the types reject, the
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
  // VALUE is this copy's own answer, which reads back as itself
  const answer = parts === VALUE ? VALUE : answerNow(parts, false);
  return answer === undefined ? validator : Object.defineProperty(validator, PARTS, { value: answer });
};

/**
 * Records where a validator reads what it says, on the validator, and reads nothing as it is built. For a combinator
 * whose parts hold a list or a record: `object()`, `discriminatedUnion()`, `union()` and `tuple()`, which read the
 * record or the list their caller holds again each time they run, `chain()` and `chainAsync()`, whose list of steps
 * is their own, so it is copied once, at the first ask, and never as they are built, and {@link withParts}. Each time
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
  // Made at the first ask, so a validator never asked keeps nothing
  let memo: Memo | undefined;
  return Object.defineProperty(validator, PARTS, {
    get: () => (lastAnswer = answerNow(parts, (memo ??= { list: undefined, record: undefined }))),
  });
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
  // hands on the value and the path, and nothing that comes after them.
  return markAsked((value, ...[path]) => validator(value, path), parts);
}

/**
 * What a validator says about itself, or undefined when it says nothing. It reads the parts only when the validator
 * holds them as its own: a function that inherits them, from its prototype or from `Function.prototype`, says nothing.
 * Whatever set them, this copy of the package or another, they are read by one rule, the rule a schema runs by: parts
 * of a kind this copy knows, with the body that kind has, whose list is read by index and whose record by the keys
 * `Object.keys` gives, an entry that is `undefined`, `null` or otherwise falsy left out of a record. Parts with any
 * other entry that is no validator say nothing, and so does a validator whose parts throw as they are looked for or
 * read, such as a revoked Proxy, whatever throws.
 *
 * What `object()`, `discriminatedUnion()`, `union()`, `tuple()`, `chain()`, `chainAsync()` and `withParts` say is read
 * as it is asked, from what they were given, so the answer can differ from one call to the next: a field added to the
 * record after the schema was built is said from then on, and a getter in the record runs at each call. Each call
 * returns a new object, frozen, but for a validator that checks one value, which says the one object {@link VALUE}. A
 * list or a record in the answer is one an earlier call said while what it holds is the same. A validator of this copy
 * keeps that copy no longer than it lives itself, and parts it finds under the key as a value keep theirs no longer
 * than the list or the record they hold; the last answer a validator of this copy built is also held until this copy's
 * next call.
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
  if (typeof validator !== 'function') return undefined;
  let said: unknown;
  try {
    if (!Object.hasOwn(validator, PARTS)) return undefined;
    said = Reflect.get(validator, PARTS);
  } catch {
    said = undefined;
  }
  const built = lastAnswer;
  lastAnswer = undefined;
  // An answer this copy's getter built as the key was read was read by the rule as it was built
  if (built !== undefined && said === built) return built;
  return answerNow(said, true);
};
