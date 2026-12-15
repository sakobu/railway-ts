---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.15.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.15.
- **What pipelines 0.15 changes for a form with a railway schema:** `dateRange()` and `dayOf()` take the time zone a moment's day is read in, as the day checks do. A form's checks read days in the browser, so nothing changes there; a server that checks the same schema can give every check that reads a day the user's time zone.
- **Fixed:** a `DOMException` from another realm in a form's values, or a subclass of it that sets a type tag of its own, such as Node's `QuotaExceededError`, is an `Error` when the form compares values, as pipelines reads one. A real one holds its message in a getter on its prototype, so it compares as before. Since the prototype chain of two class instances that are no `Error` is now looked up, comparing them costs within 14 ns of 0.22.0 when they hold fields, and 26–38 ns more under Node and 6–27 ns more under Bun when they hold none, measured on one Mac in three sessions; with three classes above them, 67–76 ns more under Node and 7–40 ns more under Bun, in the two sessions that measured it. Each figure is the range of the sessions' medians.
- **Size:** use-form takes 12.44 kB. The two packages take 23.17 kB together, where they took 22.84 kB, and their limit rises to 24 kB.
