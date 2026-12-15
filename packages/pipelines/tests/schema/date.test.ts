import { afterEach, describe, expect, setSystemTime, test } from 'bun:test';
import { runInNewContext } from 'node:vm';

import { costRatio } from '@tests/fixtures/cost';

import { curry } from '@/composition';
import { isErr, isOk, ok, err } from '@/result';
import {
  afterToday,
  beforeToday,
  date,
  dateRange,
  futureDate,
  pastDate,
  todayOrFuture,
  todayOrPast,
} from '@/schema/date';
import { parseDate } from '@/schema/parsers';
import { chain } from '@/schema/utils';

import { HOURS, inZone, ZONES } from './fixtures/zones';

import type { ValidationError, Validator } from '@/schema/core';

// The clock most tests set: noon UTC on 15 June 2023
const NOW = '2023-06-15T12:00:00.000Z';

describe('date - validators', () => {
  // A test that sets the clock leaves it to this to put it back
  afterEach(() => {
    setSystemTime();
  });

  // Custom date validator for testing
  const dateValidator: Validator<unknown, Date> = (value, path = []) => {
    if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
      const error: ValidationError = { path, message: 'Expected a valid date' };
      return err([error]);
    }
    return ok(value);
  };

  // Test our custom validator first to establish the pattern
  describe('dateValidator', () => {
    test('should validate valid dates', () => {
      // Valid case
      const validDate = new Date('2023-01-01');
      const validResult = dateValidator(validDate);
      expect(isOk(validResult)).toBe(true);
      if (isOk(validResult)) {
        expect(validResult.value).toEqual(validDate);
      }

      // Invalid cases
      const invalidInputs = [
        '2023-01-01', // string date
        123, // number
        new Date('invalid'), // invalid date
        null,
        undefined,
        {},
        [],
      ];

      for (const input of invalidInputs) {
        const result = dateValidator(input);
        expect(isErr(result)).toBe(true);

        if (isErr(result)) {
          expect(result.error[0]?.message || '').toBe('Expected a valid date');
        }
      }
    });

    test('should include path in error', () => {
      const path = ['user', 'birthdate'];
      const result = dateValidator('not a date', path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
  });

  describe('date()', () => {
    test('should pass for valid Date objects', () => {
      const validator = date();
      const now = new Date();
      const result = validator(now);
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toBe(now);
      }
    });

    test('should fail for non-Date values', () => {
      const validator = date();
      expect(isErr(validator('2024-01-01'))).toBe(true);
      expect(isErr(validator(1_234_567_890))).toBe(true);
      expect(isErr(validator(null))).toBe(true);
      expect(isErr(validator(undefined))).toBe(true);
    });

    test('should fail for Invalid Date', () => {
      const validator = date();
      const invalidDate = new Date('invalid');
      const result = validator(invalidDate);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe('Invalid Date');
      }
    });

    test('uses a message given for every failure, an invalid date included, and with none keeps each default', () => {
      expect(date('Pick a date')(new Date('nope'), ['day'])).toEqual(err([{ path: ['day'], message: 'Pick a date' }]));
      expect(date('Pick a date')(runInNewContext('new Date(Number.NaN)'))).toEqual(
        err([{ path: [], message: 'Pick a date' }]),
      );
      expect(date('Pick a date')('2024-01-15')).toEqual(err([{ path: [], message: 'Pick a date' }]));
      expect(date()(new Date('nope'))).toEqual(err([{ path: [], message: 'Invalid Date' }]));
      expect(date()('2024-01-15')).toEqual(err([{ path: [], message: 'Must be a Date object' }]));
      expect(date(undefined)(new Date(Number.NaN))).toEqual(err([{ path: [], message: 'Invalid Date' }]));
      // curry() reads the length: the message stays a parameter with a default
      expect(date).toHaveLength(0);
    });

    test('should work in chains with other date validators', () => {
      const validator = chain(date(), futureDate());
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      expect(isOk(validator(tomorrow))).toBe(true);
    });

    test('should use custom error message', () => {
      const validator = date('Must be a valid Date instance');
      const result = validator('not a date');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe('Must be a valid Date instance');
      }
    });

    test('should include path in error', () => {
      const validator = date();
      const path = ['event', 'startDate'];
      const result = validator('not a date', path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
  });

  describe('dateRange()', () => {
    test('should validate dates within range', () => {
      const min = new Date('2023-01-01');
      const max = new Date('2023-12-31');
      const validator = dateRange(min, max);

      // Valid case - within range
      const withinRange = new Date('2023-06-15');
      const validResult = validator(withinRange);
      expect(isOk(validResult)).toBe(true);
      if (isOk(validResult)) {
        expect(validResult.value).toEqual(withinRange);
      }

      // Invalid cases - outside range
      const beforeMin = new Date('2022-12-31');
      const beforeResult = validator(beforeMin);
      expect(isErr(beforeResult)).toBe(true);
      if (isErr(beforeResult)) {
        expect(beforeResult.error[0]?.message || '').toBe(
          `Must be between ${min.toISOString().split('T', 1)[0]} and ${max.toISOString().split('T', 1)[0]}`,
        );
      }

      const afterMax = new Date('2024-01-01');
      const afterResult = validator(afterMax);
      expect(isErr(afterResult)).toBe(true);
      if (isErr(afterResult)) {
        expect(afterResult.error[0]?.message || '').toBe(
          `Must be between ${min.toISOString().split('T', 1)[0]} and ${max.toISOString().split('T', 1)[0]}`,
        );
      }
    });

    test('should allow custom error message', () => {
      const min = new Date('2023-01-01');
      const max = new Date('2023-12-31');
      const customMessage = 'Date must be in 2023';
      const validator = dateRange(min, max, customMessage);

      const invalidDate = new Date('2022-06-15');
      const result = validator(invalidDate);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      const min = new Date('2023-01-01');
      const max = new Date('2023-12-31');
      const validator = dateRange(min, max);
      const path = ['event', 'date'];

      const invalidDate = new Date('2022-06-15');
      const result = validator(invalidDate, path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
    test('an invalid date fails, with its default message or the one it was given', () => {
      const min = new Date('2023-01-01');
      const max = new Date('2023-12-31');

      expect(dateRange(min, max)(new Date(Number.NaN), ['when'])).toEqual(
        err([{ path: ['when'], message: 'Must be between 2023-01-01 and 2023-12-31' }]),
      );
      expect(dateRange(min, max, 'In 2023')(new Date(Number.NaN))).toEqual(err([{ path: [], message: 'In 2023' }]));
    });

    test('a bound that is no valid date throws a TypeError as it is built, with a message given or not', () => {
      const min = new Date('2023-01-01');
      const max = new Date('2023-12-31');
      const invalid = new Date(Number.NaN);

      expect(() => dateRange(invalid, max)).toThrow(new TypeError('dateRange() takes a valid Date as min'));
      expect(() => dateRange(min, invalid)).toThrow(new TypeError('dateRange() takes a valid Date as max'));
      expect(() => dateRange(invalid, max, 'In 2023')).toThrow(new TypeError('dateRange() takes a valid Date as min'));
      expect(() => dateRange(min, invalid, 'In 2023')).toThrow(new TypeError('dateRange() takes a valid Date as max'));
      expect(() => dateRange('2023-01-01' as never, max)).toThrow(
        new TypeError('dateRange() takes a valid Date as min'),
      );
      expect(() => dateRange(min, Date.parse('2023-12-31') as never)).toThrow(
        new TypeError('dateRange() takes a valid Date as max'),
      );
    });

    test('a Date from another realm is a valid bound and a valid value', () => {
      const min: Date = runInNewContext("new Date('2023-01-01')");
      const max: Date = runInNewContext("new Date('2023-12-31')");
      const validator = dateRange(min, max);

      expect(isOk(validator(runInNewContext("new Date('2023-06-15')")))).toBe(true);
      expect(isErr(validator(runInNewContext("new Date('2024-06-15')")))).toBe(true);
      expect(isErr(validator(runInNewContext('new Date(Number.NaN)')))).toBe(true);
    });

    test('its bounds are read at each run: a bound changed after it was built is the range, and one made invalid fails every date', () => {
      const min = new Date('2023-01-01');
      const max = new Date('2023-12-31');
      const validator = dateRange(min, max, 'In range');
      const june = new Date('2023-06-15');

      expect(isOk(validator(june))).toBe(true);
      min.setUTCFullYear(2023, 6, 1);
      expect(validator(june)).toEqual(err([{ path: [], message: 'In range' }]));
      min.setTime(Number.NaN);
      expect(validator(new Date('2023-08-15'))).toEqual(err([{ path: [], message: 'In range' }]));
    });

    test('its default message is made when a value fails, from the bounds as that run read them, and names a bound made invalid Invalid Date', () => {
      const min = new Date('2023-01-01');
      const max = new Date('2023-12-31');
      const validator = dateRange(min, max);

      max.setUTCFullYear(2030);
      expect(isOk(validator(new Date('2025-06-15')))).toBe(true);
      expect(validator(new Date('2031-06-15'))).toEqual(
        err([{ path: [], message: 'Must be between 2023-01-01 and 2030-12-31' }]),
      );
      min.setUTCFullYear(2024);
      expect(validator(new Date('2023-06-15'))).toEqual(
        err([{ path: [], message: 'Must be between 2024-01-01 and 2030-12-31' }]),
      );
      max.setTime(Number.NaN);
      expect(validator(new Date('2025-06-15'))).toEqual(
        err([{ path: [], message: 'Must be between 2024-01-01 and Invalid Date' }]),
      );
      min.setTime(Number.NaN);
      expect(validator(new Date('2025-06-15'))).toEqual(
        err([{ path: [], message: 'Must be between Invalid Date and Invalid Date' }]),
      );
    });

    test('a failing value costs about a passing one while the bounds read the same days, not a new message', () => {
      const range = dateRange(new Date('2023-01-01'), new Date('2023-12-31'));
      const inside = new Date('2023-06-15');
      const outside = new Date('2024-06-15');
      const ratio = costRatio(
        () => range(outside),
        () => range(inside),
        4000,
      );
      // A new message at each failure cost 4.2 to 4.7 passes, and at least 3.6 on a busy machine; a kept one, 1.1 to
      // 1.2
      expect(ratio).toBeLessThan(2.2);
    });

    test('compares days, so the last minute of the last day passes in every time zone, and the message names the days given', () => {
      const refused = err([{ path: [], message: 'Must be between 2023-01-01 and 2023-12-31' }]);
      for (const zone of ZONES) {
        inZone(zone, () => {
          // The message is made where the check runs, from the bounds' days there
          const range = dateRange(new Date('2023-01-01'), new Date('2023-12-31'));
          expect([
            zone,
            isOk(range(new Date(2023, 11, 31, 12, 30))),
            isOk(range(new Date(2023, 11, 31, 23, 59))),
            isOk(range(new Date(2023, 0, 1, 0, 1))),
            isOk(range(new Date('2023-12-31'))),
            range(new Date(2024, 0, 1, 0, 30)),
            range(new Date(2022, 11, 31, 23, 59)),
            range(new Date('2024-01-01')),
          ]).toEqual([zone, true, true, true, true, refused, refused, refused]);
        });
      }
    });

    test('reads a moment on the round hour that is midnight UTC as the next day, west of UTC: 7pm on 31 December in New York is outside 2023', () => {
      const range = dateRange(new Date('2023-01-01'), new Date('2023-12-31'));
      inZone('America/New_York', () => {
        expect([isOk(range(new Date(2023, 11, 31, 18, 59))), isOk(range(new Date(2023, 11, 31, 19)))]).toEqual([
          true,
          false,
        ]);
        // And 7pm the day before the first day is inside it
        expect(isOk(range(new Date(2022, 11, 31, 19)))).toBe(true);
      });
    });

    test('a bound made in local time names its local day, east of UTC too, where it is the evening before in UTC', () => {
      inZone('Asia/Tokyo', () => {
        const range = dateRange(new Date(2023, 0, 1), new Date(2023, 11, 31));
        expect(range(new Date(2024, 0, 1))).toEqual(
          err([{ path: [], message: 'Must be between 2023-01-01 and 2023-12-31' }]),
        );
        expect(isOk(range(new Date(2023, 11, 31, 23, 59)))).toBe(true);
      });
    });

    test('a bound with a time of day stands for its local day, the whole of it', () => {
      inZone('America/Chicago', () => {
        const range = dateRange(new Date(2023, 0, 1, 15), new Date(2023, 11, 31, 9));
        const message = 'Must be between 2023-01-01 and 2023-12-31';
        expect([
          isOk(range(new Date(2023, 0, 1, 0, 0))),
          isOk(range(new Date(2023, 11, 31, 23, 59))),
          isOk(range(new Date('2023-12-31'))),
          range(new Date('2022-12-31')),
          range(new Date(2024, 0, 1, 0, 0)),
        ]).toEqual([true, true, true, err([{ path: [], message }]), err([{ path: [], message }])]);
      });
    });

    test('reads a moment’s day, and each bound’s, in the time zone given, wherever it runs', () => {
      // Midnight on 15 March in Tokyo, a date picker's toDate() there, and still 14 March in UTC
      const sent = new Date('2024-03-14T15:00:00.000Z');
      const tokyo = { timeZone: 'Asia/Tokyo' };
      const refused = err([{ path: [], message: 'Must be between 2024-03-15 and 2024-03-20' }]);
      for (const zone of ZONES) {
        inZone(zone, () => {
          const range = dateRange(new Date('2024-03-15'), new Date('2024-03-20'), undefined, tokyo);
          // Bounds that are moments: midnight on 15 March and on 20 March in Tokyo, the 14th and the 19th in UTC
          const fromMoments = dateRange(
            new Date('2024-03-14T15:00:00.000Z'),
            new Date('2024-03-19T15:00:00.000Z'),
            undefined,
            tokyo,
          );
          expect([
            zone,
            isOk(range(sent)),
            // 00:00 on 21 March in Tokyo, and 23:59 on 14 March there
            range(new Date('2024-03-20T15:00:00.000Z')),
            range(new Date('2024-03-14T14:59:00.000Z')),
            isOk(fromMoments(new Date('2024-03-15'))),
            isOk(fromMoments(new Date('2024-03-20'))),
            fromMoments(new Date('2024-03-21')),
            fromMoments(new Date('2024-03-14')),
          ]).toEqual([zone, true, refused, refused, true, true, refused, refused]);
        });
      }
    });

    test('in a time zone west of UTC, a Date at midnight UTC is that day, as a value and as a bound, wherever it runs', () => {
      // Midnight UTC is the evening before in Chicago: a day sent as a day is still that day
      const chicago = { timeZone: 'America/Chicago' };
      const refused = err([{ path: [], message: 'Must be between 2024-03-15 and 2024-03-20' }]);
      for (const zone of ZONES) {
        inZone(zone, () => {
          const range = dateRange(new Date('2024-03-15'), new Date('2024-03-20'), undefined, chicago);
          expect([
            zone,
            isOk(range(new Date('2024-03-15'))),
            isOk(range(new Date('2024-03-20'))),
            range(new Date('2024-03-21')),
            range(new Date('2024-03-14')),
          ]).toEqual([zone, true, true, refused, refused]);
        });
      }
    });

    test('given no time zone, or undefined, reads a moment’s day where it runs', () => {
      const sent = new Date('2024-03-14T15:00:00.000Z');
      inZone('UTC', () => {
        expect([
          dateRange(new Date('2024-03-15'), new Date('2024-03-20'), undefined, { timeZone: undefined })(sent),
          dateRange(new Date('2024-03-15'), new Date('2024-03-20'), 'Out of season', {})(sent),
        ]).toEqual([
          err([{ path: [], message: 'Must be between 2024-03-15 and 2024-03-20' }]),
          err([{ path: [], message: 'Out of season' }]),
        ]);
      });
      inZone('Asia/Tokyo', () => {
        expect(isOk(dateRange(new Date('2024-03-15'), new Date('2024-03-20'), undefined, undefined)(sent))).toBe(true);
      });
    });

    test('a time zone Intl doesn’t know, or an offset, throws a RangeError as it is built, after the bounds are checked', () => {
      const error = new RangeError("dateRange() takes an IANA time zone, such as 'America/Chicago'");
      const min = new Date('2024-03-15');
      const max = new Date('2024-03-20');
      for (const timeZone of ['Mars/Olympus', '', 5 as never, '+05:30', '-0530']) {
        expect(() => dateRange(min, max, undefined, { timeZone })).toThrow(error);
        expect(() => dateRange(min, max, 'Out of season', { timeZone })).toThrow(error);
      }
      expect(() => dateRange(new Date('nope'), max, undefined, { timeZone: 'Mars/Olympus' })).toThrow(
        new TypeError('dateRange() takes a valid Date as min'),
      );
    });

    test('on a server in UTC, a moment a browser sent from Tokyo is one day to todayOrFuture() and dateRange() given its time zone (#127)', () => {
      inZone('UTC', () => {
        // 10am on 15 March in Tokyo, and the picker's 15 March, midnight there
        setSystemTime(new Date('2024-03-15T01:00:00.000Z'));
        const sent = new Date('2024-03-14T15:00:00.000Z');
        const zone = { timeZone: 'Asia/Tokyo' };
        const booking = chain(
          todayOrFuture(undefined, zone),
          dateRange(new Date('2024-03-15'), new Date('2024-03-20'), undefined, zone),
        );
        expect(booking(sent)).toEqual(ok(sent));
      });
    });

    test('takes two arguments by its length, as 0.9.0 did, so curry(dateRange) takes the two bounds and gives a validator', () => {
      expect(dateRange.length).toBe(2);
      const validator = curry(dateRange)(new Date('2023-01-01'))(new Date('2023-12-31'));

      expect(validator(new Date('2023-06-15'))).toEqual(ok(new Date('2023-06-15')));
      expect(validator(new Date('2024-01-01'))).toEqual(
        err([{ path: [], message: 'Must be between 2023-01-01 and 2023-12-31' }]),
      );
    });
  });

  describe('pastDate()', () => {
    test('should validate past dates', () => {
      setSystemTime(new Date(NOW));

      const validator = pastDate();

      // Valid case - date in past
      const pastDateValue = new Date('2023-01-01');
      const validResult = validator(pastDateValue);
      expect(isOk(validResult)).toBe(true);
      if (isOk(validResult)) {
        expect(validResult.value).toEqual(pastDateValue);
      }

      // Invalid cases - current or future dates
      const currentDate = new Date();
      const currentResult = validator(currentDate);
      expect(isErr(currentResult)).toBe(true);
      if (isErr(currentResult)) {
        expect(currentResult.error[0]?.message || '').toBe('Must be a date in the past');
      }

      const futureDate = new Date('2023-12-31');
      const futureResult = validator(futureDate);
      expect(isErr(futureResult)).toBe(true);
      if (isErr(futureResult)) {
        expect(futureResult.error[0]?.message || '').toBe('Must be a date in the past');
      }
    });

    test('should allow custom error message', () => {
      setSystemTime(new Date(NOW));

      const customMessage = 'Please enter a date in the past';
      const validator = pastDate(customMessage);

      const futureDate = new Date('2023-12-31');
      const result = validator(futureDate);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      setSystemTime(new Date(NOW));

      const validator = pastDate();
      const path = ['user', 'birthdate'];

      const futureDate = new Date('2023-12-31');
      const result = validator(futureDate, path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
    test('an invalid date fails, with its default message or the one it was given', () => {
      expect(pastDate()(new Date(Number.NaN), ['born'])).toEqual(
        err([{ path: ['born'], message: 'Must be a date in the past' }]),
      );
      expect(pastDate('Before now')(new Date(Number.NaN))).toEqual(err([{ path: [], message: 'Before now' }]));
    });
  });

  describe('futureDate()', () => {
    test('should validate future dates', () => {
      setSystemTime(new Date(NOW));

      const validator = futureDate();

      // Valid case - date in future
      const futureDateValue = new Date('2023-12-31');
      const validResult = validator(futureDateValue);
      expect(isOk(validResult)).toBe(true);
      if (isOk(validResult)) {
        expect(validResult.value).toEqual(futureDateValue);
      }

      // Invalid cases - current or past dates
      const currentDate = new Date();
      const currentResult = validator(currentDate);
      expect(isErr(currentResult)).toBe(true);
      if (isErr(currentResult)) {
        expect(currentResult.error[0]?.message || '').toBe('Must be a date in the future');
      }

      const pastDateValue = new Date('2023-01-01');
      const pastResult = validator(pastDateValue);
      expect(isErr(pastResult)).toBe(true);
      if (isErr(pastResult)) {
        expect(pastResult.error[0]?.message || '').toBe('Must be a date in the future');
      }
    });

    test('should allow custom error message', () => {
      setSystemTime(new Date(NOW));

      const customMessage = 'Please enter a future date';
      const validator = futureDate(customMessage);

      const pastDateValue = new Date('2023-01-01');
      const result = validator(pastDateValue);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      setSystemTime(new Date(NOW));

      const validator = futureDate();
      const path = ['event', 'date'];

      const pastDateValue = new Date('2023-01-01');
      const result = validator(pastDateValue, path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
    test('an invalid date fails, with its default message or the one it was given', () => {
      expect(futureDate()(new Date(Number.NaN), ['due'])).toEqual(
        err([{ path: ['due'], message: 'Must be a date in the future' }]),
      );
      expect(futureDate('After now')(new Date(Number.NaN))).toEqual(err([{ path: [], message: 'After now' }]));
    });
  });

  describe('todayOrFuture()', () => {
    test('should validate today or future dates', () => {
      setSystemTime(new Date(2023, 5, 15, 12));

      const validator = todayOrFuture();
      const today = new Date(2023, 5, 15);

      // Valid cases - today or future
      const todayResult = validator(today);
      expect(isOk(todayResult)).toBe(true);
      if (isOk(todayResult)) {
        expect(todayResult.value).toEqual(today);
      }

      const tomorrow = new Date(2023, 5, 16);
      const tomorrowResult = validator(tomorrow);
      expect(isOk(tomorrowResult)).toBe(true);
      if (isOk(tomorrowResult)) {
        expect(tomorrowResult.value).toEqual(tomorrow);
      }

      // Invalid case - past date
      const yesterday = new Date(2023, 5, 14);
      const yesterdayResult = validator(yesterday);
      expect(isErr(yesterdayResult)).toBe(true);
      if (isErr(yesterdayResult)) {
        expect(yesterdayResult.error[0]?.message || '').toBe('Must be today or a future date');
      }
    });

    test('should allow custom error message', () => {
      setSystemTime(new Date(2023, 5, 15, 12));

      const customMessage = "Please enter today's date or a future date";
      const validator = todayOrFuture(customMessage);

      const pastDate = new Date(2023, 5, 14);
      const result = validator(pastDate);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      setSystemTime(new Date(2023, 5, 15, 12));

      const validator = todayOrFuture();
      const path = ['event', 'date'];

      const pastDate = new Date(2023, 5, 14);
      const result = validator(pastDate, path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
    test('an invalid date fails, with its default message or the one it was given', () => {
      expect(todayOrFuture()(new Date(Number.NaN), ['start'])).toEqual(
        err([{ path: ['start'], message: 'Must be today or a future date' }]),
      );
      expect(todayOrFuture('Not past')(new Date(Number.NaN))).toEqual(err([{ path: [], message: 'Not past' }]));
    });
    test('today starts at local midnight, not at midnight UTC', () => {
      inZone('Asia/Tokyo', () => {
        setSystemTime(new Date('2026-01-10T23:00:00.000Z')); // 08:00 on 11 January in Tokyo
        expect(todayOrFuture()(new Date('2026-01-10T14:59:59.999Z'))).toEqual(
          err([{ path: [], message: 'Must be today or a future date' }]),
        );
        expect(isOk(todayOrFuture()(new Date('2026-01-10T15:00:00.000Z')))).toBe(true);
      });
    });

    test('the booking recipe takes today and refuses yesterday in every time zone, at any hour of the day: chain(parseDate(), todayOrFuture())', () => {
      const booking = chain(parseDate(), todayOrFuture());
      for (const zone of ZONES) {
        inZone(zone, () => {
          for (const [hours, minutes] of HOURS) {
            setSystemTime(new Date(2024, 2, 15, hours, minutes));
            expect([
              zone,
              hours,
              isOk(booking('2024-03-15')),
              isOk(booking('2024-03-16')),
              isOk(booking('2024-03-14')),
            ]).toEqual([zone, hours, true, true, false]);
          }
        });
      }
    });

    test('a moment counts as its local day: one late on yesterday fails, and one early today passes', () => {
      for (const zone of ZONES) {
        inZone(zone, () => {
          setSystemTime(new Date(2024, 2, 15, 12));
          expect([
            zone,
            isOk(todayOrFuture()(new Date(2024, 2, 14, 23, 59))),
            isOk(todayOrFuture()(new Date(2024, 2, 15, 0, 1))),
          ]).toEqual([zone, false, true]);
        });
      }
    });

    test('with a time zone, today and a moment’s day are read there, wherever the check runs', () => {
      // 22:00 on 15 March in Chicago, 16 March in UTC and Tokyo
      const now = new Date('2024-03-16T03:00:00.000Z');
      for (const zone of ['UTC', 'Asia/Tokyo', 'America/Chicago']) {
        inZone(zone, () => {
          setSystemTime(now);
          const inChicago = chain(parseDate(), todayOrFuture(undefined, { timeZone: 'America/Chicago' }));
          expect([
            zone,
            isOk(inChicago('2024-03-15')),
            isOk(inChicago('2024-03-14')),
            // 23:59 on 14 March and midnight starting 15 March in Chicago
            isOk(inChicago(new Date('2024-03-15T04:59:00.000Z'))),
            isOk(inChicago(new Date('2024-03-15T05:00:00.000Z'))),
          ]).toEqual([zone, true, false, false, true]);
        });
      }
      inZone('UTC', () => {
        setSystemTime(now);
        // Where the check runs, today is already 16 March
        expect(isOk(chain(parseDate(), todayOrFuture())('2024-03-15'))).toBe(false);
        expect(isOk(todayOrFuture(undefined, { timeZone: undefined })(new Date('2024-03-15')))).toBe(false);
        // 11:00 UTC on 15 March is 01:00 on 16 March in Kiritimati, today there
        expect(
          isOk(todayOrFuture(undefined, { timeZone: 'Pacific/Kiritimati' })(new Date('2024-03-15T11:00:00.000Z'))),
        ).toBe(true);
        // Twelve hours west of UTC, today is still 15 March
        expect(isOk(todayOrFuture(undefined, { timeZone: 'Etc/GMT+12' })(new Date('2024-03-15')))).toBe(true);
      });
    });

    test('a time zone Intl doesn’t know, or an offset, throws a RangeError as it is built', () => {
      const error = new RangeError("todayOrFuture() takes an IANA time zone, such as 'America/Chicago'");
      // The offsets last: Intl takes them as time zones too
      for (const timeZone of ['Mars/Olympus', '', 5 as never, '-23:59', '+05:30', '-0530', '+00:00']) {
        expect(() => todayOrFuture(undefined, { timeZone })).toThrow(error);
      }
      expect(() => todayOrFuture('Not past', { timeZone: '' })).toThrow(error);
    });

    test('reads today at each run, not as it is built', () => {
      setSystemTime(new Date(2026, 0, 10, 23, 0));
      const validator = todayOrFuture();
      setSystemTime(new Date(2026, 0, 11, 9, 0));

      // 9am, which no time zone reads as the next day: noon twelve hours west of UTC is midnight UTC
      expect(validator(new Date(2026, 0, 10, 9, 0))).toEqual(
        err([{ path: [], message: 'Must be today or a future date' }]),
      );
      expect(isOk(validator(new Date(2026, 0, 11, 0, 0)))).toBe(true);
    });
  });

  describe('todayOrPast(), beforeToday() and afterToday()', () => {
    test('the birth-date recipe takes today and refuses tomorrow in every time zone, at any hour of the day: chain(parseDate(), todayOrPast())', () => {
      const birthDate = chain(parseDate(), todayOrPast());
      for (const zone of ZONES) {
        inZone(zone, () => {
          for (const [hours, minutes] of HOURS) {
            setSystemTime(new Date(2024, 2, 15, hours, minutes));
            expect([
              zone,
              hours,
              isOk(birthDate('2024-03-15')),
              isOk(birthDate('2024-03-14')),
              isOk(birthDate('2024-03-16')),
            ]).toEqual([zone, hours, true, true, false]);
          }
        });
      }
    });

    test('beforeToday() takes only an earlier day, and afterToday() only a later one, in every time zone, at any hour of the day', () => {
      const before = chain(parseDate(), beforeToday());
      const after = chain(parseDate(), afterToday());
      for (const zone of ZONES) {
        inZone(zone, () => {
          for (const [hours, minutes] of HOURS) {
            setSystemTime(new Date(2024, 2, 15, hours, minutes));
            expect([
              zone,
              hours,
              [before('2024-03-14'), before('2024-03-15'), before('2024-03-16')].map((result) => isOk(result)),
              [after('2024-03-14'), after('2024-03-15'), after('2024-03-16')].map((result) => isOk(result)),
            ]).toEqual([zone, hours, [true, false, false], [false, false, true]]);
          }
        });
      }
    });

    test('read a picked day as that day where pastDate() and futureDate() read the moment midnight UTC: tomorrow from 6pm in Chicago, today from 9am in Tokyo', () => {
      const day = (text: string): Date => new Date(`${text}T00:00:00.000Z`);
      inZone('America/Chicago', () => {
        for (const now of ['2025-12-30T23:59:00.000Z', '2025-12-31T00:00:00.000Z', '2025-12-31T01:00:00.000Z']) {
          // 5:59pm, 6pm and 7pm on 30 December in Chicago
          setSystemTime(new Date(now));
          const tomorrow = day('2025-12-31');
          expect([
            now,
            isOk(beforeToday()(tomorrow)),
            isOk(todayOrPast()(tomorrow)),
            isOk(afterToday()(tomorrow)),
          ]).toEqual([now, false, false, true]);
        }
        // At 7pm pastDate() takes tomorrow, as #126 shows
        expect(isOk(pastDate()(day('2025-12-31')))).toBe(true);
      });
      inZone('Asia/Tokyo', () => {
        for (const now of ['2025-12-30T23:00:00.000Z', '2025-12-31T00:00:00.000Z', '2025-12-31T01:00:00.000Z']) {
          // 8am, 9am and 10am on 31 December in Tokyo
          setSystemTime(new Date(now));
          const today = day('2025-12-31');
          expect([now, isOk(afterToday()(today)), isOk(beforeToday()(today)), isOk(todayOrPast()(today))]).toEqual([
            now,
            false,
            false,
            true,
          ]);
        }
        // At 8am futureDate() takes today, as #126 shows
        setSystemTime(new Date('2025-12-30T23:00:00.000Z'));
        expect(isOk(futureDate()(day('2025-12-31')))).toBe(true);
      });
    });

    test('a moment counts as its local day: one late on yesterday is before today, and one early today is not', () => {
      for (const zone of ZONES) {
        inZone(zone, () => {
          setSystemTime(new Date(2024, 2, 15, 12));
          const late = new Date(2024, 2, 14, 23, 59);
          const early = new Date(2024, 2, 15, 0, 1);
          expect([
            zone,
            [beforeToday()(late), todayOrPast()(late), afterToday()(late)].map((result) => isOk(result)),
            [beforeToday()(early), todayOrPast()(early), afterToday()(early)].map((result) => isOk(result)),
          ]).toEqual([zone, [true, true, false], [false, true, false]]);
        });
      }
    });

    test('fail an invalid date and a value that is no Date, with their default messages or the ones they were given, at the path given', () => {
      setSystemTime(new Date(2024, 2, 15, 12));
      const tomorrow = new Date(2024, 2, 16, 12);
      const yesterday = new Date(2024, 2, 14, 12);
      expect([
        todayOrPast()(tomorrow, ['born']),
        beforeToday()(tomorrow, ['born']),
        afterToday()(yesterday, ['due']),
      ]).toEqual([
        err([{ path: ['born'], message: 'Must be today or a past date' }]),
        err([{ path: ['born'], message: 'Must be a date before today' }]),
        err([{ path: ['due'], message: 'Must be a date after today' }]),
      ]);
      for (const value of [
        new Date(Number.NaN),
        yesterday.getTime(),
        '2024-03-14',
        { valueOf: () => yesterday.getTime() },
      ]) {
        expect([todayOrPast('Not later')(value as never), beforeToday('Earlier')(value as never)]).toEqual([
          err([{ path: [], message: 'Not later' }]),
          err([{ path: [], message: 'Earlier' }]),
        ]);
      }
      expect(afterToday('Later')(new Date(Number.NaN))).toEqual(err([{ path: [], message: 'Later' }]));
      expect(afterToday()(tomorrow)).toEqual(ok(tomorrow));
    });

    test('with a time zone, today and a moment’s day are read there, wherever the check runs, and one Intl doesn’t know, or an offset, throws as it is built', () => {
      // 22:00 on 15 March in Chicago, 16 March in UTC and Tokyo
      const now = new Date('2024-03-16T03:00:00.000Z');
      const inChicago = { timeZone: 'America/Chicago' };
      for (const zone of ['UTC', 'Asia/Tokyo', 'America/Chicago']) {
        inZone(zone, () => {
          setSystemTime(now);
          expect([
            zone,
            isOk(chain(parseDate(), todayOrPast(undefined, inChicago))('2024-03-15')),
            isOk(chain(parseDate(), beforeToday(undefined, inChicago))('2024-03-15')),
            isOk(chain(parseDate(), afterToday(undefined, inChicago))('2024-03-16')),
            // 23:59 on 14 March in Chicago
            isOk(beforeToday(undefined, inChicago)(new Date('2024-03-15T04:59:00.000Z'))),
          ]).toEqual([zone, true, false, true, true]);
        });
      }
      for (const [name, build] of [
        ['todayOrPast', (timeZone: string) => todayOrPast(undefined, { timeZone })],
        ['beforeToday', (timeZone: string) => beforeToday(undefined, { timeZone })],
        ['afterToday', (timeZone: string) => afterToday('Later', { timeZone })],
      ] as const) {
        for (const timeZone of ['Mars/Olympus', '', '+05:30']) {
          expect(() => build(timeZone)).toThrow(
            new RangeError(`${name}() takes an IANA time zone, such as 'America/Chicago'`),
          );
        }
      }
      expect(isOk(todayOrPast(undefined, { timeZone: undefined })(new Date()))).toBe(true);
    });

    test('read today at each run, not as they are built', () => {
      setSystemTime(new Date(2026, 0, 10, 23, 0));
      const before = beforeToday();
      const after = afterToday();
      setSystemTime(new Date(2026, 0, 11, 9, 0));
      expect([isOk(before(new Date(2026, 0, 10, 9, 0))), isOk(after(new Date(2026, 0, 11, 9, 0)))]).toEqual([
        true,
        false,
      ]);
    });

    test('have a length of 0, as todayOrFuture() has, so curry() calls each at once, and give validators of length 1', () => {
      expect([todayOrPast, beforeToday, afterToday, todayOrFuture].map((build) => build.length)).toEqual([0, 0, 0, 0]);
      expect([todayOrPast(), beforeToday(), afterToday()].map((validator) => validator.length)).toEqual([1, 1, 1]);
    });
  });

  test("a value that is no Date fails all four, though it would pass as a time: a timestamp, a date string, or an object whose valueOf() gives a time, as a date library's value does", () => {
    const past = Date.parse('2000-01-01T00:00:00.000Z');
    const future = Date.parse('2999-01-01T00:00:00.000Z');
    const forms = (time: number) => [time, new Date(time).toISOString(), { valueOf: () => time }];
    const range = dateRange(new Date('1999-01-01'), new Date('2001-01-01'));

    for (const value of forms(past)) {
      expect(range(value as never)).toEqual(err([{ path: [], message: 'Must be between 1999-01-01 and 2001-01-01' }]));
      expect(pastDate()(value as never)).toEqual(err([{ path: [], message: 'Must be a date in the past' }]));
    }
    for (const value of forms(future)) {
      expect(futureDate()(value as never)).toEqual(err([{ path: [], message: 'Must be a date in the future' }]));
      expect(todayOrFuture()(value as never)).toEqual(err([{ path: [], message: 'Must be today or a future date' }]));
    }
  });

  test('pastDate(), futureDate() and the day checks read now through the Date constructor, so a test that replaces Date and not Date.now() sets the clock of all of them', () => {
    const RealDate = Date;
    const now = RealDate.parse('2030-01-01T12:00:00.000Z');
    class FrozenDate extends RealDate {
      constructor(value?: string | number | Date) {
        super(value ?? now);
      }
    }
    const lastYear = new RealDate('2029-06-01T00:00:00.000Z');
    globalThis.Date = FrozenDate as never;
    try {
      expect(pastDate()(lastYear)).toEqual(ok(lastYear));
      expect(futureDate()(lastYear)).toEqual(err([{ path: [], message: 'Must be a date in the future' }]));
      expect(todayOrFuture()(lastYear)).toEqual(err([{ path: [], message: 'Must be today or a future date' }]));
      expect([todayOrPast()(lastYear), beforeToday()(lastYear), afterToday()(lastYear)]).toEqual([
        ok(lastYear),
        ok(lastYear),
        err([{ path: [], message: 'Must be a date after today' }]),
      ]);
    } finally {
      globalThis.Date = RealDate;
    }
  });

  test('a clock fake that replaces Date with a plain function sets now only: the four still read the time and the day of a real Date, and none changes the date the fake returns', () => {
    const RealDate = Date;
    const frozen = new RealDate('2030-01-01T12:00:00.000Z');
    const frozenTime = frozen.getTime();
    // A fake written as a plain function, or made with a mock function: `new Date()` gives `frozen`, and `Date.prototype`
    // is the function's own, with no getTime
    globalThis.Date = function FakeDate() {
      return frozen;
    } as never;
    try {
      const range = dateRange(new RealDate('2023-01-01'), new RealDate('2023-12-31'));

      expect(range(new RealDate('2023-06-15'))).toEqual(ok(new RealDate('2023-06-15')));
      expect(range(new RealDate('2024-01-01'))).toEqual(
        err([{ path: [], message: 'Must be between 2023-01-01 and 2023-12-31' }]),
      );
      expect(pastDate()(new RealDate('2029-06-01T00:00:00.000Z'))).toEqual(
        ok(new RealDate('2029-06-01T00:00:00.000Z')),
      );
      expect(futureDate()(new RealDate('2031-06-01T00:00:00.000Z'))).toEqual(
        ok(new RealDate('2031-06-01T00:00:00.000Z')),
      );
      expect(todayOrFuture()(new RealDate('2031-06-01T00:00:00.000Z'))).toEqual(
        ok(new RealDate('2031-06-01T00:00:00.000Z')),
      );
      expect(todayOrFuture()(new RealDate('2029-06-01T00:00:00.000Z'))).toEqual(
        err([{ path: [], message: 'Must be today or a future date' }]),
      );
      expect(isOk(todayOrFuture(undefined, { timeZone: 'Asia/Tokyo' })(new RealDate('2030-01-01')))).toBe(true);
      expect(isOk(todayOrFuture(undefined, { timeZone: 'Asia/Tokyo' })(new RealDate('2029-12-31')))).toBe(false);
      expect([
        isOk(beforeToday()(new RealDate('2029-12-31'))),
        isOk(afterToday()(new RealDate('2031-06-01T00:00:00.000Z'))),
        isOk(todayOrPast(undefined, { timeZone: 'Asia/Tokyo' })(new RealDate('2030-01-02'))),
      ]).toEqual([true, true, false]);
      expect(frozen.getTime()).toBe(frozenTime);
    } finally {
      globalThis.Date = RealDate;
    }
  });
});
