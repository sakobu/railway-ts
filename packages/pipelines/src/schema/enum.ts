import { err, ok } from '../result';

import { enumValues } from './enum-members';
import { markValue } from './parts';

import type { Validator } from './core';

/**
 * Create a validator for TypeScript enum values.
 * Works with both string and numeric enums. Of a numeric enum it takes the values only: a name, such as `'Low'` of
 * `enum Level { Low }`, fails, as `parseEnum` reads the enum. Every member counts, whatever its name, such as `'01'`
 * or `200`. The default message lists the values that pass, each once: an excluded value is left out. With every value
 * excluded, it is `No value is allowed`.
 *
 * @example
 * enum Status { Pending = "PENDING", Approved = "APPROVED" }
 * const validate = enumValue(Status);
 * validate("PENDING"); // ok("PENDING")
 * validate("INVALID"); // err([{ path: [], message: 'Value must be one of: PENDING, APPROVED' }])
 *
 * @example
 * // With excluded values
 * const validate = enumValue(Status, "Not allowed", [Status.Pending]);
 * validate("PENDING"); // err(...)
 *
 * @param enumObject - The enum object to validate against
 * @param message - Custom error message
 * @param excludedValues - Values to exclude from the valid set
 * @returns A validator that ensures the value is a valid enum value
 */
export function enumValue<T extends Record<string, string | number>>(
  enumObject: T,
  message?: string,
  excludedValues?: T[keyof T][],
): Validator<unknown, T[keyof T]> {
  return markValue((value, path = []) => {
    const values = enumValues(enumObject);

    if (!values.includes(value as T[keyof T])) {
      // The values that pass, each once: two members can share a value, and an excluded value fails
      const excluded: readonly (string | number)[] = excludedValues ?? [];
      const passing = [...new Set(values)].filter((member) => !excluded.includes(member));
      const defaultMessage = passing.length > 0 ? `Value must be one of: ${passing.join(', ')}` : 'No value is allowed';
      return err([{ path, message: message || defaultMessage }]);
    }

    if (excludedValues && excludedValues.includes(value as T[keyof T])) {
      const defaultMessage = `Selected value is excluded from valid enum values`;
      return err([{ path, message: `${message || defaultMessage}` }]);
    }

    return ok(value as T[keyof T]);
  });
}
