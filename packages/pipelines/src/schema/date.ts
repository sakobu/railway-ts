import { own } from '../internal/own';
import { pathOf, type At } from '../internal/paths';
import { err, ok } from '../result';

import { dayNumberOf, dayReaderFor, dayText, isDate, nowTime, timeOf } from './dates';
import { markValue, TAKES_DATE } from './parts';
import { rememberedMessage } from './plain';

import type { Validator } from './core';
import type { DayOptions } from './dates';

/**
 * Create a validator that ensures a value is a valid Date object.
 *
 * A `Date` from another realm is one, and its time is read without running the value's own code. Under a test double
 * that replaces `Date`, what it makes is a date ({@link isDate}).
 *
 * @example
 * const validate = date();
 * validate(new Date());      // ok(Date)
 * validate('not a date');    // err([{ path: [], message: 'Must be a Date object' }])
 * validate(new Date('nope')); // err([{ path: [], message: 'Invalid Date' }])
 * date('Pick a date')(new Date('nope')); // err([{ path: [], message: 'Pick a date' }])
 *
 * @param message - Custom error message, for every failure: a value that is no `Date` and an invalid date. When none is
 * given, the first fails with `'Must be a Date object'` and the second with `'Invalid Date'`.
 * @returns A validator that checks if value is a valid Date
 */
export function date(
  // A default, not an optional parameter, so that date.length is 0, as curry() reads it and the namespace below states
  // eslint-disable-next-line unicorn/no-useless-undefined
  message: string | undefined = undefined,
): Validator<unknown, Date> {
  return markValue(
    own((value, at: At = []) => {
      if (!isDate(value)) {
        return err([{ path: pathOf(at), message: message ?? 'Must be a Date object' }]);
      }
      if (Number.isNaN(timeOf(value))) {
        return err([{ path: pathOf(at), message: message ?? 'Invalid Date' }]);
      }
      return ok(value);
    }),
    TAKES_DATE,
  );
}
export declare namespace date {
  export const length: 0;
}

/** Throws a `TypeError` when `dateRange`'s bound `name` is no valid date; reads no day and makes no date. */
const checkBound = (bound: Date, name: 'min' | 'max'): void => {
  if (Number.isNaN(timeOf(bound))) throw new TypeError(`dateRange() takes a valid Date as ${name}`);
};

/** A bound's day in `dateRange`'s default message: `YYYY-MM-DD`, or `Invalid Date` for a bound made invalid. */
const boundText = (day: unknown): string =>
  typeof day === 'number' && !Number.isNaN(day) ? dayText(day) : 'Invalid Date';

/** `dateRange`'s default message, made when a value fails, from the bounds' days as that run read them, min first. */
const rangeMessage = (days: readonly unknown[]): string =>
  `Must be between ${days.map((day) => boundText(day)).join(' and ')}`;

