---
'@railway-ts/pipelines': minor
---

A schema says what it is made of.

- `partsOf(validator)` returns which combinator built a validator and the validators it was given: `object` its fields and whether it is strict, `array` its item, `tuple` its items, `tupleOf` its item and its length, `union` its members, `discriminatedUnion` its field and variants, `required`, `optional` and `emptyAsOptional` the validator they wrap, `chain` and `chainAsync` their steps. A validator that checks one value, such as `string()` or `parseNumber()`, says `{ kind: 'value' }`. A rule such as `minLength()`, `parseJSON()` and a validator of your own say nothing, and `partsOf` returns `undefined`.
- `withParts(validator, parts)` is a combinator for a function of your own: it returns a new validator that runs the one it was given and says `parts`. A function around a schema, such as a debounced one, says nothing, and `withParts(debounce(userSchema, 300), { kind: 'wrapper', inner: userSchema })` says it holds what the schema holds. It takes any validator and never throws.
- A validator is still a plain function and runs as before. What it says is under a symbol key, so `Object.keys`, spread and `JSON.stringify` don't see it.
- New type: `SchemaParts`.
