import { isPromiseLike } from '../internal/answers';
import { err, isOk, ok } from '../result';

import { _getAbortEarly } from './core';
import { mark, markAsked } from './parts';

import type { MaybeAsyncValidator, ValidationError, Validator } from './core';

/** The longest an array can be. */
const MAX_ARRAY_LENGTH = 2 ** 32 - 1;

/**
 * Whether an array can have this length. A tuple of any other length is one that no array matches, and says a length
 * of 0.
 */
const isArrayLength = (length: number): boolean =>
  Number.isInteger(length) && length >= 0 && length <= MAX_ARRAY_LENGTH;

/**
 * Extracts output types from an array of validators into a tuple type.
 * Not exported, but kept in the published declarations because `tuple()`'s
 * signature uses it.
 */
type TupleType<V extends ReadonlyArray<MaybeAsyncValidator<unknown, unknown>>> = {
  [K in keyof V]: V[K] extends Validator<unknown, infer O>
    ? O
    : V[K] extends MaybeAsyncValidator<unknown, infer O>
      ? O
      : never;
};

/**
 * Validate a heterogeneous tuple where each position has its own validator.
 *
 * The array is read by its indexes, as `array` reads it: no method of the array is called. The list of validators is
 * read by its indexes too, as `union` reads its list: each time the tuple runs, and each time it is asked what it is
 * made of (`partsOf`), never as it is built. Its length is read once, as a run given an array or an ask starts. The
 * run checks the array against it, so an entry a validator adds to the list as the tuple runs is no item of that run,
 * and one it takes out before the run reaches it throws a `TypeError`, as a hole in the list does. An ask says the
 * items a run checks, by the same rule.
 *
 * @example
 * const validate = tuple([string(), number(), boolean()]);
 * validate(['a', 1, true]); // ok(["a", 1, true])
 * validate(['a', 1]);       // err([{ path: [], message: 'Expected tuple of length 3, got 2' }])
 *
 * @param validators - Array of validators, one for each tuple position
 * @returns A validator that ensures the input is a tuple matching the validator array
 */
export function tuple<V extends ReadonlyArray<Validator<unknown, unknown>>>(
  validators: V,
): Validator<unknown, TupleType<V>>;
export function tuple<V extends ReadonlyArray<MaybeAsyncValidator<unknown, unknown>>>(
  validators: V,
): MaybeAsyncValidator<unknown, TupleType<V>>;
export function tuple<V extends ReadonlyArray<MaybeAsyncValidator<unknown, unknown>>>(
  validators: V,
): MaybeAsyncValidator<unknown, TupleType<V>> {
  return markAsked(
    (value, parentPath = []) => {
      if (!Array.isArray(value)) {
        return err([{ path: parentPath, message: 'Expected an array' }]);
      }

      // The list's length is read once as the run starts, and the length check, the output and the loop all go by it,
      // so the run is ok only when it checked every item. Each entry is read by index as the loop reaches it
      const { length } = validators;
      if (value.length !== length) {
        return err([
          {
            path: parentPath,
            message: `Expected tuple of length ${length}, got ${value.length}`,
          },
        ]);
      }

      const abortEarly = _getAbortEarly();
      const allErrors: ValidationError[] = [];
      const validatedItems: unknown[] = Array.from({ length });
      const pendingResults: Promise<void>[] = [];

      // By index, as union() reads its list: no method of the list is called
      for (let i = 0; i < length; i += 1) {
        if (abortEarly && allErrors.length > 0) break;

        // An entry taken out of the list since the run started is undefined here, and calling it throws, as a hole does
        // eslint-disable-next-line security/detect-object-injection -- an index below the length the run read
        const validator = validators[i]!;

        const itemPath = [...parentPath, i.toString()];
        // eslint-disable-next-line security/detect-object-injection -- an index below the array's length
        const item: unknown = value[i];
        const result = validator(item, itemPath);

        if (isPromiseLike(result)) {
          if (abortEarly && allErrors.length > 0) continue;
          const index = i;
          pendingResults.push(
            Promise.resolve(result).then((r) => {
              if (isOk(r)) {
                // eslint-disable-next-line security/detect-object-injection -- an index below the length the run read
                validatedItems[index] = r.value;
              } else {
                allErrors.push(...r.error);
              }
            }),
          );
        } else if (isOk(result)) {
          // eslint-disable-next-line security/detect-object-injection -- an index below the length the run read
          validatedItems[i] = result.value;
        } else {
          allErrors.push(...result.error);
          if (abortEarly) break;
        }
      }

      if (pendingResults.length > 0) {
        return Promise.all(pendingResults).then(() => {
          if (allErrors.length > 0) return err(allErrors);
          return ok(validatedItems as TupleType<V>);
        });
      }

      if (allErrors.length > 0) return err(allErrors);
      return ok(validatedItems as TupleType<V>);
    },
    { kind: 'tuple', items: validators },
  );
}

