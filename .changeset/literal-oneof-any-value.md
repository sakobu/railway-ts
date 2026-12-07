---
'@railway-ts/pipelines': patch
---

`literal()` and `oneOf()` build for any value, `literal(NaN)` accepts `NaN`, and `parseString()` no longer throws.

- Fixed: `literal(NaN)` accepts `NaN`, as `oneOf([NaN])` does. Before, it accepted no value, since `NaN` is not equal to itself. `0` and `-0` still match each other. Fixes #86.
- Fixed: `literal()` and `oneOf()` build for any value. Before, their default message turned each value into a string, which threw as the schema was built for an object without a prototype, such as `Object.create(null)`, for one whose `toString` throws, and, in `oneOf()`, for any symbol. Fixes #87.
- Fixed: `parseString()` fails a value that `String()` can't convert with its message (`Must be convertible to string` by default). Before, it threw a `TypeError` while validating: for JSON such as `{"toString":1}`, a list holding such an object, an object without a prototype, and one whose `toString` throws.
- Their default message names a primitive as before, and a plain object or a class instance with a `toString` of its own by that name, as before: `oneOf([RED, GREEN])` says `Value must be one of: RED, GREEN`. Any other object, a list or a function is named `the expected object` or `the expected function`, since it matches by reference and what it holds doesn't say what passes. Before, `literal([])` said `Value must be ''`, `literal({})` said `Value must be '[object Object]'`, a `Date`'s message printed the date, and a function's printed its source. In `oneOf()`, `null`, `undefined` and a hole in the list are named too: `oneOf([null, undefined])` said `Value must be one of: , `.
