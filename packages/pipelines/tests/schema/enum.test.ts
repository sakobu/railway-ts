import { describe, expect, test } from 'bun:test';

import { costOf } from '@tests/fixtures/cost';

import { err, isErr, isOk, ok } from '@/result';
import { enumValue } from '@/schema/enum';
import { parseEnum } from '@/schema/parsers';

describe('enum validators', () => {
  // Define test enums
  enum StringStatus {
    Pending = 'PENDING',
    Approved = 'APPROVED',
    Rejected = 'REJECTED',
    Cancelled = 'CANCELLED',
  }

  enum NumericPriority {
    Low = 0,
    Medium = 1,
    High = 2,
    Critical = 3,
  }

  enum MixedEnum {
    First = 0,
    Second = 'SECOND',
    Third = 2,
    Fourth = 'FOURTH',
  }

  describe('enumValue() with string enums', () => {
    test('should validate valid string enum values', () => {
      const validator = enumValue(StringStatus);

      // Valid cases
      const validInputs = [StringStatus.Pending, StringStatus.Approved, StringStatus.Rejected, StringStatus.Cancelled];

      for (const input of validInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(input);
        }
      }
    });

    test('should reject invalid string enum values', () => {
      const validator = enumValue(StringStatus);

      // Invalid cases
      const invalidInputs = [
        'pending', // wrong case
        'UNKNOWN', // not in enum
        'ACTIVE', // not in enum
        '', // empty string
        123, // wrong type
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
          expect(result.error[0]?.message || '').toContain('Value must be one of:');
        }
      }
    });

    test('should handle excluded values', () => {
      const validator = enumValue(StringStatus, undefined, [StringStatus.Rejected, StringStatus.Cancelled]);

      // Valid cases (not excluded)
      const validInputs = [StringStatus.Pending, StringStatus.Approved];
      for (const input of validInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(input);
        }
      }

      // Invalid cases (excluded)
      const excludedInputs = [StringStatus.Rejected, StringStatus.Cancelled];
      for (const input of excludedInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
        if (isErr(result)) {
          expect(result.error[0]?.message || '').toContain('Selected value is excluded');
        }
      }
    });
  });

  describe('enumValue() with numeric enums', () => {
    test('should validate valid numeric enum values', () => {
      const validator = enumValue(NumericPriority);

      // Valid cases
      const validInputs = [0, 1, 2, 3];

      for (const input of validInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(input);
        }
      }
    });

    test('should reject invalid numeric enum values', () => {
      const validator = enumValue(NumericPriority);

      // Invalid cases
      const invalidInputs = [
        -1, // not in enum
        4, // not in enum
        100, // not in enum
        1.5, // decimal
        '0', // string representation
        '1', // string representation
        true,
        false,
        null,
        undefined,
      ];

      for (const input of invalidInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
        if (isErr(result)) {
          expect(result.error[0]?.message || '').toContain('Value must be one of:');
        }
      }
    });

    test('should handle excluded numeric values', () => {
      const validator = enumValue(NumericPriority, undefined, [2, 3]); // Exclude High and Critical

      // Valid cases (not excluded)
      const validInputs = [0, 1];
      for (const input of validInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(input);
        }
      }

      // Invalid cases (excluded)
      const excludedInputs = [2, 3];
      for (const input of excludedInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
        if (isErr(result)) {
          expect(result.error[0]?.message || '').toContain('Selected value is excluded');
        }
      }
    });
    test("a numeric enum's names fail, and its default message lists its values only", () => {
      const validator = enumValue(NumericPriority);

      for (const name of ['Low', 'Medium', 'High', 'Critical']) {
        expect(validator(name, ['priority'])).toEqual(
          err([{ path: ['priority'], message: 'Value must be one of: 0, 1, 2, 3' }]),
        );
      }
    });

    test('a name fails as no value, whatever excludedValues holds, and the message lists the values that pass', () => {
      const validator = enumValue(NumericPriority, undefined, [NumericPriority.Low]);

      expect(validator('Low')).toEqual(err([{ path: [], message: 'Value must be one of: 1, 2, 3' }]));
      expect(validator('Medium')).toEqual(err([{ path: [], message: 'Value must be one of: 1, 2, 3' }]));
      expect(validator(NumericPriority.Low)).toEqual(
        err([{ path: [], message: 'Selected value is excluded from valid enum values' }]),
      );
    });
  });

  describe('enumValue() with mixed enums', () => {
    test('should validate valid mixed enum values', () => {
      const validator = enumValue(MixedEnum);

      // Valid cases (both string and numeric values)
      const validInputs = [MixedEnum.First, MixedEnum.Second, MixedEnum.Third, MixedEnum.Fourth];

      for (const input of validInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(input);
        }
      }
    });

    test('should reject invalid mixed enum values', () => {
      const validator = enumValue(MixedEnum);

      // Invalid cases
      const invalidInputs = [
        1, // not 0 or 2
        3, // not in enum
        'THIRD', // not in enum
        null,
        undefined,
      ];

      for (const input of invalidInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
      }
    });
    test("a mixed enum's numeric members' names fail, and its default message lists its values only", () => {
      expect(enumValue(MixedEnum)('First')).toEqual(
        err([{ path: [], message: 'Value must be one of: 0, SECOND, 2, FOURTH' }]),
      );
      expect(enumValue(MixedEnum)('Third')).toEqual(
        err([{ path: [], message: 'Value must be one of: 0, SECOND, 2, FOURTH' }]),
      );
    });
  });

  describe('enumValue() with custom error message', () => {
    test('should use custom error message for invalid values', () => {
      const customMessage = 'Please select a valid status';
      const validator = enumValue(StringStatus, customMessage);

      const result = validator('INVALID');
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });

    test('should use custom error message for excluded values', () => {
      const customMessage = 'This status is not allowed';
      const validator = enumValue(StringStatus, customMessage, [StringStatus.Rejected]);

      const result = validator(StringStatus.Rejected);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.message || '').toBe(customMessage);
      }
    });
  });

  describe('enumValue() with path information', () => {
    test('should include path in error for invalid values', () => {
      const validator = enumValue(StringStatus);
      const path = ['form', 'status'];

      const result = validator('INVALID', path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });

    test('should include path in error for excluded values', () => {
      const validator = enumValue(StringStatus, undefined, [StringStatus.Rejected]);
      const path = ['order', 'status'];

      const result = validator(StringStatus.Rejected, path);
      expect(isErr(result)).toBe(true);
      if (isErr(result)) {
        expect(result.error[0]?.path || []).toEqual(path);
      }
    });
  });

  describe('enumValue() edge cases', () => {
    test('should handle single-value enum', () => {
      enum SingleValue {
        Only = 'ONLY_VALUE',
      }

      const validator = enumValue(SingleValue);

      // Valid case
      const result = validator(SingleValue.Only);
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        expect(result.value).toBe(SingleValue.Only);
      }

      // Invalid case
      const invalidResult = validator('OTHER');
      expect(isErr(invalidResult)).toBe(true);
    });

    test('should handle enum with numeric string-like values', () => {
      enum ConfusingEnum {
        Zero = '0',
        One = '1',
        Two = '2',
      }

      const validator = enumValue(ConfusingEnum);

      // Valid cases (string values)
      const validInputs = [ConfusingEnum.Zero, ConfusingEnum.One, ConfusingEnum.Two];
      for (const input of validInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(input);
        }
      }

      // Invalid cases (actual numbers)
      const invalidInputs = [0, 1, 2];
      for (const input of invalidInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
      }
    });

    test('should handle negative numeric enum values', () => {
      enum Temperature {
        Freezing = -10,
        Cold = 0,
        Warm = 20,
        Hot = 30,
      }

      const validator = enumValue(Temperature);

      // Valid cases
      const validInputs = [-10, 0, 20, 30];
      for (const input of validInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(input);
        }
      }

      // Invalid cases
      const invalidInputs = [-5, 10, 25];
      for (const input of invalidInputs) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
      }
    });

    test('should handle const enum values', () => {
      const ConstStatus = {
        Active: 'ACTIVE',
        Inactive: 'INACTIVE',
        Pending: 'PENDING',
      } as const;

      const validator = enumValue(ConstStatus);

      // Valid cases
      const validInputs = [ConstStatus.Active, ConstStatus.Inactive, ConstStatus.Pending];
      for (const input of validInputs) {
        const result = validator(input);
        expect(isOk(result)).toBe(true);
        if (isOk(result)) {
          expect(result.value).toBe(input);
        }
      }

      // Invalid case
      const result = validator('DELETED');
      expect(isErr(result)).toBe(true);
    });

    test('should exclude all values when all are in excluded list', () => {
      const validator = enumValue(StringStatus, undefined, [
        StringStatus.Pending,
        StringStatus.Approved,
        StringStatus.Rejected,
        StringStatus.Cancelled,
      ]);

      // All values should be rejected as excluded
      const allValues = [StringStatus.Pending, StringStatus.Approved, StringStatus.Rejected, StringStatus.Cancelled];
      for (const input of allValues) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
        if (isErr(result)) {
          expect(result.error[0]?.message || '').toContain('Selected value is excluded');
        }
      }
    });

    test('should validate enum values are case-sensitive', () => {
      const validator = enumValue(StringStatus);

      // Valid case
      const validResult = validator(StringStatus.Pending);
      expect(isOk(validResult)).toBe(true);

      // Invalid cases (wrong case)
      const invalidCases = ['pending', 'Pending', 'PeNdInG'];
      for (const input of invalidCases) {
        const result = validator(input);
        expect(isErr(result)).toBe(true);
      }
    });
  });
  describe('enumValue() and parseEnum() read the enum each time they run', () => {
    test('a member added after the build passes and is named, and one deleted fails', () => {
      const roles: Record<string, string> = { Admin: 'admin', User: 'user' };
      const byValue = enumValue(roles);
      const parsed = parseEnum(roles);
      roles['Guest'] = 'guest';
      expect(byValue('guest')).toEqual(ok('guest'));
      expect(parsed('Guest')).toEqual(ok('guest'));
      expect(byValue('other')).toEqual(err([{ path: [], message: 'Value must be one of: admin, user, guest' }]));
      delete roles['Admin'];
      expect(isErr(byValue('admin'))).toBe(true);
      expect(isErr(parsed('admin'))).toBe(true);
    });
  });

  describe('enumValue() makes its message once while the enum and the excluded values stay the same', () => {
    test('a failing value costs about a pass through the enum, not a new list of its members and a new message', () => {
      const members = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`K${i}`, `value-${i}`]));
      const validator = enumValue(members);
      const failing = costOf(() => validator('zzz'), 200);
      const passing = costOf(() => validator('value-1999'), 200);
      // Listing and naming 2,000 members at each failure cost 4.6 to 7.9 passes; a kept message, 2 to 2.3
      expect(failing / passing).toBeLessThan(3.3);
    });

    test('an enum changed in a value, a key or its size, or excluded values changed, give the message as they are then', () => {
      const roles: Record<string, string> = { Admin: 'admin', User: 'user' };
      const excluded: string[] = [];
      const validator = enumValue(roles, undefined, excluded);
      const said = () => {
        const result = validator('z');
        return isErr(result) ? result.error[0]?.message : undefined;
      };
      expect(said()).toBe('Value must be one of: admin, user');
      roles['User'] = 'member';
      expect(said()).toBe('Value must be one of: admin, member');
      roles['Guest'] = 'guest';
      expect(said()).toBe('Value must be one of: admin, member, guest');
      delete roles['Admin'];
      expect(said()).toBe('Value must be one of: member, guest');
      excluded.push('guest');
      expect(said()).toBe('Value must be one of: member');
      // A key renamed with the same value is another member, read again
      delete roles['Guest'];
      roles['Visitor'] = 'guest';
      excluded.length = 0;
      expect(said()).toBe('Value must be one of: member, guest');
      // The last entry deleted
      delete roles['Visitor'];
      expect(said()).toBe('Value must be one of: member');
    });

    test('a key renamed with its value kept changes which entries are members, and the message as it is then', () => {
      // A numeric member's reverse entry, 0: 'Low', is a member once no key Low holds 0
      const levels: Record<string, string | number> = { Low: 0, 0: 'Low' };
      const validator = enumValue(levels);
      expect(validator('z')).toEqual(err([{ path: [], message: 'Value must be one of: 0' }]));
      delete levels['Low'];
      levels['Lowest'] = 0;
      expect(validator('z')).toEqual(err([{ path: [], message: 'Value must be one of: Low, 0' }]));
    });

    test('a member whose own code changes the enum while it is named is named as it was read, and the enum read again', () => {
      const roles: Record<string, unknown> = { A: 'a' };
      roles['B'] = {
        toString: () => {
          delete roles['B'];
          return 'X';
        },
      };
      const validator = enumValue(roles as Record<string, string>);
      expect(validator('z')).toEqual(err([{ path: [], message: 'Value must be one of: a, X' }]));
      expect(validator('z')).toEqual(err([{ path: [], message: 'Value must be one of: a' }]));
    });

    test('a member or an excluded value that is an object is named at each failure, as it names itself then', () => {
      const color = { name: 'RED', toString: (): string => color.name };
      const byMember = enumValue({ Color: color } as unknown as Record<string, string>);
      const exclusion = { toString: (): string => 'X' };
      const byExcluded = enumValue({ A: 'a' }, undefined, [exclusion] as unknown as string[]);
      expect(byMember('z')).toEqual(err([{ path: [], message: 'Value must be one of: RED' }]));
      color.name = 'CRIMSON';
      expect(byMember('z')).toEqual(err([{ path: [], message: 'Value must be one of: CRIMSON' }]));
      expect(byExcluded('z')).toEqual(err([{ path: [], message: 'Value must be one of: a' }]));
      expect(byExcluded('z')).toEqual(err([{ path: [], message: 'Value must be one of: a' }]));
    });
  });

  describe('enumValue() and the keys an enum compiles to', () => {
    enum Opacity {
      Clear = 0,
      Half = 0.5,
      Solid = 1,
    }
    enum Small {
      Tiny = 1e-7,
      Below = -1,
    }
    enum Padded {
      '01' = 'January',
      '02' = 'February',
    }
    enum FiveByName {
      '01' = 5,
    }
    enum Twice {
      // eslint-disable-next-line @typescript-eslint/no-duplicate-enum-values -- two names for one value is the case under test
      A = 1,
      B = 1,
    }
    enum Alias {
      A = 1,
      B = 'A',
    }
    const Http = { 200: 'OK', 404: 'Not Found' } as const;

    test('a numeric member that is no integer has its name fail too, and the default message lists the values only', () => {
      expect(enumValue(Opacity)('Half')).toEqual(err([{ path: [], message: 'Value must be one of: 0, 0.5, 1' }]));
      expect(enumValue(Opacity)(Opacity.Half)).toEqual(ok(0.5));
      expect(enumValue(Small)('Tiny')).toEqual(err([{ path: [], message: 'Value must be one of: 1e-7, -1' }]));
      expect(enumValue(Small)(Small.Tiny)).toEqual(ok(1e-7));
    });

    test('a member whose name reads as a number is a member: its value passes, as it did in 0.9.0', () => {
      expect(enumValue(Padded)('January')).toEqual(ok(Padded['01']));
      expect(enumValue(Padded)('01')).toEqual(err([{ path: [], message: 'Value must be one of: January, February' }]));
      expect(enumValue(Http)('OK')).toEqual(ok('OK'));
      expect(enumValue({ '': 'none', x: 'some' })('none')).toEqual(ok('none'));
      expect(enumValue(FiveByName)(5)).toEqual(ok(5));
      expect(enumValue(FiveByName)('01')).toEqual(err([{ path: [], message: 'Value must be one of: 5' }]));
    });

    test("a string member whose value is a numeric member's name is a member, and only the reverse entry is left out", () => {
      expect(enumValue(Alias)(Alias.B)).toEqual(ok(Alias.B));
      expect(enumValue(Alias)('B')).toEqual(err([{ path: [], message: 'Value must be one of: 1, A' }]));
    });

    test('two names for one value both fail, the value passes, and the default message lists it once', () => {
      expect(enumValue(Twice)('A')).toEqual(err([{ path: [], message: 'Value must be one of: 1' }]));
      expect(enumValue(Twice)('B')).toEqual(err([{ path: [], message: 'Value must be one of: 1' }]));
      expect(enumValue(Twice)(1)).toEqual(ok(1));
      expect(enumValue({ A: 'x', B: 'x', C: 'y' })('z')).toEqual(
        err([{ path: [], message: 'Value must be one of: x, y' }]),
      );
    });

    test('the default message leaves out an excluded value, which fails as excluded', () => {
      const validator = enumValue({ A: 'a', B: 'b', C: 'c' }, undefined, ['a']);

      expect(validator('z')).toEqual(err([{ path: [], message: 'Value must be one of: b, c' }]));
      expect(validator('a')).toEqual(err([{ path: [], message: 'Selected value is excluded from valid enum values' }]));
      expect(enumValue({ A: 'a' }, 'Pick one', ['a'])('z')).toEqual(err([{ path: [], message: 'Pick one' }]));
      expect(enumValue({ A: 'a' }, undefined, ['a'])('z')).toEqual(err([{ path: [], message: 'No value is allowed' }]));
    });

    test("gives the member's own value, as parseEnum() does: -0 gives the member 0, and NaN a member whose value is NaN", () => {
      enum Odd {
        Zero = 0,
        Unknown = Number.NaN,
      }
      const zero = enumValue(Odd)(-0);

      expect(isOk(zero) && Object.is(zero.value, Odd.Zero)).toBe(true);
      expect(enumValue(Odd)(Number.NaN)).toEqual(ok(Odd.Unknown));
      expect(enumValue(Odd, undefined, [Odd.Zero])(-0)).toEqual(
        err([{ path: [], message: 'Selected value is excluded from valid enum values' }]),
      );
    });

    test("reads the enum by the keys Object.keys gives: a name held only by a key it doesn't give makes no reverse entry", () => {
      const levels: Record<string, string | number> = { 0: 'Low' };
      Object.defineProperty(levels, 'Low', { value: 0, enumerable: false, configurable: true, writable: true });
      expect(enumValue(levels)('Low')).toEqual(ok('Low'));
      expect(enumValue(levels)('z')).toEqual(err([{ path: [], message: 'Value must be one of: Low' }]));
      expect(parseEnum(levels)('Low')).toEqual(ok('Low'));
    });

    test('a key the enum only inherits is no member, as parseEnum() reads it', () => {
      const inherited: Record<string, number> = Object.assign(Object.create({ Ghost: 9 }), { Real: 1 });

      expect(enumValue(inherited)(9)).toEqual(err([{ path: [], message: 'Value must be one of: 1' }]));
      expect(enumValue(inherited)(1)).toEqual(ok(1));
    });
  });
});
