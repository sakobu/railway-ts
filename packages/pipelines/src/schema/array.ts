import { isPromiseLike } from '../internal/answers';
import { err, isOk, ok } from '../result';

import { _getAbortEarly } from './core';
import { mark, markValue } from './parts';
import { oneOfMessage, rememberedMessage } from './plain';

import type { MaybeAsyncValidator, ValidationError, Validator } from './core';

/**
 * Create a validator for arrays where each item is validated by the provided validator.
 *
 * The array is read by its indexes, from 0 up to its length: no method of the array is called, so one with an
 * `entries()` of its own is validated by what `value[i]` reads at each index.
 *
 * @example
 * const validate = array(string());
 * validate(['a', 'b']);   // ok(["a", "b"])
 * validate('not array');  // err([{ path: [], message: 'Expected an array' }])
 *
 * @param itemValidator - The validator to apply to each array item
 * @returns A validator that validates arrays of items
 */
export function array<I, O>(itemValidator: Validator<I, O>): Validator<unknown, O[]>;
export function array<I, O>(itemValidator: MaybeAsyncValidator<I, O>): MaybeAsyncValidator<unknown, O[]>;
export function array<I, O>(itemValidator: MaybeAsyncValidator<I, O>): MaybeAsyncValidator<unknown, O[]> {
  return mark(
    (value, parentPath = []) => {
      if (!Array.isArray(value)) {
        return err([{ path: parentPath, message: 'Expected an array' }]);
      }

      const abortEarly = _getAbortEarly();
      const allErrors: ValidationError[] = [];
      const validatedItems: O[] = Array.from({ length: value.length }) as O[];
      const pendingResults: Promise<void>[] = [];

      for (let i = 0; i < value.length; i += 1) {
        if (abortEarly && allErrors.length > 0) break;

        // eslint-disable-next-line security/detect-object-injection -- an index below the array's length
        const item: unknown = value[i];
        const itemPath = [...parentPath, i.toString()];
        const result = itemValidator(item as I, itemPath);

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
          return ok(validatedItems);
        });
      }

      if (allErrors.length > 0) return err(allErrors);
      return ok(validatedItems);
    },
    { kind: 'array', item: itemValidator },
  );
}

/**
 * Validate that an array has at least a minimum number of items.
 *
 * @example
 * const validate = minItems(2);
 * validate([1, 2, 3]); // ok([1, 2, 3])
 * validate([1]);       // err([{ path: [], message: 'Array must have at least 2 items' }])
 *
 * @param min - The minimum number of items required
 * @param message - Custom error message
 * @returns A validator that checks minimum array length
 */
export function minItems<T>(
  min: number,
  message: string = `Array must have at least ${min} items`,
): Validator<T[], T[]> {
  return (value, path = []) => {
    if (value.length < min) {
      return err([{ path, message }]);
    }
    return ok(value);
  };
}

/**
 * Validate that an array has at most a maximum number of items.
 *
 * @example
 * const validate = maxItems(2);
 * validate([1, 2]);    // ok([1, 2])
 * validate([1, 2, 3]); // err([{ path: [], message: 'Array must have at most 2 items' }])
 *
 * @param max - The maximum number of items allowed
 * @param message - Custom error message
 * @returns A validator that checks maximum array length
 */
export function maxItems<T>(
  max: number,
  message: string = `Array must have at most ${max} items`,
): Validator<T[], T[]> {
  return (value, path = []) => {
    if (value.length > max) {
      return err([{ path, message }]);
    }
    return ok(value);
  };
}

/**
 * Validate that an array is not empty.
 *
 * @example
 * const validate = notEmpty();
 * validate([1]);  // ok([1])
 * validate([]);   // err([{ path: [], message: 'Array must not be empty' }])
 *
 * @param message - Custom error message
 * @returns A validator that checks the array is not empty
 */
export function notEmpty<T>(message: string = 'Array must not be empty'): Validator<T[], T[]> {
  return minItems(1, message);
}

/**
 * Validate that an array contains only unique values.
 *
 * The array is read by its indexes, as `array` reads it: no method of the array is called.
 *
 * @example
 * const validate = unique();
 * validate([1, 2, 3]);    // ok([1, 2, 3])
 * validate([1, 2, 2, 3]); // err([{ path: ['2'], message: 'Array must contain unique values' }])
 *
 * @example
 * // With custom key extractor for objects
 * const validate = unique<{ id: number }>('Duplicate ID', (item) => item.id);
 *
 * @param message - Custom error message
 * @param keyExtractor - Optional function to extract a comparison key from each item
 * @returns A validator that checks for unique array values
 */
