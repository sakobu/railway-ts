---
'@railway-ts/pipelines': patch
---

Two things 0.7.0 changed about the functions the schema entry returns are put back.

- No validator is a function named `run`. Under Node, the validators built by `literal`, `stringEnum`, `object`, `required`, `optional`, `emptyAsOptional`, `array`, `tuple`, `tupleOf`, `union`, `discriminatedUnion`, `chain`, `chainAsync` and `withParts` were, and so was the validator `partsOf` gives for a field that is a getter. Each has an empty `name` again, as in 0.6.1. Fixes #79.
- A validator built by `withParts` has a length of 1, as every other validator has. So have `stringEnum()`, which is built with it, and the validator `partsOf` gives for a field that is a getter. They had a length of 2, so `curry(stringEnum([...]))('admin')` returned a function waiting for a second argument. Fixes #78.

No validation result changes, and the function `withParts` wraps is called with the value and the path as before.

One call that worked in 0.7.0 alone throws again: `curry(v)(value)(path)` for a validator `v` built by `stringEnum()` or `withParts()`. As for every other validator, and as in 0.6.1, `curry(v)(value)` already returns the result. `curry`'s types still ask for the second call: #81.