/**
 * Create a validator that ensures a Date is on a day within a specified range, both days included.
 *
 * It compares days, read as {@link dayOf} reads them: a `Date` at midnight UTC, such as `new Date('2023-12-31')`, is
 * that day, and any other `Date` is a moment, whose day is the local one where the check runs. So the whole of the last
 * day passes, but for the rule's blind spot: west of UTC, a moment at the local time that is midnight UTC, such as 7pm
 * in New York in winter (8pm in summer), is read as the next day. Given a time zone, `options.timeZone`, it reads a
 * moment's day, and each bound's, there instead: a server that checks a moment a browser sent gives it the user's time
 * zone, the one it gives the day checks ({@link DayOptions}), so the value is one day to every check. A bound with a
 * time of day stands for its day. An invalid date fails, and so does a value that is no `Date`, such as a timestamp or
 * a date string. Each bound must be a valid `Date`: building it with one that isn't, such as `new Date('nope')`, throws
 * a `TypeError`, with a message given or not. Then a name that isn't an IANA time zone `Intl` knows, or an offset,
 * throws a `RangeError`. The bounds are read at each run, so a bound changed afterwards is the range then, and one made
 * invalid fails every date. The default message is made when a value fails, and names the bounds' days as that run read
 * them, or `Invalid Date` for a bound made invalid; it is given again while a run reads the same days.
 *
 * @example
 * const validate = dateRange(new Date('2023-01-01'), new Date('2023-12-31'));
 * validate(new Date('2023-06-15'));         // ok(Date)
 * validate(new Date(2023, 11, 31, 18, 30)); // ok(Date): 6:30pm on the last day, where the check runs
 * validate(new Date('2024-01-01'));         // err('Must be between 2023-01-01 and 2023-12-31')
 * validate(new Date('nope'));               // err(...)
 *
 * // On a server, with the user's time zone: a date picker's 1 January, midnight in Tokyo, still 2022 in UTC
 * const inTokyo = dateRange(new Date('2023-01-01'), new Date('2023-12-31'), undefined, { timeZone: 'Asia/Tokyo' });
 * inTokyo(new Date('2022-12-31T15:00:00Z')); // ok(Date), wherever it runs
 *
 * @param min - The minimum valid date (inclusive)
 * @param max - The maximum valid date (inclusive)
 * @param message - Custom error message
 * @param options - The time zone a moment's day is read in; where the check runs when not given
 * @returns A validator that checks if a date is between min and max
 * @throws {TypeError} When `min` or `max` is no valid `Date`
 * @throws {RangeError} When `options.timeZone` isn't an IANA time zone `Intl` knows, or is an offset
 */
export function dateRange(
  min: Date,
  max: Date,
  // A default, not an optional parameter, so that dateRange.length is 2, as curry() reads it and the namespace below states
  // eslint-disable-next-line unicorn/no-useless-undefined
  message: string | undefined = undefined,
  options?: DayOptions,
): Validator<Date> {
  checkBound(min, 'min');
  checkBound(max, 'max');
  const localDay = dayReaderFor('dateRange', options);

  // The default message, kept while a run reads the same days for the bounds
  const messageFor = rememberedMessage(rangeMessage);

  // A value that is no Date has no day, so it fails, whatever its type says it is given
  return markValue(
    own((value, at: At = []) => {
      const day = dayNumberOf(value, localDay);
      // Each bound's day is read at most once a run, for the check and the message alike, and max's only when the
      // check or the message needs it. Written so that NaN on any side fails
      const minDay = dayNumberOf(min, localDay);
      if (!(day >= minDay))
        return err([{ path: pathOf(at), message: message ?? messageFor([minDay, dayNumberOf(max, localDay)]) }]);
      const maxDay = dayNumberOf(max, localDay);
      if (!(day <= maxDay)) return err([{ path: pathOf(at), message: message ?? messageFor([minDay, maxDay]) }]);
      return ok(value);
    }),
    TAKES_DATE,
  );
}
export declare namespace dateRange {
  export const length: 2;
}

/**
 * Create a validator that ensures a Date is in the past. It compares moments, for a field with a time of day: a day,
 * such as `parseDate()` makes of `'2024-03-15'`, is the moment midnight UTC, so check a field that holds a day with
 * {@link todayOrPast} or {@link beforeToday}, which compare days. An invalid date fails, and so does a value that is
 * no `Date`, such as a timestamp or a date string. Now is read through `Date` at each run, so a clock fake that
 * replaces `Date` sets it.
 *
 * @example
 * const validate = pastDate();
 * validate(new Date('1990-01-01')); // ok(Date)
 *
 * @param message - Custom error message
 * @returns A validator that checks if a date is in the past
 */
export function pastDate(message: string = 'Must be a date in the past'): Validator<Date> {
  // A value that is no Date has no time, NaN, so it fails, whatever its type says it is given
  return markValue(
    own((value, at: At = []) => {
      if (!(timeOf(value) < nowTime())) {
        return err([{ path: pathOf(at), message }]);
      }
      return ok(value);
    }),
    TAKES_DATE,
  );
}

