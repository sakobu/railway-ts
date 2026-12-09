---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.10.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.10.
- What pipelines 0.10 changes for a form with a railway schema: an invalid date fails `dateRange()`, `pastDate()`, `futureDate()` and `todayOrFuture()`, and so does a value that is no `Date`, such as the string of a date input with no `parseDate()` before them; `todayOrFuture()` reads today each time it checks; `date()` and `parseDate()` take a `Date` from another realm; `enumValue()` of a numeric enum fails the enum's names; and `dateRange()` throws as it is built when a bound is no valid date. The form asks the schema as before.
