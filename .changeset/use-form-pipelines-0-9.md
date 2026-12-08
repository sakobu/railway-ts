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
- The form follows at most 100 wrappers and chains in a row as it asks a schema (`required()`, `optional()`, `emptyAsOptional()`, `withParts` wrappers and chains), and says nothing past them. So its walk ends for parts given to `withParts` that come to name themselves after the validator is built.