/**
 * Create a validator that ensures a Date is in the future. It compares moments, for a field with a time of day: a day,
 * such as `parseDate()` makes of `'2024-03-15'`, is the moment midnight UTC, so check a field that holds a day with
 * {@link todayOrFuture} or {@link afterToday}, which compare days. An invalid date fails, and so does a value that is
 * no `Date`, such as a timestamp or a date string. Now is read through `Date` at each run, so a clock fake that
 * replaces `Date` sets it.
 *
 * @example
 * const validate = futureDate();
 * const nextYear = new Date();
 * nextYear.setFullYear(nextYear.getFullYear() + 1);
 * validate(nextYear); // ok(Date)
 *
 * @param message - Custom error message
 * @returns A validator that checks if a date is in the future
 */
export function futureDate(message: string = 'Must be a date in the future'): Validator<Date> {
  // A value that is no Date has no time, NaN, so it fails, whatever its type says it is given
  return markValue(
    own((value, at: At = []) => {
      if (!(timeOf(value) > nowTime())) {
        return err([{ path: pathOf(at), message }]);
      }
      return ok(value);
    }),
    TAKES_DATE,
  );
}

/**
 * Options for the checks that compare a day with today: {@link todayOrFuture}, {@link todayOrPast},
 * {@link beforeToday} and {@link afterToday}. The same type as {@link DayOptions}, by the name it had when only these
 * checks took a time zone.
 */
export type TodayOptions = DayOptions;

/**
 * Options for {@link todayOrFuture}: the same type as {@link DayOptions}, by the name it had when it was the only check
 * that took one.
 */
export type TodayOrFutureOptions = DayOptions;

/**
 * A validator, for the check `name`, that passes a Date whose day, read as {@link dayOf} reads it, `holds` against
 * today's, read at each run: both where the check runs, or in the time zone the options give. An invalid date and a
 * value that is no `Date` have no day, `NaN`, which `holds` must fail, as every comparison with `NaN` does.
 *
 * @throws {RangeError} When the time zone isn't an IANA time zone `Intl` knows, or is an offset
 */
const dayAgainstToday = (
  name: string,
  holds: (day: number, today: number) => boolean,
  message: string,
  options: DayOptions | undefined,
): Validator<Date> => {
  const localDay = dayReaderFor(name, options);
  // A value that is no Date has no day, so it fails, whatever its type says it is given
  return markValue(
    own((value, at: At = []) =>
      holds(dayNumberOf(value, localDay), localDay(nowTime())) ? ok(value) : err([{ path: pathOf(at), message }]),
    ),
    TAKES_DATE,
  );
};

/**
 * Create a validator that ensures a Date is on today or a later day.
 *
 * It compares days, read as {@link dayOf} reads them: a `Date` at midnight UTC, such as `parseDate()` makes of
 * `'2024-03-15'` and a date input's `valueAsDate`, is that day, and any other `Date` is a moment, whose day is the
 * local one. West of UTC, a moment at the local time that is midnight UTC, such as 7pm in New York in winter (8pm in
 * summer), is read as the next day, so 7pm yesterday passes as today. Today is the local date of now, read at each run,
 * so a validator built before midnight takes only the new day after it. Local means where the check runs, or in the
 * IANA time zone `timeZone` when given: a server that checks a booking made in a browser can build its check with the
 * user's time zone, which the browser reads with `Intl.DateTimeFormat().resolvedOptions().timeZone`. An invalid date
 * fails, and so does a value that is no `Date`, such as a timestamp or a date string. Now is read through `Date` at
 * each run, so a clock fake that replaces `Date` sets it. {@link todayOrPast}, {@link beforeToday} and
 * {@link afterToday} compare days the same way.
 *
 * @example
 * const validate = todayOrFuture();
 * validate(new Date()); // ok(Date)
 *
 * const onServer = todayOrFuture(undefined, { timeZone: 'America/Chicago' });
 * onServer(new Date('2024-03-15')); // ok(Date) through 15 March 2024 in Chicago
 *
 * @param message - Custom error message
 * @param options - The time zone today and a moment's day are read in
 * @returns A validator that checks if a date is today or in the future
 * @throws {RangeError} When `timeZone` isn't an IANA time zone `Intl` knows, or is an offset (see
 * {@link DayOptions})
 */
export function todayOrFuture(
  message: string = 'Must be today or a future date',
  options?: DayOptions,
): Validator<Date> {
  return dayAgainstToday('todayOrFuture', (day, today) => day >= today, message, options);
}

