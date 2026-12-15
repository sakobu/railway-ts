---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.15.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.15.
- **What pipelines 0.15 changes for a form with a railway schema:** `dateRange()` and `dayOf()` take the time zone a moment's day is read in, as the day checks do. A form's checks read days in the browser, so nothing changes there; a server that checks the same schema can give every check that reads a day the user's time zone.
- **Fixed:** a `DOMException` from another realm in a form's values is an `Error` when the form compares values, as pipelines reads one. A real one holds its message in a getter on its prototype, so it compares as before.
- **Size:** use-form takes 12.4 kB. The two packages take 23.01 kB together, where they took 22.84 kB, and their limit rises to 24 kB.
