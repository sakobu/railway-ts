---
'@railway-ts/pipelines': patch
---

Default messages name what the check just read, and values from another realm are read as this realm's are. Fixes #104, #123, #111, #106, #116 and #112.

- **Fixed:** `oneOf()`, `stringEnum()`, `dateRange()` and `literal()` make their default message when a value fails, from what they read then. Each reads what it was given each time it runs, as `enumValue()`, `parseEnum()` and the combinators already did, so the message and the check agree:
  - a value pushed into the list after the schema is built passes, and the message names it, where it named the list as it was built;
  - a `dateRange()` bound moved after the build is the range the message names, and one made invalid is named `Invalid Date`;
  - `literal()` names a record by the string `String` gives it when a value fails, where it read it once as the schema was built.
- **Fixed:** the message of `oneOf()` and `stringEnum()` names each value once, as `includes` matches them, and an empty list gives `No value is allowed`, as `enumValue()` says it. They gave `Value must be one of: ` and nothing, and named a value the list holds twice twice.
- **Fixed:** `stringEnum()` throws a `TypeError` as it is built when it is given no list, as `oneOf()` does: given a string, it passed any part of it with a message given, and threw `join is not a function` without one.
- **Fixed:** an answer whose `then` is a function, a promise of another realm such as an iframe's or `node:vm`'s, or any other thenable, is async, as `@railway-ts/use-form` reads one. `object()`, `array()`, `tuple()` and `tupleOf()` threw a `TypeError` for an entry whose validator gave one, and `union()`, `is()`, `validate()`, `validateAndFormatResult()` and `toStandardSchema()` read it as a failed `Result`. Each now awaits it and gives a native promise. A wrapper, such as `required()`, `optional()`, `emptyAsOptional()`, `withParts()` or `discriminatedUnion()`, hands its validator's answer on as it is.
- **Fixed:** `toStandardSchema()` gives one issue, `Validator gave no Result`, for an answer it can't read as a `Result`, where it reported its own `TypeError` as the validator's message.
- **Fixed:** `tapWith()` and `tapErrWith()`, and `tapWith()` of `option`, await a side effect that gives a thenable or a promise of another realm. Their async overload takes `(value) => PromiseLike<void>`, where it took `Promise<void>`, so a tap whose side effect gives a thenable is typed as giving a `Promise`, as it now does.
- **Fixed:** an `Error` from another realm gives its message, as one from this realm does, in `toStandardSchema()`, `fromTry()` and `fromPromise()`, which put its name in front; `fromTryWithError()` keeps it as it is, where it made a new `Error` of it and lost its stack.
- **Fixed:** no result function throws for what it caught. For a value `String` can't make a string, such as an object with no prototype:
  - `fromTry()` gives `Function threw a value that can't be made a string`;
  - `fromTryWithError()` gives an `Error` with that message;
  - `fromPromise()` gives `Promise rejected with a value that can't be made a string`;
  - `unwrap()` throws its own `Error`, `Cannot unwrap an error Result: its error can't be made a string`.

  An `Error` whose `message` is no string gives the error as `String` gives it, such as `Error: 42`, where `fromTry()` and `fromPromise()` gave the `message` itself in a `Result` typed `string`.

- **Cost**, measured against 0.13.0 under Node 26 and Bun 1.4 (medians of three runs):
  - a value that fails `oneOf()` or `stringEnum()` with no message given now names the list: 0.12 µs for a list of 3 and 0.74–0.76 µs for 20 under Node, where 0.13.0 took 13–23 ns, and 0.09 µs and 0.49–0.50 µs under Bun. A value that passes costs the same;
  - a value that fails `dateRange()` takes 0.22 µs, where 0.13.0 took 0.05 µs; `literal()` 15–19 ns, where it took 10–13 ns;
  - reading whether an answer is async costs a few nanoseconds where an answer is read: `union()` of 5 members 7–12% more, and `object()`, `array()`, `validate()` and `toStandardSchema()` within 6%.
- **Size:** the schema module takes 8.3 kB, where 0.13.0 took 8.23 kB; `result` 1.02 kB, where it took 855 B; `option` 581 B, where it took 540 B. The two packages take 22.53 kB, under the 23 kB limit.
