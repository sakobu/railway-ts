# @railway-ts/pipelines

## 0.16.1

### Patch Changes

- 7ba17a6: **Fixed:** a `union()` whose members reach the same part of a value, as the members of a tree or an expression written with `union()` reach its children, checked that part once for each member that reached it, at every level. A member whose tag doesn't match still checks the children, since `object()` reports every field, so the time doubled with each level, for a value that passes as for one that fails, and for a value that fails the errors did too. Now, in one run (a call of `validate()`, `validateAndFormatResult()`, `is()`, a Standard Schema's `validate`, or of the union itself outside them), a union that another union's members reach again for the same object at the same path gives the answer it gave there, without trying its members again, and a failing union lists each error once: the time no longer doubles with each level. A value that passes costs time in proportion to its size; one that fails, to its size times its depth, since each level lists the errors below it. Runs at the same time keep their answers apart, and a run's answers go when it ends.

  The same fix is in 0.17.1, for 0.17.

  **What you may see change:**

  - In one run, a union that another union's members reach again for the same object at the same path doesn't call its members' predicates, transforms or getters again.
  - A failing union lists an error that two of its members report through the same part of the value once, where it listed it for each.
  - The answer a union gives again is the same `Result`, its output and errors the same objects. A validator of your own, a predicate, a transform or a getter that changes the value it is given, or an output it hands on, in place would see that: the union doesn't see a change made in place after it answered, and its output is shared by the members that reach it. None should change them in place, as `transform()` already asked.
  - An error listed once keeps the place it was first listed at. `formatErrors()`, `validateAndFormatResult()` and `@railway-ts/use-form` keep the last error listed for a path, so when a member between the two that listed it reports another error at that path, they show that member's error, where they showed the one listed twice.
  - A union built anew each time it is read, as by a getter that returns `union([...])`, is a new union each time, so it is tried again: build it once and name it. A validator of your own that calls a union after an `await` starts a new run.

  **Cost**, against 0.16.0 under Node 26 and Bun 1.4, two runs each:

  - Validating with no union: within noise (−2% to +10%).
  - A union of strings and numbers: 16–53% less under Node, 6–21% less under Bun, the most where it fails.
  - A union of three objects called on its own: −12% to +7% under Node, 1–5% more under Bun.
  - A list of unions with no union above it, 10,000 to 100,000 rows: 2–6% more under Node, 0–15% under Bun.
  - Unions inside another union, whose answers are kept for the run: a list of 1,000 to 100,000 of them 14–32% more under Node and 12–78% under Bun; a tree of them that passes, 41 to 111,111 nodes, −3% to +78% under Node and 2–76% under Bun, the most for large trees. While the run lasts its answers take memory, about 30 MB more for 100,000 rows; it goes when the run ends.

  **Size:** `schema` 9.74 kB (from 9.37 kB); the two packages take 24.01 kB, and their limit goes from 24 to 25 kB.

## 0.16.0

### Minor Changes