export function unique<T>(
  message: string = 'Array must contain unique values',
  keyExtractor?: (item: T) => unknown,
): Validator<T[], T[]> {
  return (value, path = []) => {
    const seen = new Set();

    for (let i = 0; i < value.length; i += 1) {
      // eslint-disable-next-line security/detect-object-injection -- an index below the array's length
      const item = value[i]!;
      const key = keyExtractor ? keyExtractor(item) : item;

      if (seen.has(key)) {
        return err([
          {
            path: [...path, i.toString()],
            message,
          },
        ]);
      }
      seen.add(key);
    }

    return ok(value);
  };
}

/**
 * Create a validator that ensures a value is one of the allowed values.
 *
 * Values compare as `includes` compares them: `NaN` matches `NaN`, and `0` and `-0` match each other. An object, a list
 * or a function matches by reference. The list is read each time the validator runs, so a value added to it afterwards
 * passes, and one taken out fails. The default message is made when a value fails, from the list as it is then, and
 * given again while a later failure finds the list holding the same primitives, so failing values share one message: it
 * names each allowed value once, as `includes` matches them, as `literal()` names it, without quotes, and a hole in the
 * list as `undefined`: `Value must be one of: pending, approved`. For an empty list it is `No value is allowed`.
 * Naming the values never throws, so a failing value always gets its message.
 *
 * @example
 * const validate = oneOf(['pending', 'approved', 'rejected']);
 * validate('approved'); // ok("approved")
 * validate('unknown');  // err([{ path: [], message: 'Value must be one of: pending, approved, rejected' }])
 *
 * @param allowedValues - Array of acceptable values
 * @param message - Custom error message
 * @returns A validator that checks if a value is in the allowed list
 * @throws {TypeError} When `allowedValues` is not a list
 */
export function oneOf<T>(allowedValues: T[], message?: string): Validator<T> {
  // The types rule out anything but a list, but a JavaScript caller can pass a string, whose includes() would match
  // any substring of it
  if (!Array.isArray(allowedValues)) throw new TypeError('oneOf() takes a list of the allowed values');
  const messageOf = rememberedMessage(oneOfMessage);
  return (value, path = []) => {
    if (!allowedValues.includes(value)) {
      return err([{ path, message: message ?? messageOf(allowedValues) }]);
    }
    return ok(value);
  };
}

/**
 * Create a validator that ensures a value is a string and one of the allowed enum values.
 *
 * The list is read each time the validator runs, and the default message is made when a value fails, from the list as
 * it is then, as `oneOf()` makes it: each value once, or `No value is allowed` for an empty list.
 *
 * @example
 * const validate = stringEnum(['admin', 'user']);
 * validate('admin'); // ok("admin")
 * validate(42);      // err([{ path: [], message: 'Value must be a string' }])
 * validate('other'); // err([{ path: [], message: 'Value must be one of: admin, user' }])
 * stringEnum(['admin', 'user'], 'Pick a role')(42); // err([{ path: [], message: 'Pick a role' }])
 *
 * @param allowedValues - Array of acceptable string enum values
 * @param message - Custom error message, for every failure, a value that is no string included. When none is given, a
 * value that is no string fails with `'Value must be a string'`, and any other with `'Value must be one of: '` and the
 * allowed values.
 * @returns A validator that checks if a value is a string and in the allowed list
 * @throws {TypeError} When `allowedValues` is not a list
 */
export function stringEnum<T extends string>(
  allowedValues: T[],
  // A default, not an optional parameter, so that stringEnum.length is 1, as curry() reads it
  // eslint-disable-next-line unicorn/no-useless-undefined
  message: string | undefined = undefined,
): Validator<unknown, T> {
  // The types rule out anything but a list, but a JavaScript caller can pass a string, whose includes() would match
  // any substring of it
  if (!Array.isArray(allowedValues)) throw new TypeError('stringEnum() takes a list of the allowed values');
  const messageOf = rememberedMessage(oneOfMessage);
  return markValue((value, path = []) => {
    if (typeof value !== 'string') {
      return err([{ path, message: message ?? 'Value must be a string' }]);
    }
    if (!allowedValues.includes(value as T)) {
      return err([{ path, message: message ?? messageOf(allowedValues) }]);
    }
    return ok(value as T);
  });
}
