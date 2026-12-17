---
'@railway-ts/pipelines': patch
---

**Fixed:** a `union()` whose members reach the same part of a value, as the members of a tree or an expression written with `union()` reach its children, checked that part once for each member that reached it, at every level. A member whose tag doesn't match still checks the children, since `object()` reports every field, so the time doubled with each level, for a value that passes as for one that fails, and for a value that fails the errors did too. Now, in one run (a call of `validate()`, `validateAndFormatResult()`, `is()`, a Standard Schema's `validate`, or of the union itself outside them), a union that another union's members reach again for the same object at the same path gives the answer it gave there, without trying its members again, and a failing union lists each error once: the time a value takes grows with its size, not with each level. Runs at the same time keep their answers apart, and a run's answers go when it ends.

**What you may see change:**

- In one run, a union that another union's members reach again for the same object at the same path doesn't call its members' predicates, transforms or getters again.
- A failing union lists an error that two of its members report through the same part of the value once, where it listed it for each.
- A union built anew each time it is read, as by a getter that returns `union([...])`, is a new union each time, so it is tried again: build it once and name it. A validator of your own that calls a union after an `await` starts a new run.

**Cost**, against 0.17.0 under Node 26 and Bun 1.4, two runs each:

- Validating with no union: within noise (−4% to +5%).
- A union of strings and numbers: 17–29% less under Node, −6% to +21% under Bun.
- A union of three objects called on its own: 1–14% more under Node, 5–25% more under Bun, the most where no member passes.
- Inside `validate()`, a list of unions: 50 rows 0% under Node and +7% under Bun, 10,000 fresh rows +2% and +4–5%.
- Unions inside a union, as in a tree that passes, 20 levels deep: 11–14% more under Node, 25–35% more under Bun.

**Size:** `schema` 9.88 kB (from 9.5 kB); the two packages take 25.12 kB, and their limit goes from 25 to 26 kB.
