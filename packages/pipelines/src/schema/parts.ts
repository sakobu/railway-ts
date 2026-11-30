import type { MaybeAsyncValidator, Validator } from './core';

/** A validator another one is made of, whatever it takes and returns. */
type Part = MaybeAsyncValidator<never, unknown>;

/** A validator that takes anything, as an object's field or a tuple's item does: it can be called directly. */
type FieldPart = MaybeAsyncValidator<unknown, unknown>;

/**
 * What a validator says about itself: which combinator built it, and the validators that combinator was given.
 * `kind` is the combinator's name, but for `tupleOf` (a `tuple`) and `chainAsync` (a `chain`).
 *
 * A validator that checks one value says `value`: `string()`, `parseNumber()`, `literal()` and the like. A validator
 * that {@link withParts} built around a function of your own, such as one that debounces a schema, says what you gave
 * it: `wrapper` for a function that runs another validator.
 *
 * A validator that says nothing has no parts: a rule such as `minLength()`, which is a step of a chain, `parseJSON()`,
 * a validator of your own, or a schema from another library.
 */
export type SchemaParts =
  | { readonly kind: 'object'; readonly fields: Readonly<Record<string, FieldPart>>; readonly strict: boolean }
  | { readonly kind: 'array'; readonly item: Part }
  | { readonly kind: 'tuple'; readonly items: readonly FieldPart[] }
  | { readonly kind: 'union'; readonly members: readonly Part[] }
  | { readonly kind: 'discriminatedUnion'; readonly field: string; readonly variants: Readonly<Record<string, Part>> }
  | { readonly kind: 'required' | 'optional' | 'emptyAsOptional' | 'wrapper'; readonly inner: Part }
  | { readonly kind: 'chain'; readonly steps: readonly Part[] }
  | { readonly kind: 'value' };

/** From the global registry, so a second copy of the package still reads the parts another copy set. */
const PARTS = Symbol.for('@railway-ts/pipelines/parts');

/** A frozen copy of a list or a record of validators. Anything else, such as one validator, is kept as it is. */
const frozenCopy = (value: unknown): unknown => {
  if (Array.isArray(value)) return Object.freeze([...(value as unknown[])]);
  return typeof value === 'object' && value !== null ? Object.freeze({ ...value }) : value;
};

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
    value: Object.freeze(Object.fromEntries(Object.entries(parts).map(([key, value]) => [key, frozenCopy(value)]))),
  });

/**
 * A new validator that runs `validator` and says `parts`. As every combinator does, it returns a new function and
 * leaves the one it was given as it was, so it can be given any validator, any number of times, and never throws.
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
export function withParts<I, O>(validator: MaybeAsyncValidator<I, O>, parts: SchemaParts): MaybeAsyncValidator<I, O>;
export function withParts<I, O>(validator: MaybeAsyncValidator<I, O>, parts: SchemaParts): MaybeAsyncValidator<I, O> {
  return mark((value: I, path?: string[]) => validator(value, path), parts);
}

/**
 * What a validator says about itself, or undefined when it says nothing.
 *
 * @example
 * const user = object({ name: required(string()) });
 * const parts = partsOf(user);
 * // { kind: 'object', fields: { name }, strict: true }: each field is a validator of its own
 * if (parts?.kind === 'object') parts.fields.name('Ada'); // ok('Ada')
 *
 * @param validator - Any validator
 * @returns Its parts, or undefined
 */
export const partsOf = (validator: unknown): SchemaParts | undefined =>
  typeof validator === 'function' ? (Reflect.get(validator, PARTS) as SchemaParts | undefined) : undefined;
