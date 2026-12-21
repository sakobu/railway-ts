---
'@railway-ts/use-form': patch
---

**Docs:** three examples (GETTING_STARTED's dynamic list, and two in RECIPES) write `required(chain(string(), email()))`, as the other examples do: `email()` checks a string, so wrapping it in `required()` alone failed to type-check (TS2769). UPGRADING's note on a write below a check of one value takes an example that type-checks, `tags: required(array(oneOf(['a', 'b'])))`, where it showed `required(dateRange(from, to))`, which doesn't, and says that of a chain the form reads the first step only.
