---
'@railway-ts/use-form': patch
---

**Docs:** three examples (GETTING_STARTED's dynamic list, and two in RECIPES) now write `required(chain(string(), email()))`, as the others do: `email()` checks a string, so `required(email())` failed to type-check (TS2769).
