import { own } from '../internal/own';
import { pathOf, type At } from '../internal/paths';
import { err, fromTry, mapErr, ok } from '../result';

import { dayTimeOfText, isDate, makeDate, readDateText, timeOf, timeOfDateTimeText } from './dates';
import { enumMembers, memberOfValue } from './enum-members';
import { markValue, TAKES_STRING, VALUE } from './parts';

import type { Validator } from './core';
import type { EnumMember } from './enum-members';

/**
 * Create a validator that parses input into a number.
 * Accepts both numbers and string representations of numbers. `NaN` fails, as the string `'NaN'` does and as
 * `number()` fails it, so a number input's `valueAsNumber` left empty fails. `Infinity` passes, as `number()` passes
 * it: add `finite()` to fail it.
 *
 * @example
 * const validate = parseNumber();
 * validate('25');           // ok(25)
 * validate(42);             // ok(42)
 * validate('not a number'); // err([{ path: [], message: 'Must be a valid number' }])
 * validate(Number.NaN);     // err([{ path: [], message: 'Must be a valid number' }])
 *
 * @param message - Custom error message
 * @returns A validator that parses and validates numbers
 */
export function parseNumber(message: string = 'Must be a valid number'): Validator<unknown, number> {
  return markValue(
    own((value, at: At = []) => {
      // The number the input is, or NaN: a blank string is no number, though Number() reads it as 0
      let num = Number.NaN;
      if (typeof value === 'number') num = value;
      else if (typeof value === 'string' && value.trim() !== '') num = Number(value);
      return Number.isNaN(num) ? err([{ path: pathOf(at), message }]) : ok(num);
    }),
    VALUE,
  );
}

/**
 * Create a validator that parses input into a BigInt.
 * Accepts BigInt values, strings, and integer numbers. An empty or blank string fails, as `parseNumber()` fails one,
 * though `BigInt()` reads it as `0n`.
 *
 * @example
 * const validate = parseBigInt();
 * validate("9007199254740993"); // ok(9007199254740993n)
 * validate(123n);               // ok(123n)
 * validate(42);                 // ok(42n)
 *
 * @param message - Custom error message, for every failure, a number that is no integer included. When none is given, a
 * number that is no integer, such as `1.5`, `NaN` or `Infinity`, fails with `'Cannot convert non-integer number to
 * BigInt'`, and anything else with `'Must be a valid BigInt'`.
 * @returns A validator that parses and validates BigInt values
 */
export function parseBigInt(
  // A default, not an optional parameter, so that parseBigInt.length is 0, as curry() reads it and the namespace below states
  // eslint-disable-next-line unicorn/no-useless-undefined
  message: string | undefined = undefined,
): Validator<unknown, bigint> {
  return markValue(
    own((value, at: At = []) => {
      if (typeof value === 'bigint') return ok(value);
      if (typeof value === 'number' && !Number.isInteger(value)) {
        return err([{ path: pathOf(at), message: message ?? 'Cannot convert non-integer number to BigInt' }]);
      }
      // A blank string is no number, though BigInt() reads it as 0n
      if (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) {
        try {
          return ok(BigInt(value));
        } catch {
          // Text that BigInt() can't read fails below, as anything else does
        }
      }
      return err([{ path: pathOf(at), message: message ?? 'Must be a valid BigInt' }]);
    }),
    VALUE,
  );
}
export declare namespace parseBigInt {
  export const length: 0;
}

/**
 * The member a text names: a member's value, then a member's name, then a member's value as `String()` writes it, then
 * a member's name whatever its case. So a member named `'01'` is found by its name though another member's value is 1,
 * and of a numeric enum `'1'` gives the member 1 where `''`, `' 1 '`, `'1.0'` or `'0x1'` gives none.
 *
 * @param members - The enum's members
 * @param text - The text
 * @returns The member, or `undefined`
 */
const memberOfText = <V extends string | number>(
  members: readonly EnumMember<V>[],
  text: string,
): EnumMember<V> | undefined => {
  const lowerText = text.toLowerCase();
  return (
    members.find(([, member]) => member === text) ??
    members.find(([key]) => key === text) ??
    members.find(([, member]) => String(member) === text) ??
    members.find(([key]) => key.toLowerCase() === lowerText)
  );
};

