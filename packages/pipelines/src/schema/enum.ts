import { err, ok } from '../result';

import { enumMembers, memberOfValue } from './enum-members';
import { markValue } from './parts';
import { oneOfMessage } from './plain';

import type { Validator } from './core';

/**
 * Create a validator for TypeScript enum values.
 * Works with both string and numeric enums. Of a numeric enum it takes the values only: a name, such as `'Low'` of
 * `enum Level { Low }`, fails, as `parseEnum` reads the enum. Every member counts, whatever its name, such as `'01'`
 * or `200`. It gives the member's own value, as `parseEnum` does: `-0` gives the member `0`. The enum is read each time
 * the validator runs, so a member added to it afterwards passes. The default message is made when a value fails, and
 * lists the values that pass then, each once: an excluded value is left out. With every value excluded, it is
 * `No value is allowed`.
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
    const member = memberOfValue(enumObject, value);

    if (member === undefined) {
      // The values that pass, each once: two members can share a value, and an excluded value fails
      const excluded: readonly (string | number)[] = excludedValues ?? [];
      const passing = [...new Set(enumMembers(enumObject).map(([, held]) => held))].filter(
        (held) => !excluded.includes(held),
      );
      return err([{ path, message: message || oneOfMessage(passing) }]);
    }

    if (excludedValues && excludedValues.includes(member[1])) {
      const defaultMessage = `Selected value is excluded from valid enum values`;
      return err([{ path, message: `${message || defaultMessage}` }]);
    }

    return ok(member[1]);
  });
}
