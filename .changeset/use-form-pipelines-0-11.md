---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.11. A date input shows the day a `Date` stands for. Fixes #118.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.11.
- **Breaking:** a date input shows the day pipelines' `dayOf()` reads: a `Date` at midnight UTC, such as `parseDate()` makes of the input's text, is that day in every time zone, and any other `Date`, such as `new Date(2024, 2, 15)` or `new Date()`, is its local day. Before, it showed every `Date`'s UTC day: east of UTC, the day before for a `Date` made in local time, and west of UTC, the next day for one made in the evening, so `new Date()` at 21:30 on 15 March in New York showed the 16th. A form rendered on a server shows such a moment as the server's day until the browser renders it, where before both showed its UTC day.
- What pipelines 0.11 changes for a form with a railway schema: `todayOrFuture()` and `dateRange()` compare days read the same way, and `todayOrFuture()` takes the time zone to read today and a moment's day in. The form asks the schema as before.
- The recipes show a date input and a date picker: a dayjs or Luxon value goes in as the `Date` a native date input gives. Fixes #107.
