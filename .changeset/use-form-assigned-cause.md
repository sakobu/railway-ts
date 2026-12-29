---
'@railway-ts/use-form': patch
---

**Fixed:** comparing two errors whose `cause` was assigned after they were made walked each cause twice, once as what the error carries and once as one of its own fields, so the time doubled with each level of causes. A field an error carries (`cause`, an `AggregateError`'s `errors`, a `SuppressedError`'s `error` and `suppressed`) is now compared once, as what it carries, and left out of the comparison of its own fields. An assigned `cause` now compares like one given to the constructor, where it is not enumerable.
