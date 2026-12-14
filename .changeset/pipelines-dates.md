---
'@railway-ts/pipelines': minor
---

Dates that passed when they shouldn't now fail: `parseDate()` reads text the same way in every engine, and three new checks compare a day with today, where `pastDate()` and `futureDate()` compare the moment midnight UTC. A message given to `date()`, `parseBigInt()` or `stringEnum()` now covers every failure. Fixes #126, #133, #122, #134 and #129.

- **Breaking:** `parseDate()` reads text with calendar arithmetic, the same in every engine and time zone, and only in these forms:
  - a day, `YYYY-MM-DD`: midnight UTC, as before;
  - an ISO datetime, with seconds, a fraction of them and a zone each optional: that moment, or, with no zone, local time, as before. The zone is `Z`, `±HH:mm`, or `±HHmm` as Python's `strftime('%z')` and PHP's `DATE_ISO8601` write it;
  - a year of a sign and six digits, as `toISOString()` writes one;
  - what `toString()` and `toUTCString()` write.

  Any other text fails, where the engine read it: `'nope 1'` and `'1'` gave 1 January 2001, `'01/02/2026'` gave 2 January, and `'2026-02-30'` gave 2 March under Node, where Safari's engine failed it. So do:
  - a year or a month alone (`'2026-12'`, as a month input gives it);
  - a space in place of the `T` (`'2026-12-14 19:30:00'`);
  - lowercase letters, and text around the date;
  - every typed or local form, such as `'May 15 2021'`.

  Read those with a date library and pass the `Date`. Under a test double of `Date` that reads text its own way, as timezone-mock's does, a day or a moment is now made from its time, so it is the one written.

- **Breaking:** a message given to `date()`, `parseBigInt()` or `stringEnum()` is used for every failure:
  - an invalid date, which gave `'Invalid Date'`;
  - a number that is no integer, which gave `'Cannot convert non-integer number to BigInt'`;
  - a value that is no string, which gave `'Value must be a string'`.

  With no message, each failure keeps its default.

- **New:** `todayOrPast()`, `beforeToday()` and `afterToday()` compare a day with today, as `todayOrFuture()` does, in every time zone at any hour, and take its `timeZone` option. Check a day field with them. `pastDate()` and `futureDate()` compare moments:
  - `chain(parseDate(), pastDate())`, which the docs gave for a birth date, took tomorrow's date from 6pm in Chicago in winter;
  - `futureDate()` took today's date until 9am in Tokyo.

  The four share one options type, `TodayOptions`. `TodayOrFutureOptions` stays as an alias of it.

- **Fixed:** a test double of `Date` that holds a time past what a `Date` holds, ±8.64e15 ms, such as `Infinity`, holds an invalid date. `timeOf()` gives `NaN` for it, so every check fails it, `dateRange()` throws for it as a bound, and `dayOf()` gives `undefined`.
- **Cost,** measured on 1,024 different texts of each form against 0.12.0, under Node 26 and Bun 1.4:
  - `parseDate()` of a day takes 0.12 to 0.17 µs, where 0.12.0 took 0.08 to 0.09 µs;
  - of a datetime that names its zone, or what `toUTCString()` writes, it takes 0.21 to 0.35 µs, where 0.12.0 took 0.11 to 0.22 µs;
  - of a datetime that names no zone, it takes 0.39 to 0.52 µs, where 0.12.0 took 0.1 to 0.18 µs, since the engine still reads its local time;
  - `parseISODate()`, `parseISODateTime()` and `isoDate()` take 25 to 42% less: 0.11 to 0.16 µs for a day.
- **Size:** the schema module takes 8.23 kB minified and brotli-compressed, where 0.12.0 takes 7.39 kB.
