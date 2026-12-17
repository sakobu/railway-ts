---
'@railway-ts/pipelines': patch
---

**Fixed:** a `union()` whose members reach the same part of a value, as the members of a tree or an expression written with `union()` reach its children, checked that part once for each member that reached it, at every level. A member whose tag doesn't match still checks the children, since `object()` reports every field, so the time doubled with each level, for a value that passes as for one that fails, and for a value that fails the errors did too. Now, in one run (a call of `validate()`, `validateAndFormatResult()`, `is()`, a Standard Schema's `validate`, or of the union itself outside them), a union that another union's members reach again for the same object at the same path gives the answer it gave there, without trying its members again, and a failing union lists each error once: the time no longer doubles with each level. A value that passes costs time in proportion to its size; one that fails, to its size times its depth, since each level lists the errors below it, and the depth is at most 500 keys. Runs at the same time keep their answers apart, and a run's answers go when it ends.

**What you may see change:**

- In one run, a union that another union's members reach again for the same object at the same path doesn't call its members' predicates, transforms or getters again.
- A failing union lists an error that two of its members report through the same part of the value once, where it listed it for each.
- The answer a union gives again is the same `Result`, its output and errors the same objects. A validator of your own, a predicate, a transform or a getter that changes the value it is given, or an output it hands on, in place would see that: the union doesn't see a change made in place after it answered, and its output is shared by the members that reach it. None should change them in place, as `transform()` already asked.
- An error listed once keeps the place it was first listed at. `formatErrors()`, `validateAndFormatResult()` and `@railway-ts/use-form` keep the last error listed for a path, so when a member between the two that listed it reports another error at that path, they show that member's error, where they showed the one listed twice.
- A union built anew each time it is read, as by a getter that returns `union([...])`, is a new union each time, so it is tried again: build it once and name it. A validator of your own that calls a union after an `await` starts a new run.

**Cost**, against 0.17.0 under Node 26 and Bun 1.4, two runs each:

- Validating with no union: within noise (−4% to +5%).
- A union of strings and numbers: 17–29% less under Node, −6% to +21% under Bun.
- A union of three objects called on its own: 1–14% more under Node, 5–25% more under Bun, the most where no member passes.
- A list of unions with no union above it, 10,000 to 100,000 rows: 0–4% more under Node, 3–11% under Bun.
- Unions inside another union, whose answers are kept for the run: a list of 1,000 to 100,000 of them 17–35% more under Node and 12–96% under Bun; a tree of them that passes, 41 to 111,111 nodes, 11–70% more under Node and 25–97% under Bun, the most for large trees. While the run lasts its answers take memory, about 32 MB more for 100,000 rows; it goes when the run ends.

**Size:** `schema` 9.86 kB (from 9.5 kB); the two packages take 25.08 kB, and their limit goes from 25 to 26 kB.
