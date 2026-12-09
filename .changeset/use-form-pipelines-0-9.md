---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.9, where a schema says what it is made of when it is asked, by the rule it runs by.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.9.
- What pipelines 0.9 changes for a form with a railway schema:
  - A write to a field added to the record of an `object()` after it was built is taken, as the schema checks it. Before, it was refused.
  - A write to a field or a variant written as a getter that gives no validator, or below it, is refused, as the schema skips its key when it runs. Before, it was not refused.
  - While a getter in the record of an `object()`, or in the variants of a `discriminatedUnion()`, throws, nothing below it is refused, and the form doesn't take what it holds from the schema: a parent a write needs below it is made from the next key. Before, the fields and the variants it could read still counted.
  - A write reads every getter of each object on its path, not only the one its path goes through, and `setValues` asks once for each key it is given.
- The form reads at most 100,000 for a path as it walks a schema, counted by `partsOf` as it reads (`PartsBudget`): one for each validator it asks, one for each index of a list an ask reads, and one for each key of a record an ask reads, every key `Object.keys` gives. It asks each validator once at a key, however many ways lead to it there: each one the key is taken below, and each one reached from it without taking a key, what `required()`, `optional()`, `emptyAsOptional()` or a `withParts` wrapper wraps, a chain's first step, a union's member and a discriminated union's variant. For `setFieldValue`, it takes the keys in order, every validator at one key before any at the next, so past the 100,000 it says nothing from the key it stopped at on, and each key before says what its parent is. For each key `setValues` is given, it goes depth first and stops at the first field it finds. A union of 900 objects of 99 fields is read whole at a key when the rest of the path reads little, and one of 1,000 is not. So its walk ends, having read no more than that, for a schema that comes to name itself after it is built, such as a union whose list builds new unions of itself each time it is read, however many, and the walk takes no call frame for a key of the path, nor for a union nested in another. A validator built by another copy of `@railway-ts/pipelines`, as a second install of it builds, reads its own list or record by that copy's code, which the count doesn't reach.
