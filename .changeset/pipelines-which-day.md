---
'@railway-ts/pipelines': minor
---

`dayOf()`, `todayOrFuture()` and `dateRange()` read the day a `Date` stands for by one rule: a `Date` at midnight UTC is that day in every time zone, and any other `Date` is a moment, whose day is the local one. Fixes #103 and #110.

- **Breaking:** `dayOf()` gives the day by that rule. Before, it gave every `Date`'s UTC day, so a `Date` made in local time, such as `new Date(2024, 2, 15)`, was the day before east of UTC. `parseDate('2024-03-15')` still makes a `Date` at midnight UTC, which every time zone now reads as that day.
- **Breaking:** `todayOrFuture()` compares days. Before, it took a value from local midnight on, so `chain(parseDate(), todayOrFuture())` refused today's date west of UTC, where its midnight UTC falls the evening before.
- **Breaking:** `dateRange()` compares days, both included, and its default message names those days. Before, it compared times, so a `max` given as a day took only that day's first moment, and the message named the bounds' UTC days.
- `todayOrFuture()` takes the IANA time zone to read today and a moment's day in, as `todayOrFuture(message, { timeZone: 'America/Chicago' })`, so a server can check what a browser sent by the user's today. A name that isn't an IANA time zone `Intl` knows throws a `RangeError` as the validator is built, and so does an offset, such as `'+05:30'`, which `Intl` takes too. Node also takes some older ICU names, such as `'IST'`, which Bun refuses, so pass an IANA name, as `Intl.DateTimeFormat().resolvedOptions().timeZone` gives. The new type `TodayOrFutureOptions` describes the option. `dateRange()` and `dayOf()` take no time zone: they read a moment's day where they run, so a server should be sent days, which every check reads the same everywhere.
- The rule's blind spot: a moment that falls exactly on midnight UTC is read as that day. West of UTC that is a local time on the day before, such as 7pm in New York in winter, so it is read as the next day. The docs name such times, and say to check a field that holds a date and a time with `pastDate()` and `futureDate()`.
- Under a test double that replaces `Date`, a moment's local day is read with the `getFullYear`, `getMonth` and `getDate` of a date the double makes, where before `todayOrFuture()` needed `setHours`. Under a double that makes no date of a moment's time, or whose dates lack them or give no number, a moment's day is its UTC day, as every `Date`'s was before.
- The schema module takes 7.17 kB minified and brotli-compressed, where 0.10.0 takes 6.84 kB measured the same way.
