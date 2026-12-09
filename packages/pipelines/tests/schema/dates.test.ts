import { describe, expect, test } from 'bun:test';
import { createContext, runInContext, runInNewContext } from 'node:vm';

import { err, isOk } from '@/result';
import { date, futureDate, pastDate } from '@/schema/date';
import { RealmDate, isDate, realmDateOf, timeOf, timeReadWith, valueOfDates } from '@/schema/dates';
import { parseDate, parseISODate } from '@/schema/parsers';
import { isoDate, isoDateTime } from '@/schema/string';

/** Runs `check` with `Date` replaced by a plain function that gives `given`, as a hand-written clock fake does. */
const underPlainFake = (given: Date, check: () => void): void => {
  const RealDate = Date;
  globalThis.Date = function FakeDate() {
    return given;
  } as never;
  try {
    check();
  } finally {
    globalThis.Date = RealDate;
  }
};

describe("the realm's own Date", () => {
  test('is found through a date Date makes: a plain one, a subclass fake’s, or the real date a plain-function fake gives', () => {
    class ClockDate extends Date {}
    // A fake that freezes time by its own getTime, which runs no check of what it is called on
    class FrozenDate extends Date {
      override getTime(): number {
        return 0;
      }
    }
    const frozen = new Date(0);
    const anotherRealm = createContext();

    expect(realmDateOf(() => new Date(0))).toBe(Date);
    expect(realmDateOf(() => new ClockDate(0))).toBe(Date);
    expect(realmDateOf(() => new FrozenDate(0))).toBe(Date);
    expect(realmDateOf(() => frozen)).toBe(Date);
    expect(realmDateOf(() => runInContext('new Date(0)', anotherRealm))).toBe(runInContext('Date', anotherRealm));
  });

  test('is nothing when what is made is no date, or making it throws', () => {
    const made: ReadonlyArray<readonly [string, unknown]> = [
      ['undefined', undefined],
      ['null', null],
      ['a number', 0],
      ['an object', {}],
      ['an object with no prototype', Object.create(null)],
      ['an object with a getTime of its own', { getTime: () => 0 }],
      // A prototype that owns a getTime, whose constructor's prototype is another object
      [
        'an object whose prototype has a getTime and a constructor of another',
        Object.create({ getTime: () => 0, constructor: Date }),
      ],
    ];

    for (const [label, value] of made) {
      expect([label, realmDateOf(() => value)]).toEqual([label, undefined]);
    }
    expect(
      realmDateOf(() => {
        throw new Error('no clock');
      }),
    ).toBeUndefined();
  });

  test('passes over a getTime set on Object.prototype: a root object is no date’s prototype', () => {
    Object.defineProperty(Object.prototype, 'getTime', { value: () => 0, configurable: true, writable: true });
    try {
      expect(realmDateOf(() => new Date(0))).toBe(Date);
      expect(realmDateOf(() => ({}))).toBeUndefined();
      expect(realmDateOf(() => Object.create(null))).toBeUndefined();
    } finally {
      Reflect.deleteProperty(Object.prototype, 'getTime');
    }
  });

  test('where no date was found, a Date with no prototype reads no time, and a valueOf that gives no number reads none', () => {
    // A clock fake written as an arrow function has no prototype; one that makes no date inherits Object.prototype's
    const arrowFake = valueOfDates((() => ({})) as never);
    const noDateFake = valueOfDates(function FakeDate() {
      return {};
    } as never);
    const real = new Date(5);

    expect(() => arrowFake.call(real)).toThrow(TypeError);
    expect(timeReadWith(arrowFake, real)).toBeUndefined();
    expect(noDateFake).toBe(Object.prototype.valueOf);
    expect(timeReadWith(noDateFake, {})).toBeUndefined();
    expect(timeReadWith(noDateFake, real)).toBeUndefined();
    expect(timeReadWith(valueOfDates(Date), real)).toBe(5);
    expect(timeReadWith(valueOfDates(Date), {})).toBeUndefined();
  });

  test('is this realm’s Date when no clock fake was installed as the module loaded', () => {
    expect(RealmDate).toBe(Date);
  });

  test('tells a Date of any realm, valid or not, from anything else, and reads its time without running its code', () => {
    class Odd extends Date {
      override getTime(): number {
        throw new Error('boom');
      }
    }

    expect(isDate(new Date(0))).toBe(true);
    expect(isDate(new Date(Number.NaN))).toBe(true);
    expect(isDate(runInNewContext('new Date(0)'))).toBe(true);
    expect(isDate(new Odd(0))).toBe(true);
    expect(isDate(Object.create(Date.prototype))).toBe(false);
    expect(isDate(0)).toBe(false);
    expect(isDate({ getTime: () => 0 })).toBe(false);
    expect(timeOf(new Odd(5))).toBe(5);
    expect(timeOf(runInNewContext('new Date(7)'))).toBe(7);
    expect(timeOf(new Date(Number.NaN))).toBeNaN();
    expect(timeOf('1970-01-01')).toBeNaN();
  });

  test('reads no time with Date.prototype.getTime, so a mock set on it changes nothing', () => {
    const { getTime } = Date.prototype;
    const real = new Date('2023-06-15T00:00:00.000Z');
    const aYearAhead = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const frozen = Date.UTC(2100, 0, 1);
    // As a mock of the method, such as jest.spyOn(Date.prototype, 'getTime').mockReturnValue(frozen), leaves it
    Date.prototype.getTime = () => frozen;
    try {
      expect(isDate('2023-06-15')).toBe(false);
      expect(timeOf(real)).toBe(getTime.call(real));
      expect(date()('2023-06-15')).toEqual(err([{ path: [], message: 'Must be a Date object' }]));
      expect(isOk(pastDate()(real))).toBe(true);
      // Were now read through the mock, it would be 2100, and a year ahead would be past
      expect(isOk(futureDate()(aYearAhead))).toBe(true);
      expect(isOk(pastDate()(aYearAhead))).toBe(false);
      // The dates the parsers and the ISO checks make are read with it too: through the mock, an invalid one reads valid
      expect(parseDate()('nope')).toEqual(err([{ path: [], message: 'Must be a valid date' }]));
      expect(parseISODate()('2021-13-45')).toEqual(err([{ path: [], message: 'Must be a valid ISO date string' }]));
      expect(isoDate()('2021-13-45')).toEqual(err([{ path: [], message: 'Invalid ISO date format' }]));
      expect(isoDateTime()('2021-13-45T10:00:00Z')).toEqual(
        err([{ path: [], message: 'Invalid ISO datetime format' }]),
      );
    } finally {
      Date.prototype.getTime = getTime;
    }
  });

  test('reads every time, now’s included, with the valueOf it took as the module loaded, so a mock set on Date.prototype.valueOf afterwards changes nothing', () => {
    const { valueOf } = Date.prototype;
    const real = new Date('2023-06-15T00:00:00.000Z');
    const aYearAhead = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const frozen = Date.UTC(2100, 0, 1);
    Date.prototype.valueOf = () => frozen;
    try {
      expect(isDate({})).toBe(false);
      expect(timeOf(real)).toBe(valueOf.call(real));
      expect(date()({})).toEqual(err([{ path: [], message: 'Must be a Date object' }]));
      expect(isOk(futureDate()(aYearAhead))).toBe(true);
      expect(isOk(pastDate()(aYearAhead))).toBe(false);
      expect(parseDate()('nope')).toEqual(err([{ path: [], message: 'Must be a valid date' }]));
    } finally {
      Date.prototype.valueOf = valueOf;
    }
  });

  test('tells a primitive from a Date without reading it', () => {
    for (const value of [undefined, null, 0, Number.NaN, '2023-06-15', 1n, true, Symbol('d')]) {
      expect(isDate(value)).toBe(false);
      expect(timeOf(value)).toBeNaN();
    }
  });
});

