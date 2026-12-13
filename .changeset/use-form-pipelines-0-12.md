---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.12.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.12.
- What pipelines 0.12 changes for a form with a railway schema: a select left on an empty option fails `parseEnum()` of a numeric enum, where it gave the member whose value is 0, and so does an option whose value spells a member's number another way, such as `value="01"`; an empty or blank field fails `parseBigInt()`, where it gave `0n`; `parseNumber()` fails `NaN`; `parseDate()` fails an invalid `Date`; and `parseISODate()` reads a day, as `YYYY-MM-DD` or as its `Date`'s JSON (`'…T00:00:00.000Z'`, which a form's own values send), so any other moment fails it: read a moment with the new `parseISODateTime()`, and send a day as `YYYY-MM-DD`, since a day written as local midnight with its offset is read by `parseISODateTime()` as that moment. An optional field whose empty option or empty input means none now fails too: wrap its parser in `emptyAsOptional()`, as in `optional(emptyAsOptional(parseEnum(Level)))`. The form asks the schema as before.
- The date-picker recipe stores an invalid `Date` for a date whose parts are all filled in but name no day, such as 02/30, so the field says "Must be a valid date", where it said "Field is required". A date with a part left empty still says "Field is required": MUI X gives `null` for it ([Date Fields and Date Pickers](https://github.com/sakobu/railway-ts/blob/main/packages/use-form/docs/RECIPES.md#date-fields-and-date-pickers)).
