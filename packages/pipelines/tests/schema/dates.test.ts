import { describe, expect, test } from 'bun:test';
import { createContext, runInContext, runInNewContext } from 'node:vm';

import { cantBeNamed } from '@tests/fixtures/thrown';

import { flow } from '@/composition';
import { err, isOk, ok } from '@/result';
import { date, dateRange, futureDate, pastDate, todayOrFuture } from '@/schema/date';
import {
  dateConstructorOf,
  datesAtLoad,
  dayOf,
  dayText,
  dayReaderIn,
  isDate,
  keptBy,
  localDayNumber,
  makeDate,
  nowTime,
  timeOf,
  timeOfDateTimeText,
  timeOfDayText,
  timeReadWith,
  valueOfDates,
} from '@/schema/dates';
import { parseDate, parseISODate, parseISODateTime } from '@/schema/parsers';
import { isoDate, isoDateTime } from '@/schema/string';

import { inZone, NOT_ZONES, spellingsOf, ZONES } from './fixtures/zones';

const RealDate = Date;

/** Runs `check` with the global `Date` replaced by `Replacement`, and puts the real one back. */
const underDate = (Replacement: unknown, check: () => void): void => {
  globalThis.Date = Replacement as DateConstructor;
  try {
    check();
  } finally {
    globalThis.Date = RealDate;
  }
};

/** Runs `check` with `Date` replaced by a plain function that gives `given`, as a hand-written clock fake does. */
const underPlainFake = (given: Date, check: () => void): void => {
  underDate(function FakeDate() {
    return given;
  }, check);
};

const MS_PER_DAY = 86_400_000;

/** The local day of `time` as whole days since 1970-01-01, worked out with the real `Date`. */
const realLocalDay = (time: number): number => {
  const local = new RealDate(time);
  // setUTCFullYear() takes a year as it is given, where Date.UTC() reads years 0 to 99 as 1900 to 1999
  const day = new RealDate(0);
  day.setUTCFullYear(local.getFullYear(), local.getMonth(), local.getDate());
  return day.getTime() / MS_PER_DAY;
};

/** The real date a {@link WrappedDate} method runs on: its own, or the date it is called on, as timezone-mock does. */
const wrappedOf = (self: unknown): Date => {
  if (self instanceof WrappedDate) return self.d;
  if (self instanceof RealDate) return self;
  throw new TypeError('Unexpected object type');
};

/**
 * A replacement for `Date` shaped as timezone-mock's: no subclass of `Date`, it wraps a real date, its methods pass
 * through to it, and it throws for a string it can't read, as timezone-mock's assertion does.
 */
class WrappedDate {
  readonly d: Date;
  constructor(...given: [] | [string | number]) {
    this.d = given.length === 0 ? new RealDate() : new RealDate(given[0]);
    if (typeof given[0] === 'string' && Number.isNaN(this.d.getTime())) throw new TypeError('Unhandled date format');
  }
  getTime(): number {
    return wrappedOf(this).getTime();
  }
  valueOf(): number {
    return wrappedOf(this).valueOf();
  }
  getFullYear(): number {
    return wrappedOf(this).getFullYear();
  }
  getMonth(): number {
    return wrappedOf(this).getMonth();
  }
  getDate(): number {
    return wrappedOf(this).getDate();
  }
}

/**
 * A replacement for `Date` shaped as timezone-mock's, which reads a text its own way: a day alone is midnight in its
 * own zone, five hours west of UTC, and a fraction past the millisecond throws.
 */
class OwnReadingDate {
  readonly d: Date;
  constructor(...given: [] | [string | number]) {
    const [first] = given;
    if (typeof first === 'string' && /\.\d{4,}/.test(first)) throw new TypeError('Unhandled date format');
    if (given.length === 0) this.d = new RealDate();
    else if (typeof first === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(first))
      this.d = new RealDate(`${first}T00:00:00-05:00`);
    else this.d = new RealDate(given[0]);
  }
  getTime(): number {
    return this.d.getTime();
  }
  valueOf(): number {
    return this.d.getTime();
  }
}

/** A replacement for `Date` whose dates hold a time and can't say their day: they have no `getFullYear` and the like. */
class TimeOnly {
  readonly time: number;
  constructor(...given: [] | [number]) {
    this.time = given.length === 0 ? RealDate.now() : given[0];
  }
  getTime(): number {
    return this.time;
  }
  valueOf(): number {
    return this.time;
  }
}

