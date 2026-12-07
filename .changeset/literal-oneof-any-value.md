---
'@railway-ts/pipelines': patch
---

`literal()` and `oneOf()` build for any value, `literal(NaN)` accepts `NaN`, and `parseString()` no longer throws.

- Fixed: `literal(NaN)` accepts `NaN`, as `oneOf([NaN])` does. Before, it accepted no value, since `NaN` is not equal to itself. `0` and `-0` still match each other. Fixes #86.
- Fixed: `literal()` and `oneOf()` build for any value. Before, their default message turned each value into a string, which threw as the schema was built for an object without a prototype, such as `Object.create(null)`, for one whose `toString` throws, and, in `oneOf()`, for any symbol. Fixes #87.
- Fixed: `parseString()` fails a value that `String()` can't convert with its message (`Must be convertible to string` by default). Before, it threw while validating: for JSON such as `{"toString":1}`, a list holding such an object, an object without a prototype, and one whose `toString` throws.
- The default message of `literal()` and `oneOf()` names a primitive as before. A record (`isObjectRecord`: a plain object, or an instance of a class that sets no type tag of its own) is named by the string `String()` gives it, as before: `oneOf([RED, GREEN])` of a `Color` class whose `toString` returns its name says `Value must be one of: RED, GREEN`. A record that `String()` can't convert, or whose string is empty or a type tag such as `[object Object]`, any other object, a list and a function are named `the expected object` or `the expected function`. Before, `literal([])` said `Value must be ''`, `literal({})` said `Value must be '[object Object]'`, a function's message printed its source, and a `Date`, a `URL`, an `Error`, a `RegExp` or an instance of a class with a type tag of its own was named by its string. In `oneOf()`, `null`, `undefined` and a hole in the list are named too: `oneOf([null, undefined])` said `Value must be one of: , `.
- Under Node, building a `literal()` or a `oneOf()` takes up to about 30 ns longer for each record it names, whose string is read once, and `literal()` of a primitive about 10 ns longer. `oneOf()` of strings or numbers builds faster than in 0.8.0. Validating costs the same.
