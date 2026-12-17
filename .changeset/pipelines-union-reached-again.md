---
'@railway-ts/pipelines': patch
---

**Fixed:** a `union()` whose members reach the same part of a value, as the members of a tree or an expression written with `union()` reach its children, checked that part once for each member that reached it, at every level. A member whose tag doesn't match still checks the children, since `object()` reports every field, so the time doubled with each level, for a value that passes as for one that fails, and for a value that fails the errors did too. Now, in one run (a call of `validate()`, `validateAndFormatResult()`, `is()`, a Standard Schema's `validate`, or of the union itself outside them), a union that another union's members reach again for the same object at the same path gives the answer it gave there, without trying its members again, and a failing union lists each error once: the time no longer doubles with each level. A value that passes costs time in proportion to its size; one that fails, to its size times its depth, since each level lists the errors below it. Runs at the same time keep their answers apart, and a run's answers go when it ends.

The same fix is in 0.17.1, for 0.17.

**What you may see change:**

- In one run, a union that another union's members reach again for the same object at the same path doesn't call its members' predicates, transforms or getters again.
- A failing union lists an error that two of its members report through the same part of the value once, where it listed it for each.
- A union built anew each time it is read, as by a getter that returns `union([...])`, is a new union each time, so it is tried again: build it once and name it. A validator of your own that calls a union after an `await` starts a new run.

**Cost**, against 0.16.0 under Node 26 and Bun 1.4, two runs each:

- Validating with no union: within noise (−3% to +10%).
- A union of strings and numbers: 16% less under Node, −8% to +13% under Bun.
- A union of three objects called on its own: 0–18% more under Node, 1–18% more under Bun, the most where no member passes.
- A list of unions with no union above it, 10,000 to 100,000 rows: 1–3% more under Node, 2–6% under Bun.
- Unions inside another union, whose answers are kept for the run: a list of 1,000 to 100,000 of them 11–33% more under Node and 10–77% under Bun; a tree of them that passes, 41 to 111,111 nodes, 12–64% more under Node and 9–67% under Bun, the most for large trees. While the run lasts its answers take memory, about 39 MB more for 100,000 rows; it goes when the run ends.

**Size:** `schema` 9.75 kB (from 9.37 kB); the two packages take 24.02 kB, and their limit goes from 24 to 25 kB.
