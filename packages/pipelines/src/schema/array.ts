import { ignoreRejections, isPromiseLike, type AnswersNow, type PrimitiveAnswer } from '../internal/answers';
import { NO_ARRAY, outer, own, toInner, type Inner } from '../internal/own';
import { below, depthOf, pathOf, type At } from '../internal/paths';
import { gathered, settled, type Piece } from '../internal/pieces';
import { getAbortEarly } from '../internal/run';
import { err, isOk, ok, type Result } from '../result';

import { DEEPEST, finishInOrder, tooDeep } from './children';
import { mark, markValuesAsked } from './parts';
import { oneOfMessage, rememberedMessage } from './plain';

import type { MaybeAsyncValidator, ValidationError, Validator } from './core';

/**
 * Create a validator for arrays where each item is validated by the provided validator.
 *
 * The array is read by its indexes, from 0 up to its length: no method of the array is called, so one with an
 * `entries()` of its own is validated by what `value[i]` reads at each index.
 *
 * Called at a path of 500 keys or more, it fails at once with one error there, `Nested too deep: 500 keys or more`,
 * before it reads the value, so no value nested deep can run the stack out.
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
  // The item's validator is the same at each run, so how the library's own call it is chosen once
  const item = toInner(itemValidator);
  // What the library's own call: its errors are pieces, and the function users call makes their list once
  const inner: Inner<unknown, O[]> = (value, at) => {
    if (depthOf(at) >= DEEPEST) return tooDeep(at);
    if (!Array.isArray(value)) {
      return err([{ path: pathOf(at), message: 'Expected an array' }]);
    }

    const abortEarly = getAbortEarly();
    const pieces: Piece[] = [];
    const validatedItems: O[] = Array.from({ length: value.length }) as O[];

    for (let i = 0; i < value.length; i += 1) {
      // eslint-disable-next-line security/detect-object-injection -- an index below the array's length
      const result = item(value[i] as I, below(at, i.toString()));
      if (isPromiseLike(result)) {
        // From here on, each item's answer is kept in its place, so errors come in index order
        return finishInOrder(
          i,
          result,
          value.length,
          // eslint-disable-next-line security/detect-object-injection -- an index below the array's length
          (j) => item(value[j] as I, below(at, j.toString())),
          (j, kept) => {
            // eslint-disable-next-line security/detect-object-injection -- an index below the array's length
            validatedItems[j] = kept;
          },
          pieces,
          abortEarly,
          validatedItems,
        );
      }
      if (isOk(result)) {
        // eslint-disable-next-line security/detect-object-injection -- an index below the array's length
        validatedItems[i] = result.value;
      } else {
        pieces.push(settled(result.error));
        if (abortEarly) break;
      }
    }

    if (pieces.length > 0) return err(gathered(pieces));
    return ok(validatedItems);
  };
  return mark(
    // A union sets it aside for a value that is no array
    own(outer(inner), inner, (value) => (Array.isArray(value) ? undefined : NO_ARRAY)),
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
  return own((value, at: At = []) => {
    if (value.length < min) {
      return err([{ path: pathOf(at), message }]);
    }
    return ok(value);
  });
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
  return own((value, at: At = []) => {
    if (value.length > max) {
      return err([{ path: pathOf(at), message }]);
    }
    return ok(value);
  });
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
 * Finishes {@link unique} from the key at `first`, which answers later: reads every key after it, then checks them in
 * index order against the keys already seen, once all settle. Outside unique()'s loop, so a list whose keys all answer
 * now makes no closure.
 */
const uniqueLater = <T>(
  value: T[],
  first: number,
  key: PromiseLike<unknown>,
  keyExtractor: (item: T) => unknown,
  seen: Set<unknown>,
  at: At,
  message: string,
): Promise<Result<T[], ValidationError[]>> => {
  const rest: unknown[] = [key];
  try {
    for (let j = first + 1; j < value.length; j += 1) {
      // eslint-disable-next-line security/detect-object-injection -- an index below the array's length
      rest.push(keyExtractor(value[j]!));
    }
  } catch (error) {
    // The throw is the answer; the keys read before it are left to settle unheard
    ignoreRejections(rest);
    throw error;
  }
  return Promise.all(rest).then((keys) => {
    for (const [k, settled] of keys.entries()) {
      if (seen.has(settled)) return err([{ path: pathOf(below(at, (first + k).toString())), message }]);
      seen.add(settled);
    }
    return ok(value);
  });
};

