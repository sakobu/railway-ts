/**
 * The constructor of the dates `make` gives, found through the date it gives: the constructor of the last prototype on
 * its chain that holds a `getTime` of its own, when that constructor's prototype is that prototype. So a subclass of
 * `Date` leads to `Date`, one that overrides `getTime` included, and so does the real date a clock fake written as a
 * plain function gives; a replacement that wraps a date, as timezone-mock's does, leads to itself. A root object, one
 * whose own prototype is `null`, such as `Object.prototype`, is no date's prototype, so a `getTime` set on it leads
 * nowhere. `undefined` when `make` throws, or gives anything else.
 *
 * Not part of the package's API.
 *
 * @param make - Makes a date, as `() => new Date(0)` does
 * @returns The constructor of the date it made, or `undefined`
 */
export const dateConstructorOf = (make: () => unknown): DateConstructor | undefined => {
  try {
    const made = make();
    if (typeof made !== 'object' || made === null) return undefined;
    // The last one, so a subclass whose prototype holds a getTime of its own leads past itself
    let found: object | undefined;
    let prototype = Reflect.getPrototypeOf(made);
    while (prototype !== null) {
      const above = Reflect.getPrototypeOf(prototype);
      // A date's prototype inherits from Object.prototype: a root object holds a getTime only when one was set there
      if (above !== null && Object.hasOwn(prototype, 'getTime')) found = prototype;
      prototype = above;
    }
    if (found === undefined) return undefined;
    const constructor: unknown = Reflect.get(found, 'constructor');
    return isConstructorOf(constructor, found) ? constructor : undefined;
  } catch {
    return undefined;
  }
};

/** Whether `value` is a function whose `prototype` is `prototype`: a `Date` when that prototype is a date's. */
const isConstructorOf = (value: unknown, prototype: object): value is DateConstructor =>
  typeof value === 'function' && Reflect.get(value, 'prototype') === prototype;

/** A method that reads a time, called on any value: a date's `valueOf` gives its time, and throws for what is no date. */
type ReadsTime = (this: unknown) => unknown;

/** Whether a value can be called as a method. */
const isMethod = (value: unknown): value is ReadsTime => typeof value === 'function';

/** What reads time where the `Date` in effect makes no date: it throws for anything, as a date's does for what is none. */
const readsNoTime: ReadsTime = () => {
  throw new TypeError('The Date in effect makes no date');
};

/**
 * The `valueOf` the prototype of a `Date` holds: a date's time, as `getTime` gives it, with the same check. One that
 * throws for anything when that prototype holds no `valueOf`.
 *
 * Not part of the package's API.
 *
 * @param DateOfDates - The `Date` whose prototype holds it
 * @returns Its `valueOf`
 */
export const valueOfDates = (DateOfDates: DateConstructor): ReadsTime => {
  try {
    const valueOf: unknown = Reflect.get(DateOfDates.prototype, 'valueOf');
    return isMethod(valueOf) ? valueOf : readsNoTime;
  } catch {
    return readsNoTime;
  }
};

/** The `Date` in effect, the constructor of the dates it makes, and the `valueOf` that reads them. */
export interface Dates {
  /** The `Date` in effect: the global `Date` as it was when its dates were found. */
  readonly inEffect: unknown;
  /** The constructor of the dates it makes ({@link dateConstructorOf}), or `undefined` when none is known. */
  readonly Make: DateConstructor | undefined;
  /** The `valueOf` their prototype held when they were found ({@link valueOfDates}), or one that throws for anything. */
  readonly read: ReadsTime;
}

/**
 * The constructor of the dates `inEffect` makes, found through its `prototype`, without calling it: a subclass of `Date`
 * leads to `Date`, and a replacement that wraps a date of its own, as timezone-mock's does, to itself. `undefined` when
 * that prototype holds no date's `getTime`, as a plain function's or a spy's doesn't.
 */
const throughPrototype = (inEffect: unknown): DateConstructor | undefined =>
  dateConstructorOf(() => {
    const prototype: unknown = typeof inEffect === 'function' ? Reflect.get(inEffect, 'prototype') : undefined;
    return typeof prototype === 'object' && prototype !== null ? Object.create(prototype) : undefined;
  });

/** The {@link Dates} of a `Date` whose dates `Make` makes, with the `valueOf` their prototype holds now. */
const datesOf = (inEffect: unknown, Make: DateConstructor | undefined): Dates => ({
  inEffect,
  Make,
  read: Make === undefined ? readsNoTime : valueOfDates(Make),
});

/**
 * The global `Date` as it is now, or `undefined` in a realm that has none, where naming `Date` throws a
 * `ReferenceError`.
 */
const globalDate = (): unknown => (typeof Date === 'undefined' ? undefined : Date);

/**
 * The {@link Dates} of `inEffect`, the `Date` in effect as this module loads: found through its prototype, or, when
 * that holds none, as under a clock fake written as a plain function and installed before, through the date it makes,
 * the one call this module makes to learn what a `Date` is. Its `valueOf` is taken now, so a mock of
 * `Date.prototype.valueOf` set after this module loads changes nothing; one set before is the `valueOf` taken. In a
 * realm with no `Date`, the module still loads, and nothing is a date.
 *
 * Not part of the package's API.
 *
 * @param inEffect - The global `Date` as the module loads, or `undefined` where there is none
 * @returns Its dates
 */