/**
 * Create a validator that parses input into enum values.
 * A member's value, or its name, gives the member's value: a string is a member's value, then a member's name, then a
 * member's value as `String()` writes it, such as `'1'` for 1 or `'0.5'` for 0.5, then a member's name whatever its
 * case. So of a numeric enum an empty or blank string fails, and so does any other way to write a member's number, such
 * as `' 1 '`, `'1.0'`, `'+1'` or `'0x1'`. Every member counts, whatever its name: a member named `'01'` or `200` is
 * found by its value, or by its name as a string such as `'200'`. It gives the member's own value: `-0` gives the
 * member `0`. The enum is read by the keys `Object.keys` gives, each time the validator runs, so a member added to it
 * afterwards is found.
 *
 * @example
 * enum Status { Pending = "PENDING", Approved = "APPROVED" }
 * const validate = parseEnum(Status);
 * validate("PENDING");  // ok("PENDING")
 * validate("pending");  // ok("PENDING") — case-insensitive key match
 *
 * @example
 * enum Level { Low, High }
 * const validate = parseEnum(Level);
 * validate("1"); // ok(1)
 * validate("");  // err([{ path: [], message: 'Must be a valid enum value' }]) — an empty select
 *
 * @param enumObject - The enum object to parse values into
 * @param message - Custom error message
 * @returns A validator that parses to enum values
 */
export function parseEnum<T extends Record<string, string | number>>(
  enumObject: T,
  message: string = `Must be a valid enum value`,
): Validator<unknown, T[keyof T]> {
  return markValue(
    own((value, at: At = []) => {
      // A text's four readings share one list of the members; any other value is found without listing them
      const member =
        typeof value === 'string' ? memberOfText(enumMembers(enumObject), value) : memberOfValue(enumObject, value);
      return member === undefined ? err([{ path: pathOf(at), message }]) : ok(member[1]);
    }),
    VALUE,
  );
}

/**
 * Create a validator that parses input into a Date object.
 *
 * Accepts a `Date`, a numeric timestamp, and text in these forms, read with calendar arithmetic, so the answer is the
 * same in every engine:
 * - a day, `YYYY-MM-DD`, as a date input gives it: the `Date` of that day at midnight UTC, which the date checks read
 *   as that day in every time zone;
 * - an ISO datetime, `YYYY-MM-DDTHH:mm`, with seconds and a fraction of them if any, and `Z` or `±HH:mm`, as JSON,
 *   dayjs, Luxon and Postgres write one, or `±HHmm`, as Python's `strftime('%z')` and PHP's `DATE_ISO8601` write an
 *   offset: that moment. With no zone, as a `datetime-local` input gives it, it is local time where the check runs;
 * - a year of a sign and six digits in either, as `toISOString` writes one outside 0 to 9999;
 * - what a `Date`'s `toString()` and `toUTCString()` write, as `String(date)` and an HTTP date give them: that moment.
 *
 * Any other text fails, since each engine reads it its own way: a year or a month alone, a space in place of the `T`,
 * lowercase letters, text around the date, a day the calendar doesn't have, such as `'2021-02-30'`, and every typed or
 * local form, such as `'12/14/2026'` or `'May 15 2021'`. Read those with a date library and pass the `Date`. A valid
 * `Date`, one from another realm included, passes as it is, and an invalid one fails. A clock fake written as a plain
 * function, which gives the same date whatever it is given, doesn't change the date a string or a timestamp gives.
 *
 * @example
 * const validate = parseDate();
 * validate('1990-05-15');               // ok(Date) — 1990-05-15T00:00:00.000Z
 * validate('2021-05-15T10:00:00.000Z'); // ok(Date)
 * validate(1621036800000);              // ok(Date)
 * validate('2021-02-30');               // err([{ path: [], message: 'Must be a valid date' }])
 * validate('May 15 2021');              // err(...) — read it with a date library
 *
 * @param message - Custom error message
 * @returns A validator that parses and validates dates
 */
export function parseDate(message: string = 'Must be a valid date'): Validator<unknown, Date> {
  return markValue(
    own((value, at: At = []) => {
      // The date the input is or names; an invalid one fails, given as a Date or made of the input
      let dateValue: Date | undefined;
      if (isDate(value)) dateValue = value;
      else if (typeof value === 'number') dateValue = makeDate(value);
      else if (typeof value === 'string') {
        // A moment's date is made from its time; a local datetime's text is read by the Date in effect
        const read = readDateText(value);
        if (read !== undefined) dateValue = makeDate(read);
      }
      return dateValue === undefined || Number.isNaN(timeOf(dateValue))
        ? err([{ path: pathOf(at), message }])
        : ok(dateValue);
    }),
    VALUE,
  );
}

