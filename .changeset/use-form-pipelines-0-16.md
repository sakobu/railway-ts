---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.16.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.16.
- **What pipelines 0.16 changes for a form with a railway schema:**
  - an object's, a list's and a tuple's errors come in schema order whether a field's check answers now or later, so the form's errors are the same for a sync and an async check. When two fields report at one path, which only a validator that ignores its `path` does, the form, which keeps the last error listed for a path, shows the later one in schema order, where it showed the one that settled last;
  - `chain()`, `refine()`, `refineAt()` and `when()` wait for a step or a predicate that answers later, such as a lookup, so a field check written with them is async where it silently passed;
  - `unique()` waits for a key that answers later. Its types call a list check whose key's type fits a promise, such as `unknown`, one that may answer later, and so a schema holding it.
- **Size:** use-form takes 12.44 kB. The two packages take 23.61 kB together, where they took 23.17 kB, under their 24 kB limit.