/**
 * Validate that an array contains only unique values.
 *
 * The array is read by its indexes, as `array` reads it: no method of the array is called.
 *
 * A key that `keyExtractor` gives may answer later, as `object()` reads an answer, such as a hash from
 * `crypto.subtle.digest`: every key from it on is read, and the list is checked in index order once they settle, so the
 * duplicate reported is the one sync keys would give, and the validator gives a native promise of the `Result`. While
 * every key answers now, it answers now and stops at the first duplicate. Without `keyExtractor`, each item is its own
 * key, compared as it is.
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
 * @param keyExtractor - Optional function to extract a comparison key from each item, now or later
 * @returns A validator that checks for unique array values: a `MaybeAsyncValidator` when a key's type fits a thenable
 */
// The key extractor stays optional, as it was: each overload takes `undefined` for it, as a wrapper's optional one gives
export function unique<T>(message?: string, keyExtractor?: undefined): Validator<T[], T[]>;
export function unique<T, K>(
  message: string | undefined,
  keyExtractor: ((item: T) => K) | undefined,
): AnswersNow<K> extends true ? Validator<T[], T[]> : MaybeAsyncValidator<T[], T[]>;
// With the item's type given and the key's left out, TypeScript infers no key type: a primitive key is read now, and any
// other key may answer later
export function unique<T>(
  message: string | undefined,
  keyExtractor: ((item: T) => PrimitiveAnswer) | undefined,
): Validator<T[], T[]>;
export function unique<T>(
  message: string | undefined,
  keyExtractor: ((item: T) => unknown) | undefined,
): MaybeAsyncValidator<T[], T[]>;
export function unique<T>(
  message: string = 'Array must contain unique values',
  keyExtractor?: (item: T) => unknown,
): MaybeAsyncValidator<T[], T[]> {
  return own((value, at: At = []) => {
    const seen = new Set<unknown>();

    for (let i = 0; i < value.length; i += 1) {
      // eslint-disable-next-line security/detect-object-injection -- an index below the array's length
      const item = value[i]!;
      const key = keyExtractor ? keyExtractor(item) : item;

      if (keyExtractor && isPromiseLike(key)) return uniqueLater(value, i, key, keyExtractor, seen, at, message);

      if (seen.has(key)) return err([{ path: pathOf(below(at, i.toString())), message }]);
      seen.add(key);
    }

    return ok(value);
  });
}

/**
 * Throws a `TypeError` that names the function, `name`, when `values` is no list. The types rule out anything but a
 * list, but a JavaScript caller can pass a string, whose `includes()` would match any substring of it.
 */
const checkList = (values: unknown, name: string): void => {
  if (!Array.isArray(values)) throw new TypeError(`${name}() takes a list of the allowed values`);
};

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
 * Asked what it is made of (`partsOf`), it reads the list again and says its values, `{ kind: 'value', values }`, while
 * the list holds primitives only, and nothing while it holds an object, a list or a function.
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
  checkList(allowedValues, 'oneOf');
  return markValuesAsked(oneOfCheck(allowedValues, message), allowedValues);
}

/**
 * The validator `oneOf()` builds, made apart so that `stringEnum()` calls it at its own path, a link. The function is
 * returned where it is written, so it takes no name.
 */
const oneOfCheck = <T>(
  allowedValues: T[],
  message: string | undefined,
): ((value: T, at?: At) => Result<T, ValidationError[]>) => {
  const messageOf = rememberedMessage(oneOfMessage);
  return own((value: T, at: At = []) => {
    if (!allowedValues.includes(value)) {
      return err([{ path: pathOf(at), message: message ?? messageOf(allowedValues) }]);
    }
    return ok(value);
  });
};

/**
 * Create a validator that ensures a value is a string and one of the allowed enum values.
 *
 * The list is read each time the validator runs, and the default message is made when a value fails, from the list as
 * it is then, as `oneOf()` makes it: each value once, or `No value is allowed` for an empty list. Asked what it is made
 * of (`partsOf`), it reads the list again and says it takes strings and those values,
 * `{ kind: 'value', takes: 'string', values }`.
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
  // A default, not an optional parameter, so that stringEnum.length is 1, as curry() reads it and the namespace below states
  // eslint-disable-next-line unicorn/no-useless-undefined
  message: string | undefined = undefined,
): Validator<unknown, T> {
  checkList(allowedValues, 'stringEnum');
  // A string is checked as oneOf() checks a value, with the same message
  const isAllowed = oneOfCheck(allowedValues, message);
  return markValuesAsked(
    own((value, at: At = []) =>
      typeof value === 'string'
        ? isAllowed(value as T, at)
        : err([{ path: pathOf(at), message: message ?? 'Value must be a string' }]),
    ),
    allowedValues,
    'string',
  );
}
export declare namespace stringEnum {
  export const length: 1;
}