describe('the validators that check or make a Date', () => {
  test('date() takes a Date from another realm, and one whose getTime throws, as their time says', () => {
    class Odd extends Date {
      override getTime(): number {
        throw new Error('boom');
      }
    }
    const fromAnotherRealm: unknown = runInNewContext("new Date('2023-06-15T00:00:00.000Z')");
    const odd = new Odd(0);
    const taken = date()(fromAnotherRealm);
    const oddTaken = date()(odd);

    expect(isOk(taken) && taken.value === fromAnotherRealm).toBe(true);
    expect(isOk(oddTaken) && oddTaken.value === odd).toBe(true);
    expect(date()(runInNewContext('new Date(Number.NaN)'))).toEqual(err([{ path: [], message: 'Invalid Date' }]));
    expect(date()(Object.create(Date.prototype))).toEqual(err([{ path: [], message: 'Must be a Date object' }]));
  });

  test('parseDate() takes a Date from another realm as it is, and fails what only inherits from Date.prototype', () => {
    const fromAnotherRealm: unknown = runInNewContext("new Date('2023-06-15T00:00:00.000Z')");
    const taken = parseDate()(fromAnotherRealm);

    expect(isOk(taken) && taken.value === fromAnotherRealm).toBe(true);
    expect(parseDate()(Object.create(Date.prototype))).toEqual(err([{ path: [], message: 'Must be a valid date' }]));
  });

  test('under a clock fake that replaces Date with a plain function, each still checks and makes real dates', () => {
    const real = new Date('2023-06-15T00:00:00.000Z');
    const frozen = new Date('2030-01-01T12:00:00.000Z');
    const may15 = Date.parse('2021-05-15T00:00:00.000Z');

    underPlainFake(frozen, () => {
      const isReal = date()(real);
      const parsed = parseDate()('2021-05-15T00:00:00.000Z');
      const fromTime = parseDate()(may15);
      const iso = parseISODate()('2021-05-15');

      expect(isOk(isReal) && isReal.value === real).toBe(true);
      expect(isOk(parsed) && timeOf(parsed.value)).toBe(may15);
      expect(isOk(fromTime) && timeOf(fromTime.value)).toBe(may15);
      expect(isOk(iso) && timeOf(iso.value)).toBe(may15);
      expect(isOk(isoDate()('2021-05-15'))).toBe(true);
      expect(isOk(isoDate()('2021-02-30'))).toBe(false);
      expect(isOk(isoDateTime()('2021-05-15T10:00:00Z'))).toBe(true);
      expect(isOk(isoDateTime()('2021-02-30T10:00:00Z'))).toBe(false);
    });
  });
});
