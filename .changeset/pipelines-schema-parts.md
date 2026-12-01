---
'@railway-ts/pipelines': minor
---

A schema says what it is made of.

- `partsOf(validator)` returns what a validator says it is made of, as parts with a `kind`: `object` its fields and whether it is strict, `array` its item (`tupleOf` too, with its `length`), `tuple` its items, `union` its members, `discriminatedUnion` its field and variants, `required`, `optional` and `emptyAsOptional` the validator they wrap, `chain` (`chainAsync` too) its steps. A validator that checks one value, such as `string()`, `parseNumber()` or `literal('a')`, says `{ kind: 'value' }`. These say nothing, and `partsOf` returns `undefined` for them: a rule such as `minLength()`; `parseJSON()`; a `literal()` of an object, an array or a function; `parseString()`; and a validator of your own. So does anything under the key that isn't parts of a kind it knows, with the body that kind has, and a key the function only inherits.
- The `fields` record of an `object` and the `variants` record of a `discriminatedUnion` have no prototype, so `parts.fields[key]` and `key in parts.fields` answer for the schema's own fields only: `parts.fields['constructor']` is `undefined` unless the schema has a field named so.
- `withParts(validator, parts)` is a combinator for a function of your own: it returns a new validator that runs the one it was given and says `parts`. A function around a schema, such as a debounced one, says nothing, and `withParts(debounce(userSchema, 300), { kind: 'wrapper', inner: userSchema })` says it holds what the schema holds. It records the kind and that kind's members, read wherever they live on the object you give it, and nothing else. It takes any validator and throws nothing of its own: given parts that `partsOf` couldn't read back, which the types reject, the validator it returns says nothing, and an error thrown by a getter of the parts you give it reaches you. A `Validator` stays one in its type, and so does an `AsyncValidator`.
- A validator is still a plain function and runs as before. What it says is under a symbol key, so `Object.keys`, spread and `JSON.stringify` don't see it.
- New type: `SchemaParts`.