describe('the constructor of the dates a Date makes', () => {
  test('is found through a date it makes: a plain one, a subclass fake’s, the real date a plain-function fake gives, or a wrapper’s own', () => {
    class ClockDate extends Date {}
    // A fake that freezes time by its own getTime, which runs no check of what it is called on
    class FrozenDate extends Date {
      override getTime(): number {
        return 0;
      }
    }
    const frozen = new Date(0);
    const anotherRealm = createContext();

    expect(dateConstructorOf(() => new Date(0))).toBe(Date);
    expect(dateConstructorOf(() => new ClockDate(0))).toBe(Date);
    expect(dateConstructorOf(() => new FrozenDate(0))).toBe(Date);
    expect(dateConstructorOf(() => frozen)).toBe(Date);
    expect(dateConstructorOf(() => runInContext('new Date(0)', anotherRealm))).toBe(runInContext('Date', anotherRealm));
    expect(dateConstructorOf(() => new WrappedDate(0))).toBe(WrappedDate as never);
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
      expect([label, dateConstructorOf(() => value)]).toEqual([label, undefined]);
    }
    expect(
      dateConstructorOf(() => {
        throw new Error('no clock');
      }),
    ).toBeUndefined();
  });

  test('passes over a getTime set on Object.prototype: a root object is no date’s prototype', () => {
    Object.defineProperty(Object.prototype, 'getTime', { value: () => 0, configurable: true, writable: true });
    try {
      expect(dateConstructorOf(() => new Date(0))).toBe(Date);
      expect(dateConstructorOf(() => ({}))).toBeUndefined();
      expect(dateConstructorOf(() => Object.create(null))).toBeUndefined();
    } finally {
      Reflect.deleteProperty(Object.prototype, 'getTime');
    }
  });

  test('where a Date makes no date, one with no prototype reads no time, and a valueOf that gives no number reads none', () => {
    // A clock fake written as an arrow function has no prototype; one that makes no date inherits Object.prototype's
    const arrowFake = valueOfDates((() => ({})) as never);
    const noDateFake = valueOfDates(function FakeDate() {
      return {};
    } as never);
    const real = new Date(5);

    expect(() => arrowFake.call(real)).toThrow('The Date in effect makes no date');
    // A prototype whose valueOf is no method reads no time either
    const notAMethod = valueOfDates({ prototype: { valueOf: 5 } } as never);
    expect(() => notAMethod.call(real)).toThrow('The Date in effect makes no date');
    expect(timeReadWith(arrowFake, real)).toBeUndefined();
    expect(noDateFake).toBe(Object.prototype.valueOf);
    expect(timeReadWith(noDateFake, {})).toBeUndefined();
    expect(timeReadWith(noDateFake, real)).toBeUndefined();
    expect(timeReadWith(valueOfDates(Date), real)).toBe(5);
    expect(timeReadWith(valueOfDates(Date), {})).toBeUndefined();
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
      // The dates the parsers make are read with it too, and the ISO checks make none: through the mock, an invalid one
      // would read valid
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

  test('reads every time with the valueOf taken as the module loaded, so a mock set on Date.prototype.valueOf afterwards changes nothing, under a subclass double too', () => {
    const { valueOf } = Date.prototype;
    const real = new Date('2023-06-15T00:00:00.000Z');
    const aYearAhead = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const frozen = Date.UTC(2100, 0, 1);
    class ClockDate extends RealDate {}
    Date.prototype.valueOf = () => frozen;
    try {
      expect(isDate({})).toBe(false);
      expect(timeOf(real)).toBe(1_686_787_200_000);
      expect(date()({})).toEqual(err([{ path: [], message: 'Must be a Date object' }]));
      expect(isOk(futureDate()(aYearAhead))).toBe(true);
      expect(isOk(pastDate()(aYearAhead))).toBe(false);
      expect(parseDate()('nope')).toEqual(err([{ path: [], message: 'Must be a valid date' }]));
      // A subclass installed after the mock leads to the realm's Date, read with the valueOf taken as the module loaded
      underDate(ClockDate, () => {
        expect(timeOf(real)).toBe(1_686_787_200_000);
        expect(isDate({})).toBe(false);
      });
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

describe('the Date in effect', () => {
  test('a double that wraps a date of its own, as timezone-mock does, makes what is a date while it is in effect, and stops counting once removed', () => {
    const before = new Date('2023-06-15T00:00:00.000Z');
    const may15 = 1_621_036_800_000;
    let made: Date | undefined;
    let parsed: unknown;

    underDate(WrappedDate, () => {
      made = new Date('2021-05-15T00:00:00.000Z');
      const later = new Date('2999-01-01T00:00:00.000Z');
      const parsing = parseDate()('2021-05-15T00:00:00.000Z');
      parsed = isOk(parsing) ? parsing.value : undefined;

      expect(made).toBeInstanceOf(WrappedDate);
      expect([isDate(made), timeOf(made), dayOf(made)]).toEqual([true, may15, '2021-05-15']);
      inZone('Asia/Tokyo', () => {
        expect(dayOf(new Date('2021-05-15T20:00:00.000Z'))).toBe('2021-05-16');
      });
      // Its valueOf passes through to a real date it is called on, as timezone-mock's does
      expect(isDate(before)).toBe(true);
      expect(isDate(Object.create(RealDate.prototype))).toBe(false);
      expect(isOk(date()(made))).toBe(true);
      expect(isOk(pastDate()(made))).toBe(true);
      expect(isOk(futureDate()(later))).toBe(true);
      expect(isOk(todayOrFuture()(later))).toBe(true);
      expect(isOk(todayOrFuture()(made))).toBe(false);
      expect(isOk(dateRange(new Date('2020-01-01'), new Date('2030-01-01'))(made))).toBe(true);
      expect(parsed).toBeInstanceOf(WrappedDate);
      // A string it throws for gives no date
      expect(parseDate()('nope')).toEqual(err([{ path: [], message: 'Must be a valid date' }]));
      expect(isOk(parseISODate()('2021-05-15'))).toBe(true);
      expect(isOk(isoDate()('2021-02-30'))).toBe(false);
      expect(isOk(isoDateTime()('2021-05-15T10:00:00Z'))).toBe(true);
    });

    expect([isDate(made), isDate(parsed)]).toEqual([false, false]);
    expect(isOk(date()(before))).toBe(true);
    expect(isOk(pastDate()(before))).toBe(true);
  });

  test('a double that makes no date, or is no constructor, leaves now unknown: a real date stays one, the parsers make real dates, and every check against now fails without a throw', () => {
    const real = new Date('2999-01-01T00:00:00.000Z');
    const doubles: ReadonlyArray<readonly [string, unknown]> = [
      [
        'a function that gives {}',
        function NoDate() {
          return {};
        },
      ],
      ['an arrow function', () => ({})],
    ];

    for (const [label, double] of doubles) {
      underDate(double, () => {
        expect([label, isDate(real), timeOf(real), nowTime(), timeOf(makeDate(0))]).toEqual([
          label,
          true,
          real.getTime(),
          Number.NaN,
          0,
        ]);
        expect([label, isOk(parseDate()('2021-05-15')), isOk(isoDate()('2021-05-15'))]).toEqual([label, true, true]);
        expect([
          label,
          isOk(pastDate()(real)),
          isOk(futureDate()(real)),
          isOk(todayOrFuture()(real)),
          isOk(todayOrFuture(undefined, { timeZone: 'UTC' })(real)),
        ]).toEqual([label, false, false, false, false]);
      });
      expect([label, isOk(futureDate()(real))]).toEqual([label, true]);
    }
  });

  test('as the module loads, a Date whose prototype holds no date is asked once for a date, and one that gives none, or none at all, leaves nothing a date', () => {
    let calls = 0;
    function FakeDate(): Date {
      calls += 1;
      return new RealDate(0);
    }
    class ClockDate extends RealDate {}

    expect(datesAtLoad(FakeDate).Make).toBe(RealDate);
    expect(calls).toBe(1);
    expect(datesAtLoad(ClockDate).Make).toBe(RealDate);
    expect(datesAtLoad(RealDate).Make).toBe(RealDate);
    expect(datesAtLoad(() => ({})).Make).toBeUndefined();
    expect(datesAtLoad(undefined).Make).toBeUndefined();
    expect(timeReadWith(datesAtLoad(undefined).read, new RealDate(0))).toBeUndefined();
  });

  test('a spy that replaces Date is not called by a check that reads no now: a one-shot implementation is left to the code under test, and one given late counts at once', () => {
    const fixed = new RealDate('2030-01-01T12:00:00.000Z');
    const real = new RealDate('2021-05-15T00:00:00.000Z');
    const once: (() => Date)[] = [];
    let always: (() => Date) | undefined;
    let calls = 0;
    // As jest.spyOn(globalThis, 'Date') makes one: it calls through, without new, until it is given an implementation
    function DateSpy(): unknown {
      calls += 1;
      const next = once.shift() ?? always;
      return next === undefined ? RealDate() : next();
    }

    underDate(DateSpy, () => {
      once.push(() => fixed);
      expect(isOk(date()(real))).toBe(true);
      expect(isDate(real)).toBe(true);
      expect(isOk(parseDate()('2021-05-15'))).toBe(true);
      expect(calls).toBe(0);
      // The code under test gets its one-shot date
      expect(new Date()).toBe(fixed);
      always = () => fixed;
      expect(nowTime()).toBe(fixed.getTime());
      expect(isOk(pastDate()(real))).toBe(true);
      expect(isOk(parseDate()('2021-05-15'))).toBe(true);
    });
  });

  test('with no Date in the realm, where naming Date throws, the dates found as the module loaded read, now is unknown, and nothing throws', () => {
    const real = new RealDate('2021-05-15T00:00:00.000Z');
    let results: unknown[] = [];
    Reflect.deleteProperty(globalThis, 'Date');
    try {
      results = [
        isDate(real),
        timeOf(real),
        isOk(date()(real)),
        isOk(parseDate()('2021-05-15')),
        isOk(pastDate()(real)),
        isOk(futureDate()(real)),
        isOk(todayOrFuture()(real)),
        nowTime(),
      ];
    } finally {
      globalThis.Date = RealDate;
    }

    expect(results).toEqual([true, real.getTime(), true, true, false, false, false, Number.NaN]);
    expect(isOk(pastDate()(real))).toBe(true);
  });

  test('a double whose dates can’t say their day reads a moment’s UTC day, as before 0.11.0, so todayOrFuture() and dateRange() read the days the message names', () => {
    // West of UTC, where a moment's UTC day can be the day after its local one
    inZone('America/Chicago', () => {
      underDate(TimeOnly, () => {
        const now = RealDate.now();
        const later = new Date(now + MS_PER_DAY);
        expect(isDate(later)).toBe(true);
        expect(localDayNumber(now)).toBe(Math.floor(now / MS_PER_DAY));
        expect(isOk(todayOrFuture()(later))).toBe(true);
        expect(todayOrFuture()(new Date(now - MS_PER_DAY))).toEqual(
          err([{ path: [], message: 'Must be today or a future date' }]),
        );
        // A time zone given is read through Intl, which needs no date
        expect(isOk(todayOrFuture(undefined, { timeZone: 'UTC' })(later))).toBe(true);
        // 9am on 1 January 2023 in Chicago is the lower bound; 7pm on 31 December 2023 there is 1 January 2024 in UTC
        const range = dateRange(new Date(RealDate.UTC(2023, 0, 1, 15)), new Date(RealDate.UTC(2023, 11, 31)));
        expect([
          isOk(range(new Date(RealDate.UTC(2023, 5, 15, 12)))),
          isOk(range(new Date(RealDate.UTC(2023, 0, 1, 1)))),
          range(new Date(RealDate.UTC(2024, 0, 1, 1))),
        ]).toEqual([true, true, err([{ path: [], message: 'Must be between 2023-01-01 and 2023-12-31' }])]);
      });
      // A double that makes no date of a time, as it throws for one, reads the UTC day too
      class ThrowsForATime {
        readonly time: number;
        constructor(...given: [] | [number]) {
          if (given.length > 0) throw new TypeError('Takes no time');
          this.time = RealDate.now();
        }
        getTime(): number {
          return this.time;
        }
        valueOf(): number {
          return this.time;
        }
      }
      const evening = RealDate.UTC(2024, 2, 16, 3);
      underDate(ThrowsForATime, () => {
        expect([makeDate(evening), localDayNumber(evening)]).toEqual([undefined, Math.floor(evening / MS_PER_DAY)]);
      });
    });
  });

  test('a double’s UTC day is the day a time falls on before 1970 too, getters that give undefined say no day, and a time past what a Date holds has none', () => {
    /** A replacement whose dates have getters that give nothing, as stubs do */
    class Stubbed {
      readonly time: number;
      constructor(...given: [] | [number]) {
        this.time = given.length === 0 ? RealDate.now() : given[0];
      }
      getTime(): number {
        return this.time;
      }
      valueOf(): number {
        return this.time;
      }
      getFullYear(): number {
        return undefined as never;
      }
      getMonth(): number {
        return undefined as never;
      }
      getDate(): number {
        return undefined as never;
      }
    }
    // 10pm on 15 March in Chicago is 16 March in UTC
    const late = RealDate.UTC(2024, 2, 16, 3);
    inZone('America/Chicago', () => {
      underDate(Stubbed, () => {
        expect(dayOf(new Stubbed(late))).toBe('2024-03-16');
      });
      underDate(TimeOnly, () => {
        // Noon on 31 December 1969 in UTC, a day before the epoch
        expect(dayOf(new TimeOnly(RealDate.UTC(1969, 11, 31, 12)))).toBe('1969-12-31');
        expect([Infinity, -Infinity, 8.64e15 + 1, -8.64e15 - 1].map((time) => localDayNumber(time))).toEqual([
          Number.NaN,
          Number.NaN,
          Number.NaN,
          Number.NaN,
        ]);
        expect([dayOf(new TimeOnly(Infinity)), todayOrFuture()(new TimeOnly(Infinity) as never)]).toEqual([
          undefined,
          err([{ path: [], message: 'Must be today or a future date' }]),
        ]);
      });
    });
  });

  test('a double that holds a time past what a Date holds, ±8.64e15, holds an invalid date: every check fails it, a range with it as a bound throws, and it has no day', () => {
    underDate(TimeOnly, () => {
      for (const time of [Infinity, -Infinity, 8.64e15 + 1, -8.64e15 - 1, 8.64e16]) {
        const held = new TimeOnly(time);
        expect([time, isDate(held), timeOf(held), dayOf(held)]).toEqual([time, true, Number.NaN, undefined]);
        expect([
          date()(held),
          parseDate()(held),
          pastDate()(held as never),
          futureDate()(held as never),
          todayOrFuture()(held as never),
        ]).toEqual([
          err([{ path: [], message: 'Invalid Date' }]),
          err([{ path: [], message: 'Must be a valid date' }]),
          err([{ path: [], message: 'Must be a date in the past' }]),
          err([{ path: [], message: 'Must be a date in the future' }]),
          err([{ path: [], message: 'Must be today or a future date' }]),
        ]);
        expect(() => dateRange(new TimeOnly(0) as never, held as never)).toThrow(
          new TypeError('dateRange() takes a valid Date as max'),
        );
        expect(() => dateRange(held as never, new TimeOnly(0) as never, 'In range')).toThrow(
          new TypeError('dateRange() takes a valid Date as min'),
        );
      }
      // The ends of what a Date holds are still times, and days
      expect([timeOf(new TimeOnly(8.64e15)), dayOf(new TimeOnly(8.64e15))]).toEqual([8.64e15, '+275760-09-13']);
      expect([timeOf(new TimeOnly(-8.64e15)), dayOf(new TimeOnly(-8.64e15))]).toEqual([-8.64e15, '-271821-04-20']);
    });
  });

  test('a double whose constructor ignores what it is given gives no day to an invalid date or to what is no Date: the checks fail them, without a throw', () => {
    /** A clock fake written by hand: a wrapper whose every date is now, whatever it is given */
    class FrozenDate {
      readonly time = RealDate.UTC(2030, 0, 1, 12);
      getTime(): number {
        return this.time;
      }
      valueOf(): number {
        return this.time;
      }
      getFullYear(): number {
        return new RealDate(this.time).getFullYear();
      }
      getMonth(): number {
        return new RealDate(this.time).getMonth();
      }
      getDate(): number {
        return new RealDate(this.time).getDate();
      }
    }
    inZone('UTC', () => {
      underDate(FrozenDate, () => {
        const now = new Date();
        const range = dateRange(now, now);
        // Its dates give a day: today's
        expect([dayOf(now), isOk(todayOrFuture()(now)), isOk(range(now))]).toEqual(['2030-01-01', true, true]);
        for (const value of [new RealDate(Number.NaN), 'nope', 12_345]) {
          expect([dayOf(value), todayOrFuture()(value as never), range(value as never)]).toEqual([
            undefined,
            err([{ path: [], message: 'Must be today or a future date' }]),
            err([{ path: [], message: 'Must be between 2030-01-01 and 2030-01-01' }]),
          ]);
        }
      });
    });
  });

  test('mocks of Date.prototype.getFullYear, getMonth and getDate give no day to an invalid date or to what is no Date: the checks fail them, without a throw', () => {
    const { getFullYear, getMonth, getDate } = Date.prototype;
    const day = new Date('2030-01-01');
    const range = dateRange(day, day);
    const moment = new Date('2024-03-15T13:00:00.000Z');
    Date.prototype.getFullYear = () => 2030;
    Date.prototype.getMonth = () => 0;
    Date.prototype.getDate = () => 1;
    try {
      // A moment's day, today's included, is the one the mocks give
      expect([dayOf(moment), isOk(todayOrFuture()(moment)), isOk(range(moment))]).toEqual(['2030-01-01', true, true]);
      for (const value of [new Date('nope'), 'nope', 12_345, {}]) {
        expect([dayOf(value), todayOrFuture()(value as never), range(value as never)]).toEqual([
          undefined,
          err([{ path: [], message: 'Must be today or a future date' }]),
          err([{ path: [], message: 'Must be between 2030-01-01 and 2030-01-01' }]),
        ]);
      }
    } finally {
      Date.prototype.getFullYear = getFullYear;
      Date.prototype.getMonth = getMonth;
      Date.prototype.getDate = getDate;
    }
  });

  test('now is the date the Date in effect makes when given nothing, and a moment’s local day is read from a date its dates’ constructor makes', () => {
    const frozen = new Date('2030-01-01T12:00:00.000Z');
    const time = Date.UTC(2023, 5, 15, 13, 45);

    underPlainFake(frozen, () => {
      expect(nowTime()).toBe(frozen.getTime());
      // The plain fake gives the same date whatever it is given: the date is made by the real Date it leads to
      expect(timeOf(makeDate(time))).toBe(time);
      expect(localDayNumber(time)).toBe(realLocalDay(time));
    });
    expect(localDayNumber(time)).toBe(realLocalDay(time));
    expect(localDayNumber(Number.NaN)).toBeNaN();
    expect(Math.abs(nowTime() - Date.now())).toBeLessThan(1000);
  });
});

describe('the day of a Date', () => {
  const isoDay = (time: number): string => {
    const iso = new Date(time).toISOString();
    return iso.slice(0, iso.indexOf('T'));
  };

  test('is worked out from whole days by dayText() as the UTC day toISOString gives, at the ends of time, around years 0 and 10000, leap days and in between', () => {
    const day = 86_400_000;
    const edges = [
      -8.64e15,
      8.64e15,
      0,
      -1,
      day - 1,
      // Date.UTC() reads years 0 to 99 as 1900 to 1999, so the first day of year 0 is parsed
      Date.parse('0000-01-01T00:00:00.000Z'),
      Date.parse('0000-01-01T00:00:00.000Z') - 1,
      Date.UTC(-1, 11, 31),
      Date.UTC(9999, 11, 31, 23, 59, 59, 999),
      Date.UTC(9999, 11, 31, 23, 59, 59, 999) + 1,
      Date.UTC(2000, 1, 29),
      Date.UTC(1900, 1, 28, 23),
      Date.UTC(2100, 2, 1),
      Date.UTC(2024, 1, 29, 12),
      Date.UTC(1582, 9, 4),
      Date.UTC(1582, 9, 15),
    ];
    for (const time of edges) expect([time, dayText(Math.floor(time / MS_PER_DAY))]).toEqual([time, isoDay(time)]);
    // A fixed spread over every valid time: each step lands on a different day, hour and year
    let time = -8.64e15;
    while (time < 8.64e15) {
      expect([time, dayText(Math.floor(time / MS_PER_DAY))]).toEqual([time, isoDay(time)]);
      time += 1_234_567_890_123;
    }
  });

  test('timeOfDayText() is midnight UTC of the day a YYYY-MM-DD text names, as Date.parse reads it, from year 0 to 9999 and around leap days', () => {
    const texts = [
      '0000-01-01',
      '0000-02-29',
      '1582-10-04',
      '1582-10-15',
      '1900-02-28',
      '1969-12-31',
      '1970-01-01',
      '2000-02-29',
      '2024-02-29',
      '2100-03-01',
      '9999-12-31',
    ];
    for (const text of texts) {
      expect([text, timeOfDayText(text)]).toEqual([text, Date.parse(`${text}T00:00:00.000Z`)]);
    }
    // A fixed spread over every day from 0000-01-01 to 9999-12-31
    for (let time = Date.parse('0000-01-01T00:00:00.000Z'); time < 253_402_300_800_000; time += 997 * MS_PER_DAY) {
      expect([time, timeOfDayText(isoDay(time))]).toEqual([time, time]);
    }
  });

  test('timeOfDayText() is undefined for a day the calendar lacks, and for any text that is more or less than the day', () => {
    const texts = [
      '',
      '2021-02-29',
      '2100-02-29',
      '2021-00-10',
      '2021-13-01',
      '2021-04-31',
      '2021-06-31',
      '2021-09-31',
      '2021-11-31',
      '2021-04-00',
      '2021-5-15',
      '20210515',
      '+002021-05-15',
      ' 2021-05-15',
      '2021-05-15 ',
      '2021-05-15\n',
      '2021-05-15 10:00',
      '2021-05-15T10:00:00',
      '2021-05-15T01:00:00+05:00',
    ];
    for (const text of texts) expect([text, timeOfDayText(text)]).toEqual([text, undefined]);
  });

  test('timeOfDateTimeText() is the moment a datetime that names its zone names, as Date.parse reads it, and NaN for one that names none', () => {
    const zones = ['Z', '+00:00', '-00:00', '+05:30', '-08:00', '+14:00', '-12:00', '+23:59'];
    // A fixed spread over every moment from 0000-01-02 to 9999-12-30, each with each zone
    for (let time = Date.parse('0000-01-02T00:00:00.000Z'); time < 253_402_128_000_000; time += 1_234_567_890_123) {
      const local = new Date(time).toISOString().slice(0, 23);
      for (const zone of zones) {
        const text = `${local}${zone}`;
        expect([text, timeOfDateTimeText(text)]).toEqual([text, Date.parse(text)]);
      }
      expect([local, timeOfDateTimeText(local)]).toEqual([local, Number.NaN]);
    }
    expect(timeOfDateTimeText('2021-05-15T10:00:00.1239Z')).toBe(Date.UTC(2021, 4, 15, 10, 0, 0, 123));
    expect(timeOfDateTimeText('2021-05-15T10:00:00.5Z')).toBe(Date.UTC(2021, 4, 15, 10, 0, 0, 500));
  });

  test('timeOfDateTimeText() is undefined for a day the calendar lacks, a time or an offset out of range, and any other text', () => {
    const texts = [
      '',
      '2021-05-15',
      '2021-02-29T10:00:00Z',
      '2021-05-15T24:00:00Z',
      '2021-05-15T10:60:00Z',
      '2021-05-15T10:00:60Z',
      '2021-05-15T10:00:00+24:00',
      '2021-05-15T10:00:00+05:60',
      '2021-05-15T10:00Z',
      '2021-05-15 10:00:00Z',
      '2021-05-15T10:00:00z',
      '2021-05-15T10:00:00+0500',
      '2021-05-15T10:00:00.Z',
      ' 2021-05-15T10:00:00Z',
      '2021-05-15T10:00:00Z ',
    ];
    for (const text of texts) expect([text, timeOfDateTimeText(text)]).toEqual([text, undefined]);
  });

  test('isoDateTime() takes a datetime that names no zone, which parseISODateTime() fails, and one that names its zone, as before', () => {
    expect(isoDateTime()('2024-01-15T14:30:00')).toEqual(ok('2024-01-15T14:30:00'));
    expect(isoDateTime()('2024-01-15T14:30:00.5')).toEqual(ok('2024-01-15T14:30:00.5'));
    expect(isoDateTime()('2024-01-15T01:00:00+05:00')).toEqual(ok('2024-01-15T01:00:00+05:00'));
    expect(parseISODateTime()('2024-01-15T14:30:00')).toEqual(
      err([{ path: [], message: 'Must be a valid ISO datetime string' }]),
    );
  });

  test('isoDateTime() takes a value that is no string but whose text is a datetime, as before, without a throw', () => {
    // As a date library's value, such as Luxon's DateTime, writes its text
    const written = { toString: () => '2021-05-15T10:00:00Z' };
    const listed = ['2021-05-15T10:00:00+05:00'];

    const fromWritten = isoDateTime()(written as never);
    const fromListed = isoDateTime()(listed as never);

    expect(isOk(fromWritten) && Object.is(fromWritten.value, written)).toBe(true);
    expect(isOk(fromListed) && Object.is(fromListed.value, listed)).toBe(true);
    expect(isoDateTime()({ toString: () => '2021-02-30T10:00:00Z' } as never)).toEqual(
      err([{ path: [], message: 'Invalid ISO datetime format' }]),
    );
  });

  test('isoDate() fails a value that is no string, though its text is a day, as before', () => {
    for (const value of [{ toString: () => '2021-05-15' }, ['2021-05-15'], new Object('2021-05-15')]) {
      expect([value, isoDate()(value as never), timeOfDayText(value as never)]).toEqual([
        value,
        err([{ path: [], message: 'Invalid ISO date format' }]),
        undefined,
      ]);
    }
  });

  test('isoDate() and isoDateTime() check a day by the calendar, so a mock of toISOString changes nothing', () => {
    const { toISOString } = Date.prototype;
    // As jest.spyOn(Date.prototype, 'toISOString').mockReturnValue('2030-01-01T00:00:00.000Z') sets it
    Date.prototype.toISOString = () => '2030-01-01T00:00:00.000Z';
    try {
      expect(isoDate()('2024-01-15')).toEqual(ok('2024-01-15'));
      expect(isoDateTime()('2024-01-15T10:00:00Z')).toEqual(ok('2024-01-15T10:00:00Z'));
      expect(isoDate()('2030-02-30')).toEqual(err([{ path: [], message: 'Invalid ISO date format' }]));
      expect(isoDateTime()('2030-02-30T10:00:00Z')).toEqual(
        err([{ path: [], message: 'Invalid ISO datetime format' }]),
      );
    } finally {
      Date.prototype.toISOString = toISOString;
    }
  });

  test('is the day a Date at midnight UTC stands for in every time zone, and the local day of any other Date', () => {
    const evening = '2024-03-15T20:00:00.000Z';
    const dayOfEvening: Record<string, string> = {
      UTC: '2024-03-15',
      'Africa/Abidjan': '2024-03-15',
      'America/Chicago': '2024-03-15',
      'Europe/Berlin': '2024-03-15',
      'Asia/Kolkata': '2024-03-16',
      'Asia/Tokyo': '2024-03-16',
      'Pacific/Kiritimati': '2024-03-16',
      'Etc/GMT+12': '2024-03-15',
    };
    for (const zone of ZONES) {
      inZone(zone, () => {
        expect([
          zone,
          dayOf(new Date('2024-03-15')),
          dayOf(new Date(2024, 2, 15)),
          dayOf(new Date(2024, 2, 15, 23, 59, 59, 999)),
          dayOf(new Date(evening)),
        ]).toEqual([zone, '2024-03-15', '2024-03-15', '2024-03-15', dayOfEvening[zone]]);
      });
    }
  });

  test('is the whole days since 1970 across the whole range of Date, read where the check runs or in a time zone given', () => {
    const times = [
      -8.64e15,
      RealDate.UTC(-1, 11, 31, 23, 59, 59, 999),
      // Date.UTC() reads years 0 to 99 as 1900 to 1999, so these are parsed: 1 BC's leap day, and either side of 1 AD
      RealDate.parse('0000-02-29T12:00:00.000Z'),
      RealDate.parse('0000-03-01T00:00:00.000Z'),
      RealDate.parse('0000-12-31T20:00:00.000Z'),
      RealDate.parse('0001-01-01T06:00:00.000Z'),
      RealDate.UTC(1582, 9, 4, 18),
      RealDate.UTC(1900, 1, 28, 23),
      RealDate.UTC(1969, 11, 31, 23, 59, 59, 999),
      0,
      RealDate.UTC(2000, 1, 29, 1),
      RealDate.UTC(2024, 1, 29, 22, 30),
      RealDate.UTC(2100, 2, 1, 12),
      RealDate.UTC(9999, 11, 31, 23, 59),
      8.64e15,
    ];
    // Each zone keeps one offset, in hours east of UTC, so its days are worked out without a Date: 20:00 UTC on
    // 31 December 1 BC is 1 January 1 AD fourteen hours east, and 06:00 UTC on 1 January 1 AD is 1 BC twelve hours west
    for (const [zone, hours] of [
      ['UTC', 0],
      ['Etc/GMT-14', 14],
      ['Etc/GMT+12', -12],
    ] as const) {
      const reader = dayReaderIn(zone);
      inZone(zone, () => {
        for (const time of times) {
          const days = Math.floor((time + hours * 3_600_000) / MS_PER_DAY);
          expect([zone, time, localDayNumber(time), reader?.(time)]).toEqual([zone, time, days, days]);
        }
      });
    }
    // Tokyo is nine hours east of UTC, with no summer time since 1951
    const tokyo = dayReaderIn('Asia/Tokyo');
    for (const time of times.filter((later) => later >= RealDate.UTC(1952, 0, 1))) {
      expect([time, tokyo?.(time)]).toEqual([time, Math.floor((time + 9 * 3_600_000) / MS_PER_DAY)]);
    }
    const utc = dayReaderIn('UTC');
    expect([utc?.(Number.NaN), utc?.(8.64e15 + 1)]).toEqual([Number.NaN, Number.NaN]);
  });

  test('in a time zone given is read by its IANA name, and a name Intl doesn’t know reads no day', () => {
    // The zone, a time in March 2024 in UTC, and the day of March it is there
    for (const [zone, time, dayOfMarch] of [
      ['America/Chicago', RealDate.UTC(2024, 2, 16, 3), 15],
      ['US/Central', RealDate.UTC(2024, 2, 16, 3), 15],
      ['Asia/Kolkata', RealDate.UTC(2024, 2, 15, 18, 30), 16],
      // UTC, and the names of zones twelve hours west and fourteen hours east of it
      ['UTC', RealDate.UTC(2024, 2, 15, 23, 59), 15],
      ['Etc/GMT+12', RealDate.UTC(2024, 2, 16, 11), 15],
      ['Etc/GMT-14', RealDate.UTC(2024, 2, 15, 10), 16],
    ] as const) {
      expect([zone, dayReaderIn(zone)?.(time)]).toEqual([zone, RealDate.UTC(2024, 2, dayOfMarch) / MS_PER_DAY]);
    }
    expect([dayReaderIn('Mars/Olympus'), dayReaderIn('')]).toEqual([undefined, undefined]);
  });

  test('in an offset, which Intl takes as a time zone too, reads no day, whatever form the offset is written in', () => {
    const offsets = ['+05:30', '-0530', '+05', '-23:59', '+00:00', '-00:00'];
    // Intl takes each, and reads it as an offset written one way
    const resolved = offsets.map(
      (timeZone) => new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone,
    );
    expect(resolved).toEqual(['+05:30', '-05:30', '+05:00', '-23:59', '+00:00', '+00:00']);
    expect(offsets.map((offset) => [offset, dayReaderIn(offset)])).toEqual(
      offsets.map((offset) => [offset, undefined]),
    );
  });

  test('in a time zone given is read by one reader for every spelling of its name, its letters in any case, as Intl reads it', () => {
    const tokyo = dayReaderIn('Asia/Tokyo');
    for (const name of ['asia/tokyo', 'ASIA/TOKYO', ...spellingsOf('Asia/Tokyo', 1, 255)]) {
      expect([name, dayReaderIn(name)]).toEqual([name, tokyo]);
    }
    // Intl reads a String object, or a list of one name, as that name
    // eslint-disable-next-line unicorn/new-for-builtins -- a String object, not a string, is what this line checks
    expect([dayReaderIn(new String('Asia/Tokyo') as never), dayReaderIn(['asia/tokyo'] as never)]).toEqual([
      tokyo,
      tokyo,
    ]);
    // So a server sent a new spelling with each request keeps one reader, however many it is sent
    const kept = dayReaderIn('Antarctica/DumontDUrville');
    for (const name of spellingsOf('Antarctica/DumontDUrville', 1, 2000)) expect(dayReaderIn(name)).toBe(kept);
  });

  test('in a time zone given reads no day for a name Intl reads none for: a letter it reads in no other case, a Symbol, text that throws', () => {
    expect(dayReaderIn('asia/kolkata')).toBeDefined();
    // The Kelvin sign is no K to Intl, though toLowerCase() makes it one
    expect(dayReaderIn('Asia/\u212Aolkata')).toBeUndefined();
    expect(dayReaderIn(Symbol('Asia/Tokyo') as never)).toBeUndefined();
    // A value whose text can't be read names no zone
    for (const [label, make] of cantBeNamed) expect([label, dayReaderIn(make() as never)]).toEqual([label, undefined]);
  });

  test('reads a moment that falls exactly on midnight UTC as that day, so west of UTC it is the day after its local one', () => {
    inZone('America/Chicago', () => {
      expect(dayOf(new Date('2024-03-15T00:00:00.000Z'))).toBe('2024-03-15');
      expect(dayOf(new Date('2024-03-15T00:00:00.001Z'))).toBe('2024-03-14');
    });
  });

  test('is the local day across a change of the clocks, where local midnight is skipped too', () => {
    inZone('America/Santiago', () => {
      // On 3 September 2023 the clocks went from 00:00 to 01:00
      expect(dayOf(new Date(2023, 8, 3))).toBe('2023-09-03');
      expect(dayOf(new Date(2023, 8, 2, 23, 59))).toBe('2023-09-02');
    });
    inZone('Europe/Berlin', () => {
      expect(dayOf(new Date(2024, 2, 31, 2, 30))).toBe('2024-03-31');
      expect(dayOf(new Date(2024, 9, 27, 2, 30))).toBe('2024-10-27');
    });
  });

  test('is read without the value’s own code: no prototype, a toISOString of its own, another realm, a clock fake or a mock', () => {
    class Odd extends Date {
      override toISOString(): string {
        throw new Error('boom');
      }
    }
    const { toISOString } = Date.prototype;
    // 07:30 on 16 June in Tokyo
    const moment = '2023-06-15T22:30:00Z';

    inZone('Asia/Tokyo', () => {
      expect(dayOf(Object.setPrototypeOf(new Date(moment), null))).toBe('2023-06-16');
      expect(dayOf(new Odd(moment))).toBe('2023-06-16');
      expect(dayOf(runInNewContext(`new Date('${moment}')`))).toBe('2023-06-16');
      expect(dayOf(runInNewContext("new Date('2023-06-15')"))).toBe('2023-06-15');
      underPlainFake(new Date('2030-01-01T00:00:00Z'), () => {
        expect(dayOf(new Odd(moment))).toBe('2023-06-16');
      });
      Date.prototype.toISOString = () => '2030-01-01T00:00:00.000Z';
      try {
        expect(dayOf(new Date(moment))).toBe('2023-06-16');
        // dateRange() names its bounds' days the same way
        expect(dateRange(new Date('2023-01-01'), new Date('2023-12-31'))(new Date('2024-06-15'))).toEqual(
          err([{ path: [], message: 'Must be between 2023-01-01 and 2023-12-31' }]),
        );
      } finally {
        Date.prototype.toISOString = toISOString;
      }
    });
  });

  test('of a moment is read from a date the Date in effect makes, so a double that sets the time zone sets it, and under one whose dates can’t say their day it is the UTC day', () => {
    /** A replacement shaped as timezone-mock's, set to a zone fourteen hours east of UTC */
    class FarEastDate {
      readonly time: number;
      constructor(...given: [] | [number]) {
        this.time = given.length === 0 ? RealDate.now() : given[0];
      }
      private far(): Date {
        return new RealDate(this.time + 14 * 3_600_000);
      }
      getTime(): number {
        return this.time;
      }
      valueOf(): number {
        return this.time;
      }
      getFullYear(): number {
        return this.far().getUTCFullYear();
      }
      getMonth(): number {
        return this.far().getUTCMonth();
      }
      getDate(): number {
        return this.far().getUTCDate();
      }
    }
    const evening = RealDate.UTC(2024, 2, 15, 20);
    const day = RealDate.UTC(2024, 2, 15);

    inZone('America/Chicago', () => {
      expect(dayOf(new RealDate(evening))).toBe('2024-03-15');
      underDate(FarEastDate, () => {
        expect([dayOf(new FarEastDate(evening)), dayOf(new FarEastDate(day))]).toEqual(['2024-03-16', '2024-03-15']);
      });
      // 10pm on 15 March in Chicago is 16 March in UTC
      const late = RealDate.UTC(2024, 2, 16, 3);
      underDate(TimeOnly, () => {
        expect([dayOf(new TimeOnly(evening)), dayOf(new TimeOnly(late)), dayOf(new TimeOnly(day))]).toEqual([
          '2024-03-15',
          '2024-03-16',
          '2024-03-15',
        ]);
      });
    });
  });

  test('is nothing for an invalid date and for anything that is no Date', () => {
    for (const value of [
      new Date('nope'),
      '2023-06-15',
      1_686_787_200_000,
      {},
      null,
      undefined,
      Object.create(Date.prototype),
    ]) {
      expect(dayOf(value)).toBeUndefined();
    }
  });

  test('dayOf() reads a moment’s day in the time zone given, wherever it runs, and a day as that day', () => {
    // Midnight on 15 March in Tokyo, a date picker's toDate() there, and still 14 March in UTC
    const sent = new Date('2024-03-14T15:00:00.000Z');
    for (const zone of ZONES) {
      inZone(zone, () => {
        expect([
          zone,
          dayOf(sent, { timeZone: 'Asia/Tokyo' }),
          dayOf(sent, { timeZone: 'America/Chicago' }),
          dayOf(new Date('2024-03-15'), { timeZone: 'Etc/GMT+12' }),
          dayOf(new Date('nope'), { timeZone: 'Asia/Tokyo' }),
          dayOf('2024-03-15', { timeZone: 'Asia/Tokyo' }),
        ]).toEqual([zone, '2024-03-15', '2024-03-14', '2024-03-15', undefined, undefined]);
      });
    }
  });

  test('dayOf() given no time zone, or undefined, reads a moment’s day where it runs', () => {
    const sent = new Date('2024-03-14T15:00:00.000Z');
    for (const [zone, day] of [
      ['Asia/Tokyo', '2024-03-15'],
      ['UTC', '2024-03-14'],
    ] as const) {
      inZone(zone, () => {
        expect([zone, dayOf(sent, {}), dayOf(sent, { timeZone: undefined }), dayOf(sent, undefined)]).toEqual([
          zone,
          day,
          day,
          day,
        ]);
      });
    }
  });

  test('dayOf() given a time zone Intl doesn’t know, or an offset, throws a RangeError, whatever the value', () => {
    const error = new RangeError("dayOf() takes an IANA time zone, such as 'America/Chicago'");
    for (const timeZone of NOT_ZONES) {
      expect(() => dayOf(new Date('2024-03-15T12:00:00.000Z'), { timeZone })).toThrow(error);
      expect(() => dayOf('no date', { timeZone })).toThrow(error);
    }
  });

  test('dayOf() has a length of 1, as before it took a time zone', () => {
    expect(dayOf.length).toBe(1);
  });

  test('dayOf() composes with flow() and has the parameters it had, as before it took a time zone', () => {
    const label = flow(dayOf, (day) => day ?? 'none');
    const args: Parameters<typeof dayOf> = [new Date('2024-03-15')];
    expect([label(new Date('2024-03-15')), label('no date'), dayOf(...args)]).toEqual([
      '2024-03-15',
      'none',
      '2024-03-15',
    ]);
  });

  test('dayOf() composed, or wrapped, can be handed to map() and filter(), as before it took a time zone', () => {
    const dates = [new Date('2024-03-15'), new Date('nope')];
    const label = flow(dayOf, (day) => day ?? 'none');
    const traced = <A extends unknown[], R>(fn: (...args: A) => R): ((...args: A) => R) => fn;
    const labels: string[] = dates.map(label);
    const days: Array<string | undefined> = dates.map(traced(dayOf));
    const kept: Date[] = dates.filter(flow(dayOf, (day) => day !== undefined));
    expect([labels, days]).toEqual([
      ['2024-03-15', 'none'],
      ['2024-03-15', undefined],
    ]);
    expect(kept).toEqual(dates.slice(0, 1));
  });

  test('dayOf() can be handed to map() and Array.from(), as before it took a time zone', () => {
    const dates = [new Date('2024-03-15'), new Date('2024-03-16')];
    // Each call is given the index as its second argument, which is no time zone: the day is read where it runs
    const mapped: Array<string | undefined> = dates.map(dayOf);
    const made: Array<string | undefined> = Array.from(dates, dayOf);
    expect([mapped, made]).toEqual([
      ['2024-03-15', '2024-03-16'],
      ['2024-03-15', '2024-03-16'],
    ]);
  });
});

describe('what keptBy() keeps', () => {
  test('keeps what it makes for a key, at most the number given, the first kept dropped first, and nothing for a key it makes nothing of', () => {
    const made: string[] = [];
    const keep = keptBy((key) => {
      made.push(key);
      return key.startsWith('no') ? undefined : { key };
    }, 3);
    const a = keep('a');
    keep('b');
    keep('c');
    // Asked again, each is the one kept
    expect([keep('a'), made]).toEqual([a, ['a', 'b', 'c']]);
    expect(keep('a')).toBe(a);
    // A key it makes nothing of is made again each time, and pushes nothing out
    expect([keep('no 1'), keep('no 1'), keep('no 2')]).toEqual([undefined, undefined, undefined]);
    expect(keep('a')).toBe(a);
    expect(made).toEqual(['a', 'b', 'c', 'no 1', 'no 1', 'no 2']);
    // A fourth drops the first kept, 'a', which is made again when asked for, and that drops 'b'
    keep('d');
    const again = keep('a');
    expect([again === a, again]).toEqual([false, { key: 'a' }]);
    keep('c');
    keep('d');
    expect(made).toEqual(['a', 'b', 'c', 'no 1', 'no 1', 'no 2', 'd', 'a']);
    keep('b');
    expect(made.at(-1)).toBe('b');
  });
});

describe('the validators that check or make a Date', () => {
  test('parseISODate(), parseISODateTime() and parseDate() make the date from the time they work out, so a double that reads a text its own way makes the same date', () => {
    const may15 = RealDate.UTC(2021, 4, 15);

    underDate(OwnReadingDate, () => {
      const day = parseISODate()('2021-05-15');
      const moment = parseISODateTime()('2021-05-15T10:00:00.123456+00:00');
      const parsed = ['2021-05-15', '2021-05-15T10:00:00.123456+00:00', 'Sat, 15 May 2021 10:00:00 GMT'].map((text) => {
        const result = parseDate()(text);
        return isOk(result) && timeOf(result.value);
      });

      expect(isOk(day) && day.value).toBeInstanceOf(OwnReadingDate);
      expect([isOk(day) && timeOf(day.value), isOk(moment) && timeOf(moment.value)]).toEqual([
        may15,
        may15 + 36_000_123,
      ]);
      expect(parsed).toEqual([may15, may15 + 36_000_123, may15 + 36_000_000]);
    });
  });

  test('parseDate() hands a datetime that names no zone, which is local time, to the Date in effect in full, as ECMAScript writes it', () => {
    const given: unknown[] = [];
    /** A double that wraps a date of its own, as timezone-mock's does, and records what it is given */
    class Recording {
      readonly d: Date;
      constructor(...made: [] | [string | number]) {
        this.d = made.length === 0 ? new RealDate() : new RealDate(made[0]);
        given.push(made[0]);
      }
      getTime(): number {
        return this.d.getTime();
      }
      valueOf(): number {
        return this.d.getTime();
      }
    }
    underDate(Recording, () => {
      const local = parseDate()('2021-05-15T10:00');
      const far = parseDate()('+012021-05-15T10:00:15.5');
      expect([isOk(local) && timeOf(local.value), isOk(far) && timeOf(far.value)]).toEqual([
        new RealDate(2021, 4, 15, 10).getTime(),
        new RealDate('+012021-05-15T10:00:15.500').getTime(),
      ]);
    });
    expect(given).toEqual(['2021-05-15T10:00:00.000', '+012021-05-15T10:00:15.500']);
  });

  test('parseISODate() and parseISODateTime() fail where the date they make reads as no valid date, as parseDate() does', () => {
    // A double whose prototype holds a getTime but no valueOf of its own: no check can read the dates it makes
    class GetTimeOnly {
      readonly time: number;
      constructor(...given: [] | [string | number]) {
        this.time = typeof given[0] === 'number' ? given[0] : 0;
      }
      getTime(): number {
        return this.time;
      }
    }

    underDate(GetTimeOnly, () => {
      expect(parseISODate()('2021-05-15')).toEqual(err([{ path: [], message: 'Must be a valid ISO date string' }]));
      expect(parseISODateTime()('2021-05-15T10:00:00Z')).toEqual(
        err([{ path: [], message: 'Must be a valid ISO datetime string' }]),
      );
      expect(parseDate()('2021-05-15')).toEqual(err([{ path: [], message: 'Must be a valid date' }]));
    });
  });

  test('parseISODateTime() fails a datetime that names no zone under a double that makes one fixed date of anything', () => {
    // A double whose dates read, but that ignores what it is given: it would make a valid date of NaN
    class FrozenDate {
      getTime(): number {
        return 1_621_072_800_000;
      }
      valueOf(): number {
        return 1_621_072_800_000;
      }
    }

    underDate(FrozenDate, () => {
      expect(parseISODateTime()('2021-05-15T10:00:00')).toEqual(
        err([{ path: [], message: 'Must be a valid ISO datetime string' }]),
      );
      expect(isOk(parseISODateTime()('2021-05-15T10:00:00Z'))).toBe(true);
    });
  });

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
