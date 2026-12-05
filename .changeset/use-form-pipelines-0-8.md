---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.8, where `object()` takes a record only. The form looks inside what `object()` reads.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.8. It asks pipelines' `isPlainObject` what a plain object is, where it had a test of its own, so the form and the schema give one answer.
  - The two tests differ for one value: a list whose prototype was set to `null` or to a root object, such as `Object.prototype`. `setValues` took such a list for a plain object: it merged it into the object before it, and looked inside it for keys the schema has no field for. It is a list now: it replaces the value before it, and is stored as given.
- **Breaking:** the form looks inside what `object()` reads by key, pipelines' `isObjectRecord`: a plain object, and a class instance with fields of its own, as well as a list. Before, it looked inside any object with fields of its own but a `Date`, `RegExp`, `Map`, `Set`, `WeakMap`, `WeakSet`, typed array or `Blob` of this realm. An `Error`, a value with a type tag of its own, a `String` object, an `arguments` object and a `Date` from another realm are one value now, whatever fields they hold: they compare by identity, `setValues` replaces them, and the form lists no field inside them.
- What pipelines 0.8 changes for a form with a railway schema:
  - A write of an all-digit key under a parent the values don't hold, where the schema doesn't say what that parent is, creates the parent as a list, as before. The submit then fails with `Expected an object` at the parent. Before, it passed, because `object()` read the keys of a list. The schema doesn't say what the parent is when it is a function of your own without `withParts`, and when a part on the way to the parent says nothing: a chain whose first step is `parseJSON()`, or a field that is a function of your own. Give such an object an initial value. A railway schema that says the parent is an object creates an object, as before.
  - A field named `__proto__` that the schema declares reaches `onSubmit` when it was written with `setFieldValue`. Before, `object()` dropped it. `setValues` still ignores a key named `__proto__` in what it is given.
