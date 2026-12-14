---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.13.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.13.
- **What pipelines 0.13 changes for a form with a railway schema:**
  - `parseDate()` fails text that isn't one of the forms it reads: a day, an ISO datetime, or what a `Date` writes of itself. So a text field that holds `'12/14/2026'` or `'Dec 14, 2026'` fails, where the engine read it. A date input's text and a `datetime-local` input's text pass as before.
  - A message given to `date()`, `parseBigInt()` or `stringEnum()` shows for every failure.
- **The date-field recipe** names the new day checks, `todayOrPast()`, `beforeToday()` and `afterToday()`, for a field that holds a day. `pastDate()` and `futureDate()` compare moments, so `pastDate()` took tomorrow's date as past from 6pm in Chicago in winter ([Date Fields and Date Pickers](https://github.com/sakobu/railway-ts/blob/main/packages/use-form/docs/RECIPES.md#date-fields-and-date-pickers)).
- **Size:** the two packages take 22.25 kB together, where they took 21.49 kB. The limit goes from 22 kB to 23 kB.
