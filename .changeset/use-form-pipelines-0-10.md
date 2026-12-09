---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.10.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.10.
- What pipelines 0.10 changes for a form with a railway schema: an invalid date fails `dateRange()`, `pastDate()`, `futureDate()` and `todayOrFuture()`, and so does a value that is no `Date`, such as the string of a date input with no `parseDate()` before them; `todayOrFuture()` reads today each time it checks; `date()` and `parseDate()` take a `Date` from another realm; `enumValue()` of a numeric enum fails the enum's names; `parseEnum()` takes every member, whatever its name, and the name of a numeric member that is no integer, such as a select's `'Half'` of `Half = 0.5`, gives its value; and `dateRange()` throws as it is built when a bound is no valid date. The form asks the schema as before.
- Fixed: the form tells a `Date` and reads its time as the schema does, with pipelines' new `isDate()`, `timeOf()` and `dayOf()`. A date input shows a `Date` from another realm, or one made under a clock fake that replaces `Date`, as its day, where it showed the date's JSON. Two such dates of the same time are equal, so `isDirty` stays false and a record that holds them is no new version of `initialValues`, where they differed. A `Date` whose own `getTime` or `toISOString` throws is read by the time it holds, where the form threw.
