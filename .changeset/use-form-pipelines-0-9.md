---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.9, where a schema says what it is made of when it is asked, by the rule it runs by.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.9.
- What pipelines 0.9 changes for a form with a railway schema:
  - A write to a field added to the record of an `object()` after it was built is taken, as the schema checks it. Before, it was refused.
  - A write to a field or a variant written as a getter that gives no validator, or below it, is refused, as the schema skips its key when it runs. Before, it was not refused.
  - While a getter in the record of an object throws, nothing below that object is refused. Before, only what was below the getter's key.
  - A write reads every getter of each object on its path, not only the one its path goes through, and `setValues` asks once for each key it is given.
- The form takes at most 100 steps in a row that take no key as it asks a schema: to what `required()`, `optional()`, `emptyAsOptional()` or a `withParts` wrapper wraps, to a chain's first step, to a union's member and to a discriminated union's variant. Past them it says nothing. So its walk ends for a schema that comes to name itself after it is built, such as a union whose list builds a new union of itself each time it is read.
