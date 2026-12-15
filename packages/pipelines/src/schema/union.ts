import { callWithAbortEarly, getAbortEarly } from '../internal/abort-early';
import { isPromiseLike } from '../internal/answers';
import { err, isOk, type Result } from '../result';

import { markAsked } from './parts';
import { isObjectRecord, isOwnField } from './plain';

import type { MaybeAsyncValidator, ValidatorMapOutput, ValidationError, Validator } from './core';

/** Options for {@link union}. */
export type UnionOptions = {
  /** When true (the default), a union that fails reports every validator's errors; when false, only the first's. */
  collectAllErrors?: boolean | undefined;
  /** Put before each error message, as `${errorPrefix}: ${message}`. */
  errorPrefix?: string | undefined;
};

/**
 * Create a validator that checks if a value matches any of the provided validators.
 * Returns the result of the first validator that accepts the value. If none does, returns every
 * validator's errors, or only the first validator's with `collectAllErrors: false`.
 *
 * The list is read by its indexes, from 0 while the index is below its length, which is read again before each index:
 * no method of the list is called. It is read each time the union runs, and each time it is asked what it is made of
 * (`partsOf`), never as it is built.
 *
 * @example
 * const validate = union([string(), number()]);
 * validate('hello'); // ok("hello")
 * validate(42);      // ok(42)
 * validate(true);    // err([...all errors...])
 *
 * @param validators - Array of validators to try in order
 * @param options - Configuration options
 * @returns A validator that succeeds if any of the provided validators succeed
 */
export function union<I>(validators: [], options?: UnionOptions): Validator<I, never>;

export function union<I, O1>(validators: [Validator<I, O1>], options?: UnionOptions): Validator<I, O1>;
export function union<I, O1>(
  validators: [MaybeAsyncValidator<I, O1>],
  options?: UnionOptions,
): MaybeAsyncValidator<I, O1>;

export function union<I, O1, O2>(
  validators: [Validator<I, O1>, Validator<I, O2>],
  options?: UnionOptions,
): Validator<I, O1 | O2>;
export function union<I, O1, O2>(
  validators: [MaybeAsyncValidator<I, O1>, MaybeAsyncValidator<I, O2>],
  options?: UnionOptions,
): MaybeAsyncValidator<I, O1 | O2>;

export function union<I, O1, O2, O3>(
  validators: [Validator<I, O1>, Validator<I, O2>, Validator<I, O3>],
  options?: UnionOptions,
): Validator<I, O1 | O2 | O3>;
export function union<I, O1, O2, O3>(
  validators: [MaybeAsyncValidator<I, O1>, MaybeAsyncValidator<I, O2>, MaybeAsyncValidator<I, O3>],
  options?: UnionOptions,
): MaybeAsyncValidator<I, O1 | O2 | O3>;

export function union<I, O1, O2, O3, O4>(
  validators: [Validator<I, O1>, Validator<I, O2>, Validator<I, O3>, Validator<I, O4>],
  options?: UnionOptions,
): Validator<I, O1 | O2 | O3 | O4>;
export function union<I, O1, O2, O3, O4>(
  validators: [
    MaybeAsyncValidator<I, O1>,
    MaybeAsyncValidator<I, O2>,
    MaybeAsyncValidator<I, O3>,
    MaybeAsyncValidator<I, O4>,
  ],
  options?: UnionOptions,
): MaybeAsyncValidator<I, O1 | O2 | O3 | O4>;

export function union<I, O1, O2, O3, O4, O5>(
  validators: [Validator<I, O1>, Validator<I, O2>, Validator<I, O3>, Validator<I, O4>, Validator<I, O5>],
  options?: UnionOptions,
): Validator<I, O1 | O2 | O3 | O4 | O5>;
export function union<I, O1, O2, O3, O4, O5>(
  validators: [
    MaybeAsyncValidator<I, O1>,
    MaybeAsyncValidator<I, O2>,
    MaybeAsyncValidator<I, O3>,
    MaybeAsyncValidator<I, O4>,
    MaybeAsyncValidator<I, O5>,
  ],
  options?: UnionOptions,
): MaybeAsyncValidator<I, O1 | O2 | O3 | O4 | O5>;

export function union<I, O>(validators: Array<Validator<I, O>>, options?: UnionOptions): Validator<I, O>;
export function union<I, O>(
  validators: Array<MaybeAsyncValidator<I, O>>,
  options?: UnionOptions,
): MaybeAsyncValidator<I, O>;

