import { decided, knownOf, live, own, ruleNow, ruleOf, toInner, type Inner, type Known } from '../internal/own';
import { pathOf } from '../internal/paths';

import { markAsked } from './parts';

import type { MaybeAsyncValidator, Validator } from './core';

/**
 * Create a validator that runs the validator `get` gives: the library's way for a schema to name itself, as a list of
 * itself, a member of a union of itself, or any part below it.
 *
 * `get` is never called as the validator is built, so it may name a schema built after it. It is called each time the
 * validator runs, which runs what it gives with the value and the path given and hands on its answer, and each time the
 * validator is asked what it is made of (`partsOf`), which says it wraps what `get` gives then (`{ kind: 'wrapper',
 * inner }`), as `object()` reads a getter in its record. A `union()` that has it as a member, or reaches it through
 * `required()`, `optional()`, `emptyAsOptional()` or `chain()`, calls `get` to tell whether the value fits what it
 * gives; one that has it as the field of an `object()` member calls `get` the first time a union checks a field that
 * holds it, to tell whether what it gives takes only some values, and at each check after where it does, to read the
 * value's property by them. So `get` can be called more than once in a run. It should give the same validator each
 * time: a union built anew at each call is a new union each time, so one whose members overlap keeps no answer for the
 * next to reach again, and the time doubles with each level of a value. A `get` that throws as the validator is asked
 * makes it say nothing, and one that throws as it runs throws out of it.
 *
 * Through `lazy()`, a value costs time in proportion to its size at any depth, and one that fails also to the size of
 * its list of errors. A schema that names itself still needs its type written, as TypeScript asks of any value that
 * names itself.
 *
 * @example
 * type Category = { name: string; children: Category[] };
 * const category: Validator<unknown, Category> = object({
 *   name: required(string()),
 *   children: required(array(lazy(() => category))),
 * });
 *
 * @example
 * type Nested = string | number | boolean | null | Nested[];
 * const nested: Validator<unknown, Nested> = union([string(), number(), boolean(), nullable(), array(lazy(() => nested))]);
 * nested([1, ['a', [true]]]); // ok([1, ['a', [true]]])
 *
 * @param get - Gives the validator to run, each time it is needed
 * @returns A validator that runs what `get` gives, async when that one is
 */
export function lazy<I, O>(get: () => Validator<I, O>): Validator<I, O>;
export function lazy<I, O>(get: () => MaybeAsyncValidator<I, O>): MaybeAsyncValidator<I, O>;
export function lazy<I, O>(get: () => MaybeAsyncValidator<I, O>): MaybeAsyncValidator<I, O> {
  // What get gave last, what the registry holds of it, and how the library's own call it, read again only when get
  // gives another; get is called as before. It returns before the validator runs, so no frame stands between them
  let last: Got<I, O> | undefined;
  const got = (validator: MaybeAsyncValidator<I, O>): Got<I, O> => {
    if (last === undefined || last.validator !== validator) {
      last = { validator, entry: knownOf(validator), inner: toInner(validator) };
    }
    return last;
  };
  // Its rule at a field of an object() a union reads, where what get gives reads fixed values when first asked: as what
  // get gives reads now, get called again at each ask, and the property read only where it reads them
  const atField = live(() => {
    const { entry } = got(get());
    const rule = entry === undefined ? undefined : ruleOf(entry);
    return rule === undefined ? undefined : ruleNow(rule);
  });
  return markAsked(
    own(
      // The function users call hands on what the validator gives, as it is
      (value, path = []) => get()(value, pathOf(path)),
      // The validator's inner form, or a function that calls a validator of your own with an array, called here: each
      // level of a value takes one frame of lazy()'s, a smaller one than with the choice written out in it
      (value, at) => got(get()).inner(value, at),
      // Set aside as what get gives is, and tried as it is: it hands its answer on. A union that reads it calls get once
      // more in a run
      (value, facts, trying, why) => decided(got(get()).entry, value, facts, trying, why),
      // At a field of an object() a union reads, its rule, made at the first ask: none when what get gives then reads no
      // fixed values, else what it gives read again at each ask
      () => {
        const { entry } = got(get());
        return entry === undefined || ruleOf(entry) === undefined ? undefined : atField;
      },
    ),
    {
      kind: 'wrapper',
      // Read at each ask, so what it says is what it runs then
      get inner() {
        return get();
      },
    },
  );
}

/** What `lazy()`'s get gave last: the validator, what the registry holds of it, and how the library's own call it. */
type Got<I, O> = {
  readonly validator: MaybeAsyncValidator<I, O>;
  readonly entry: Known<I, O> | undefined;
  readonly inner: Inner<I, O>;
};