export const datesAtLoad = (inEffect: unknown): Dates =>
  datesOf(
    inEffect,
    throughPrototype(inEffect) ??
      dateConstructorOf(() => (typeof inEffect === 'function' ? Reflect.construct(inEffect, [0]) : undefined)),
  );

/** The {@link Dates} of the `Date` in effect as this module loaded. */
const loaded: Dates = /* @__PURE__ */ datesAtLoad(globalDate());

/** The {@link Dates} of the `Date` in effect last seen. */
let lastSeen: Dates = loaded;

/**
 * The dates of the global `Date` as it is at this call, found again through its `prototype` each time it is another
 * than the last seen, without calling it. So the `Date` in effect decides what a date is. With `Date` as the realm
 * gives it, a `Date` of any realm is one, read with the `valueOf` taken as this module loaded, which runs none of a
 * value's own code. A test double that replaces `Date` with a subclass, as Jest's, Vitest's and Sinon's clock fakes
 * are, leads to the same `Date`, and one whose prototype holds no date, a plain function or a spy, to the dates found
 * as this module loaded: whatever it does when called, no check calls it but one against now ({@link nowTime}), so a
 * one-shot implementation is left to the code under test until then. A replacement that wraps a date of its own, such
 * as timezone-mock's, makes what is a date while it is in effect, read with the `valueOf` its prototype held when it
 * came into effect. Installed before this module loads or after, a double stops counting once it is removed.
 *
 * Not part of the package's API.
 */
const datesInEffect = (): Dates => {
  const inEffect = globalDate();
  if (lastSeen.inEffect === inEffect) return lastSeen;
  const Make = throughPrototype(inEffect);
  // A Date with no date on its prototype, or the realm's own back again, reads with what was found as the module loaded
  lastSeen = Make === undefined || Make === loaded.Make ? { ...loaded, inEffect } : datesOf(inEffect, Make);
  return lastSeen;
};

/**
 * The time `valueOf` gives a value, or `undefined` when it gives none: for what is no object, for what it throws for,
 * and for what it gives anything other than a number for.
 *
 * Not part of the package's API.
 *
 * @param valueOf - What reads the time ({@link valueOfDates})
 * @param value - The value to read
 * @returns The time, or `undefined`
 */