export function union<I, O>(
  validators: Array<MaybeAsyncValidator<I, O>>,
  options?: UnionOptions,
): MaybeAsyncValidator<I, O> {
  const { collectAllErrors = true, errorPrefix } = options || {};

  const buildError = (allErrors: ValidationError[][]) => {
    const reported = (collectAllErrors ? allErrors : allErrors.slice(0, 1)).flat();
    return err(
      errorPrefix ? reported.map((error) => ({ ...error, message: `${errorPrefix}: ${error.message}` })) : reported,
    );
  };

  return markAsked(
    (value, parentPath = []) => {
      if (validators.length === 0) {
        return buildError([[{ path: parentPath, message: 'No validators provided to union' }]]);
      }

      const allErrors: ValidationError[][] = [];

      // Try each validator in order
      for (let i = 0; i < validators.length; i++) {
        // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
        const result = validators[i]!(value, parentPath);

        if (isPromiseLike(result)) {
          // Switch to async path: await this result, then continue sequentially, each member after it run with
          // abortEarly set again as it was when the union ran
          const abortEarly = getAbortEarly();
          return (async () => {
            for (let j = i; j < validators.length; j++) {
              const r = await (j === i
                ? result
                : // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
                  callWithAbortEarly(abortEarly, validators[j]!, value, parentPath));
              if (isOk(r)) return r;
              allErrors.push(r.error);
            }
            return buildError(allErrors);
          })();
        }

        if (isOk(result)) {
          // Return the first successful result
          return result;
        }

        // Collect errors for error reporting
        allErrors.push(result.error);
      }

      // Every validator failed
      return buildError(allErrors);
    },
    { kind: 'union', members: validators },
  );
}

/**
 * Create a discriminated union validator that selects the validator based on
 * a discriminant field's value.
 *
 * The value must be a record ({@link isObjectRecord}), as for `object`: a list, a `Date`, a `Map` and every other value
 * with a type tag of its own fail with `Expected an object`.
 *
 * Its variants are the keys `Object.keys` gives of the map, as an object's fields are: a value whose discriminant is
 * any other key fails with `fallbackMessage`. The map is read as `object` reads its record: each time the union runs,
 * and each time it is asked what it is made of (`partsOf`), never as it is built, so a variant can name the union
 * through a getter. A key of the map whose entry is `undefined`, `null` or otherwise falsy is no variant: its value
 * fails with `fallbackMessage`, and it is not among the variants the union says it has.
 *
 * @example
 * const validate = discriminatedUnion('type', {
 *   text: object({ type: required(literal('text')), content: required(string()) }),
 *   image: object({ type: required(literal('image')), url: required(string()) }),
 * });
 * validate({ type: 'text', content: 'hello' }); // ok(...)
 * validate({ type: 'unknown' });                 // err(...)
 *
 * @param discriminantField - The name of the field to use as discriminant
 * @param validatorMap - Map of discriminant values to validators
 * @param fallbackMessage - Message when the discriminant value is not found
 * @returns A validator that selects the appropriate schema based on the discriminant
 */
export function discriminatedUnion<const M extends Record<string, Validator<unknown, unknown>>>(
  discriminantField: string,
  validatorMap: M,
  fallbackMessage?: string,
): Validator<unknown, ValidatorMapOutput<M>>;
export function discriminatedUnion<const M extends Record<string, MaybeAsyncValidator<unknown, unknown>>>(
  discriminantField: string,
  validatorMap: M,
  fallbackMessage?: string,
): MaybeAsyncValidator<unknown, ValidatorMapOutput<M>>;
export function discriminatedUnion<const M extends Record<string, MaybeAsyncValidator<unknown, unknown>>>(
  discriminantField: string,
  validatorMap: M,
  fallbackMessage: string = `Invalid discriminant value for '${discriminantField}'`,
): MaybeAsyncValidator<unknown, ValidatorMapOutput<M>> {
  return markAsked(
    (value, parentPath = []) => {
      // Ensure value is a record, as object() does
      if (!isObjectRecord(value)) {
        return err([{ path: parentPath, message: 'Expected an object' }]);
      }

      // Extract the discriminant value from the input's own properties, as object() reads its fields
      // eslint-disable-next-line security/detect-object-injection -- discriminantField is a schema-defined string literal
      const discriminantValue = Object.hasOwn(value, discriminantField) ? value[discriminantField] : undefined;

      // Ensure discriminant value exists and is a string
      if (typeof discriminantValue !== 'string') {
        return err([
          {
            path: [...parentPath, discriminantField],
            message: `Missing or invalid discriminant field '${discriminantField}'`,
          },
        ]);
      }

      // Get the validator for this discriminant value from the map's fields, the keys Object.keys gives (isOwnField),
      // so a value like 'constructor' or 'toString' can't reach Object.prototype and run a built-in as the validator
      // eslint-disable-next-line security/detect-object-injection -- discriminantValue is one of validatorMap's fields
      const validator = isOwnField(validatorMap, discriminantValue) ? validatorMap[discriminantValue] : undefined;

      // If no validator is found for this discriminant value, return an error
      if (!validator) {
        return err([
          {
            path: [...parentPath, discriminantField],
            message: `${fallbackMessage}: '${discriminantValue}'`,
          },
        ]);
      }

      // SAFETY: ValidatorMapOutput<M> is derived from the validators in M, so the
      // cast is sound — the runtime result is always one of the branch output types.
      // The variant's answer is handed on as it is, settled or not: what reads it turns a thenable into a promise.
      return validator(value, parentPath) as
        | Result<ValidatorMapOutput<M>, ValidationError[]>
        | Promise<Result<ValidatorMapOutput<M>, ValidationError[]>>;
    },
    { kind: 'discriminatedUnion', field: discriminantField, variants: validatorMap },
  );
}
