---
'@railway-ts/pipelines': minor
---

The date validators, `enumValue()` and `toStandardSchema()` hold to what their docs say, and importing one validator costs what it did before 0.7.0, near enough. Fixes #94, #95, #96 and #77.

- **Breaking:** an invalid date fails `dateRange()`, `pastDate()`, `futureDate()` and `todayOrFuture()`, with each one's message. Before, a comparison with an invalid date was false, so each of them passed it.
- **Breaking:** a value that is no `Date` fails the same four, as their types say: a timestamp, a date string, or a date library's value such as a dayjs or Luxon one. Before, called with no `date()` before them, they compared a number or such a value as a time, and passed any string. Convert a date library's value first, with `toDate()` for dayjs or `toJSDate()` for Luxon.
- **Breaking:** `dateRange()` throws a `TypeError` as it is built when a bound is no valid `Date`, with a message given or not: `dateRange() takes a valid Date as min`, or `as max`. Before, without a message it threw the `RangeError` of `toISOString()`, and with one it built and checked nothing past that bound. A `Date` from another realm is a valid bound. It still reads its bounds each time it checks, and a bound made invalid after it was built fails every date.
- **Breaking:** `todayOrFuture()` reads today each time it checks. Before, it worked out today's midnight as it was built, so a schema built when a module loads took yesterday's dates from the first midnight on.
- **Breaking:** `enumValue()` of a numeric enum takes its values only, as `parseEnum()` reads the enum: a name such as `'Low'` fails, whatever `excludedValues` holds, and the default message lists the values only. Before, the names passed, typed as the enum. A string enum works as before.
- Fixed: `toStandardSchema()`'s `validate()` never throws, and the promise it returns for an async validator never rejects. A thrown value whose message can't be made without a throw of its own, such as an object with no prototype, one whose `toString` throws or a revoked `Proxy`, gives one issue with the message `Validator threw a value that can't be made a string`.
- Importing a validator that checks one value alone, such as `import { string }`, costs 198 B minified and brotli-compressed, where 0.9.0 took 1,168 B and 0.6.1 157 B: such a validator no longer brings the code that reads parts into a bundle. A bundle that uses no validator leaves out the shared value part. The schema module as a whole takes 6.03 kB, where 0.9.0 took 5.88 kB.
