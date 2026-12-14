import { describe, expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';

import { isErr, isOk, ok, err } from '@/result';
import { object, required } from '@/schema/core';
import {
  parseNumber,
  parseBigInt,
  parseEnum,
  parseString,
  parseDate,
  parseBool,
  parseJSON,
  parseISODate,
  parseISODateTime,
  parseURL,
} from '@/schema/parsers';
import { validate } from '@/schema/utils';

import { inZone, ZONES } from './fixtures/zones';

import type { ValidationError, Validator } from '@/schema/core';

describe('parsers', () => {
  // Custom string parser for testing
  const stringParser: Validator<unknown, string> = (value, path = []) => {
    if (typeof value !== 'string') {
      const error: ValidationError = { path, message: 'Expected a string' };
      return err([error]);
    }
    return ok(value);
  };

  // Test our custom parser to establish the pattern
  describe('stringParser', () => {
    test('should validate strings', () => {
      // Valid cases
      const validInputs = ['hello', '', '123', 'true'];
      for (const input of validInputs) {
        const result = stringParser(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(input);
        }
      }

      // Invalid cases
      const invalidInputs = [123, true, false, null, undefined, {}, []];
      for (const input of invalidInputs) {
        const result = stringParser(input);
        expect(isErr(result)).toBe(true);
        if (isErr(result)) {
          expect(result.error[0]?.message || '').toBe('Expected a string');
        }
      }
    });

    test('should include path in error', () => {
      const path = ['user', 'name'];
      const result = stringParser(123, path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
  });

  describe('parseNumber()', () => {
    test('should parse valid numbers', () => {
      const validator = parseNumber();

      // Valid cases - already numbers
      const numericInputs = [0, 42, -1, 3.14, Number.MAX_SAFE_INTEGER];
      for (const input of numericInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(input);
        }
      }

      // Valid cases - strings that can be parsed as numbers
      const validStringInputs = [
        { input: '42', expected: 42 },
        { input: '-10', expected: -10 },
        { input: '3.14', expected: 3.14 },
        { input: '0', expected: 0 },
        { input: ' 123 ', expected: 123 }, // with spaces
      ];

      for (const { input, expected } of validStringInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(expected);
        }
      }

      // Invalid cases
      const invalidInputs = ['not a number', '12x', '', ' ', true, false, null, undefined, {}, []];

      for (const input of invalidInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
        if (isErr(result)) {
          expect(result.error[0]?.message || '').toBe('Must be a valid number');
        }
      }
    });

    test("fails NaN, as the string 'NaN' does and as number() fails it, and passes Infinity, as number() does", () => {
      expect(parseNumber()(Number.NaN)).toEqual(err([{ path: [], message: 'Must be a valid number' }]));
      expect(parseNumber('Enter a number')(Number.NaN)).toEqual(err([{ path: [], message: 'Enter a number' }]));
      expect(parseNumber()('NaN')).toEqual(err([{ path: [], message: 'Must be a valid number' }]));
      expect([parseNumber()(Infinity), parseNumber()('-Infinity')]).toEqual([ok(Infinity), ok(-Infinity)]);
    });

    test('should allow custom error message', () => {
      const customMessage = 'Please provide a numeric value';
      const validator = parseNumber(customMessage);

      const result = validator('not a number');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      const validator = parseNumber();
      const path = ['product', 'price'];

      const result = validator('not a number', path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
  });

  describe('parseBigInt()', () => {
    test('should parse string to BigInt', () => {
      const validator = parseBigInt();
      const result = validator('9007199254740993');
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toBe(9_007_199_254_740_993n);
      }
    });

    test('should pass through existing BigInt', () => {
      const validator = parseBigInt();
      const bigIntValue = 123n;
      const result = validator(bigIntValue);
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toBe(bigIntValue);
      }
    });

    test('should convert integer numbers to BigInt', () => {
      const validator = parseBigInt();
      const result = validator(42);
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toBe(42n);
      }
    });

    test('should reject non-integer numbers', () => {
      const validator = parseBigInt();
      const result = validator(3.14);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toContain('non-integer');
      }
    });

    test('should reject invalid string formats', () => {
      const validator = parseBigInt();
      expect(isErr(validator('not a number'))).toBe(true);
      expect(isErr(validator('3.14'))).toBe(true);
    });

    test('fails an empty or blank string, as parseNumber() does, under required() too, where it gave 0n', () => {
      for (const text of ['', ' ', '\t\n']) {
        expect([text, parseBigInt()(text)]).toEqual([text, err([{ path: [], message: 'Must be a valid BigInt' }])]);
      }
      expect(parseBigInt('Enter a whole number')('')).toEqual(err([{ path: [], message: 'Enter a whole number' }]));
      expect(validate({ amount: '' }, object({ amount: required(parseBigInt()) }))).toEqual(
        err([{ path: ['amount'], message: 'Must be a valid BigInt' }]),
      );
      expect(parseBigInt()(' 12 ')).toEqual(ok(12n));
    });

    test('uses a message given for every failure, a number that is no integer included, and with none keeps each default', () => {
      const amount = parseBigInt('Enter a whole number');
      for (const value of [1.5, Number.NaN, Infinity, -Infinity, '1.5', '', {}, null]) {
        expect([value, amount(value, ['amount'])]).toEqual([
          value,
          err([{ path: ['amount'], message: 'Enter a whole number' }]),
        ]);
      }
      expect(parseBigInt()(1.5)).toEqual(err([{ path: [], message: 'Cannot convert non-integer number to BigInt' }]));
      expect(parseBigInt()('1.5')).toEqual(err([{ path: [], message: 'Must be a valid BigInt' }]));
      expect(parseBigInt(undefined)(Number.NaN)).toEqual(
        err([{ path: [], message: 'Cannot convert non-integer number to BigInt' }]),
      );
      // curry() reads the length: the message stays a parameter with a default
      expect(parseBigInt).toHaveLength(0);
    });

    test('should handle hex and octal strings', () => {
      const validator = parseBigInt();
      const hexResult = validator('0xFF');
      expect(isOk(hexResult)).toBe(true);
      if (isOk(hexResult)) {
        expect(hexResult.value).toBe(255n);
      }

      const octalResult = validator('0o77');
      expect(isOk(octalResult)).toBe(true);
      if (isOk(octalResult)) {
        expect(octalResult.value).toBe(63n);
      }
    });

    test('should handle binary strings', () => {
      const validator = parseBigInt();
      const binaryResult = validator('0b1111');
      expect(isOk(binaryResult)).toBe(true);
      if (isOk(binaryResult)) {
        expect(binaryResult.value).toBe(15n);
      }
    });

    test('should reject null and undefined', () => {
      const validator = parseBigInt();
      expect(isErr(validator(null))).toBe(true);
      expect(isErr(validator(undefined))).toBe(true);
    });

    test('should reject other non-convertible types', () => {
      const validator = parseBigInt();
      expect(isErr(validator({}))).toBe(true);
      expect(isErr(validator([]))).toBe(true);
      expect(isErr(validator(true))).toBe(true);
      expect(isErr(validator(false))).toBe(true);
    });

    test('should allow custom error message', () => {
      const customMessage = 'Please provide a valid BigInt value';
      const validator = parseBigInt(customMessage);

      const result = validator('invalid');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      const validator = parseBigInt();
      const path = ['data', 'largeNumber'];

      const result = validator('not a number', path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
  });

  describe('parseEnum()', () => {
    enum StringEnum {
      Pending = 'PENDING',
      Approved = 'APPROVED',
      Rejected = 'REJECTED',
    }

    enum NumericEnum {
      Low = 0,
      Medium = 1,
      High = 2,
    }

    describe('with string enums', () => {
      test('should parse exact enum values', () => {
        const parser = parseEnum(StringEnum);
        const result = parser('PENDING');
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(StringEnum.Pending);
        }
      });

      test('should parse by key name', () => {
        const parser = parseEnum(StringEnum);
        const result = parser('Pending');
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(StringEnum.Pending);
        }
      });

      test('should parse case-insensitively', () => {
        const parser = parseEnum(StringEnum);
        const result = parser('pending');
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(StringEnum.Pending);
        }
      });

      test('should reject invalid values', () => {
        const parser = parseEnum(StringEnum);
        expect(isErr(parser('INVALID'))).toBe(true);
        expect(isErr(parser(123))).toBe(true);
      });

      test('should pass through existing enum values', () => {
        const parser = parseEnum(StringEnum);
        const result = parser(StringEnum.Approved);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(StringEnum.Approved);
        }
      });
    });

    describe('with keys that read as numbers, and numeric members that are no integers', () => {
      enum Opacity {
        Clear = 0,
        Half = 0.5,
        Solid = 1,
      }
      enum Padded {
        '01' = 'January',
        '02' = 'February',
      }
      const Http = { 200: 'OK', 404: 'Not Found' } as const;

      test("a numeric member's name gives its value, a member that is no integer included", () => {
        expect(parseEnum(Opacity)('Half')).toEqual(ok(0.5));
        expect(parseEnum(Opacity)('half')).toEqual(ok(0.5));
        expect(parseEnum(Opacity)('0.5')).toEqual(ok(0.5));
      });

      test('a member whose name reads as a number is a member, found by its name or its value', () => {
        expect(parseEnum(Padded)('January')).toEqual(ok(Padded['01']));
        expect(parseEnum(Padded)('01')).toEqual(ok(Padded['01']));
        expect(parseEnum(Http)('OK')).toEqual(ok('OK'));
        expect(parseEnum(Http)('200')).toEqual(ok('OK'));
      });

      test("reads a member's value before a member's name: a text that is one member's value and another's name gives the first", () => {
        expect(parseEnum({ A: 'B', B: 'C' })('B')).toEqual(ok('B'));
        expect(parseEnum({ A: 'B', B: 1 })('B')).toEqual(ok('B'));
        expect(parseEnum({ A: 'B', B: 'C' })('b')).toEqual(ok('C'));
      });

      test('a name that reads as a number gives its own member, though another member has that number as its value', () => {
        enum Shadowed {
          One = 1,
          '01' = 2,
        }
        const Status = { 200: 'OK', Success: 200 } as const;

        expect(parseEnum(Shadowed)('01')).toEqual(ok(Shadowed['01']));
        expect(parseEnum(Shadowed)('1')).toEqual(ok(Shadowed.One));
        expect(parseEnum(Status)('200')).toEqual(ok('OK'));
        expect(parseEnum(Status)(200)).toEqual(ok(200));
      });
    });

    describe('with numeric enums', () => {
      test('should parse numeric values', () => {
        const parser = parseEnum(NumericEnum);
        const result = parser(1);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(NumericEnum.Medium);
        }
      });

      test('should parse numeric strings', () => {
        const parser = parseEnum(NumericEnum);
        const result = parser('2');
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(NumericEnum.High);
        }
      });

      test('should parse by key name', () => {
        const parser = parseEnum(NumericEnum);
        const result = parser('Low');
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(NumericEnum.Low);
        }
      });

      test('should parse case-insensitive key names', () => {
        const parser = parseEnum(NumericEnum);
        const result = parser('medium');
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(NumericEnum.Medium);
        }
      });

      test('should reject out-of-range numbers', () => {
        const parser = parseEnum(NumericEnum);
        expect(isErr(parser(3))).toBe(true);
        expect(isErr(parser(-1))).toBe(true);
      });

      test("a member's value counts only as the text String() writes, so an empty or blank string fails", () => {
        enum Level {
          Low = 0,
          High = 1,
          Half = 0.5,
          Below = -1,
        }
        const parser = parseEnum(Level);

        expect([parser('0'), parser('1'), parser('0.5'), parser('-1')]).toEqual([
          ok(Level.Low),
          ok(Level.High),
          ok(Level.Half),
          ok(Level.Below),
        ]);
        for (const text of [
          '',
          ' ',
          '\t\n',
          '0x1',
          '0b1',
          '0o1',
          '1e0',
          '1.0',
          ' 1 ',
          '+1',
          '01',
          '.5',
          '-0',
          '5e-1',
        ]) {
          expect([text, parser(text)]).toEqual([text, err([{ path: [], message: 'Must be a valid enum value' }])]);
        }
      });

      test('a select left on its empty option fails, under required() too, where it gave the member whose value is 0', () => {
        const schema = object({ level: required(parseEnum(NumericEnum)) });

        expect(validate({ level: '' }, schema)).toEqual(
          err([{ path: ['level'], message: 'Must be a valid enum value' }]),
        );
        expect(validate({ level: '0' }, schema)).toEqual(ok({ level: NumericEnum.Low }));
      });

      test("gives the member's own value: -0 gives the member 0, and NaN a member whose value is NaN", () => {
        enum Odd {
          Zero = 0,
          Unknown = Number.NaN,
        }
        const zero = parseEnum(Odd)(-0);

        expect(isOk(zero) && Object.is(zero.value, Odd.Zero)).toBe(true);
        expect(parseEnum(Odd)(Number.NaN)).toEqual(ok(Odd.Unknown));
        expect(parseEnum(Odd)('NaN')).toEqual(ok(Odd.Unknown));
        expect(parseEnum(NumericEnum)(Number.NaN)).toEqual(err([{ path: [], message: 'Must be a valid enum value' }]));
      });

      test('a key the enum only inherits is no member, by its name or its value', () => {
        const inherited: Record<string, number> = Object.assign(Object.create({ Ghost: 9 }), { Real: 1 });

        expect([parseEnum(inherited)('Ghost'), parseEnum(inherited)(9)]).toEqual([
          err([{ path: [], message: 'Must be a valid enum value' }]),
          err([{ path: [], message: 'Must be a valid enum value' }]),
        ]);
        expect(parseEnum(inherited)('real')).toEqual(ok(1));
      });
    });

    test('should reject null and undefined', () => {
      const parser = parseEnum(StringEnum);
      expect(isErr(parser(null))).toBe(true);
      expect(isErr(parser(undefined))).toBe(true);
    });

    test('should reject other non-convertible types', () => {
      const parser = parseEnum(StringEnum);
      expect(isErr(parser({}))).toBe(true);
      expect(isErr(parser([]))).toBe(true);
      expect(isErr(parser(true))).toBe(true);
      expect(isErr(parser(false))).toBe(true);
    });

    test('should allow custom error message', () => {
      const customMessage = 'Please select a valid status';
      const parser = parseEnum(StringEnum, customMessage);

      const result = parser('INVALID');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      const parser = parseEnum(StringEnum);
      const path = ['user', 'status'];

      const result = parser('INVALID', path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
  });

  describe('parseString()', () => {
    test('should parse values to strings', () => {
      const validator = parseString();

      // Valid cases - already strings
      const stringInputs = ['hello', '', 'true', '123'];
      for (const input of stringInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(input);
        }
      }

      // Valid cases - values that can be converted to strings
      const convertibleInputs = [
        { input: 42, expected: '42' },
        { input: true, expected: 'true' },
        { input: false, expected: 'false' },
        { input: 0, expected: '0' },
        { input: [], expected: '' },
        { input: {}, expected: '[object Object]' },
      ];

      for (const { input, expected } of convertibleInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(expected);
        }
      }

      // Invalid cases
      const invalidInputs = [null, undefined];
      for (const input of invalidInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
        if (isErr(result)) {
          expect(result.error[0]?.message || '').toBe('Must be convertible to string');
        }
      }
    });

    test('should allow custom error message', () => {
      const customMessage = 'Cannot convert to string';
      const validator = parseString(customMessage);

      const result = validator(null);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      const validator = parseString();
      const path = ['user', 'name'];

      const result = validator(null, path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });

    test("fails a value String() can't convert, instead of throwing", () => {
      const revocable = Proxy.revocable({}, {});
      revocable.revoke();
      const inputs: unknown[] = [
        JSON.parse('{"toString":1}'),
        JSON.parse('[{"toString":1}]'),
        Object.create(null),
        {
          toString() {
            throw new Error('no string');
          },
        },
        revocable.proxy,
      ];
      for (const input of inputs) {
        expect(parseString()(input)).toEqual(err([{ path: [], message: 'Must be convertible to string' }]));
        expect(parseString('Not text')(input, ['name'])).toEqual(err([{ path: ['name'], message: 'Not text' }]));
      }
      expect(parseString()({})).toEqual(ok('[object Object]'));
    });
  });

  describe('parseDate()', () => {
    test('should parse valid dates', () => {
      const validator = parseDate();
      const referenceDate = new Date('2023-05-15T12:00:00Z');

      // Valid cases - already Date objects
      const result1 = validator(referenceDate);
      expect(isOk(result1)).toBe(true);
      if (isOk(result1)) {
        expect(result1.value).toEqual(referenceDate);
      }

      // Valid cases - strings that can be parsed as dates
      const validStringInputs = ['2023-05-15', '2023-05-15T12:00:00Z', 'Mon, 15 May 2023 12:00:00 GMT'];

      for (const input of validStringInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value instanceof Date).toBe(true);
          expect(Number.isNaN(result.value.getTime())).toBe(false);
        }
      }

      // Valid cases - numbers (timestamps)
      const timestamp = referenceDate.getTime();
      const result2 = validator(timestamp);
      expect(isOk(result2)).toBe(true);
      if (isOk(result2)) {
        expect(result2.value.getTime()).toBe(timestamp);
      }

      // Invalid cases
      const invalidInputs = [
        'not a date',
        '2023-99-99', // invalid date format
        'May 15, 2023', // text each engine reads its own way
        true,
        false,
        null,
        undefined,
        {},
        [],
      ];

      for (const input of invalidInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
        if (isErr(result)) {
          expect(result.error[0]?.message || '').toBe('Must be a valid date');
        }
      }
    });

    test('fails an invalid Date, as the same input as a string fails, one from another realm included', () => {
      const valid = new Date('2023-05-15T12:00:00Z');
      const taken = parseDate()(valid);

      expect(parseDate()(new Date('nope'))).toEqual(err([{ path: [], message: 'Must be a valid date' }]));
      expect(parseDate('Pick a day')(new Date(Number.NaN))).toEqual(err([{ path: [], message: 'Pick a day' }]));
      expect(parseDate()(runInNewContext('new Date(Number.NaN)'))).toEqual(
        err([{ path: [], message: 'Must be a valid date' }]),
      );
      expect(isOk(taken) && taken.value === valid).toBe(true);
    });

    test('should allow custom error message', () => {
      const customMessage = 'Please provide a valid date';
      const validator = parseDate(customMessage);

      const result = validator('not a date');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      const validator = parseDate();
      const path = ['user', 'birthdate'];

      const result = validator('not a date', path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
  });

  describe('parseDate() reads text', () => {
    test('takes a day, an ISO datetime that names its zone, and what a Date writes of itself, as the moment each names, in every time zone', () => {
      const moment = '2026-12-15T01:30:00.000Z';
      const cases: [string, string][] = [
        ['2026-12-14', '2026-12-14T00:00:00.000Z'],
        ['+002026-12-14', '2026-12-14T00:00:00.000Z'],
        ['2026-12-14T00:00:00.000Z', '2026-12-14T00:00:00.000Z'],
        [moment, moment],
        ['2026-12-14T19:30:00-06:00', moment],
        ['2026-12-15T07:00:00+05:30', moment],
        ['2026-12-15T01:30:00+00:00', moment],
        // An offset without its colon, as Python's strftime('%z'), PHP's DATE_ISO8601 and `date +%z` write it
        ['2026-12-15T07:00:00+0530', moment],
        ['2026-12-14T19:30-0600', moment],
        ['2026-12-15T01:30:00.000+0000', moment],
        ['2026-12-15T01:30Z', moment],
        ['2026-12-15T01:30:00.123456+00:00', '2026-12-15T01:30:00.123Z'],
        ['+275760-09-13T00:00:00.000Z', '+275760-09-13T00:00:00.000Z'],
        ['-271821-04-20T00:00:00.000Z', '-271821-04-20T00:00:00.000Z'],
        ['-000001-12-31T12:00:00.000Z', '-000001-12-31T12:00:00.000Z'],
        ['Tue Dec 15 2026 01:30:00 GMT+0000 (Coordinated Universal Time)', moment],
        ['Mon Dec 14 2026 19:30:00 GMT-0600 (Central Standard Time)', moment],
        ['Tue Dec 15 2026 07:00:00 GMT+0530', moment],
        ['Tue, 15 Dec 2026 01:30:00 GMT', moment],
        ['Sat, 01 Jan 0000 00:00:00 GMT', '0000-01-01T00:00:00.000Z'],
        ['Fri, 31 Dec -0001 00:00:00 GMT', '-000001-12-31T00:00:00.000Z'],
        ['Sat Sep 13 275760 00:00:00 GMT+0000', '+275760-09-13T00:00:00.000Z'],
        // The zone's name is the engine's own: V8 writes it in the locale, with brackets of its own in some
        ['Mon Dec 14 2026 19:30:00 GMT-0600 (שעון מרכז ארה״ב (חורף))', moment],
        ['Tue Dec 15 2026 03:30:00 GMT+0200 (Izrael (czas standardowy))', moment],
        ['Mon Dec 14 2026 19:30:00 GMT-0600 (за центральним стандартним часом (CST))', moment],
        ['Tue Dec 15 2026 01:30:00 GMT+0000 (a (b))', moment],
        // The name is read as engines read it, a comment to the end of the text: at any depth, closed or not, holding
        // anything; Wolof's daylight name for US Central time leaves a bracket open
        ['Wed Jul 15 2026 07:00:00 GMT-0500 (CDT (waxtu bëccëgu sàntaraal)', '2026-07-15T12:00:00.000Z'],
        ['Tue Dec 15 2026 01:30:00 GMT+0000 (a', moment],
        ['Tue Dec 15 2026 01:30:00 GMT+0000 ((a)', moment],
        ['Tue Dec 15 2026 01:30:00 GMT+0000 (a ((b)))', moment],
        ['Tue Dec 15 2026 01:30:00 GMT+0000 (a (b (c', moment],
        ['Tue Dec 15 2026 01:30:00 GMT+0000 (a\nb)', moment],
      ];
      for (const zone of ZONES) {
        inZone(zone, () => {
          for (const [text, expected] of cases) {
            const result = parseDate()(text);
            expect([zone, text, isOk(result) ? result.value.toISOString() : result]).toEqual([zone, text, expected]);
          }
        });
      }
    });

    test('takes back what toISOString(), toString() and toUTCString() write, in every time zone', () => {
      const times = [
        Date.UTC(2026, 11, 15, 1, 30),
        Date.UTC(1969, 6, 20, 20, 17),
        Date.UTC(2024, 1, 29, 12),
        Date.UTC(1999, 11, 31, 23, 59, 59),
      ];
      // A zone's offset in the past can hold seconds, as Monrovia's did until 1972, which toString() doesn't write: those
      // dates go through UTC
      const far = [8.64e15, -8.64e15, Date.UTC(-1, 0, 1), Date.parse('0000-03-01T00:00:00Z')];
      for (const zone of ZONES) {
        inZone(zone, () => {
          for (const time of times) {
            const made = new Date(time);
            for (const text of [made.toISOString(), made.toString(), made.toUTCString()]) {
              const result = parseDate()(text);
              expect([zone, text, isOk(result) && result.value.getTime()]).toEqual([zone, text, time]);
            }
          }
          for (const time of far) {
            const made = new Date(time);
            for (const text of [made.toISOString(), made.toUTCString()]) {
              const result = parseDate()(text);
              expect([zone, text, isOk(result) && result.value.getTime()]).toEqual([zone, text, time]);
            }
          }
        });
      }
    });

    test('reads an ISO datetime that names no zone as local time where the check runs, as a datetime-local input means it', () => {
      for (const zone of ZONES) {
        inZone(zone, () => {
          const local = new Date(2026, 11, 14, 19, 30).getTime();
          const read = ['2026-12-14T19:30', '2026-12-14T19:30:00', '+002026-12-14T19:30:00.000'].map((text) => {
            const result = parseDate()(text);
            return isOk(result) && result.value.getTime();
          });
          const withFraction = parseDate()('2026-12-14T19:30:15.5');
          expect([zone, read, isOk(withFraction) && withFraction.value.getTime()]).toEqual([
            zone,
            [local, local, local],
            local + 15_500,
          ]);
        });
      }
    });

    test('fails any other text with its message, in every time zone: a year or month alone, a space for the T, a day the calendar lacks, typed and local forms, and text no Date writes', () => {
      const texts = [
        '',
        '2026',
        '2026-12',
        '2026-W51',
        '2026-12-14 19:30:00',
        '2026-12-15 01:30:00+00',
        ' 2026-12-14 ',
        '2026-12-14t19:30:00z',
        '2026-12-14T19:30:00+05',
        '2026-12-14T19:30:00+0560',
        '2026-12-14T19:30:00+2400',
        '2026-12-14T19:30:00+05:3',
        '2026-12-14T19:30:00+053',
        '2026-12-14T19:30:00+05x30',
        '2026-12-14T19:30:00+05::30',
        '2026-12-14T19',
        '2026-02-30',
        '2026-02-30T10:00:00Z',
        '2026-13-01',
        '2026-12-14T24:00',
        '2026-12-14T19:60',
        '2026-12-14T19:30:60',
        '2026-12-14T19:30:00+24:00',
        '2026-12-14T19:30:00+05:60',
        '-000000-01-01T00:00:00.000Z',
        '+275760-09-13T00:00:00.001Z',
        '12/14/2026',
        '14/12/2026',
        '01/02/2026',
        '14.12.2026',
        '12/14/2026, 7:30:00 PM',
        'Dec 14, 2026',
        '14 Dec 2026',
        '2026/12/14',
        '12-14-2026',
        'May 15 2021',
        'nope 1',
        '1',
        '12',
        '0',
        'Mon Dec 14 2026',
        'Tue, 15 Dec 2026 01:30:00 +0000',
        'Mon, 15 Dec 2026 01:30:00 GMT',
        'Tue Dec 15 02026 01:30:00 GMT+0000',
        'Tue Dec 15 -0000 01:30:00 GMT+0000',
        'Tue Dec 15 2026 01:30:00 GMT+2400',
        'Tue Dec 15 2026 01:30:00 GMT',
        'Tue Dec 15 2026 01:30:00 GMT+0000 a)',
        'Tue Dec 15 2026 01:30:00 GMT+0000 (a) GMT+0500 (b)',
        'Tue Dec 15 2026 01:30:00 GMT+0000 (a))',
        'Tue Dec 15 2026 01:30:00 GMT+0000 (a) x',
        'Tue Dec 15 2026 01:30:00 GMT+0000(a)',
        'Tue Dec 15 2026 01:30:00 GMT+0000  (a)',
        'Tue Dec 15 2026 01:30:00 GMT+0000 (a)(b)',
        'Tue Dec 15 2026 01:30:00 GMT+0000 (a)\n',
        'tue, 15 dec 2026 01:30:00 gmt',
        'Tus, 15 Dec 2026 01:30:00 GMT',
        'Tue, 15 Dek 2026 01:30:00 GMT',
        'Tue Dek 15 2026 01:30:00 GMT+0000',
      ];
      for (const zone of ZONES) {
        inZone(zone, () => {
          for (const text of texts) {
            expect([zone, text, parseDate()(text, ['day'])]).toEqual([
              zone,
              text,
              err([{ path: ['day'], message: 'Must be a valid date' }]),
            ]);
          }
        });
      }
      expect(parseDate('Pick a day')('nope 1')).toEqual(err([{ path: [], message: 'Pick a day' }]));
    });
  });

  describe('parseBool()', () => {
    test('should parse values to booleans', () => {
      const validator = parseBool();

      // Valid cases - already booleans
      const booleanInputs = [true, false];
      for (const input of booleanInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(input);
        }
      }

      // Valid cases - strings that can be parsed as true
      const trueStringInputs = ['true', 'TRUE', 'True', 'yes', 'YES', 'Yes', '1', ' true '];
      for (const input of trueStringInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(true);
        }
      }

      // Valid cases - strings that can be parsed as false
      const falseStringInputs = ['false', 'FALSE', 'False', 'no', 'NO', 'No', '0', ' false '];
      for (const input of falseStringInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(false);
        }
      }

      // Valid cases - numbers
      const result1 = validator(1);
      expect(isOk(result1)).toBe(true);
      if (isOk(result1)) {
        expect(result1.value).toBe(true);
      }

      const result0 = validator(0);
      expect(isOk(result0)).toBe(true);
      if (isOk(result0)) {
        expect(result0.value).toBe(false);
      }

      // Invalid cases
      const invalidInputs = ['not a boolean', 'truthy', 'falsy', 2, -1, null, undefined, {}, []];

      for (const input of invalidInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
        if (isErr(result)) {
          expect(result.error[0]?.message || '').toBe('Must be a valid boolean value');
        }
      }
    });

    test('should allow custom error message', () => {
      const customMessage = "Please enter 'yes' or 'no'";
      const validator = parseBool(customMessage);

      const result = validator('maybe');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      const validator = parseBool();
      const path = ['user', 'agreeToTerms'];

      const result = validator('maybe', path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
  });

  describe('parseJSON()', () => {
    test('should parse valid JSON strings', () => {
      const validator = parseJSON();

      // Valid cases - JSON strings
      const validJsonInputs = [
        { input: '{"name":"John"}', expected: { name: 'John' } },
        { input: '[1,2,3]', expected: [1, 2, 3] },
        { input: '"hello"', expected: 'hello' },
        { input: '42', expected: 42 },
        { input: 'true', expected: true },
      ];

      for (const { input, expected } of validJsonInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toEqual(expected);
        }
      }

      // Valid cases - already objects
      const validObjectInputs = [{ name: 'John' }, [1, 2, 3]];

      for (const input of validObjectInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toEqual(input);
        }
      }

      // Invalid cases
      const invalidInputs = [
        '{invalid json}', // malformed JSON
        "{'name': 'John'}", // single quotes not valid in JSON
        '[1, 2,', // incomplete JSON
        true,
        false,
        42,
        null, // Based on the implementation, null is treated as invalid
        undefined,
      ];

      for (const input of invalidInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
        if (isErr(result)) {
          expect(result.error[0]?.message || '').toBe('Must be valid JSON');
        }
      }
    });

    test('should allow custom error message', () => {
      const customMessage = 'Please provide valid JSON data';
      const validator = parseJSON(customMessage);

      const result = validator('{invalid]');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      const validator = parseJSON();
      const path = ['api', 'payload'];

      const result = validator('{invalid]', path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
  });

  describe('parseISODate()', () => {
    test('should parse valid ISO date strings', () => {
      const validator = parseISODate();

      // Valid cases - ISO date strings
      const validIsoDateInputs = ['2023-05-15', '2023-01-01', '2023-12-31'];

      for (const input of validIsoDateInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value instanceof Date).toBe(true);
          expect(Number.isNaN(result.value.getTime())).toBe(false);

          // Check that the date components match what we expect
          const inputDate = new Date(input);
          expect(result.value.getUTCFullYear()).toBe(inputDate.getUTCFullYear());
          expect(result.value.getUTCMonth()).toBe(inputDate.getUTCMonth());
          expect(result.value.getUTCDate()).toBe(inputDate.getUTCDate());
        }
      }

      // Invalid cases
      const invalidInputs = [
        '2023/05/15', // wrong format
        '15-05-2023', // wrong format
        '2023-13-01', // invalid month
        '2023-01-32', // invalid day
        '2023-02-30', // invalid day for month
        '05-15-2023', // wrong format
        'not a date',
        'May 15, 2023', // not ISO format
        '20230515', // missing separators
        '2023-05-15T12:00:00Z', // a datetime: parseISODateTime() reads it
        '2023-05-15T12:00:00.000Z',
        true,
        false,
        42,
        null,
        undefined,
        {},
        [],
        new Date(), // must be string
      ];

      for (const input of invalidInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
        if (isErr(result)) {
          expect(result.error[0]?.message || '').toBe('Must be a valid ISO date string');
        }
      }
    });

    test('should allow custom error message', () => {
      const customMessage = 'Please provide a date in YYYY-MM-DD format';
      const validator = parseISODate(customMessage);

      const result = validator('05/15/2023');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      const validator = parseISODate();
      const path = ['event', 'date'];

      const result = validator('05/15/2023', path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
  });

  describe('parseISODate() reads a day', () => {
    test('takes YYYY-MM-DD, or a moment at exactly midnight UTC whose written date is that day, in every time zone, and fails any other moment and any text around the day', () => {
      const may15 = Date.UTC(2021, 4, 15);
      const taken: ReadonlyArray<readonly [string, number]> = [
        ['2021-05-15', may15],
        // A day's Date as JSON writes it, so a form's own values pass the same schema on its server
        ['2021-05-15T00:00:00.000Z', may15],
        ['2021-05-15T00:00:00Z', may15],
        ['2021-05-15T00:00:00+00:00', may15],
        // The same moment written with an offset whose local date is that day too, as dayjs's format() writes it in India
        ['2021-05-15T05:30:00+05:30', may15],
        // A day before 1970, such as a birth date, whose midnight UTC is a negative time
        ['1960-01-01', Date.UTC(1960, 0, 1)],
        ['1960-01-01T00:00:00.000Z', Date.UTC(1960, 0, 1)],
      ];
      const failed = [
        '2021-05-15T10:00:00',
        '2021-05-15T00:00:00',
        '2021-05-15T00:00:00.001Z',
        '2021-05-15T10:00:00+00:00',
        // Midnight UTC on the 15th, written on the 14th west of UTC: a 7pm event in New York, 4pm in Los Angeles
        '2021-05-14T19:00:00-05:00',
        '2021-05-14T16:00:00-08:00',
        '2021-05-14T20:00:00-04:00',
        // Midnight UTC, but not in the form parseISODateTime() takes
        '2021-05-15T00:00Z',
        '2021-05-15T00:00:00+0000',
        '2021-05-15t00:00:00z',
        // A day picked in India, written as dayjs's format() writes it: 18:30 UTC on the 14th
        '2021-05-15T00:00:00+05:30',
        '2021-05-15 ',
        ' 2021-05-15',
        '2021-05-15 10:00',
        '2021-02-30',
      ];

      for (const zone of ZONES) {
        inZone(zone, () => {
          for (const [text, time] of taken) {
            const parsed = parseISODate()(text);
            expect([zone, text, isOk(parsed) && parsed.value.getTime()]).toEqual([zone, text, time]);
          }
          for (const text of failed) {
            expect([zone, text, parseISODate()(text)]).toEqual([
              zone,
              text,
              err([{ path: [], message: 'Must be a valid ISO date string' }]),
            ]);
          }
        });
      }
    });

    test('takes its own output as JSON writes it: a form and a server checking one schema agree on the day', () => {
      const schema = object({ day: required(parseISODate()) });
      const atForm = validate({ day: '2021-05-15' }, schema);
      // As onSubmit sends the form's values: as JSON text, which writes a Date as an ISO string
      const body = JSON.stringify(isOk(atForm) ? atForm.value : undefined);
      const sent: unknown = JSON.parse(body);

      expect(sent).toEqual({ day: '2021-05-15T00:00:00.000Z' });
      expect(validate(sent, schema)).toEqual(atForm);
    });
  });

  describe('parseISODateTime()', () => {
    test('takes a datetime that names its zone, Z or any offset, as that moment, the same in every time zone', () => {
      const taken: ReadonlyArray<readonly [string, number]> = [
        ['2021-05-15T10:00:00Z', Date.UTC(2021, 4, 15, 10)],
        // A day as JSON writes a Date: midnight UTC, which the checks read as that day
        ['2021-05-15T00:00:00.000Z', Date.UTC(2021, 4, 15)],
        // UTC as Postgres, Supabase and Python's isoformat() write it
        ['2021-05-15T10:00:00+00:00', Date.UTC(2021, 4, 15, 10)],
        ['2021-05-15T10:00:00.123456+00:00', Date.UTC(2021, 4, 15, 10, 0, 0, 123)],
        ['2021-05-15T10:00:00-00:00', Date.UTC(2021, 4, 15, 10)],
        ['2021-05-15T10:00:00+05:00', Date.UTC(2021, 4, 15, 5)],
        ['2021-05-15T01:00:00+05:00', Date.UTC(2021, 4, 14, 20)],
        ['2021-05-15T22:30:00-08:30', Date.UTC(2021, 4, 16, 7)],
        ['2021-05-15T10:00:00.1239Z', Date.UTC(2021, 4, 15, 10, 0, 0, 123)],
      ];
      const failed: unknown[] = [
        '2021-05-15',
        '2021-05-15T10:00:00',
        '2021-05-15T10:00:00.000',
        '2021-05-15T10:00Z',
        '2021-05-15 10:00:00Z',
        '2021-05-15T10:00:00Z ',
        '2021-05-15T24:00:00Z',
        '2021-05-15T10:00:00+24:00',
        '2021-05-15T10:00:00+0500',
        '2021-02-30T10:00:00Z',
        'not a date',
        Date.UTC(2021, 4, 15),
        new Date(Date.UTC(2021, 4, 15)),
        null,
      ];

      for (const zone of ZONES) {
        inZone(zone, () => {
          for (const [text, time] of taken) {
            const parsed = parseISODateTime()(text);
            expect([zone, text, isOk(parsed) && parsed.value.getTime()]).toEqual([zone, text, time]);
          }
          for (const value of failed) {
            expect([zone, value, parseISODateTime()(value)]).toEqual([
              zone,
              value,
              err([{ path: [], message: 'Must be a valid ISO datetime string' }]),
            ]);
          }
        });
      }
    });

    test('takes every Date as JSON writes it, as that Date', () => {
      for (let time = Date.parse('0000-01-01T00:00:00.001Z'); time < 253_402_300_800_000; time += 98_765_432_109) {
        const parsed = parseISODateTime()(new Date(time).toJSON());
        expect([time, isOk(parsed) && parsed.value.getTime()]).toEqual([time, time]);
      }
    });

    test('should allow custom error message', () => {
      expect(parseISODateTime('Send a timestamp')('2021-05-15')).toEqual(
        err([{ path: [], message: 'Send a timestamp' }]),
      );
    });

    test('should include path in error', () => {
      expect(parseISODateTime()('2021-05-15', ['event', 'at'])).toEqual(
        err([{ path: ['event', 'at'], message: 'Must be a valid ISO datetime string' }]),
      );
    });
  });

  describe('parseURL()', () => {
    test('should parse valid URLs', () => {
      const validator = parseURL();

      // Valid cases - URL strings
      const validUrlInputs = [
        'https://example.com',
        'http://localhost:3000',
        'https://sub.example.com/path?query=value#hash',
        'ftp://example.com',
        'file:///path/to/file.txt',
      ];

      for (const input of validUrlInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value instanceof URL).toBe(true);
          // URLs are normalized, so we can't directly compare the string
          expect(result.value.toString()).toBeTruthy();
        }
      }

      // Invalid cases
      const invalidInputs = [
        'not a url',
        'example.com', // missing protocol
        'http://', // missing domain
        '',
        ' ',
        true,
        false,
        42,
        null,
        undefined,
        {},
        [],
      ];

      for (const input of invalidInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
        if (isErr(result)) {
          expect(result.error[0]?.message || '').toBe('Must be a valid URL');
        }
      }
    });

    test('should allow custom error message', () => {
      const customMessage = 'Please enter a valid web address';
      const validator = parseURL(customMessage);

      const result = validator('not a url');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should include path in error', () => {
      const validator = parseURL();
      const path = ['website', 'url'];

      const result = validator('not a url', path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
  });
});
