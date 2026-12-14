---
'@railway-ts/pipelines': patch
---

Default messages name what the check just read, and values from another realm are read as this realm's are. Fixes #104, #123, #111, #106, #116 and #112.

- **Fixed:** `oneOf()`, `stringEnum()`, `dateRange()` and `literal()` make their default message when a value fails, from what they read then. Each reads what it was given each time it runs, as `enumValue()`, `parseEnum()` and the combinators already did, so the message and the check agree:
  - a value pushed into the list after the schema is built passes, and the message names it, where it named the list as it was built;
  - a `dateRange()` bound moved after the build is the range the message names, and one made invalid is named `Invalid Date`;
  - `literal()` names a record by the string `String` gives it when a value fails, where it read it once as the schema was built.

  A validator keeps its last message and gives it again while what it reads stays the same: a list holding the same primitives, an enum holding the same entries and excluded values, or bounds on the same days. So failing values share one message, whatever the list's length. A list that holds an object is named at each failure.

- **Fixed:** the message of `oneOf()` and `stringEnum()` names each value once, as `includes` matches them, and an empty list gives `No value is allowed`, as `enumValue()` says it. They gave `Value must be one of: ` and nothing, and named a value the list holds twice twice.
- **Fixed:** `enumValue()` and `parseEnum()` tell a numeric member's reverse entry, such as `0: 'Low'` of `enum Level { Low }`, by the keys `Object.keys` gives, as they read every other key. On an object built by hand with a key `Object.keys` doesn't give, such as `{ 0: 'Low' }` with `Low` defined as not enumerable, `'Low'` is now a member, where 0.13.0 took the entry for a reverse one and failed it. A TypeScript enum is read as before.
- **Fixed:** `stringEnum()` throws a `TypeError` as it is built when it is given no list, as `oneOf()` does: given a string, it passed any part of it with a message given, and threw `join is not a function` without one.
- **Fixed:** an answer whose `then` is a function, a promise of another realm such as an iframe's or `node:vm`'s, or any other thenable, is async, as `@railway-ts/use-form` reads one. Given one, `object()`, `array()`, `tuple()`, `tupleOf()` and `validateAndFormatResult()` threw a `TypeError`, `union()` failed with `[undefined]` as its errors, `is()` gave `undefined`, `toStandardSchema()` reported its own `TypeError` as the issue, and `validate()` handed it back as it was. Each now awaits it and gives a native promise. A wrapper, such as `required()`, `optional()`, `emptyAsOptional()`, `withParts()` or `discriminatedUnion()`, hands its validator's answer on as it is.
- **Fixed:** `toStandardSchema()` gives one issue, `Validator gave no Result`, for an answer it can't read as a `Result`: one whose `ok` is no boolean, or whose `error` is no list of issues each with a string `message` and a `path` that is a list or isn't there. It reported its own `TypeError` as the validator's message, passed `{ ok: 'yes', value }` on as a value, and passed on issues with no message.
- **Fixed:** `tapWith()` and `tapErrWith()`, and `tapWith()` of `option`, await a side effect that gives a thenable or a promise of another realm. So a side effect that gives a lazy query, such as a query builder that runs only when it is awaited, now runs, and the tap waits for it: 0.13.0 never awaited it, so its query, such as a write to an audit log, never ran. When the query fails, the tap's promise now rejects, where 0.13.0 gave the `Result` it was given. Their async overload takes `(value) => PromiseLike<unknown>`, where it took `Promise<void>`, so a tap whose side effect gives a promise or a thenable, whatever it settles to, such as a save that returns the saved row, is typed as giving a `Promise`, as it does. A side effect that gives nothing, or a value that is no thenable, stays sync.
- **Fixed:** an `Error` from another realm gives its message, as one from this realm does, in `toStandardSchema()`, `fromTry()` and `fromPromise()`, which put its name in front; `fromTryWithError()` keeps it as it is, where it made a new `Error` of it and lost its stack.
- **Fixed:** no result function throws for what it caught. For a value `String` can't make a string, such as an object with no prototype:
  - `fromTry()` gives `Function threw a value that can't be made a string`;
  - `fromTryWithError()` gives an `Error` with that message;
  - `fromPromise()` gives `Promise rejected with a value that can't be made a string`;
  - `unwrap()` throws its own `Error`, `Cannot unwrap an error Result: its error can't be made a string`.

  An `Error` whose `message` is no string gives the error as `String` gives it, such as `Error: 42`, where `fromTry()` and `fromPromise()` gave the `message` itself in a `Result` typed `string`.

- **Cost**, measured against 0.13.0 under Node 26 and Bun 1.4, on the code released (medians of three runs):
  - a value that fails `oneOf()` or `stringEnum()` with no message given checks the list against the one its message was made from: 18–21 ns for a list of 3, where 0.13.0 took 13–16 ns, 48–54 ns for 20, where it took 23–30 ns, and 0.87–0.91 µs for the 418 time zones, where it took 0.30–0.43 µs. 25,000 failing items against the time zones take 25–26 ms and 7 MB under Node, where 0.13.0 took 11 ms and 7 MB. A value that passes costs the same;
  - a value that fails `enumValue()` takes 68–86% less: 41–66 ns for an enum of 3 and 0.12–0.44 µs for 20, where 0.13.0 took 0.15–0.21 µs and 0.89–1.38 µs. A value that passes costs the same, within 6%;
  - `parseEnum()` of a numeric enum takes 6–18% more for an enum of 3 and 14–28% more for 20, since a reverse entry is told by the keys `Object.keys` gives, which costs one check for each. Of a string enum it costs within 3% under Node; under Bun, within 5% for an enum of 3, and from 8% less to 17% more for 20, by the text, which the code before that check measured too;
  - a value that fails `dateRange()` costs the same; `literal()` 16–19 ns, where it took 10–12 ns;
  - reading whether an answer is async: `union()` of 5 members 10% more; `object()`, `array()`, `is()`, `validate()`, `toStandardSchema()` and a sync tap within 5% under Node; under Bun, within 2% but for a sync tap, 7.9 → 9.8 ns.
- **Size:** the schema module takes 8.64 kB, where 0.13.0 took 8.23 kB; `result` 1.02 kB, where it took 855 B; `option` 581 B, where it took 540 B. The two packages take 22.86 kB, under the 23 kB limit.