/**
 * Create a validator that parses input into a boolean.
 * Accepts booleans, 0/1, and strings like 'true'/'false', 'yes'/'no'.
 *
 * @example
 * const validate = parseBool();
 * validate('yes');   // ok(true)
 * validate('false'); // ok(false)
 * validate(1);       // ok(true)
 * validate('maybe'); // err([{ path: [], message: 'Must be a valid boolean value' }])
 *
 * @param message - Custom error message
 * @returns A validator that parses and validates booleans
 */
export function parseBool(message: string = 'Must be a valid boolean value'): Validator<unknown, boolean> {
  return markValue(
    own((value, at: At = []) => {
      if (typeof value === 'boolean') {
        return ok(value);
      }

      if (typeof value === 'string') {
        const normalized = value.toLowerCase().trim();
        if (['true', '1', 'yes'].includes(normalized)) {
          return ok(true);
        }
        if (['false', '0', 'no'].includes(normalized)) {
          return ok(false);
        }
      }

      if (typeof value === 'number') {
        if (value === 1) return ok(true);
        if (value === 0) return ok(false);
      }

      return err([{ path: pathOf(at), message }]);
    }),
    VALUE,
  );
}

/**
 * Create a validator that parses input into a string.
 * Accepts strings and any value convertible to string, except null and undefined. A value that `String` can't
 * convert fails with the message instead of throwing: an object without a prototype, a `toString` that throws, or
 * JSON such as `{"toString":1}`.
 * It says nothing about itself (`partsOf` returns undefined): it accepts a list or an object too.
 *
 * @example
 * const validate = parseString();
 * validate(12345);   // ok("12345")
 * validate('hello'); // ok("hello")
 * validate(null);    // err([{ path: [], message: 'Must be convertible to string' }])
 *
 * @param message - Custom error message
 * @returns A validator that parses and validates strings
 */
export function parseString(message: string = 'Must be convertible to string'): Validator<unknown, string> {
  return own((value, at: At = []) => {
    if (typeof value === 'string') {
      return ok(value);
    }

    if (value === null || value === undefined) {
      return err([{ path: pathOf(at), message }]);
    }

    // String() runs the value's own conversion, which can throw: that fails the value, as null does
    try {
      return ok(String(value));
    } catch {
      return err([{ path: pathOf(at), message }]);
    }
  });
}

/**
 * Create a validator that parses JSON strings into objects.
 * Accepts JSON strings or already-parsed objects.
 *
 * @example
 * const validate = parseJSON();
 * validate('{"name":"John"}'); // ok({ name: "John" })
 * validate({ name: 'John' }); // ok({ name: "John" })
 * validate('{invalid}');       // err([{ path: [], message: 'Must be valid JSON' }])
 *
 * @param message - Custom error message
 * @returns A validator that parses and validates JSON
 */
export function parseJSON(message: string = 'Must be valid JSON'): Validator<unknown, unknown> {
  return own((value, at: At = []) => {
    if (typeof value === 'string') {
      return mapErr(
        fromTry(() => JSON.parse(value)),
        () => [{ path: pathOf(at), message }],
      );
    }

    if (typeof value === 'object' && value !== null) {
      return ok(value);
    }

    return err([{ path: pathOf(at), message }]);
  });
}

/**
 * The date the `Date` in effect makes of a time, made from the time, not a text, so a double that reads a text its own
 * way makes the same date. `undefined` for no time, for `NaN`, which a datetime that names no zone gives, and for a date
 * that reads as no valid date, as under a double whose dates no check can read: what `parseDate()` fails.
 *
 * @param time - The time in milliseconds since the epoch, `NaN`, or `undefined`
 * @returns The date, or `undefined`
 */
const dateOfTime = (time: number | undefined): Date | undefined => {
  const date = time === undefined || Number.isNaN(time) ? undefined : makeDate(time);
  return date === undefined || Number.isNaN(timeOf(date)) ? undefined : date;
};