export const timeReadWith = (valueOf: ReadsTime, value: unknown): number | undefined => {
  // A date is an object: anything else is told apart without a throw
  if (typeof value !== 'object' || value === null) return undefined;
  try {
    const time: unknown = valueOf.call(value);
    return typeof time === 'number' ? time : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Whether a value is a `Date`, valid or not, as the `Date` in effect makes them. With `Date` as the realm gives it,
 * that is a `Date` of any realm, such as an iframe or `node:vm` makes, told without running the value's own code; a
 * value that only inherits from `Date.prototype`, such as `Object.create(Date.prototype)`, is none. Under a test double
 * that replaces `Date`, it is what the double makes: a real date for a clock fake that makes them, as Jest's, Vitest's
 * and Sinon's do, and the double's own date for one that wraps a date, as timezone-mock does, told with that date's
 * `valueOf`. `date()` and `parseDate()` tell a `Date` with it, and so does `@railway-ts/use-form`.
 *
 * @example
 * isDate(new Date());             // true
 * isDate(new Date('nope'));       // true: an invalid date is a Date
 * isDate('2023-06-15');           // false
 *
 * @param value - The value to check
 * @returns Whether the value is a `Date`
 */
export const isDate = (value: unknown): value is Date => timeReadWith(datesInEffect().read, value) !== undefined;

/** The latest time a `Date` holds, and minus it the earliest: a real `Date` holds any other time as `NaN`. */
const MAX_TIME = 8.64e15;

/**
 * The time of a `Date` ({@link isDate}), as its `getTime()` gives it, or `NaN` for an invalid date and for anything that
 * is no `Date`. A time past what a `Date` holds, ±8.64e15 ms, is `NaN` too, as a real `Date` holds it, so a test double
 * that holds a time past it, such as `Infinity`, holds an invalid date. It reads with the `valueOf` of the dates the
 * `Date` in effect makes: `Date.prototype.valueOf`, which runs none of the value's own code, so a subclass whose
 * `getTime` says another time is read by the time it holds, and a mock of `Date.prototype.getTime` changes nothing. A
 * mock of `Date.prototype.valueOf` set after the schema module loads changes nothing either; one set before is the
 * `valueOf` it reads with. The date validators read every time with it.
 *
 * @example
 * timeOf(new Date('2023-06-15T00:00:00Z')); // 1686787200000
 * timeOf(new Date('nope'));                 // NaN
 * timeOf(1686787200000);                    // NaN: a number is no Date
 *
 * @param value - The value to read
 * @returns The date's time in milliseconds since the epoch, or `NaN`
 */
export const timeOf = (value: unknown): number => {
  const time = timeReadWith(datesInEffect().read, value) ?? Number.NaN;
  // Written so that NaN stays NaN
  return Math.abs(time) <= MAX_TIME ? time : Number.NaN;
};

/**
 * A date made from a string or a time by the constructor of the dates the `Date` in effect makes, or `undefined` when
 * it makes none or throws. So a clock fake written as a plain function, which gives the same date whatever it is
 * given, doesn't set the date a parser makes, and a double that makes dates of its own makes them here too.
 *
 * Not part of the package's API.
 *
 * @param value - What `new Date(value)` reads
 * @returns The date, or `undefined`
 */
export const makeDate = (value: string | number): Date | undefined => {
  const { Make } = datesInEffect();
  if (Make === undefined) return undefined;
  try {
    return new Make(value);
  } catch {
    return undefined;
  }
};

/**
 * Now, as a time: that of the date the `Date` in effect makes when given nothing, as `new Date()` makes it, read as
 * every time is ({@link timeOf}), or `NaN` when it makes no date. So a clock fake that replaces `Date` sets it, and a
 * mock of `Date.now` or of `Date.prototype.getTime` doesn't.
 *
 * Not part of the package's API.
 *
 * @returns Now's time, or `NaN`
 */
export const nowTime = (): number => {
  const { inEffect } = datesInEffect();
  if (typeof inEffect !== 'function') return Number.NaN;
  try {
    return timeOf(Reflect.construct(inEffect, []));
  } catch {
    return Number.NaN;
  }
};

/** Milliseconds in a day. */
const MS_PER_DAY = 86_400_000;

/** Milliseconds in an hour, and in a minute. */
const MS_PER_HOUR = 3_600_000;
const MS_PER_MINUTE = 60_000;

/** A whole number with at least `digits` digits, zeros in front. */
const padded = (value: number, digits: number): string => String(value).padStart(digits, '0');

/**
 * A day of the calendar as {@link dayText} writes it: `YYYY-MM-DD`, and a year outside 0 to 9999 with its sign and six
 * digits, as `toISOString` writes it.
 */
const dayTextOf = (year: number, month: number, day: number): string => {
  const yearText = year >= 0 && year <= 9999 ? padded(year, 4) : `${year < 0 ? '-' : '+'}${padded(Math.abs(year), 6)}`;
  return `${yearText}-${padded(month, 2)}-${padded(day, 2)}`;
};

/**
 * The day `days` whole days after 1970-01-01, as `toISOString` gives it up to the `T`: `YYYY-MM-DD`, and a year
 * outside 0 to 9999 with its sign and six digits, such as `+275760-09-13`. Worked out with calendar arithmetic, through
 * a calendar that starts each year on 1 March, so its leap day ends the year, and repeats every 400 years. No `Date` is
 * made or read, so nothing a test replaces changes it.
 *
 * Not part of the package's API.
 *
 * @param days - Whole days since 1970-01-01, a valid date's
 * @returns That day
 */
export const dayText = (days: number): string => {
  // Days since 0000-03-01, and the 400-year era of that day
  const fromMarch = days + 719_468;
  const era = Math.floor(fromMarch / 146_097);
  const dayOfEra = fromMarch - era * 146_097;
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36_524) - Math.floor(dayOfEra / 146_096)) / 365,
  );
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthFromMarch = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthFromMarch + 2) / 5) + 1;
  const month = monthFromMarch < 10 ? monthFromMarch + 3 : monthFromMarch - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  return dayTextOf(year, month, day);
};

/**
 * The days from 1970-01-01 to a day of the calendar `Date` uses, worked out as {@link dayText} works the other way:
 * through a calendar that starts each year on 1 March, so its leap day ends the year, and repeats every 400 years.
 *
 * @param year - The year, 0 for 1 BC
 * @param month - The month, 1 to 12
 * @param day - The day of the month, 1 to 31
 * @returns Whole days since 1970-01-01, negative before it
 */
