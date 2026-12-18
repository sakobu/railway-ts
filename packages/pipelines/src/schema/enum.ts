import { own } from '../internal/own';
import { pathOf, type At } from '../internal/paths';
import { err, ok } from '../result';

import { entriesOf, enumMembers, holdsEntries, memberOfValue } from './enum-members';
import { markValue, VALUE } from './parts';
import { holdsSame, oneOfMessage } from './plain';

import type { Validator } from './core';
import type { EnumEntries } from './enum-members';

/**
 * Create a validator for TypeScript enum values.
 * Works with both string and numeric enums. Of a numeric enum it takes the values only: a name, such as `'Low'` of
 * `enum Level { Low }`, fails, as `parseEnum` reads the enum. Every member counts, whatever its name, such as `'01'`
 * or `200`. It gives the member's own value, as `parseEnum` does: `-0` gives the member `0`. The enum is read by the
 * keys `Object.keys` gives, each time the validator runs, so a member added to it afterwards passes. The default
 * message is made when a value fails, and lists the values that pass then, each once: an excluded value is left out.
 * With every value excluded, it is `No value is allowed`. It is given again while a later failure finds the same enum
 * and excluded values.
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
  // The default message for a value that is no member, kept while the enum and the excluded values stay the same
  let named:
    | { readonly entries: EnumEntries; readonly excluded: readonly unknown[]; readonly message: string }
    | undefined;
  const memberMessage = (): string => {
    const excluded: readonly (string | number)[] = excludedValues ?? [];
    if (named !== undefined && holdsEntries(enumObject, named.entries) && holdsSame(excluded, named.excluded)) {
      return named.message;
    }
    // What is kept is read before the message is made, so a member whose own code changes the enum as it is named
    // leaves nothing kept
    const entries = entriesOf(enumObject);
    const kept = [...excluded];
    // The values that pass, each once (oneOfMessage names each once): two members can share a value, and an excluded
    // value fails
    const passing = enumMembers(enumObject)
      .map(([, held]) => held)
      .filter((held) => !excluded.includes(held));
    const message = oneOfMessage(passing);
    named = entries === undefined ? undefined : { entries, excluded: kept, message };
    return message;
  };

  return markValue(
    own((value, at: At = []) => {
      const member = memberOfValue(enumObject, value);

      if (member === undefined) {
        return err([{ path: pathOf(at), message: message || memberMessage() }]);
      }

      if (excludedValues && excludedValues.includes(member[1])) {
        const defaultMessage = `Selected value is excluded from valid enum values`;
        return err([{ path: pathOf(at), message: `${message || defaultMessage}` }]);
      }

      return ok(member[1]);
    }),
    VALUE,
  );
}
