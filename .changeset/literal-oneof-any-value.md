---
'@railway-ts/pipelines': patch
---

`literal()` and `oneOf()` build for any value, and `literal(NaN)` accepts `NaN`.

- Fixed: `literal(NaN)` accepts `NaN`, as `oneOf([NaN])` does. Before, it accepted no value, since `NaN` is not equal to itself. `0` and `-0` still match each other. Fixes #86.
- Fixed: `literal()` and `oneOf()` build for any value. Before, their default message turned each value into a string, which threw as the schema was built for an object without a prototype, such as `Object.create(null)`, for one whose `toString` throws, and, in `oneOf()`, for any symbol. Fixes #87.
- Their default message names an object, a list or a function as `the expected object` or `the expected function`, since such a value matches by reference and what it holds doesn't say what passes. Before, `literal([])` said `Value must be ''`, `literal({})` said `Value must be '[object Object]'`, and a function's message printed its source. A primitive is named as before. In `oneOf()`, `null` and `undefined` are named too: `oneOf([null, undefined])` said `Value must be one of: , `. Naming a value runs none of its code.
