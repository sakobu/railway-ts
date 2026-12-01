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
 * the schema has a field named so.
 *
 * A validator that says nothing has no parts. These say nothing: a rule such as `minLength()`, which is a step of a
 * chain; `parseJSON()`; a `literal()` of an object, an array or a function; `parseString()`; a validator of your own;
 * and a schema from another library.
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

/** A frozen shallow copy of a list of validators. The validators in it are kept as they are. */
const frozenList = <T>(list: readonly T[]): readonly T[] => Object.freeze([...list]);

/**
 * A frozen shallow copy of a record of validators, with no prototype, so a key it doesn't hold reads as undefined
 * however it is spelled. The validators in it are kept as they are, and a key named `__proto__` is one of its own.
 */
const frozenRecord = <T>(record: Readonly<Record<string, T>>): Readonly<Record<string, T>> => {
  const copy: Record<string, T> = Object.create(null);
  return Object.freeze(Object.assign(copy, record));
};

/** The parts, frozen, with each list or record in them a frozen shallow copy. `value` is always {@link VALUE}. */
const frozen = (parts: SchemaParts): SchemaParts => {
  switch (parts.kind) {
    case 'object': {
      return Object.freeze({ ...parts, fields: frozenRecord(parts.fields) });
    }
    case 'tuple': {
      return Object.freeze({ ...parts, items: frozenList(parts.items) });
    }
    case 'union': {
      return Object.freeze({ ...parts, members: frozenList(parts.members) });
    }
    case 'discriminatedUnion': {
      return Object.freeze({ ...parts, variants: frozenRecord(parts.variants) });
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

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null;

/** What is under a key of a body. The key is a global one, so other code can set it to anything. */
const read = (body: object, key: string): unknown => Reflect.get(body, key);

/**
 * Whether a body has the containers its kind's parts must have. It doesn't look inside a list or a record: what is
 * read from them is checked where it is used, and `partsOf` of something that isn't a marked function says nothing.
 * A kind added to or taken from {@link SchemaParts} fails to compile here until its check is written.
 */
const hasBody = (kind: SchemaParts['kind'], body: object): boolean => {
  switch (kind) {
    case 'object': {
      return isObject(read(body, 'fields')) && typeof read(body, 'strict') === 'boolean';
    }
    case 'array': {
      const length = read(body, 'length');
      return typeof read(body, 'item') === 'function' && (length === undefined || typeof length === 'number');
    }
    case 'tuple': {
      return Array.isArray(read(body, 'items'));
    }
    case 'union': {
      return Array.isArray(read(body, 'members'));
    }
    case 'discriminatedUnion': {
      return typeof read(body, 'field') === 'string' && isObject(read(body, 'variants'));
    }
    case 'required':
    case 'optional':
    case 'emptyAsOptional':
    case 'wrapper': {
      return typeof read(body, 'inner') === 'function';
    }
    case 'chain': {
      return Array.isArray(read(body, 'steps'));
    }
    case 'value': {
      return true;
    }
  }
};

/** Whether something is parts of a kind this copy knows, with the body that kind has. */
const isParts = (value: unknown): value is SchemaParts =>
  isObject(value) &&
  'kind' in value &&
  typeof value.kind === 'string' &&
  isKind(value.kind) &&
  hasBody(value.kind, value);

/**
 * Records what a validator says about itself, on the validator. For the function a combinator of this package has just
 * built, and for nothing else: a validator is marked once, as it is built, so what it says never changes, and it can
 * only name validators that were there before it. The parts are kept as a frozen copy, so a list or a record changed
 * afterwards changes nothing.
 *
 * Not part of the package's API: {@link withParts} is.
 *
 * @param validator - The function the combinator just built
 * @param parts - What it says
 * @returns The same function
 */
export const mark = <V extends object>(validator: V, parts: SchemaParts): V =>
  Object.defineProperty(validator, PARTS, {
    value: frozen(parts),
  });

/**
 * A new validator that runs `validator` and says `parts`. As every combinator does, it returns a new function and
 * leaves the one it was given as it was, so it can be given any validator, any number of times, and never throws. A
 * `Validator` gives a `Validator`, and an `AsyncValidator` an `AsyncValidator`.
 *
 * It records `parts` only when {@link partsOf} could read them back. Given parts that it couldn't, which the types
 * reject (`null`, a kind it doesn't know, a kind without its body), the new validator still runs `validator` and says
 * nothing.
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
  // The check partsOf makes on what it reads, so parts it couldn't read back are not recorded
  return isParts(parts) ? mark(run, parts) : run;
}

/**
 * What a validator says about itself, or undefined when it says nothing. It reads the parts only when the validator
 * holds them as its own: a function that inherits them, from its prototype or from `Function.prototype`, says nothing.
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
