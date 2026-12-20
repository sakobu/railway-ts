---
'@railway-ts/pipelines': patch
---

**Docs:** a schema that names itself needs its type written, because TypeScript can't infer the type of a value that names itself in its own definition (TS7022). API.md's `object`, `lazy` and `InferSchemaType` now say so, and show how to write only the field that names the schema by hand and infer the rest with `InferSchemaType`. The `lazy()` example shows the same. API.md's `toStandardSchema` example now writes `required(chain(string(), email()))`: `email()` checks a string, so `required(email())` failed to type-check (TS2769).