/**
 * Create a validator that parses an ISO date (YYYY-MM-DD) into the Date of that day at midnight UTC, which the date
 * checks read as that day in every time zone. It also takes a datetime in the form `parseISODateTime()` takes whose
 * moment is exactly midnight UTC and whose written date is that day, as JSON writes a day's `Date`
 * (`'2021-05-15T00:00:00.000Z'`), so the values a form checked with it pass the same schema on its server. Any other
 * datetime fails, and so does text before or after the day: read a moment, such as a timestamp a server sends, with
 * `parseISODateTime()`. A day a date library writes as local midnight with its offset east of UTC, such as
 * `'2021-05-15T00:00:00+05:30'`, is 18:30 UTC on the 14th, so it fails: send a day as `YYYY-MM-DD`. It checks the day
 * with calendar arithmetic and makes the `Date` from that day's time, so its answer and its date are the same in every
 * time zone.
 *
 * @example
 * const validate = parseISODate();
 * validate('2021-05-15');               // ok(Date) — 2021-05-15T00:00:00.000Z
 * validate('15/05/2021');               // err([{ path: [], message: 'Must be a valid ISO date string' }])
 * validate('2021-02-30');               // err(...) — invalid calendar date
 * validate('2021-05-15T00:00:00.000Z'); // ok(Date) — a day's Date as JSON writes it
 * validate('2021-05-15T10:00:00.000Z'); // err(...) — a moment: use parseISODateTime()
 *
 * @param message - Custom error message
 * @returns A validator that parses and validates ISO date strings
 */
export function parseISODate(message: string = 'Must be a valid ISO date string'): Validator<unknown, Date> {
  return markValue(
    own((value, at: At = []) => {
      const date = dateOfTime(typeof value === 'string' ? dayTimeOfText(value) : undefined);
      return date === undefined ? err([{ path: pathOf(at), message }]) : ok(date);
    }),
    TAKES_STRING,
  );
}

/**
 * Create a validator that parses an ISO datetime that names its zone into the Date of that moment: an ISO 8601 / RFC
 * 3339 datetime, `YYYY-MM-DDTHH:mm:ss`, a fraction of a second if any, and `Z` or `±HH:mm`, as JSON writes a `Date` and
 * a server writes a timestamp, in that full form only: no seconds, a space for the `T`, a lowercase `t` or `z`, or an
 * offset written `+0000` fails; `parseDate()` reads a datetime without seconds, and an offset written `+0000`. A
 * datetime that names no zone fails, since its moment would depend on where it is read, and so does a day alone: read a
 * day with `parseISODate()`. A day written as a datetime is read as that moment: dayjs's `format()` writes a day picked
 * in India as `'2024-03-15T00:00:00+05:30'`, which is 18:30 UTC on the 14th, the day before on a server in UTC, so send
 * a day as `YYYY-MM-DD`. It works the moment out with calendar arithmetic, then makes the `Date` from that time, so its
 * answer and its date are the same in every time zone. A fraction past the millisecond is cut off.
 *
 * @example
 * const validate = parseISODateTime();
 * validate('2021-05-15T10:00:00.000Z');  // ok(Date) — as JSON writes a Date
 * validate('2021-05-15T10:00:00+05:30'); // ok(Date) — 2021-05-15T04:30:00.000Z
 * validate('2021-05-15T10:00:00');       // err([{ path: [], message: 'Must be a valid ISO datetime string' }])
 * validate('2021-05-15');                // err(...) — a day: use parseISODate()
 *
 * @param message - Custom error message
 * @returns A validator that parses and validates ISO datetime strings
 */
export function parseISODateTime(message: string = 'Must be a valid ISO datetime string'): Validator<unknown, Date> {
  return markValue(
    own((value, at: At = []) => {
      // A datetime that names no zone has no one moment (NaN), so it makes no date
      const date = dateOfTime(typeof value === 'string' ? timeOfDateTimeText(value) : undefined);
      return date === undefined ? err([{ path: pathOf(at), message }]) : ok(date);
    }),
    TAKES_STRING,
  );
}

/**
 * Create a validator that parses string URLs into URL objects.
 *
 * @example
 * const validate = parseURL();
 * validate('https://example.com'); // ok(URL)
 * validate('not-a-url');           // err([{ path: [], message: 'Must be a valid URL' }])
 *
 * @param message - Custom error message
 * @returns A validator that parses and validates URLs
 */
export function parseURL(message: string = 'Must be a valid URL'): Validator<unknown, URL> {
  return markValue(
    own((value, at: At = []) => {
      if (typeof value !== 'string') {
        return err([{ path: pathOf(at), message }]);
      }

      try {
        return ok(new URL(value));
      } catch {
        return err([{ path: pathOf(at), message }]);
      }
    }),
    TAKES_STRING,
  );
}
