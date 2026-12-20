---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.18.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.18.
- **What pipelines 0.18 changes for a form with a railway schema:**
  - a `union()` that fails reports the errors of the members the values fit, so the form shows the errors of the member meant: under a union of a circle and a square tagged by `kind`, `{ kind: 'circle', radius: 'big' }` shows `radius: Must be a number`, where it showed `radius: Unexpected field: 'radius'`, `kind: Value must be 'square'` and `side: Must be a number`. Values no member fits show one error for each place, saying what was expected there, such as `kind: Value must be one of: circle, square` or `Expected a string or a number`, or the union's new `message`: the fields of the members the values matched furthest, so a card-or-bank union given `{ method: 'card', network: 'amex' }` shows `network` alone, and a union set aside inside another shows its own `message` and `errorPrefix`;
  - `discriminatedUnion()` shows `Value must be one of: text, image` at its field for a tag that names no variant, is missing or is no string, where it showed `Invalid discriminant value for 'type': 'video'` or `Missing or invalid discriminant field 'type'`, and its `fallbackMessage` as given, now for a missing tag or one that is no string too;
  - `integer()`, `finite()`, `isoDate()`, `dateRange()`, `pastDate()`, `futureDate()`, `todayOrFuture()`, `todayOrPast()`, `beforeToday()`, `afterToday()`, `matches()` and `oneOf()` of primitives say what they take, as `string()` does, so the form refuses a write below such a field and logs it, such as `setFieldValue('startDate.x', 1)` for a `dateRange()` field, which 0.25 stored;
  - a schema can name itself through `lazy()`, which the form reads through as it reads a getter.
- **Cost**, against 0.25.0 with pipelines 0.17.1, under Node 26 and Bun 1.4, in three runs (medians): a keystroke, a `setValues`, a submit and a render of typical forms cost at most 0.9% more under Node, and a live write in a form of 500 rows 15% less; at most 0.6% more under Bun, but for a live write in a form of 60 fields, +3.6% (20.2 µs, where it took 19.5; best against best +1.0%), and mounting and unmounting a form, +3.1% (31.0 µs, where it took 30.1; best against best +2.5%), which eleven runs of an earlier build of this release measured at +0.1% (median).
- **Size:** use-form takes 13.38 kB, as before. The two packages take 29.81 kB together, where they took 25.11 kB, under a limit raised from 26 to 30 kB.