const daysFromCivil = (year: number, month: number, day: number): number => {
  const marchYear = month <= 2 ? year - 1 : year;
  const era = Math.floor(marchYear / 400);
  const yearOfEra = marchYear - era * 400;
  const dayOfYear = Math.floor((153 * (month > 2 ? month - 3 : month + 9) + 2) / 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146_097 + dayOfEra - 719_468;
};

/** Whether a year of the calendar `Date` uses is a leap year: every fourth, but not every hundredth, but every 400th. */
const isLeapYear = (year: number): boolean => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

/** The months of 30 days; February aside, the others have 31. */
const MONTHS_OF_30_DAYS = new Set([4, 6, 9, 11]);

/**
 * The time of midnight UTC on a day of the calendar, or `undefined` when the calendar doesn't have it, such as
 * 2021-02-30 or a 13th month.
 *
 * @param year - The year, 0 for 1 BC
 * @param month - The month, 1 to 12
 * @param day - The day of the month
 * @returns That day's midnight UTC in milliseconds since the epoch, or `undefined`
 */
const timeOfCalendarDay = (year: number, month: number, day: number): number | undefined => {
  if (month < 1 || month > 12) return undefined;
  let days = MONTHS_OF_30_DAYS.has(month) ? 30 : 31;
  if (month === 2) days = isLeapYear(year) ? 29 : 28;
  return day >= 1 && day <= days ? daysFromCivil(year, month, day) * MS_PER_DAY : undefined;
};

/**
 * The time a day and a time of day name, read as UTC, or `undefined` when the calendar doesn't have the day, or the
 * hour, minute or second is out of range, such as an hour of 24.
 */
const timeOfDayAndTime = (
  year: number,
  month: number,
  day: number,
  hours: number,
  minutes: number,
  seconds: number,
  milliseconds: number,
): number | undefined => {
  const midnight = timeOfCalendarDay(year, month, day);
  if (midnight === undefined || hours > 23 || minutes > 59 || seconds > 59) return undefined;
  return midnight + hours * MS_PER_HOUR + minutes * MS_PER_MINUTE + seconds * 1000 + milliseconds;
};

/**
 * The milliseconds a fraction of a second, written after the second's `.`, holds: past the millisecond, it is cut off,
 * as `Date.parse` cuts it.
 */
const millisecondsOf = (fraction: string | undefined): number =>
  fraction === undefined ? 0 : Number(fraction.slice(0, 3).padEnd(3, '0'));

/**
 * How far ahead of UTC a zone is, in milliseconds: `Z`, or an offset written `±HH:mm` or `±HHmm`. `undefined` for an
 * offset whose hours pass 23 or whose minutes pass 59.
 */
const offsetOf = (zone: string): number | undefined => {
  if (zone === 'Z') return 0;
  const hours = Number(zone.slice(1, 3));
  const minutes = Number(zone.slice(-2));
  if (hours > 23 || minutes > 59) return undefined;
  const offset = hours * MS_PER_HOUR + minutes * MS_PER_MINUTE;
  return zone.startsWith('-') ? -offset : offset;
};

/**
 * A date as ECMAScript's date format writes it, from a whole day up: `YYYY-MM-DD`, with a year of four digits or of a
 * sign and six, as `toISOString` writes one outside 0 to 9999, then, if any, `T`, the hour and minute, the second, a
 * fraction of it, and `Z` or `±HH:mm`, or `±HHmm` as Python's `strftime('%z')` and PHP's `DATE_ISO8601` write an
 * offset.
 */
const ISO_DATE_TEXT =
  // Each part has a bounded length but the fraction, which only a zone or the end follows: time linear in the text
  // eslint-disable-next-line security/detect-unsafe-regex
  /^([+-]\d{6}|\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/** A date in ECMAScript's format ({@link readIsoDate}), read. */
interface IsoDate {
  /** The day and the time of day it writes, read as UTC. */
  readonly local: number;
  /** How far ahead of UTC its zone is, in milliseconds, or `undefined` when it names none. */
  readonly offset: number | undefined;
  /** Whether it writes a time of day. */
  readonly timed: boolean;
  /**
   * Whether it is written as RFC 3339 writes it, the form `parseISODate()` and `parseISODateTime()` read: a year of
   * four digits, and with a time of day, its seconds, and a zone, if any, written `Z` or `±HH:mm`.
   */
  readonly rfc3339: boolean;
  /**
   * For a datetime that names no zone, which is local time, its text in full, `YYYY-MM-DDTHH:mm:ss.sss`, for the `Date`
   * in effect to read; `undefined` for any other.
   */
  readonly localText: string | undefined;
}

/**
 * A text in ECMAScript's date format ({@link ISO_DATE_TEXT}), read with calendar arithmetic, or `undefined` for any
 * other text, for the year `-000000`, which the format doesn't have, for a day the calendar doesn't have, such as
 * `2021-02-30`, and for an hour past 23, a minute or a second past 59, or an offset out of range. The readers of ISO
 * text are each a view of it: {@link timeOfDayText}, {@link timeOfDateTimeText} and {@link readDateText}.
 */
const readIsoDate = (text: string): IsoDate | undefined => {
  const parts = ISO_DATE_TEXT.exec(text);
  if (parts === null) return undefined;
  const [, year = '', monthText, dayText, hours, minutes, seconds, fraction, zone] = parts;
  if (year === '-000000') return undefined;
  const [yearNumber, month, day] = [Number(year), Number(monthText), Number(dayText)];
  const timed = hours !== undefined;
  const milliseconds = millisecondsOf(fraction);
  const local = timed
    ? timeOfDayAndTime(yearNumber, month, day, Number(hours), Number(minutes), Number(seconds ?? 0), milliseconds)
    : timeOfCalendarDay(yearNumber, month, day);
  const offset = zone === undefined ? undefined : offsetOf(zone);
  if (local === undefined || (zone !== undefined && offset === undefined)) return undefined;
  return {
    local,
    offset,
    timed,
    rfc3339:
      year.length === 4 &&
      (!timed || (seconds !== undefined && (zone === undefined || zone === 'Z' || zone.includes(':')))),
    localText:
      timed && zone === undefined
        ? `${dayTextOf(yearNumber, month, day)}T${hours}:${minutes}:${seconds ?? '00'}.${padded(milliseconds, 3)}`
        : undefined,
  };
};

/**
 * The time of midnight UTC on the day a `YYYY-MM-DD` text names, or `undefined` when the text is in no such form, has
 * something before or after the day, or names a day the calendar doesn't have, such as `2021-02-30`, and for a value
 * that is no string, though its text is a day, so `isoDate()` fails it. Worked out with calendar arithmetic, as
 * {@link dayText} is: no `Date` is made or read, so nothing a test replaces changes it, and the answer is the same in
 * every time zone.
 *
 * Not part of the package's API.
 *
 * @param text - The text, such as `'2024-03-15'`
 * @returns That day's midnight UTC in milliseconds since the epoch, or `undefined`
 */
export const timeOfDayText = (text: string): number | undefined => {
  // isoDate() is given what its caller has: a value that only writes as a day is none
  if (typeof text !== 'string') return undefined;
  const date = readIsoDate(text);
  return date?.rfc3339 === true && !date.timed ? date.local : undefined;
};

/**
 * The moment a datetime that names its zone names, as ISO 8601 / RFC 3339 writes one: `YYYY-MM-DDTHH:mm:ss`, a fraction
 * of a second if any, and `Z` or `±HH:mm`, as JSON writes a `Date` (`'2024-03-15T10:00:00.000Z'`) and Postgres's JSON
 * or Python's `isoformat()` write UTC (`'2024-03-15T10:00:00+00:00'`). `NaN` for a datetime that names no zone, whose
 * moment depends on where it is read. `undefined` for any other text, or for one whose day the calendar doesn't have,
 * or whose hour, minute, second or offset is out of range, such as an hour of 24. Worked out with calendar arithmetic,
 * as {@link timeOfDayText} is, so nothing a test replaces changes it; a fraction past the millisecond is cut off, as
 * `Date.parse` cuts it.
 *
 * Not part of the package's API.
 *
 * @param text - The text, such as `'2024-03-15T10:00:00+05:30'`
 * @returns The moment in milliseconds since the epoch, `NaN`, or `undefined`
 */
export const timeOfDateTimeText = (text: string): number | undefined => {
  const date = readIsoDate(text);
  if (date?.rfc3339 !== true || !date.timed) return undefined;
  // A zone east of UTC is ahead of it: its local time is UTC plus the offset
  return date.offset === undefined ? Number.NaN : date.local - date.offset;
};

/**
 * What a `Date`'s `toString()` writes: `Www Mmm DD YYYY HH:mm:ss GMT±HHMM`, and the zone's name in brackets, if any. The
 * name is the engine's own, in the locale's language, so it is read as V8 and JavaScriptCore read it: as a comment that
 * runs from its bracket to the end of the text ({@link runsToEnd}). The weekday's and the month's names are checked
 * against {@link WEEKDAYS} and {@link MONTHS}.
 */
const OWN_TEXT =
  // Fixed parts but the year, a run of digits, and the name, one run to the end: time linear in the text
  // eslint-disable-next-line security/detect-unsafe-regex
  /^(?<weekday>[A-Z][a-z]{2}) (?<month>[A-Z][a-z]{2}) (?<day>\d{2}) (?<year>-?\d{4,6}) (?<hours>\d{2}):(?<minutes>\d{2}):(?<seconds>\d{2}) GMT(?<zone>[+-]\d{4})(?: (?<name>\(.*))?$/s;

/** What a `Date`'s `toUTCString()` writes, as an HTTP date is written: `Www, DD Mmm YYYY HH:mm:ss GMT`. */
const UTC_TEXT =
  /^(?<weekday>[A-Z][a-z]{2}), (?<day>\d{2}) (?<month>[A-Z][a-z]{2}) (?<year>-?\d{4,6}) (?<hours>\d{2}):(?<minutes>\d{2}):(?<seconds>\d{2}) GMT$/;

/** The character codes of the brackets. */
const OPENING_BRACKET = 0x28;
const CLOSING_BRACKET = 0x29;

/**
 * Whether a zone's name in brackets runs to the end of the text, as V8 and JavaScriptCore read one: a comment whose
 * brackets, at any depth, closed or not, don't close it before its last character. So every name an engine writes is
 * taken, one with brackets of its own, as Hebrew's `'(שעון ישראל (חורף))'`, and one that leaves a bracket open, as
 * Wolof's `'(CDT (waxtu bëccëgu sàntaraal)'`. Text after a comment that closes fails, even where the engines agree on
 * it, as on `'(a) '`: some of it they read each its own way, such as `'(a) GMT+0500 (b)'`, which V8 reads as another
 * day and JavaScriptCore as no date.
 */
const runsToEnd = (name: string): boolean => {
  let depth = 0;
  for (let index = 0; index < name.length; index++) {
    // A bracket is no surrogate, so a character outside the Basic Multilingual Plane never reads as one
    const code = name.codePointAt(index);
    if (code === OPENING_BRACKET) depth++;
    else if (code === CLOSING_BRACKET && --depth === 0) return index === name.length - 1;
  }
  return true;
};

/** The days of the week, from Sunday, and the months, as a `Date` writes them. */
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The moment a date that `toString()` or `toUTCString()` wrote names, from the parts {@link OWN_TEXT} or
 * {@link UTC_TEXT} found, or `undefined` when no `Date` would write it so: its weekday must be the one its day falls
 * on, its year is written with four digits at least, and a `-` before year 0 only, and its zone's name, if any, must
 * run to the end ({@link runsToEnd}). `toUTCString()` writes no offset: its `GMT` is `Z`.
 */
const timeOfWrittenDate = ({
  weekday = '',
  month = '',
  day,
  year = '',
  hours,
  minutes,
  seconds,
  zone = 'Z',
  name,
}: Readonly<Record<string, string | undefined>>): number | undefined => {
  if (name !== undefined && !runsToEnd(name)) return undefined;
  const yearNumber = Number(year);
  if (year !== `${yearNumber < 0 ? '-' : ''}${padded(Math.abs(yearNumber), 4)}`) return undefined;
  // A name that is no month's gives month 0, which the calendar doesn't have
  const local = timeOfDayAndTime(
    yearNumber,
    MONTHS.indexOf(month) + 1,
    Number(day),
    Number(hours),
    Number(minutes),
    Number(seconds),
    0,
  );
  const offset = offsetOf(zone);
  if (local === undefined || offset === undefined) return undefined;
  // 1970-01-01 was a Thursday, the fifth day from Sunday
  const weekdayOfDay = ((Math.floor(local / MS_PER_DAY) % 7) + 11) % 7;
  return WEEKDAYS.indexOf(weekday) === weekdayOfDay ? local - offset : undefined;
};

/**
 * What `parseDate()` reads a text as: the moment it names, or, for an ISO datetime that names no zone, which is local
 * time, its text in full, `YYYY-MM-DDTHH:mm:ss.sss`, for the `Date` in effect to read as local time. It reads:
 * - a day, `YYYY-MM-DD`: its midnight UTC;
 * - an ISO datetime, `YYYY-MM-DDTHH:mm`, with seconds and a fraction of them if any, and `Z`, `±HH:mm` or `±HHmm`: that
 *   moment; with no zone, the text in full;
 * - each with a year of a sign and six digits too, as `toISOString` writes one outside 0 to 9999, but `-000000`;
 * - what a `Date`'s `toString()` and `toUTCString()` write, its weekday the one its day falls on: that moment.
 * Only `T` and `Z` in capitals, an hour to 23, a minute and a second to 59. `undefined` for any other text, and for a
 * day the calendar doesn't have, such as `2021-02-30`. Worked out with calendar arithmetic, as {@link dayText} is, so
 * the answer is the same in every engine and time zone, and nothing a test replaces changes it.
 *
 * Not part of the package's API.
 *
 * @param text - The text
 * @returns The moment in milliseconds since the epoch, the full text of a local datetime, or `undefined`
 */
export const readDateText = (text: string): number | string | undefined => {
  const iso = readIsoDate(text);
  if (iso !== undefined) return iso.localText ?? iso.local - (iso.offset ?? 0);
  const written = (OWN_TEXT.exec(text) ?? UTC_TEXT.exec(text))?.groups;
  return written === undefined ? undefined : timeOfWrittenDate(written);
};

/**
 * The time of midnight UTC on the day a text names: `YYYY-MM-DD`, or a datetime in the form `parseISODateTime()` takes
 * whose moment is exactly midnight UTC, the moment {@link dayOf} reads as that day, and whose written date is that day,
 * as JSON writes a day's `Date` (`'2024-03-15T00:00:00.000Z'`). `undefined` for any other text: a moment at any other
 * time, such as a day a date library writes as local midnight with its offset east of UTC
 * (`'2024-03-15T00:00:00+05:30'`, 18:30 UTC on the 14th), and midnight UTC written on the day before west of UTC, such
 * as a 7pm event in New York (`'2024-03-14T19:00:00-05:00'`), so no text is read as a day other than the one it writes.
 *
 * Not part of the package's API.
 *
 * @param text - The text
 * @returns That day's midnight UTC in milliseconds since the epoch, or `undefined`
 */
export const dayTimeOfText = (text: string): number | undefined => {
  // The day the text writes: a datetime counts only when its moment is that day's midnight UTC
  const day = timeOfDayText(text.slice(0, 10));
  return day !== undefined && (text.length === 10 || timeOfDateTimeText(text) === day) ? day : undefined;
};

/** What reads the day of a time, as whole days since 1970-01-01, or `NaN` when it can't. */
type ReadsDay = (time: number) => number;

/**
 * The local day of a time, where the check runs, as whole days since 1970-01-01: the year, month and day of a date
 * made of it ({@link makeDate}), so a double that makes dates of its own, such as timezone-mock's, gives its own time
 * zone's day. When no date can be made, or its dates can't say their day, the UTC day, as every `Date` was read before
 * 0.11.0. `NaN` for `NaN` and a time past what a `Date` holds, ±8.64e15, of which no date is made.
 *
 * Not part of the package's API.
 *
 * @param time - A time in milliseconds since the epoch
 * @returns The local day, or `NaN`
 */
export const localDayNumber: ReadsDay = (time) => {
  // No date is made of NaN or a time past what a Date holds, so a double that ignores what it is given, or holds any
  // number, can't give it a day; written so that NaN fails
  if (!(Math.abs(time) <= MAX_TIME)) return Number.NaN;
  const date = makeDate(time);
  let days = Number.NaN;
  try {
    if (date !== undefined) days = daysFromCivil(date.getFullYear(), date.getMonth() + 1, date.getDate());
  } catch {
    // Its dates have no getFullYear and the like; getters that give undefined or NaN say no day either
  }
  return Number.isNaN(days) ? Math.floor(time / MS_PER_DAY) : days;
};

/** Makes the reader {@link dayReaderIn} gives, or `undefined`, as it describes. */
const makeDayReaderIn = (timeZone: string): ReadsDay | undefined => {
  let format: Intl.DateTimeFormat;
  try {
    // en-US writes the calendar Date uses, in Latin digits
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      era: 'short',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
  } catch {
    return undefined;
  }
  // Intl resolves an offset, written as '+05:30', '-0530' or '+05', to the form '+05:30', and no IANA name to that form
  if (/^[+-]/.test(format.resolvedOptions().timeZone)) return undefined;
  return (time) => {
    try {
      const parts = format.formatToParts(time);
      const numberOf = (type: Intl.DateTimeFormatPartTypes): number =>
        Number(parts.find((part) => part.type === type)?.value);
      const year = numberOf('year');
      // The year before 1 AD is 1 BC, and year 0 in the calendar Date uses
      const bc = parts.some((part) => part.type === 'era' && part.value === 'BC');
      return daysFromCivil(bc ? 1 - year : year, numberOf('month'), numberOf('day'));
    } catch {
      return Number.NaN;
    }
  };
};

/**
 * What gives the value `make` makes for a key, made once and kept: at most `most` are kept, the first kept dropped
 * first when one more would pass that, and none for a key `make` gives `undefined` for, which is made again each time
 * it is asked for.
 *
 * Not part of the package's API.
 *
 * @param make - What makes the value for a key, or `undefined` for a key it makes none for
 * @param most - The most values kept
 * @returns What gives the value for a key
 */
export const keptBy = <T>(make: (key: string) => T | undefined, most: number): ((key: string) => T | undefined) => {
  const kept = new Map<string, T>();
  return (key: string): T | undefined => {
    const found = kept.get(key);
    if (found !== undefined) return found;
    const made = make(key);
    if (made === undefined) return undefined;
    if (kept.size >= most) {
      const oldest = kept.keys().next();
      if (oldest.done !== true) kept.delete(oldest.value);
    }
    kept.set(key, made);
    return made;
  };
};

/**
 * The most readers {@link dayReaderIn} keeps: a backstop, since the names `Intl` takes, their letters in any case, are a
 * fixed set, which no engine run here holds more than a few hundred of.
 */
const MOST_ZONE_READERS = 1000;

/** A character outside printable ASCII, which no IANA name holds. */
const NOT_PRINTABLE_ASCII = /[^ -~]/;

/** The readers {@link dayReaderIn} keeps, each under a name with its ASCII letters in lower case. */
const keptDayReader = keptBy(makeDayReaderIn, MOST_ZONE_READERS);

/**
 * What reads the day of a time in the IANA time zone `timeZone`, such as `'America/Chicago'`, as whole days since
 * 1970-01-01, or `undefined` for a time zone `Intl` doesn't know, and for an offset, such as `'+05:30'`, which `Intl`
 * takes too. It reads the year, month and day `Intl.DateTimeFormat` gives the time there, in the calendar `Date` uses,
 * so no `Date` is made; a time it can't format, such as `NaN`, gives `NaN`.
 *
 * A reader is kept for each name, so a name asked for again, as by `dayOf()` at each call or a check built for each
 * request, makes no new `Intl.DateTimeFormat`, which costs far more than reading a day with one. The name is read as
 * `Intl` reads it, as text, and `Intl` reads its ASCII letters in any case and no other letter in another, so one
 * reader is kept for every spelling: a server sent a new spelling with each request keeps one reader, where keeping
 * one for each spelling, and dropping old ones, made Node's memory grow. A name that reads no day is not kept. At most
 * {@link MOST_ZONE_READERS} are kept, the oldest dropped first.
 *
 * Not part of the package's API.
 *
 * @param timeZone - The time zone's IANA name
 * @returns What reads a time's day there, or `undefined`
 */
export const dayReaderIn = (timeZone: string): ReadsDay | undefined => {
  let name: string;
  try {
    // As Intl reads it, so a String object or a list of one name is that name; text that throws names no zone
    name = String(timeZone);
  } catch {
    return undefined;
  }
  // Intl reads ASCII letters in any case and no other letter in another, and an IANA name is printable ASCII: any
  // other name is read as given, so the Kelvin sign is no K
  return keptDayReader(NOT_PRINTABLE_ASCII.test(name) ? name : name.toLowerCase());
};

/**
 * Options for what reads the day a `Date` stands for: {@link dayOf}, `dateRange()` and the checks against today,
 * `todayOrFuture()`, `todayOrPast()`, `beforeToday()` and `afterToday()`.
 */
export type DayOptions = {
  /**
   * The IANA time zone a moment's day is read in, such as `'America/Chicago'`, and today, by the checks against
   * today; where the check runs when not given. A `Date` at midnight UTC is that day in every time zone, so it needs
   * none. On a server, give every check that reads a day, and `dayOf()`, the same time zone: one left without it reads
   * the server's day, with no error. A name that isn't an IANA time zone `Intl` knows throws a `RangeError`, and so
   * does an offset, such as `'+05:30'`, which `Intl` takes too. Node also takes some older ICU names, such as `'IST'`,
   * which Bun refuses, so pass an IANA name, as `Intl.DateTimeFormat().resolvedOptions().timeZone` gives.
   */
  timeZone?: string | undefined;
};

/**
 * What reads a moment's day by `options`: in its time zone ({@link dayReaderIn}), or where the check runs
 * ({@link localDayNumber}) when it gives none.
 *
 * Not part of the package's API.
 *
 * @param name - The name of the function that reads the day, for the error
 * @param options - The options it was given
 * @returns What reads a moment's day
 * @throws {RangeError} When the time zone isn't an IANA time zone `Intl` knows, or is an offset
 */
export const dayReaderFor = (name: string, options: DayOptions | undefined): ReadsDay => {
  const timeZone = options?.timeZone;
  if (timeZone === undefined) return localDayNumber;
  const reader = dayReaderIn(timeZone);
  if (reader === undefined) throw new RangeError(`${name}() takes an IANA time zone, such as 'America/Chicago'`);
  return reader;
};

/**
 * The day a `Date` stands for, as whole days since 1970-01-01: a `Date` at exactly midnight UTC is that day, as
 * `parseDate('2024-03-15')` and a date input's `valueAsDate` make one, and any other `Date` is a moment, whose day is
 * the one `localDay` reads. `NaN` for an invalid date and anything that is no `Date`. `localDay` has no default, so
 * every function that reads a day says where, as {@link dayReaderFor} gives it.
 *
 * Not part of the package's API.
 *
 * @param value - The value to read
 * @param localDay - What reads a moment's day
 * @returns The day, or `NaN`
 */
export const dayNumberOf = (value: unknown, localDay: ReadsDay): number => {
  const time = timeOf(value);
  // NaN fails it
  return time % MS_PER_DAY === 0 ? time / MS_PER_DAY : localDay(time);
};

/**
 * The day a `Date` ({@link isDate}) stands for, as `YYYY-MM-DD`, or `undefined` for an invalid date and anything that
 * is no `Date`. A `Date` at exactly midnight UTC is that day, wherever it is read: the `Date` that `parseDate()` makes
 * of `'2024-03-15'`, a date input's `valueAsDate`, and either of them back from JSON. Any other `Date` is a moment, and
 * its day is the local one where the check runs: `new Date(2024, 2, 15)`, a date library's `toDate()`, or now. A moment
 * that falls exactly on midnight UTC is read as that day: west of UTC, that is a local time on the day before, such as
 * 7pm in New York in winter (8pm in summer), so it is read as the next day.
 *
 * Given a time zone, `options.timeZone`, a moment's day is read there instead, through `Intl`: a server reads the day
 * the user picked of a moment a browser sent, such as a date picker's `toDate()`, with the user's time zone, the one
 * it gives the checks that read a day ({@link DayOptions}). A name that isn't an IANA time zone `Intl` knows, or an
 * offset, throws a `RangeError`, whatever the value.
 *
 * The time is read as {@link timeOf} reads it, so none of the value's own code runs. A moment's local day is read from a
 * date made of its time by the `Date` in effect, so a double that sets the time zone, such as timezone-mock, sets it,
 * and under a double that makes no date of the time, or whose dates can't say their day, a moment's day is its UTC
 * day. `dateRange()` and the day checks, `todayOrFuture()`, `todayOrPast()`, `beforeToday()` and `afterToday()`,
 * compare days read the same way, and `@railway-ts/use-form` gives a date input its value with it.
 *
 * @example
 * dayOf(new Date('2024-03-15'));           // '2024-03-15', in every time zone
 * dayOf(new Date(2024, 2, 15));            // '2024-03-15', in every time zone
 * dayOf(new Date('2024-03-15T20:00:00Z')); // '2024-03-15' in Chicago, '2024-03-16' in Tokyo
 * dayOf(new Date('2024-03-14T15:00:00Z'), { timeZone: 'Asia/Tokyo' }); // '2024-03-15', wherever it runs
 * dayOf(new Date('nope'));                 // undefined
 * dayOf('2024-03-15');                     // undefined: a string is no Date
 *
 * @param value - The value to read
 * @param options - The time zone a moment's day is read in; where it runs when not given
 * @returns The day, or `undefined`
 * @throws {RangeError} When `options.timeZone` isn't an IANA time zone `Intl` knows, or is an offset
 */
export function dayOf(value: unknown, options?: DayOptions): string | undefined;
/**
 * The day a `Date` stands for, as {@link dayOf} reads it, with the value alone. This signature comes last because
 * TypeScript infers from an overloaded function's last signature, as `flow()`, a wrapper or `Parameters` do: there
 * `dayOf` has the type it had before it took a time zone, so a composed or wrapped `dayOf` handed to `map()` takes the
 * value alone. At run time whatever is passed second is read as options: an index has no `timeZone`, and the day is
 * read where it runs.
 *
 * @param value - The value to read
 * @returns The day, or `undefined`
 */
export function dayOf(value: unknown): string | undefined;
export function dayOf(
  value: unknown,
  // A default, not an optional parameter, so that dayOf.length is 1, as before it took options
  // eslint-disable-next-line unicorn/no-useless-undefined
  options: DayOptions | undefined = undefined,
): string | undefined {
  const days = dayNumberOf(value, dayReaderFor('dayOf', options));
  return Number.isNaN(days) ? undefined : dayText(days);
}
