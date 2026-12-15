---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.14.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.14.
- **What pipelines 0.14 changes for a form with a railway schema:**
  - The default message of `oneOf()` and `stringEnum()` is made when a value fails, from the list as it is then: options added to the list after the schema is built are named, each value once, and an empty list gives `No value is allowed`. `dateRange()` names its bounds as they are when a value fails.
  - `stringEnum()` throws a `TypeError` as the schema is built when it is given no list.
  - A schema's validator that answers with a promise of another realm, or any other thenable, is awaited, as a field validator's already was.
- **Size:** the two packages take 22.86 kB together, where they took 22.35 kB, under the 23 kB limit.
