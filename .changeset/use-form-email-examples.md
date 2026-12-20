---
'@railway-ts/use-form': patch
---

**Docs:** three examples (GETTING_STARTED's dynamic list, and two in RECIPES) write `required(chain(string(), email()))`, as the other examples do: `email()` checks a string, so wrapping it in `required()` alone failed to type-check (TS2769). UPGRADING's note on a write below a check of one value says its example, `required(dateRange(from, to))`, is a schema written in JavaScript, and that in one that type-checks, which puts such a check after another step of a chain, the step before it refused the write already.