/**
 * Validate a homogeneous tuple where all elements share the same type and fixed length.
 *
 * The array is read by its indexes, as `array` reads it: no method of the array is called.
 *
 * @example
 * const point3D = tupleOf(number(), 3);  // [number, number, number]
 * point3D([1, 2, 3]); // ok([1, 2, 3])
 * point3D([1, 2]);    // err([{ path: [], message: 'Expected tuple of length 3, got 2' }])
 *
 * @param elementValidator - Validator to apply to each element
 * @param length - Fixed length of the tuple
 * @returns A validator that ensures the input is a tuple of the specified length
 */
export function tupleOf<T>(elementValidator: Validator<unknown, T>, length: 1): Validator<unknown, [T]>;
export function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: 1,
): MaybeAsyncValidator<unknown, [T]>;
export function tupleOf<T>(elementValidator: Validator<unknown, T>, length: 2): Validator<unknown, [T, T]>;
export function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: 2,
): MaybeAsyncValidator<unknown, [T, T]>;
export function tupleOf<T>(elementValidator: Validator<unknown, T>, length: 3): Validator<unknown, [T, T, T]>;
export function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: 3,
): MaybeAsyncValidator<unknown, [T, T, T]>;
export function tupleOf<T>(elementValidator: Validator<unknown, T>, length: 4): Validator<unknown, [T, T, T, T]>;
export function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: 4,
): MaybeAsyncValidator<unknown, [T, T, T, T]>;
export function tupleOf<T>(elementValidator: Validator<unknown, T>, length: 5): Validator<unknown, [T, T, T, T, T]>;
export function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: 5,
): MaybeAsyncValidator<unknown, [T, T, T, T, T]>;
export function tupleOf<T>(elementValidator: Validator<unknown, T>, length: 6): Validator<unknown, [T, T, T, T, T, T]>;
export function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: 6,
): MaybeAsyncValidator<unknown, [T, T, T, T, T, T]>;
export function tupleOf<T>(
  elementValidator: Validator<unknown, T>,
  length: 7,
): Validator<unknown, [T, T, T, T, T, T, T]>;
export function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: 7,
): MaybeAsyncValidator<unknown, [T, T, T, T, T, T, T]>;
export function tupleOf<T>(
  elementValidator: Validator<unknown, T>,
  length: 8,
): Validator<unknown, [T, T, T, T, T, T, T, T]>;
export function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: 8,
): MaybeAsyncValidator<unknown, [T, T, T, T, T, T, T, T]>;
export function tupleOf<T>(
  elementValidator: Validator<unknown, T>,
  length: 9,
): Validator<unknown, [T, T, T, T, T, T, T, T, T]>;
export function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: 9,
): MaybeAsyncValidator<unknown, [T, T, T, T, T, T, T, T, T]>;
export function tupleOf<T>(
  elementValidator: Validator<unknown, T>,
  length: 10,
): Validator<unknown, [T, T, T, T, T, T, T, T, T, T]>;
export function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: 10,
): MaybeAsyncValidator<unknown, [T, T, T, T, T, T, T, T, T, T]>;
export function tupleOf<T>(elementValidator: Validator<unknown, T>, length: number): Validator<unknown, T[]>;
export function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: number,
): MaybeAsyncValidator<unknown, T[]>;
export function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: number,
): MaybeAsyncValidator<unknown, T[]> {
  return mark(
    (value, parentPath = []) => {
      if (!Array.isArray(value)) {
        return err([{ path: parentPath, message: 'Expected an array' }]);
      }

      if (value.length !== length) {
        return err([
          {
            path: parentPath,
            message: `Expected tuple of length ${length}, got ${value.length}`,
          },
        ]);
      }

      const abortEarly = _getAbortEarly();
      const allErrors: ValidationError[] = [];
      const validatedItems: T[] = Array.from({ length }) as T[];
      const pendingResults: Promise<void>[] = [];

      for (let i = 0; i < value.length; i += 1) {
        if (abortEarly && allErrors.length > 0) break;

        // eslint-disable-next-line security/detect-object-injection -- an index below the array's length
        const item: unknown = value[i];
        const itemPath = [...parentPath, i.toString()];
        const result = elementValidator(item, itemPath);

        if (isPromiseLike(result)) {
          if (abortEarly && allErrors.length > 0) continue;
          const index = i;
          pendingResults.push(
            Promise.resolve(result).then((r) => {
              if (isOk(r)) {
                // eslint-disable-next-line security/detect-object-injection -- an index below the array's length
                validatedItems[index] = r.value;
              } else {
                allErrors.push(...r.error);
              }
            }),
          );
        } else if (isOk(result)) {
          // eslint-disable-next-line security/detect-object-injection -- an index below the array's length
          validatedItems[i] = result.value;
        } else {
          allErrors.push(...result.error);
          if (abortEarly) break;
        }
      }

      if (pendingResults.length > 0) {
        return Promise.all(pendingResults).then(() => {
          if (allErrors.length > 0) return err(allErrors);
          return ok(validatedItems as T[] & { length: typeof length });
        });
      }

      if (allErrors.length > 0) return err(allErrors);
      return ok(validatedItems as T[] & { length: typeof length });
    },
    { kind: 'array', item: elementValidator, length: isArrayLength(length) ? length : 0 },
  );
}