- 71a6d75: `abortEarly` gives one error, the first a full validation lists, whatever is sync or async; answers come in schema order; every helper that reads what a callback returns reads one that answers later; and `curry()`'s types say what it does. Fixes #52, #53, #85, #81 and #146.

  - **Breaking:** with `abortEarly`, `validate()` and `validateAndFormatResult()` give one error: the first a full validation lists, in schema order (an object's unexpected keys, then its fields in the schema's order; a list's items by index; a union's members in order; a chain's first failing step). A union gave every member's errors (#53), a validator reached after an `await` in `chainAsync()` or a union collected every error (#52), and `object()`, `array()`, `tuple()` and `tupleOf()` gave the errors of every async child. The error is the same whether a validator is sync or async: validators stop at the first failure where they can, and so do the ones that `chain()`, `chainAsync()`, `union()`, `when()` and `whenAsync()` call after an `await`, where `chainAsync()` and a union whose member answered later ran every validator after one. That holds for the error, not for which validators run: a validator that throws or rejects can still reach you once it has started, as an object's, a list's or a tuple's children start in order, a union tries every member, and a validator of your own that calls another after an `await` does its full work. `is()` follows the same rule, so `is(value, chainAsync(step, schema))` gives `false` where 0.15.0 rejected because a validator after a failure found at once still ran after the `await`.
  - **Breaking:** `object()`, `array()`, `tuple()` and `tupleOf()` give their errors in schema order, and `object()` its output keys, whether a child answers now or later. An async child's errors came after every sync child's, and its key after theirs, in the order they settled. `@railway-ts/use-form` keeps the last error listed for a path, so when two fields report at one path, which only a validator that ignores its `path` does, the form shows the later one in schema order.
  - **Fixed:** when a child of `object()`, `array()`, `tuple()` or `tupleOf()`, or a key of `unique()`, throws after an earlier one started an answer that settles later, the throw reaches you as before, and the earlier answer's rejection is no longer reported as unhandled, which Node could end the process for.
  - **Fixed (#85):** `chain()`, `refine()`, `refineAt()` and `when()` given a step or a predicate that answers later wait for it, as `object()` does: `chain()` goes on with the next step, and each gives a native promise of the Result. `chain()` skipped the steps after an async one, `refine()` and `refineAt()` passed every value, and `when()` took its first branch. Their types give a `MaybeAsyncValidator` when given something async; given only what answers now, they are typed and run as before. `whenAsync()` takes an async predicate too. `chainAsync()`, `refineAsync()`, `refineAtAsync()` and `whenAsync()` always give a promise, as before.
  - **Fixed:** `unique()` waits for a key that answers later, such as a hash from `crypto.subtle.digest`, and checks the list in index order once the keys settle, so the duplicate it reports is the one sync keys would give. Every key was a new promise, so every list passed. **Breaking (types):** the validator is a `MaybeAsyncValidator` when the key's type fits a promise, as `unknown` and `object` do, so a schema holding `unique('…', (item) => item.meta)` with `meta: unknown` is typed as one that may answer later. A key typed `any` is read now, as every helper reads `any`. With only the item's type given, `unique<Item>('…', (item) => item.owner)`, TypeScript infers no key type, so a primitive key is read now and any other may answer later. **Do:** give the key its type, or put the item's type on the parameter, `(item: Item) => item.owner`. In generic code, `unique('…', k)` with `k: (item: T) => K` gets a type TypeScript leaves open until `K` is known: annotate it `MaybeAsyncValidator`, or await what it gives.
  - **Fixed:** `filter()` and `filterWith()` (Result and Option), `tap()` and `tapErr()` (Result) and Option's `tap()` given a callback that answers later wait for it, as `tapWith()` has since 0.14.0, and give a native promise of the Result or Option. `flatMap()` (Result and Option), Option's `bimap()`, `orElse()`, `orElseWith()` and `unwrapOrElse()` (Result and Option) hand its promise on, as `flatMapWith()` does. Each async overload is typed `Result | Promise<Result>` (or the Option, or the value), since the branch the callback doesn't run comes back now. An async predicate made `filter()` keep every value, and a failing async side effect given to `tap()` was an unhandled rejection.
  - **Breaking (types):** `tap()`, `tapErr()`, `tapWith()` and `tapErrWith()` (Result) and `tap()` and `tapWith()` (Option) are typed by what their side effect answers: a Result or Option when no promise fits that type, else `Result | Promise<Result>`. A side effect that answers with a promise only sometimes, `(n) => n > 0 ? undefined : save(n)`, was typed sync, though a promise came back. One whose answer is typed `unknown` or `object` is now typed as one that may answer later. With only the value's type given, `tapWith<number>(…)`, a primitive or `void` answer is typed sync and any other may answer later. In generic code, `tap(r, g)` with `g: (v: T) => T` is typed `Result<T, E> | IfLater<T, Promise<Result<T, E>>>`, a Result or a promise of one, since `g` may answer later. **Do:** await it, or annotate it `Result<T, E> | Promise<Result<T, E>>`.
  - **Breaking:** `tap()` and `tapErr()` (Result) and Option's `tap()` given an async side effect wait for it and give `Result | Promise<Result>`: `tap(r, async (v) => log(v)).ok` compiled on 0.15.0 and gave the Result at once, and now doesn't compile, and gives a promise. A side effect typed `(v) => void` that is async at run time, such as an `async` handler stored in a `void`-typed prop, is still typed sync, since TypeScript lets an async function pass as one that returns `void`, but `tap()` waits for it, so it gives a promise the types call a Result, as `tapWith()` has since 0.14.0. **Do:** await what an async tap gives, and type a side effect that may be async as returning a promise.
  - **Breaking (types):** `flatMapWith()`'s async overload (Result and Option) is typed `Result | Promise<Result>`, which is what it gives: an Err or a None comes back as it is, so `.then` on it threw. Its step may answer now or later.
  - **Breaking (types, #81):** `curry()` waits for as many arguments as `fn.length` says, and its types now say the same: a function of 0 to 5 parameters, all required, is curried one parameter per call (one of 0 or 1 parameter was typed as two calls), and a generic function stays generic. A function with a parameter that is optional, has a default or is a rest parameter doesn't compile, since JavaScript's `length` and the types can't agree on it: a validator, `minLength`, `oneOf`, and `(x, y = 1) => …`. **Do:** wrap it in a function whose parameters are all required. `dateRange` (2), `stringEnum` (1), `literal` (1), `date` (0) and `parseBigInt` (0) state their length in their types, so `curry(dateRange)` works as before and is typed `(min: Date) => (max: Date) => Validator<Date>`; a function of your own can state its length the same way. Since their types carry that length, a function annotated `typeof dateRange` (or `typeof date`, `literal`, `stringEnum`, `parseBigInt`), such as a wrapper or a test double, doesn't compile unless it states it too. **Do:** annotate such a function with its parameters and return type instead. Explicit type arguments in the old form, `curry<A, B, R>(…)`, no longer apply.
  - **New (types):** `AnswersNow` and `IfLater`, which type the taps and `unique()`, and `MaybeAsync`, which the async overloads give, are exported from `@railway-ts/pipelines/result` and `@railway-ts/pipelines/option`, and `AnswersNow` from `@railway-ts/pipelines/schema`. The declarations TypeScript writes for a helper of your own, such as an exported `(r) => tap(r, async () => …)` or a generic one around `tap()` or `unique()`, can then name the type it gives, where they failed with TS2883.
  - **Known, not fixed here (#147):** a function made by `flow()`, `uncurry()` or `untupled()` has a length of 0 whatever its types say, so `curry()` calls it on the first call.
  - **Cost**, measured against 0.15.0 under Node 26 and Bun 1.4 on one Mac, in two runs, as ranges of their medians. A path that answers now costs as 0.15.0 did, within a few percent, or less:
    - `chain()` of three sync steps is 15% faster under Node and 28–31% under Bun, and an object of `chain()`, `refine()`, `when()` and `refineAt()` fields 2–4% and 20–21% faster;
    - `unique()` with 20 sync keys costs within 1% under Node and 9–10% more under Bun, for its check of each key for one that answers later.

    Paths that answer later:
    - `validate()` with `abortEarly` on a schema that answers later, 12–16% more (55–58 ns under Node, 40–48 ns under Bun), for the cut to the first error;
    - an `object()` whose first field answers later and whose other nine answer now, 7–9% more under Node and 26–29% under Bun; with three async fields of five, 2–4% and 0–8% more;
    - a `union()` whose first member answers later, 7–10% more under Node and 4–5% under Bun, and `chainAsync()`, 1–5% more, for setting `abortEarly` again after each `await`;
    - a `chain()` whose first step answers later, 41–66% more: it now runs the steps after it, which 0.15.0 skipped (#85).

  - **Size:** the schema module takes 9.37 kB, where 0.15.0 took 8.9 kB, `result` 1.13 kB and `option` 595 B. The two packages take 23.63 kB together, under their 24 kB limit.

## 0.15.0

### Minor Changes

- 180d36b: `dateRange()` and `dayOf()` take the time zone a moment's day is read in, as the day checks do, and a `DOMException` from another realm, or a subclass of it, is an `Error`. Fixes #127 and #141.

  - **New:** `dateRange(min, max, message?, options?)` and `dayOf(value, options?)` take `{ timeZone }`, the IANA time zone a moment's day is read in, as `todayOrFuture()`, `todayOrPast()`, `beforeToday()` and `afterToday()` already did. On a server in UTC, a date picker's 15 March sent from Tokyo, midnight there, was 14 March to `dateRange()` and `dayOf()`, while a day check given `{ timeZone: 'Asia/Tokyo' }` read 15 March. Given the same time zone, every check reads 15 March. `dateRange()` reads each bound's day there too, and a `Date` at midnight UTC is still that day in every zone. A name `Intl` doesn't know, or an offset, throws a `RangeError`: `dateRange()` as it is built, after its bounds are checked, and `dayOf()` when it is called. `dateRange.length` stays 2 and `dayOf.length` 1, as `curry()` reads them, and `dayOf()` has two signatures, the one with the value alone last, which TypeScript infers from as `flow()`, a wrapper or `Parameters` do, so `dates.map(dayOf)` and `dates.map(flow(dayOf, f))` type-check as on 0.14.0. To hand on a `dayOf` that reads a day in a zone, write `(date) => dayOf(date, { timeZone })`.
  - **Breaking:** `dayOf()` reads its second argument as its options, where 0.14.0 ignored it. Handed on to something that calls it with a second argument, it reads that argument's `timeZone`: an index, as `map()` passes, has none, so the day is read where it runs, as before; but an object with a `timeZone` field, such as a form's values or a table's row, sets the zone the day is read in, and throws a `RangeError` when that field is no IANA time zone, such as `''`. TypeScript doesn't flag it, since a `dayOf` handed on is typed as taking the value alone. **Do:** hand on `(value) => dayOf(value)`, or `(value) => dayOf(value, { timeZone })`.
  - **New:** `DayOptions`, the options type of every function that reads a day. `TodayOptions` and `TodayOrFutureOptions` stay, as aliases of it.
  - **Docs:** on a server, give every check that reads a day, and `dayOf()`, the same time zone: one left without it reads the server's day, with no error. The recipe Today on a Server builds every such check in one place from the one time zone.
  - **Faster:** what reads a day in a time zone is kept, one for each zone's name, its letters in any case, as `Intl` reads it. So a check built again for the same zone, as a server builds one for each request, makes no new `Intl` formatter: building and running `todayOrFuture()` with a time zone takes 3.4–3.6 µs under Node and 2.1 µs under Bun, where 0.14.0 took 34–38 µs and 39–44 µs. A server sent a new spelling of a zone's name with each request keeps one: over 40,000 such requests through the recipe, Node's memory peaks at 85–105 MB and settles at 26–28 MB, where 0.14.0, which kept none, peaked at 135–136 MB and settled at 74–76 MB.
  - **Fixed:** a `DOMException` from another realm, such as an iframe's aborted `fetch`, or Node's while a test runner such as Jest loads pipelines in a `node:vm` context, is an `Error`, as one from this realm is, and so is a subclass of it that sets a type tag of its own, such as Node's `QuotaExceededError`, which `crypto.getRandomValues()` throws for more than 65,536 bytes. `fromTry()`, `fromPromise()` and `toStandardSchema()` give its message, where they gave `'AbortError: The operation was aborted.'`. `fromTryWithError()` keeps it as it is, where it made a new `Error` whose `name` is `'Error'`, so `error.name === 'AbortError'` now holds. Any other class of another realm that sets a type tag of its own is still no `Error`.
  - **Cost**, measured against 0.14.0 under Node 26 and Bun 1.4 on one Mac, in several sessions; each figure is the range of their medians, since a session runs up to about 15% faster or slower than another:
    - reading a moment's day in a time zone takes 1.4–1.7 µs under Node and 0.86–1.06 µs under Bun, for `dateRange()` and `dayOf()` alike, most of it `Intl`'s. Without a time zone they cost as 0.14.0 did, within 6 ns. A zone's name read for the first time makes its `Intl` formatter: 34–38 µs under Node and 39–44 µs under Bun, for each of `Intl`'s zones read once;
    - `fromTry()` of a `DOMException` from another realm takes 202 ns under Node and 115 ns under Bun, where 0.14.0 took 303–342 ns and 218–247 ns. Of a thrown object that is no `Error`, whose prototype chain is now looked up, 32–34 ns more under Node and 8–10 ns more under Bun. Of an `Error` from another realm, or a string, within 7 ns of 0.14.0. These were measured in one session, on the code released, which reads each type tag on its own;
  - **Size:** the schema module takes 8.9 kB, where 0.14.0 took 8.71 kB, and `result` 1.14 kB, where it took 1.03 kB. The two packages take 23.17 kB together, and their limit rises to 24 kB.

## 0.14.0

### Minor Changes

- 79d0009: Default messages name what the check just read, and values from another realm are read as this realm's are. Fixes #104, #123, #111, #106, #116 and #112.

  - **Fixed:** `oneOf()`, `stringEnum()`, `dateRange()` and `literal()` make their default message when a value fails, from what they read then. Each reads what it was given each time it runs, as `enumValue()`, `parseEnum()` and the combinators already did, so the message and the check agree:
    - a value pushed into the list after the schema is built passes, and the message names it, where it named the list as it was built;
    - a `dateRange()` bound moved after the build is the range the message names, and one made invalid is named `Invalid Date`;
    - `literal()` names a record by the string `String` gives it when a value fails, where it read it once as the schema was built.

    A validator keeps its last message and gives it again while what it reads stays the same: a list holding the same primitives, an enum holding the same entries and excluded values, or bounds on the same days. So failing values share one message, whatever the list's length. A list that holds an object is named at each failure.

  - **Fixed:** the message of `oneOf()` and `stringEnum()` names each value once, as `includes` matches them, and an empty list gives `No value is allowed`, as `enumValue()` says it. They gave `Value must be one of: ` and nothing, and named a value the list holds twice twice.
  - **Fixed:** `enumValue()` and `parseEnum()` tell a numeric member's reverse entry, such as `0: 'Low'` of `enum Level { Low }`, by the keys `Object.keys` gives, as they read every other key. On an object built by hand with a key `Object.keys` doesn't give, such as `{ 0: 'Low' }` with `Low` defined as not enumerable, `'Low'` is now a member, where 0.13.0 took the entry for a reverse one and failed it. A TypeScript enum is read as before.
  - **Breaking:** `stringEnum()` throws a `TypeError` as it is built when it is given no list, as `oneOf()` does: given a string, it passed any part of it with a message given, and threw `join is not a function` without one. The types already ruled a string out.
  - **Fixed:** an answer whose `then` is a function, a promise of another realm such as an iframe's or `node:vm`'s, or any other thenable, is async, as `@railway-ts/use-form` reads one. Given one, `object()`, `array()`, `tuple()`, `tupleOf()` and `validateAndFormatResult()` threw a `TypeError`, `union()` failed with `[undefined]` as its errors, `is()` gave `undefined`, `toStandardSchema()` reported its own `TypeError` as the issue, and `validate()` handed it back as it was. Each now awaits it and gives a native promise. A wrapper, such as `required()`, `optional()`, `emptyAsOptional()`, `withParts()` or `discriminatedUnion()`, hands its validator's answer on as it is.
  - **Fixed:** `toStandardSchema()` gives one issue, `Validator gave no Result`, for an answer it can't read as a `Result`: one whose `ok` is no boolean, or whose `error` is no list of issues each with a string `message` and a `path` that is a list or isn't there. It reported its own `TypeError` as the validator's message, passed `{ ok: 'yes', value }` on as a value, and passed on issues with no message.
  - **Breaking:** `tapWith()` and `tapErrWith()`, and `tapWith()` of `option`, given an async side effect, are typed as giving the `Result` (or `Option`) or a promise of it, `Result | Promise<Result>`, where they were typed as giving a `Promise`. On the track they skip, an `Err` for `tapWith()`, an `Ok` for `tapErrWith()`, a `None` for option's, they give the value itself, so code that called `.then` or `.finally` on what they gave crashed there; it no longer type-checks. Await what they give.
  - **Fixed:** `tapWith()` and `tapErrWith()`, and `tapWith()` of `option`, await a side effect that gives a thenable or a promise of another realm. So a side effect that gives a lazy query, such as a query builder that runs only when it is awaited, now runs, and the tap waits for it: 0.13.0 never awaited it, so its query, such as a write to an audit log, never ran. When the query fails, the tap's promise now rejects, where 0.13.0 gave the `Result` it was given. Their async overload takes `(value) => PromiseLike<unknown>`, where it took `Promise<void>`, so a side effect whose promise or thenable settles to a value, such as a save that returns the saved row, picks it. A side effect that gives nothing, or a value that is no thenable, stays sync.
  - **Fixed:** an `Error` from another realm gives its message, as one from this realm does, in `toStandardSchema()`, `fromTry()` and `fromPromise()`, which put its name in front; `fromTryWithError()` keeps it as it is, where it made a new `Error` of it and lost its stack.
  - **Fixed:** no result function throws for what it caught. For a value `String` can't make a string, such as an object with no prototype:
    - `fromTry()` gives `Function threw a value that can't be made a string`;
    - `fromTryWithError()` gives an `Error` with that message;
    - `fromPromise()` gives `Promise rejected with a value that can't be made a string`;
    - `unwrap()` throws its own `Error`, `Cannot unwrap an error Result: its error can't be made a string`.

    An `Error` whose `message` is no string gives the error as `String` gives it, such as `Error: 42`, where `fromTry()` and `fromPromise()` gave the `message` itself in a `Result` typed `string`.

  - **Cost**, measured against 0.13.0 under Node 26 and Bun 1.4, on the code released (medians of three runs):
    - a value that fails `oneOf()` or `stringEnum()` with no message given checks the list against the one its message was made from: 18–23 ns for a list of 3, where 0.13.0 took 13–17 ns, 48–53 ns for 20, where it took 23–30 ns, and 0.80–0.86 µs for the 418 time zones, where it took 0.30–0.43 µs. 25,000 failing items against the time zones take 25 ms and 7 MB under Node, where 0.13.0 took 11 ms and 7 MB. A value that passes costs the same, within 2 ns;
    - a value that fails `enumValue()` takes 68–87% less: 41–66 ns for an enum of 3 and 0.12–0.39 µs for 20, where 0.13.0 took 0.16–0.21 µs and 0.90–1.44 µs. A value that passes costs the same;
    - `parseEnum()` of a numeric enum takes 6–16% more for an enum of 3 and 16–29% more for 20, since a reverse entry is told by the keys `Object.keys` gives, which costs one check for each. Of a string enum it costs within 5% under Node; under Bun, within 4% for an enum of 3, and from 8% less to 17% more for 20, by the text, which the code before that check measured too;
    - a value that fails `dateRange()` with no message given reads both bounds' days, for its message: 59–60 ns for a date after the range, where 0.13.0 took 49–54 ns, 56–67 ns for one before it, where it took 41–49 ns, and 49–60 ns for a value that is no `Date`, where it took 29–36 ns. With a message given, a value before the range reads min's day only. A value that passes costs within 3 ns. A value that fails `literal()` takes 11–15 ns, where it took 10–13 ns;
    - reading whether an answer is async: `union()`, `object()`, `array()`, `validate()` and `toStandardSchema()` within 3%; `is()` and a sync tap within 3 ns.
  - **Size:** the schema module takes 8.71 kB, where 0.13.0 took 8.23 kB; `result` 1.03 kB, where it took 855 B; `option` 590 B, where it took 540 B. The two packages take 22.84 kB, under the 23 kB limit.

## 0.13.0

### Minor Changes

- f536198: Dates that passed when they shouldn't now fail: `parseDate()` reads text the same way in every engine, and three new checks compare a day with today, where `pastDate()` and `futureDate()` compare the moment midnight UTC. A message given to `date()`, `parseBigInt()` or `stringEnum()` now covers every failure. Fixes #126, #133, #122, #134 and #129.

  - **Breaking:** `parseDate()` reads text with calendar arithmetic, the same in every engine and time zone, and only in these forms:
    - a day, `YYYY-MM-DD`: midnight UTC, as before;
    - an ISO datetime, with seconds, a fraction of them and a zone each optional: that moment, or, with no zone, local time, as before. The zone is `Z`, `±HH:mm`, or `±HHmm` as Python's `strftime('%z')` and PHP's `DATE_ISO8601` write it;
    - a year of a sign and six digits, as `toISOString()` writes one;
    - what `toString()` and `toUTCString()` write.

    Any other text fails, where the engine read it: `'nope 1'` and `'1'` gave 1 January 2001, `'01/02/2026'` gave 2 January, and `'2026-02-30'` gave 2 March under Node, where Safari's engine failed it. So do:
    - a year or a month alone (`'2026-12'`, as a month input gives it);
    - a space in place of the `T` (`'2026-12-14 19:30:00'`);
    - lowercase letters, and text around the date;
    - every typed or local form, such as `'May 15 2021'`.

    Read those with a date library and pass the `Date`. Under a test double of `Date` that reads text its own way, as timezone-mock's does, a day or a moment is now made from its time, so it is the one written.

  - **Breaking:** a message given to `date()`, `parseBigInt()` or `stringEnum()` is used for every failure:
    - an invalid date, which gave `'Invalid Date'`;
    - a number that is no integer, which gave `'Cannot convert non-integer number to BigInt'`;
    - a value that is no string, which gave `'Value must be a string'`.

    With no message, each failure keeps its default.

  - **New:** `todayOrPast()`, `beforeToday()` and `afterToday()` compare a day with today, as `todayOrFuture()` does, in every time zone at any hour, and take its `timeZone` option. Check a day field with them. `pastDate()` and `futureDate()` compare moments:
    - `chain(parseDate(), pastDate())`, which the docs gave for a birth date, took tomorrow's date from 6pm in Chicago in winter;
    - `futureDate()` took today's date until 9am in Tokyo.

    The four share one options type, `TodayOptions`. `TodayOrFutureOptions` stays as an alias of it.

  - **Fixed:** a test double of `Date` that holds a time past what a `Date` holds, ±8.64e15 ms, such as `Infinity`, holds an invalid date. `timeOf()` gives `NaN` for it, so every check fails it, `dateRange()` throws for it as a bound, and `dayOf()` gives `undefined`.
  - **Cost,** measured on 1,024 different texts of each form against 0.12.0, under Node 26 and Bun 1.4:
    - `parseDate()` of a day takes 0.12 to 0.17 µs, where 0.12.0 took 0.08 to 0.09 µs;
    - of a datetime that names its zone, or what `toUTCString()` writes, it takes 0.21 to 0.35 µs, where 0.12.0 took 0.11 to 0.22 µs;
    - of a datetime that names no zone, it takes 0.39 to 0.52 µs, where 0.12.0 took 0.1 to 0.18 µs, since the engine still reads its local time;
    - `parseISODate()`, `parseISODateTime()` and `isoDate()` take 25 to 42% less: 0.11 to 0.16 µs for a day.
  - **Size:** the schema module takes 8.23 kB minified and brotli-compressed, where 0.12.0 takes 7.39 kB.

## 0.12.0

### Minor Changes

- deda5ab: The parsers fail what their messages say fails, `isoDate()`, `isoDateTime()` and `parseISODate()` read a date with calendar arithmetic, the same in every time zone and under any test double of `Date`, and the new `parseISODateTime()` reads a moment. Fixes #108, #114, #115, #109, #117 and #121.

  - **Breaking:** `parseEnum()` of a numeric enum takes a member's value only as `String()` writes it, such as `'1'` or `'0.5'`. An empty or blank string fails, so a select left on an empty option fails, under `required()` too: before, it gave the member whose value is 0. So does any other way to write a member's number, such as `' 1 '`, `'1.0'`, `'+1'`, `'0x1'` or `'1e0'`. A member's name, in any case, gives its value as before. Where an empty option means none, wrap the parser in `emptyAsOptional()`: `optional(emptyAsOptional(parseEnum(Level)))` gives nothing for `''`.
  - **Breaking:** `parseEnum()` and `enumValue()` give the member's own value: `-0` gives the member `0`. `NaN` still finds a member whose value is `NaN`, and so does the string `'NaN'` now, as `String()` writes that value.
  - **Breaking:** `parseNumber()` fails `NaN`, as it fails the string `'NaN'` and as `number()` fails it, so a number input's `valueAsNumber` left empty fails. `Infinity` still passes, as `number()` passes it.
  - **Breaking:** `parseBigInt()` fails an empty or blank string, as `parseNumber()` fails one. Before, it gave `0n`. Where an empty field means none, wrap the parser in `emptyAsOptional()`.
  - **Breaking:** `parseDate()` fails an invalid `Date`, as it fails the same input as a string.
  - **Breaking:** `parseISODate()` takes `YYYY-MM-DD`, which gives that day at midnight UTC, the same in every time zone, or a datetime in the form `parseISODateTime()` takes whose moment is exactly midnight UTC and whose written date is that day, as JSON writes a day's `Date` (`'2024-03-15T00:00:00.000Z'`), so a form's checked values still pass the same schema on its server. Any other datetime fails: before, it was checked by its UTC day, so one with no zone passed or failed by the machine's time zone, and a day that a date library writes as local midnight with its offset east of UTC failed, as it still does. A response schema that decodes a timestamp with `parseISODate()`, as the docs advised, moves to `parseISODateTime()`. Text before or after the day fails too, and so does midnight UTC in a form `parseISODateTime()` refuses, such as `'2024-03-15T00:00Z'`, `'…T00:00:00+0000'` or a lowercase `t` and `z`, which 0.11.0 took as that day. A day written as local midnight with its offset would be read by `parseISODateTime()` as that moment: dayjs's `format()` writes a day picked in India as `'2024-03-15T00:00:00+05:30'`, 18:30 UTC on the 14th, the day before on a server in UTC. Send a day as `YYYY-MM-DD`.
  - New: `parseISODateTime()` reads an ISO datetime that names its zone, `Z` or `±HH:mm`, as JSON writes a `Date` and Postgres's JSON, Supabase or Python's `isoformat()` write a timestamp, into that moment, the same in every time zone. It takes that full form only, with an uppercase `T` and `Z`: a timestamp without seconds, with a space for the `T` (Python's `str()`, Postgres's text output), with a lowercase `t` or `z` or with an offset written `+0000` fails, as does one that names no zone, and a day alone.
  - Fixed: `isoDate()` and `isoDateTime()` check a day with calendar arithmetic and make no `Date`, so a mock of `toISOString`, as tests that freeze a printed date set, no longer makes them reject every valid date. They take what they took.
  - `enumValue()` and `parseEnum()` read an enum key by key, so that each member keeps the enum's type without a cast. Measured per check in one process that checks five enum shapes, under Node 26 and then Bun 1.4, 0.11.0 → 0.12.0:
    - Faster: `enumValue()` of a member of a string enum of 3 (46 → 28 ns; 31 → 16 ns) or of a numeric enum of 3 (198 → 164 ns; 156 → 150 ns); `parseEnum()` of a name in another case (182 → 116 ns; 166 → 94 ns) or of a number (240 → 173 ns; 284 → 149 ns).
    - Slower: `enumValue()` of a member of a string enum of 20 (77 → 329 ns; 135 → 397 ns) or of 50 (399 → 1,325 ns; 325 → 916 ns); `enumValue()` of a value that is no member of a string enum of 20 (752 → 1,583 ns; 737 → 1,680 ns) or of a numeric enum of 3 (310 → 526 ns; 288 → 471 ns).
    - Slower under Node only: `enumValue()` of a member of a numeric enum of 20 (804 → 895 ns; 1,007 → 707 ns); `parseEnum()` of a member's value in a string enum of 20 (530 → 659 ns; 564 → 560 ns) or of 50 (2,215 → 2,308 ns; 1,505 → 1,349 ns), of a numeric text in an enum of 3 (257 → 271 ns; 281 → 204 ns) or of 20 (1,370 → 1,469 ns; 1,994 → 1,089 ns), and of a value that is no member of a numeric enum of 20 (1,452 → 1,577 ns; 2,179 → 1,714 ns).
    - These are every case measured.
  - The schema module takes 7.39 kB minified and brotli-compressed, where 0.11.0 takes 7.17 kB.

## 0.11.0

### Minor Changes

- fb53650: `dayOf()`, `todayOrFuture()` and `dateRange()` read the day a `Date` stands for by one rule: a `Date` at midnight UTC is that day in every time zone, and any other `Date` is a moment, whose day is the local one. Fixes #103 and #110.

  - **Breaking:** `dayOf()` gives the day by that rule. Before, it gave every `Date`'s UTC day, so a `Date` made in local time, such as `new Date(2024, 2, 15)`, was the day before east of UTC. `parseDate('2024-03-15')` still makes a `Date` at midnight UTC, which every time zone now reads as that day.
  - **Breaking:** `todayOrFuture()` compares days. Before, it took a value from local midnight on, so `chain(parseDate(), todayOrFuture())` refused today's date west of UTC, where its midnight UTC falls the evening before.
  - **Breaking:** `dateRange()` compares days, both included, and its default message names those days. Before, it compared times, so a `max` given as a day took only that day's first moment, and the message named the bounds' UTC days.
  - `todayOrFuture()` takes the IANA time zone to read today and a moment's day in, as `todayOrFuture(message, { timeZone: 'America/Chicago' })`, so a server can check what a browser sent by the user's today. A name that isn't an IANA time zone `Intl` knows throws a `RangeError` as the validator is built, and so does an offset, such as `'+05:30'`, which `Intl` takes too. Node also takes some older ICU names, such as `'IST'`, which Bun refuses, so pass an IANA name, as `Intl.DateTimeFormat().resolvedOptions().timeZone` gives. The new type `TodayOrFutureOptions` describes the option. `dateRange()` and `dayOf()` take no time zone: they read a moment's day where they run, so a server should be sent days, which every check reads the same everywhere.
  - The rule's blind spot: a moment that falls exactly on midnight UTC is read as that day. West of UTC that is a local time on the day before, such as 7pm in New York in winter, so it is read as the next day. The docs name such times, and say to check a field that holds a date and a time with `pastDate()` and `futureDate()`.
  - Under a test double that replaces `Date`, a moment's local day is read with the `getFullYear`, `getMonth` and `getDate` of a date the double makes, where before `todayOrFuture()` needed `setHours`. Under a double that makes no date of a moment's time, or whose dates lack them or give `undefined` or `NaN` from them, a moment's day is its UTC day, as every `Date`'s was before.
  - The schema module takes 7.17 kB minified and brotli-compressed, where 0.10.0 takes 6.84 kB measured the same way.

## 0.10.0

### Minor Changes

- c8f4f67: The date validators, `enumValue()`, `parseEnum()` and `toStandardSchema()` hold to what their docs say, and importing one validator costs what it did before 0.7.0, near enough. Fixes #94, #95, #96, #77 and #105.

  - **Breaking:** an invalid date fails `dateRange()`, `pastDate()`, `futureDate()` and `todayOrFuture()`, with each one's message. Before, a comparison with an invalid date was false, so each of them passed it.
  - **Breaking:** a value that is no `Date` fails the same four, as their types say: a timestamp, a date string, or a date library's value such as a dayjs or Luxon one. Before, called with no `date()` before them, they compared a number or such a value as a time, and passed any string. Convert a date library's value first, with `toDate()` for dayjs or `toJSDate()` for Luxon.
  - **Breaking:** `dateRange()` throws a `TypeError` as it is built when a bound is no valid `Date`, with a message given or not: `dateRange() takes a valid Date as min`, or `as max`. Before, without a message it threw the `RangeError` of `toISOString()`, and with one it built and checked nothing past that bound. A `Date` from another realm is a valid bound. It still reads its bounds each time it checks, and a bound made invalid after it was built fails every date.
  - **Breaking:** `todayOrFuture()` reads today each time it checks. Before, it worked out today's midnight as it was built, so a schema built when a module loads took yesterday's dates from the first midnight on.
  - **Breaking:** `enumValue()` of a numeric enum takes its values only, as `parseEnum()` reads the enum: a name such as `'Low'` fails, or `'Half'` of `Half = 0.5`, whatever `excludedValues` holds, and the default message lists the values only. Before, the names passed, typed as the enum. A string enum takes what it took before, and so does a member whose name reads as a number, such as `'01'` or `200`. For an enum of either kind, the default message lists the values that pass, each once: a value two members share is named once, where it was named for each, and an excluded value is left out, where it was listed though it fails. With every value excluded, it is `No value is allowed`.
  - **Breaking:** `parseEnum()` takes every member, whatever its name. A member named `'01'` or `200`, as in `{ 200: 'OK' }`, is found by its value, or by its name as a string such as `'200'`; before, every value of such an enum failed. The name of a numeric member that is no integer, such as `'Half'` of `Half = 0.5`, gives its value, `0.5`; before, it gave the name.
  - **Breaking:** `date()` and `parseDate()` take a `Date` from another realm, such as an iframe or `node:vm` makes, as `dateRange()` and the others do; before, both failed it. `date()` reads a date's time without running the value's own code, so a subclass whose `getTime` throws passes as its time says, where `date()` threw. A value that only inherits from `Date.prototype`, such as `Object.create(Date.prototype)`, fails `date()` with its message, where it threw a `TypeError`, and fails `parseDate()`, which passed it as a date.
  - Fixed: a test double that replaces `Date`, installed before pipelines loads or after, works with the date validators as it does for the code under test, and stops counting once it is removed. The `Date` in effect at each check decides what a date is, known by its `prototype`: no check calls it to learn that, and pipelines calls it once as it loads, with `0`, only when that `prototype` holds no date. Every time, now's included, is read with the `valueOf` of its dates, which gives a date's time as `getTime` does; now is the date `new Date()` makes at each run, and no other check calls `Date`. A clock fake that is a subclass, or a plain function or a spy that returns a date, sets now and changes nothing else, and a one-shot implementation is left to the code under test unless a check against now runs first, or pipelines loads under it; before, under a plain-function fake, `date()` failed a real `Date`, `parseDate()` gave the fake's date for any string or timestamp, and `parseISODate()`, `isoDate()` and `isoDateTime()` failed valid dates. A replacement that wraps a date of its own, as timezone-mock's does, makes what is a date while it is installed, as before. A mock of `Date.now` or of `Date.prototype.getTime` changes nothing, and so does one of `valueOf` set after pipelines loads. One of `valueOf` set before is the `valueOf` read with, so every date reads as it says, and `isDate()` is true for any object it gives a time for, which `date()` and `parseDate()` then take, where 0.9.0 failed them; 0.9.0 compared dates through `valueOf` too. A mock of another method of `Date.prototype`, such as `toISOString`, reaches the dates the validators make, as before.
  - New: `isDate()`, `timeOf()` and `dayOf()` tell a `Date`, read its time and give its UTC day as `YYYY-MM-DD`, as the date validators do: a `Date` from another realm included, without running the value's own code, as the `Date` in effect makes them. `@railway-ts/use-form` reads dates with them. `dateRange()`'s default message names its bounds' days with `dayOf()`'s arithmetic, so a mock of `toISOString` no longer changes it.
  - Fixed: `toStandardSchema()`'s `validate()` never throws, and the promise it returns for an async validator never rejects. A thrown value whose message can't be made without a throw of its own, such as an object with no prototype, one whose `toString` throws or a revoked `Proxy`, gives one issue with the message `Validator threw a value that can't be made a string`. An `Error` whose `message` is no string gives the error as `String` gives it, such as `Error: [object Object]`, so an issue's message is always a string.
  - Importing a validator that checks one value alone, such as `import { string }`, costs 190 B minified and brotli-compressed, where 0.9.0 took 1,168 B and 0.6.1 157 B: such a validator no longer brings the code that reads parts into a bundle. A bundle that uses no validator leaves out the shared value part. The schema module as a whole takes 6.80 kB, where 0.9.0 took 5.88 kB.

## 0.9.0

### Minor Changes

- 7c73795: What a schema says it is made of (`partsOf`) is read when it is asked, by the rule the schema runs by. Building a schema reads nothing of the list or the record it is given. Fixes #67.

  - **Breaking:** `partsOf` reads the list given to `union()` or `tuple()`, and the record given to `object()` or `discriminatedUnion()`, each time it is asked, as the schema reads them each time it runs. Before, a combinator copied the list or the record as it was built, and said that copy. So a field added to the record after `object()` was built is said now, as it is checked, and a field replaced is said as it is then. Every validator but one that checks one value returns a new object at each ask, frozen. A list or a record in it is one an earlier ask said while what it holds is the same, so `partsOf(user).fields` is the same record until a field changes.
  - **Breaking:** a record's fields, and a map's variants, are the keys `Object.keys` gives of it, when the schema runs and when it is asked. A key that is a symbol is no field, and is not said. A strict `object()` fails every other key of the value with `Unexpected field`, and `discriminatedUnion()` picks a variant only under one of those keys: a value whose discriminant is any other key fails with `fallbackMessage`.
  - **Breaking:** a getter in the record given to `object()` or `discriminatedUnion()` is read each time the record is asked, as each time the schema runs. A getter that gives a validator: that validator is the field. One that gives `undefined`, `null` or anything else falsy: its key is no field, as the schema skips it when it runs. Before, its key was said whatever it gave, with a validator that stood for the getter. While a getter throws, the schema says nothing, and asking throws nothing.
  - **Breaking:** a getter at an index of the list given to `union()` or `tuple()` is read when the schema runs or is asked, never as it is built. Before, it was read once as the schema was built, so a getter that keeps what it built could keep a schema built before the one it names was there.
  - **Breaking:** `withParts()` reads the parts you give it when it is asked, never as it is called, and throws nothing. Before, it read them as it was called, and an error a getter of them threw reached you. Now the validator it returns says nothing while reading them throws. A `fields` or `variants` record in them is read as `object()` reads its record, so an entry that is `undefined`, `null` or otherwise falsy is left out, where before the validator said nothing.
  - **Breaking:** parts `partsOf` finds that this copy of the package didn't build, such as parts another copy set, are read by the same rule. An entry that is `undefined`, `null` or otherwise falsy is left out of a record, where before such parts said nothing; a key that is a symbol is dropped; and the answer is a new frozen object, not the object found. While reading them throws, `partsOf` says nothing, where before the error reached you. So it does for a validator that throws as it is checked for parts, such as a revoked Proxy.
  - **Breaking:** `partsOf(validator, budget)` takes a `PartsBudget`, `{ left: number }`, to bound what it reads, for code that walks what a schema says. Each call spends 1 for the validator, 1 for each index of a list it reads, and 1 for each key of a record, every key `Object.keys` gives, before it reads any. A read that would spend more than is left isn't made: the call sets `left` to 0 and says nothing. Pass one budget to every call it should bound, and the walk ends having read no more than that, even through a schema that builds new schemas each time it is read. Without a budget, `partsOf` reads all there is. An array method passes its index as the second argument, so `members.map(partsOf)` no longer compiles, and throws a `TypeError` in JavaScript: write `members.map((member) => partsOf(member))`.
  - Fixed: `tuple()` reads its list of validators by index, as `union()` does, and calls no method of the list. Before, it ran what the list's own `entries()` gave.
  - Fixed: a run of `tuple()` given an array reads its list's length once, as it starts, and checks the array against it, so it is ok only when it checked every item, and `partsOf` reads the length once as an ask starts, so it says the items a run checks. Before, an entry a validator took out of the list as the tuple ran ended the run there, and the tuple was ok without checking the items after it; now that entry throws a `TypeError`, as a hole in the list does. An entry added as it ran made it check an item the array doesn't have.
  - `object()` reads the keys of its record each time it runs. So given a record it can't read, which its types rule out, such as `null`, it throws the `TypeError` for every object it validates. Before, it returned `ok({})` for `{}`.
  - The docs show a schema that names itself through a getter that keeps what it built, next to one that builds a schema each time it is read: it builds once, so it checks faster.

  Building costs less. `object()`, `discriminatedUnion()`, `union()`, `tuple()`, `chain()` and `chainAsync()` read nothing of their list or their record as they are built, so they take the same time whatever their size: the first four about 50 ns under Bun and 140 to 270 ns under Node, where 0.8.1 took 1.6 µs and 5.6 µs for an `object()` of 50 fields, and a chain of three, its steps built with it, about 90 ns under Bun and 330 to 350 ns under Node, where it took 400 ns under both. They copy and freeze their list or their record at the first ask instead, so that ask costs more: a `union()` of 50 members takes 3.8 to 4.1 µs under Bun, where it took 0.7 to 0.8 µs, the time Bun takes to freeze such a list. Building a schema and asking it once costs what 0.8.1 took, or less, but under Node for a schema of many small parts, of the kind a form is given: for that `union()`, 3.8 µs under Bun, where it took 5.2 µs, and 0.6 µs under Node, where it took 2.7 µs; for an `object()` of 5 fields, 4 of them chains, each of its 18 validators asked once as a form asks them, 3.0 µs under Bun, where it took 3.3 µs, and 5.6 µs under Node, where it took 4.9 µs. Each later ask returns the copy the last one made while nothing changed: an `object()` of 50 fields takes about 280 ns under Bun, where it took 130 ns, and 950 ns under Node, where it took 3.1 µs; a `union()` of 50 members about 460 ns under Bun, where it took 400 ns, and 300 ns under Node, where it took 820 ns; and that `object()` of 5 fields, asked again, 1.1 µs under Bun, where it took 0.8 µs, and 1.4 µs under Node, where it took 1.2 µs. Validating costs about the same, but under Node a schema whose record holds a getter takes about 4 to 17% longer for each object it validates.

## 0.8.1

### Patch Changes

- 22119be: `literal()` and `oneOf()` build for any value, `literal(NaN)` accepts `NaN`, and `parseString()` no longer throws.

  - Fixed: `literal(NaN)` accepts `NaN`, as `oneOf([NaN])` does. Before, it accepted no value, since `NaN` is not equal to itself. `0` and `-0` still match each other. Fixes #86.
  - Fixed: `literal()` and `oneOf()` build for any value. Before, their default message turned each value into a string, which threw as the schema was built for an object without a prototype, such as `Object.create(null)`, for one whose `toString` throws, and, in `oneOf()`, for any symbol. Fixes #87.
  - Fixed: `oneOf()` throws a `TypeError` when it is built with anything but a list, which its types already rule out. Before, a JavaScript caller's `oneOf('admin', message)` matched any substring, accepting `'adm'` and `''`, and `oneOf(new Set(['a']), message)` threw on every validation.
  - Fixed: `parseString()` fails a value that `String()` can't convert with its message (`Must be convertible to string` by default). Before, it threw while validating: for JSON such as `{"toString":1}`, a list holding such an object, an object without a prototype, and one whose `toString` throws.
  - The default message of `literal()` names a primitive as before, and so does `oneOf()`'s, except `null`, `undefined` and a symbol. A record (`isObjectRecord`: a plain object, or an instance of a class that sets no type tag of its own) is named by the string `String()` gives it, as before: `oneOf([RED, GREEN])` of a `Color` class whose `toString` returns its name says `Value must be one of: RED, GREEN`. A record that `String()` can't convert, or whose string is empty or a type tag such as `[object Object]`, any other object, a list and a function are named `the expected object` or `the expected function`. Before, `literal([])` said `Value must be ''`, `literal({})` said `Value must be '[object Object]'`, a function's message printed its source, and a `Date`, a `URL`, an `Error`, a `RegExp` or an instance of a class with a type tag of its own was named by its string. In `oneOf()`, `null` and `undefined` are named by those words, a symbol as `String()` names it, such as `Symbol(a)`, and a hole in the list as `undefined`: `oneOf([null, undefined])` said `Value must be one of: , ` and says `Value must be one of: null, undefined`.
  - Under Node, building a `literal()` or a `oneOf()` takes up to about 30 ns longer for each record it is given, and `literal()` of a primitive about 10 ns longer. `oneOf()` takes about 5 ns longer for each string in its list, and about 10 ns for each number. Validating costs the same, and the default message takes the same memory.

## 0.8.0

### Minor Changes

- aa6d86d: `object()` takes a record only, and `isObjectRecord` and `isPlainObject` say what a record and a plain object are.

  - New: `isObjectRecord(value)`, from `@railway-ts/pipelines/schema`. A record is an object read by its own keys: a non-null object that is no list, whose type tag is `Object`, as `Object.prototype.toString` gives it. An object literal, what `JSON.parse` gives for `{…}`, an `Object.create(null)`, an instance of a class that sets no type tag of its own, Node's `process.env` and an object literal from another realm, such as an iframe or `node:vm`, are records. So is an object whose tag can't be read, such as a strict config object behind a Proxy that throws for a key it doesn't hold: it is read by its own keys, as before. A list is not, whatever its prototype was set to. Nor is a value with a type tag of its own: a `Date`, a `Map`, a `Set`, a `RegExp`, a typed array, a `FormData`, a `URLSearchParams`, an `Error`, a promise, `Math`, `JSON` or `arguments`. Nor is a `Blob` or a `File`, even where a DOM library such as happy-dom builds one without a tag. It narrows the value to `Record<string, unknown>`.
  - New: `isPlainObject(value)`. A plain object is a record whose prototype is `null` or a root object, one whose own prototype is `null`: an object literal, what `JSON.parse` gives for `{…}`, an `Object.create(null)`, and an object literal from another realm. An instance of a class is a record, and is not plain. Neither is an `Object.create(proto)`, unless `proto` is itself a root object. It narrows the value to `Record<string, unknown>`.
  - **Breaking:** `object()` and `discriminatedUnion()` fail a value that is no record with `Expected an object`, at the value's own path. Before, they read any object by its own keys. An `object()` whose fields are all optional returned `ok({})` for `[]`, a `Date`, a `Map`, a `Set` and a `RegExp`, and one built with `{ strict: false }` did for any list. So `union([settings, array(string())])` gave `[]` to `settings` and returned `{}`: it returns `[]` now. A list that carried the discriminant as a key of its own was validated as that variant.
    - A strict `object()` already failed a list that holds something, with an `Unexpected field` error for each index, such as `Unexpected field: '0'` at `['0']`. It fails with one `Expected an object` at the list's path now.
    - A `FormData` or a `URLSearchParams` given straight to `object()` fails too. Validate `Object.fromEntries(form)`. happy-dom builds a `FormData` without a type tag, so a test run under happy-dom sees its fields missing instead.
    - An instance of a class, Node's `process.env` and an object that inherits from another one are read by their own keys, as before. An instance of a class that sets a type tag of its own (`Symbol.toStringTag`) is no record: it fails with `Expected an object`.
  - **Breaking:** `decodeResult()` fails a value that is no record with the cause `Expected an object` at `[]`: a list, a `Date`, a `Response` passed without `.json()`. Before, the cause was `Must be a boolean` at `['ok']`, and a list that carried `ok` and `value` as keys of its own was decoded as a `Result`.
  - **Breaking:** `emptyAsOptional()` runs its validator for a `Date`, a `File` and a `Blob`. Before, each gave `ok(undefined)` and the validator never ran, so `object({ born: emptyAsOptional(date()) })({ born: new Date(0) })` returned `ok({ born: undefined })`. Only `''`, `[]`, `{}`, the `File` a blank file input sends, which has no name and no bytes, and an empty `FileList` are empty: a blank file field read from a `FormData` still gives `undefined`, and so does `input.files` of a blank file input. Fixes #88.
    - Every other object with no keys of its own reaches the validator too, where it gave `ok(undefined)` before, whatever it held: a `Map`, a `Set`, a `URLSearchParams`, a `FormData`, a `URL`, a `RegExp`, a Temporal value and an instance of a class with no fields of its own.
  - Fixed: a field named `__proto__` is a key of what `object()` returns. Before, `object({ ['__proto__']: required(string()) })` given `{"__proto__":"x"}` returned `ok({})`, and an object validated at that field became the prototype of what was returned.
  - Fixed: `formatErrors` keeps an error at a path named `__proto__`. Before, it dropped it, so `validateAndFormatResult` returned `{ valid: false, errors: {} }` for a strict `object()` given `{"__proto__":1}`. The error is under the key `__proto__`, as a key of the object's own.
  - Fixed: `array()`, `unique()`, `tuple()` and `tupleOf()` read a list by its indexes, from 0 up to its length, and call no method of it. Before, a list with an `entries()` or an `at()` of its own was validated by what that method gave: `array(string())` returned `ok(['a', 'b'])` for a list of two numbers whose `entries()` gave those strings. A list with no prototype has no such method: each of the four threw a `TypeError` for one, and validates it now.

  Under Node, `object()` takes about 10 to 18 ns longer for each object it validates, and under Bun about 3 ns.

## 0.7.1

### Patch Changes

- 38cf6d3: Two things about the functions the schema entry returns are fixed. Both came with 0.7.0.

  - No validator is a function named `run`. Under Node, the validators built by `literal`, `stringEnum`, `object`, `required`, `optional`, `emptyAsOptional`, `array`, `tuple`, `tupleOf`, `union`, `discriminatedUnion`, `chain`, `chainAsync` and `withParts` were, and so was the validator `partsOf` gives for a field or a variant that is a getter. Under Bun, the one built by `literal` was. Each has an empty `name`, as every validator had in 0.6.1. Fixes #79.
  - A validator built by `withParts` has a length of 1, as every other validator has. So have `stringEnum()`, which is built with it, and the validator `partsOf` gives for a field or a variant that is a getter. They had a length of 2, so `curry(stringEnum([...]))('admin')` returned a function waiting for a second argument. Fixes #78.

  No validation result changes, and the function `withParts` wraps is called with the value and the path as before.

  One call that worked in 0.7.0 alone now throws: `curry(v)(value)(path)` for a validator `v` built by `stringEnum()` or `withParts()`, or given by `partsOf` for a getter. As for every other validator, and as in 0.6.1, `curry(v)(value)` already returns the result. `curry`'s types still ask for the second call: #81.

## 0.7.0

### Minor Changes

- bdc8abc: A schema says what it is made of.

  - `partsOf(validator)` returns what a validator says it is made of, as parts with a `kind`: `object` its fields and whether it is strict, `array` its item (`tupleOf` too, with its `length`), `tuple` its items, `union` its members, `discriminatedUnion` its field and variants, `required`, `optional` and `emptyAsOptional` the validator they wrap, `chain` (`chainAsync` too) its steps. A validator that checks one value, such as `string()`, `parseNumber()` or `literal('a')`, says `{ kind: 'value' }`. These say nothing, and `partsOf` returns `undefined` for them: a rule such as `minLength()`; `parseJSON()`; a `literal()` of an object, an array or a function; `parseString()`; a combinator given what the types reject in place of the list, the record or the one validator it takes, such as `union(5)` or `object(null)`, or as an entry of that list or record, such as `union([5])` or `object({ a: 5 })`, but for an entry `object()` and `discriminatedUnion()` skip (below); and a validator of your own. So does anything under the key that isn't parts of a kind it knows, with the body that kind has, and a key the function only inherits.
  - The `fields` record of an `object` and the `variants` record of a `discriminatedUnion` have no prototype, so `parts.fields[key]` and `key in parts.fields` answer for the schema's own fields only: `parts.fields['constructor']` is `undefined` unless the schema has a field named so. They hold the validators the schema runs: an entry that is `undefined`, `null` or otherwise falsy, which `object()` and `discriminatedUnion()` skip when they run, is left out, unless its key is a getter, which is always said.
  - `withParts(validator, parts)` is a combinator for a function of your own: it returns a new validator that runs the one it was given and says `parts`. A function around a schema, such as a debounced one, says nothing, and `withParts(debounce(userSchema, 300), { kind: 'wrapper', inner: userSchema })` says it holds what the schema holds. It records the kind and that kind's members, read wherever they live on the object you give it, and nothing else. It takes any validator and throws nothing of its own: given parts that `partsOf` couldn't read back, which the types reject, the validator it returns says nothing, and an error thrown by a getter of the parts you give it reaches you. A `Validator` stays one in its type, and so does an `AsyncValidator`.
  - A validator is still a plain function and runs as before. What it says is under a symbol key, so `Object.keys`, spread and `JSON.stringify` don't see it.
  - A combinator reads the list or the record it is given once as it builds its validator, to record what it holds, and still reads it each time the validator runs. So a field added to the record afterwards is checked, and isn't among what the schema says. A combinator builds whatever it is given, as before: when reading its list or record throws, the validator says nothing and runs as before. A getter at an index of a list is read once as the validator is built, unless an entry before it is no validator, and so is a getter in a record given to `withParts` as `fields` or `variants`. What it gave then is what is said.
  - `object()` and `discriminatedUnion()` don't run a getter of their record as they are built. So a schema that names itself through one (`get children() { return array(node); }`), a getter that builds a schema each time it is read, and one that keeps the schema it built all build and run as before. The schema says the getter's key with a validator that stands for it: called, it runs what the getter gives then; asked what it says, it says what the getter gives then, and nothing while the getter throws or gives no validator. A record whose keys are getters that each give a validator, as a bundler makes of `import * as fields`, says what the plain record says. A field that is a function of your own says nothing below it.
  - What a validator says is fixed when it is built, and names only validators that were there before it, with that one exception: what is said below a getter is read when you ask, and a schema that names itself through a getter says parts that lead back to it. Code that walks everything a schema says needs a bound of its own, such as a path to follow or a depth. Noting the validators it has met ends the walk only where the getter gives the same validator each time it is read, not where it builds a new one.
  - New type: `SchemaParts`.

## 0.6.1

### Patch Changes

- b043e14: `union` fixes:

  - With `collectAllErrors: false`, `union` tries every validator until one accepts the value, as it does by default. It stopped at the first validator that failed, so `union([string(), number()], { collectAllErrors: false })(42)` was an error, though `number()` accepts `42`. A union that fails still reports only the first validator's errors. Values such a union rejected before now pass, and a union whose first validator is sync and fails now runs the async validators after it, so it can return a `Promise`, as its `MaybeAsyncValidator` type allows. Fixes #45.
  - A failing `union` keeps each error's `cause`. It rebuilt every error as `{ path, message }`, so a `cause` set by your own validator was lost, with or without `errorPrefix`. `errorPrefix` now changes only `message`. Fixes #48.
  - `errorPrefix` goes before the error of a union with no validators too, as it does before every other error.

## 0.6.0

### Minor Changes

- bfb5029: Options accept an explicit `undefined`. With `exactOptionalPropertyTypes` on, `validate(value, validator, { abortEarly: maybe })`, `object(schema, { strict: maybe })` and `union(validators, { errorPrefix: maybe })` now type-check. At runtime, `undefined` already meant "not set". `union`'s options are a named, exported type, `UnionOptions`. Part of #41.

  - `validate`'s `path` and options arguments accept `undefined` too, with or without the flag. `validate(value, validator, maybeOptions)` and `validate(value, validator, path, maybeOptions)` failed to compile when the argument could be `undefined`, though `validateAndFormatResult` accepted it.
  - **Breaking with `exactOptionalPropertyTypes`:** `ValidationError.cause` and `ValidateOptions.abortEarly` are typed `?: T | undefined`. Passing a `ValidationError` or `ValidateOptions` to your own type written without `| undefined`, such as `cause?: ValidationError[]`, no longer type-checks; add `| undefined` there. Without the flag, nothing changes.

## 0.5.0

### Minor Changes

- c42edbb: `object()`'s output keys now match its input, and `InferSchemaType` is exactly a validator's output type. Fixes #17.

  - **Breaking:** `object()` no longer adds a key the input doesn't have, unless its validator returns a value. `object({ age: optional(number()) })` turns `{}` into `{}`, not `{ age: undefined }`. A key the input has is kept, even when its value becomes `undefined`: `{ age: null }` gives `{ age: undefined }`. Code that reads `'age' in output` or `Object.keys(output)`, or compares the output with `toStrictEqual` or a deep-equal that counts keys, may see a difference. Spreading the output over a record (`{ ...record, ...output }`) no longer overwrites fields the input didn't send.
  - **Breaking:** `object()` and `discriminatedUnion()` read only the input's own properties. A key the input inherits, like a getter declared on a class, is missing: `optional()` leaves it out and `required()` fails. A missing optional key named like an `Object.prototype` member, such as `toString` or `constructor`, no longer reads the built-in and fails validation.
  - **Breaking:** `InferSchemaType<V>` no longer rewrites the output type, so it is what `validate()` returns. A hand-typed `Validator<unknown, { a: number | undefined }>` now infers a required `a`, as the validator declares it.
  - `InferSchemaType` keeps class instances: `URL` from `parseURL()`, `File`, and classes with private fields were turned into plain object types that weren't assignable to the class. It also works for validators whose input isn't `unknown`: `InferSchemaType` of `minLength(3)` is `string`, not `never`.
  - **Breaking with `exactOptionalPropertyTypes`:** optional keys are typed `age?: number | undefined`. Without the flag this is the same type as before. With it, the type now says the key can hold `undefined`, as the runtime allows, so a value like `{ age: undefined }` or `{ age: maybeAge }` is accepted. Code that assumed a present key is never `undefined` gets a type error, and so does an annotation written `age?: number`, such as the `refineAt<{ age?: number }>` type argument the 0.3.0 notes suggested: write `age?: number | undefined`, or use `InferSchemaType`.

## 0.4.2

### Patch Changes

- 05e206f: **Security:** `discriminatedUnion()` no longer lets crafted input skip validation. It looked the discriminant up in the validator map without checking for an own key, so a value naming an `Object.prototype` member ran that built-in as the validator. `'constructor'` returned the input itself, so an input shaped like an `ok` Result, such as `{ type: 'constructor', ok: true, value: … }`, passed unvalidated. `'toString'`, `'valueOf'` or `'__proto__'` returned a non-Result or threw. The lookup now uses only the map's own keys, and any other value fails with the fallback message. Upgrade if you validate untrusted input with `discriminatedUnion()`.

## 0.4.1

### Patch Changes

- 07c3e36: Correct the bundle sizes quoted in the README, and the TypeScript badge (6.0+).

## 0.4.0

### Minor Changes

- 62f9376: Add `decodeResult` to `@railway-ts/pipelines/schema`. It reads a `Result` sent as JSON back into a typed `Result` with no cast. A `Result` serializes to `{ ok: true, value }` or `{ ok: false, error }`, so the server sends it as is (`Response.json(result)`), and the client calls `decodeResult(await res.json(), schema)`. The value is checked against the schema, and the error list against `ValidationError[]`. Anything else, such as an error page's JSON or a value the schema rejects, becomes one error at path `[]` (default message `'Unexpected response'`), and the reasons go in its `cause`. Write each `object()` in a response schema with `{ strict: false }`, so the server can add fields without breaking older clients.

  - `ValidationError` gains an optional `cause?: ValidationError[]`: the errors that explain this one, like `Error.cause`. Only `decodeResult` sets it.
  - **Breaking:** a type that has its own `cause` of another type (for example `cause: unknown` from mapping an `Error`, or `cause?: string`) is no longer assignable to `ValidationError`, so passing it to pipelines or to use-form's `setServerErrors` is a type error. Rename that field, or map each error to `{ path, message }`.

## 0.3.0

### Minor Changes

- 4f280d7: Add `isResult(value)`, which tells whether any value is a `Result`.
- 8c66e2a: `object()` now types optional fields as optional keys (`{ age?: number }`), the same shape `InferSchemaType` gives. Before, they were required keys typed `number | undefined`. Code annotated with the old shape may need updating. This includes `refineAt<…>` type arguments that write `age: number | undefined` (write `age?: number`, or use `InferSchemaType`), and generic helpers that return `object(schema)` as `Validator<unknown, T>` (let TypeScript infer the return type).
- 2c5dbc2: Requires TypeScript 6.0 or later (was 5.0) and Node.js 22.12 or later (was 18).

## 0.2.1

### Patch Changes

- ae052e8: TypeScript is now an optional peer dependency. npm, pnpm and Yarn no longer install TypeScript into JavaScript projects that use the package; in TypeScript projects the `>=5.0` requirement is still checked.

## 0.2.0

### Minor Changes

- 89e8f83: ESM-only, with fixed type declarations. Both changes can break existing code, so this ships as a minor.

  - **ESM-only.** The CommonJS build is gone. `import` works as before on Node.js 18+. CommonJS code can still `require()` the package on Node.js 20.19+ or 22.12+, where Node loads ES modules from `require()`; with TypeScript, that needs `module: nodenext` and TypeScript 5.8+. Older Node.js versions, older TypeScript CommonJS setups, and test runners that load modules as CommonJS (such as Jest without ESM support) need to switch to ESM or transform the package. Every module system now sees one copy of the code and one set of types.
  - The `RESULT_BRAND`, `OPTION_BRAND` and `TupleType` declarations are back in the published declaration files. They were marked `@internal` and stripped, while `Result`, `Option` and `tuple()` still referenced them, so with `skipLibCheck` on (the usual setting) a hand-written `{ ok: true, value }` object type-checked as a `Result` and `tuple()` lost its element types. Code that type-checked only because of that may now report errors: build values with `ok()`, `err()`, `some()` and `none()` instead of object literals.
  - The brands use `Symbol.for`, so values created by any entry point, or by a second installed copy of the package, are recognized everywhere.
  - Built with tsdown instead of tsup: one shared runtime chunk for Option and Result, no phantom declaration exports, one source map comment per file.
  - Repository links now point to the `railway-ts` monorepo.
