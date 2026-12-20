---
'@railway-ts/pipelines': patch
---

**Docs:** API.md's `object` says why a schema that names itself has its type written (TypeScript can't infer a value that names itself, TS7022), and shows every field but the one that names it inferred with `InferSchemaType`; `lazy` and `InferSchemaType` point there, their JSDoc says the same, and the `lazy()` example shows it. The string, number, date and array checks' sections say which check each goes after in a `chain`. The `toStandardSchema` and `refineAtAsync` examples write `required(chain(string(), email()))`: `email()` checks a string, so `required(email())` failed to type-check (TS2769).