/**
 * Create a validator that ensures a Date is on today or an earlier day, as a birth date is.
 *
 * It compares days as {@link todayOrFuture} does, so `chain(parseDate(), todayOrPast())` takes today's date and fails
 * tomorrow's in every time zone, at any hour, where {@link pastDate}, which compares moments, takes tomorrow's date from
 * 6pm in Chicago in winter. A moment counts as its local day, so west of UTC a moment at the local time that is
 * midnight UTC, such as 7pm in New York in winter, is read as the next day. Today is the local date of now, read at each
 * run, where the check runs or in the IANA time zone `timeZone` when given. An invalid date fails, and so does a value
 * that is no `Date`, such as a timestamp or a date string.
 *
 * @example
 * const birthDate = chain(parseDate(), todayOrPast());
 * // On 15 March 2024, in every time zone, at any hour:
 * birthDate('2024-03-15'); // ok(Date)
 * birthDate('2024-03-16'); // err([{ path: [], message: 'Must be today or a past date' }])
 *
 * @param message - Custom error message
 * @param options - The time zone today and a moment's day are read in
 * @returns A validator that checks if a date is today or in the past
 * @throws {RangeError} When `timeZone` isn't an IANA time zone `Intl` knows, or is an offset (see
 * {@link DayOptions})
 */
export function todayOrPast(message: string = 'Must be today or a past date', options?: DayOptions): Validator<Date> {
  return dayAgainstToday('todayOrPast', (day, today) => day <= today, message, options);
}

/**
 * Create a validator that ensures a Date is on a day before today.
 *
 * It compares days as {@link todayOrFuture} does, so `chain(parseDate(), beforeToday())` fails today's date and later
 * ones in every time zone, at any hour, where {@link pastDate}, which compares moments, takes tomorrow's date from 6pm in
 * Chicago in winter, and today's from 9am in Tokyo. A moment counts as its local day, so west of UTC a moment at the
 * local time that is midnight UTC, such as 7pm in New York in winter, is read as the next day. Today is the local date
 * of now, read at each run, where the check runs or in the IANA time zone `timeZone` when given. An invalid date fails,
 * and so does a value that is no `Date`, such as a timestamp or a date string.
 *
 * @example
 * const validate = beforeToday();
 * validate(new Date('1990-05-15')); // ok(Date)
 *
 * @param message - Custom error message
 * @param options - The time zone today and a moment's day are read in
 * @returns A validator that checks if a date is before today
 * @throws {RangeError} When `timeZone` isn't an IANA time zone `Intl` knows, or is an offset (see
 * {@link DayOptions})
 */
export function beforeToday(message: string = 'Must be a date before today', options?: DayOptions): Validator<Date> {
  return dayAgainstToday('beforeToday', (day, today) => day < today, message, options);
}

/**
 * Create a validator that ensures a Date is on a day after today.
 *
 * It compares days as {@link todayOrFuture} does, so `chain(parseDate(), afterToday())` fails today's date and earlier
 * ones in every time zone, at any hour, where {@link futureDate}, which compares moments, takes today's date until 9am
 * in Tokyo. A moment counts as its local day, so west of UTC a moment at the local time that is midnight UTC, such as
 * 7pm in New York in winter, is read as the next day. Today is the local date of now, read at each run, where the check
 * runs or in the IANA time zone `timeZone` when given. An invalid date fails, and so does a value that is no `Date`,
 * such as a timestamp or a date string.
 *
 * @example
 * const validate = afterToday();
 * validate(new Date('2999-01-01')); // ok(Date)
 *
 * @param message - Custom error message
 * @param options - The time zone today and a moment's day are read in
 * @returns A validator that checks if a date is after today
 * @throws {RangeError} When `timeZone` isn't an IANA time zone `Intl` knows, or is an offset (see
 * {@link DayOptions})
 */
export function afterToday(message: string = 'Must be a date after today', options?: DayOptions): Validator<Date> {
  return dayAgainstToday('afterToday', (day, today) => day > today, message, options);
}
