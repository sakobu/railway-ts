---
'@railway-ts/pipelines': minor
---

The parsers fail what their messages say fails, `isoDate()`, `isoDateTime()` and `parseISODate()` read a date with calendar arithmetic, the same in every time zone and under any test double of `Date`, and the new `parseISODateTime()` reads a moment. Fixes #108, #114, #115, #109, #117 and #121.

- **Breaking:** `parseEnum()` of a numeric enum takes a member's value only as `String()` writes it, such as `'1'` or `'0.5'`. An empty or blank string fails, so a select left on an empty option fails, under `required()` too: before, it gave the member whose value is 0. So does any other way to write a member's number, such as `' 1 '`, `'1.0'`, `'+1'`, `'0x1'` or `'1e0'`. A member's name, in any case, gives its value as before.
- **Breaking:** `parseEnum()` and `enumValue()` give the member's own value: `-0` gives the member `0`. `NaN` still finds a member whose value is `NaN`.
- **Breaking:** `parseNumber()` fails `NaN`, as it fails the string `'NaN'` and as `number()` fails it, so a number input's `valueAsNumber` left empty fails. `Infinity` still passes, as `number()` passes it.
- **Breaking:** `parseBigInt()` fails an empty or blank string, as `parseNumber()` fails one. Before, it gave `0n`.
- **Breaking:** `parseDate()` fails an invalid `Date`, as it fails the same input as a string.
- **Breaking:** `parseISODate()` takes `YYYY-MM-DD` only, which gives that day at midnight UTC, the same in every time zone. A datetime fails: before, it was checked by its UTC day, so one with no zone passed or failed by the machine's time zone, and a day that a date library writes as local midnight with its offset east of UTC failed. A response schema that decodes a timestamp, or a `Date` sent as JSON, with `parseISODate()`, as the docs advised, moves to `parseISODateTime()`. Text before or after the day fails too.
- New: `parseISODateTime()` reads an ISO datetime that names its zone, `Z` or `±HH:mm`, as JSON writes a `Date` and Postgres, Supabase or Python's `isoformat()` write a timestamp, into that moment, the same in every time zone. A datetime that names no zone fails, and so does a day alone.
- Fixed: `isoDate()` and `isoDateTime()` check a day with calendar arithmetic and make no `Date`, so a mock of `toISOString`, as tests that freeze a printed date set, no longer makes them reject every valid date. They take what they took.
- `enumValue()` and `parseEnum()` read an enum key by key, so that each member keeps the enum's type without a cast. Under Node, an `enumValue()` check takes 66 ns for a string enum of three members, where 0.11.0 takes 45 ns, and 1.4 µs for a numeric enum of twenty, where it takes 0.84 µs; under Bun it costs what it did. A `parseEnum()` check costs what it did, or less.
- The schema module takes 7.3 kB minified and brotli-compressed, where 0.11.0 takes 7.17 kB.
