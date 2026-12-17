---
'@railway-ts/pipelines': patch
---

**Fixed:** a `union()` whose members reach the same part of a value, as the members of a tree or an expression written with `union()` reach its children, checked that part once for each member that reached it, at every level. A member whose tag doesn't match still checks the children, since `object()` reports every field, so the time doubled with each level, for a value that passes as for one that fails, and for a value that fails the errors did too. Now, in one run (a call of `validate()`, `validateAndFormatResult()`, `is()`, a Standard Schema's `validate`, or of the union itself outside them), a union reached again for the same object at the same path gives the answer it gave there, without trying its members again, and a failing union lists each error once: the time a value takes grows with its size, not with each level.

**What you may see change:**

- In one run, a union reached again for the same object at the same path doesn't call its members' predicates, transforms or getters again.
- A failing union lists an error that two of its members report through the same part of the value once, where it listed it for each.
- A union built anew each time it is read, as by a getter that returns `union([...])`, is a new union each time, so it is tried again: build it once and name it. A validator of your own that calls a union after an `await` starts a new run.

**Cost**, against 0.17.0 under Node 26 and Bun 1.4, two runs each:

- Validating with no union: within noise (−5% to +12%).
- A union of strings and numbers: 17–32% less under Node, −6% to +13% under Bun.
- A union of three objects called on its own: 0–22% more under Node, 4–31% more under Bun, the most where no member passes.
- Inside `validate()`, 50 rows each a union of three objects: 3–4% more under Node, 11–12% under Bun; a tree of 20 levels that passes: −6% to +4% under Node, +10–11% under Bun.

**Size:** `schema` 9.74 kB (from 9.5 kB); the two packages take 24.95 kB, under their 25 kB limit.
