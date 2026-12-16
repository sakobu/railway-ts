---
'@railway-ts/use-form': minor
---

Requires `@railway-ts/pipelines` 0.17, and walks a form's values without a call frame for each level. Fixes #101 with pipelines 0.17.

- **Breaking:** the form needs `@railway-ts/pipelines` 0.17.
- **Fixed (#101):** the form's walks over its values keep a stack of their own: the paths a write touches, the comparison behind `isDirty` and the per-edit diffs, `setValues`' merge, and its check of the keys a railway schema refuses. A write threw a `RangeError` in them before the schema ran: with initial values as deep as the write, from 950 levels under Node. Every form operation runs on values 5,000 levels deep with a third of Node's stack. A plain object `setValues` was given that contains itself, merged into values that contain themselves along the same keys, or checked under a schema that names itself, is written as given where its merge would begin again, where it threw a `RangeError` once the stack ran out.
- **What pipelines 0.17 changes for a form with a railway schema:** a value nested 500 keys deep or more fails with one error at that path, `Nested too deep: 500 keys or more`, where a write threw; a walk of what the schema says lists a record many members share once.
- **Still growing with depth:** a text input or a select bound to a whole object or list shows it through `JSON.stringify`, which throws from the render past about 1,800 levels under Node. The form keys its state by paths, which grow with depth: a field touched, an error, or a live write at a deep path keeps a path for each of its parents, so memory grows with the square of the depth, about 0.4 GB at 5,000 levels and 1.2 GB at 10,000 under Node, and at 20,000 the page runs out of memory, where it threw a `RangeError` from about 1,000 levels; and a submit, which marks every path touched, takes 5 s at 2,000 levels and 57 s at 5,000, where it threw.
- **Cost**, against 0.24.0 under Node 26 and Bun 1.4, in two runs: a keystroke, a `setValues`, a submit and a render of typical forms cost as before, within 7%: the largest is `setValues` of a nested object, +7% under Bun and +5% under Node (0.8 µs), where rows whose code didn't change moved by up to 6%.
- **Size:** use-form takes 13.29 kB, where it took 12.44 kB, for the walks' stacks, under a limit raised from 13 to 14 kB. The two packages take 24.61 kB together, under a limit raised from 24 to 25 kB.
