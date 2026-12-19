# Upgrading @railway-ts/use-form

What changes for an app written for an earlier version, and what to do, newest first. Each version's full notes are in the [CHANGELOG](https://github.com/sakobu/railway-ts/blob/main/packages/use-form/CHANGELOG.md). Before 1.0 a minor version can change behaviour, so read every section between your version and the one you install. Each use-form minor needs the `@railway-ts/pipelines` minor its peer range names: install the two together.

## To 0.26

- **Requires pipelines 0.18.**
  - **What a form shows for a union:** a `union()` that fails reports the errors of the members the values fit, where it reported every member's, and the form showed the last listed at each path. Under `union([object({ kind: literal('circle'), radius: number() }), object({ kind: literal('square'), side: number() })])`, `{ kind: 'circle', radius: 'big' }` shows `radius: Must be a number`, where it showed `radius: Unexpected field: 'radius'`, `kind: Value must be 'square'` and `side: Must be a number`. Values no member fits show one error for each place, saying what was expected there: `kind: Value must be one of: circle, square` for `{ kind: 'triangle' }`, or `Expected a string or a number` for `true` at a field of `union([string(), number()])`. The places are the fields of the members the values matched furthest, so a card-or-bank union given `{ method: 'card', network: 'amex' }` shows `network: Value must be one of: visa, mc` alone, and not `method` too. A union set aside inside another shows its own `message` and `errorPrefix` there: `union([shape, nullable()])`, with `shape` given `{ message: 'Pick a shape' }`, shows `kind: Pick a shape`. **Do:** nothing, unless a test of yours expects every member's errors. Give `union()` a `message` to word what each place says.
  - **`discriminatedUnion()`'s message:** a tag that names no variant, a missing tag or one that is no string shows `Value must be one of: text, image` at the tag's field, where it showed `Invalid discriminant value for 'type': 'video'` or `Missing or invalid discriminant field 'type'`. A `fallbackMessage` shows as given, where `: 'video'` was added to it, and now for a missing tag or one that is no string too, which showed `Missing or invalid discriminant field 'type'` whatever the `fallbackMessage`. **Do:** nothing, unless a test of yours expects the old messages; to keep a message of your own, give it as `fallbackMessage`, which shows as it is.
  - **A write below more checks of one value is refused:** `integer()`, `finite()`, `isoDate()`, `dateRange()`, `pastDate()`, `futureDate()`, `todayOrFuture()`, `todayOrPast()`, `beforeToday()`, `afterToday()`, `matches()` and `oneOf()` of primitives now say what they take, as `string()` does, so the form knows nothing is below such a field. A write below one, such as `setFieldValue('startDate.x', 1)` for `startDate: required(dateRange(from, to))`, is refused and logged, where 0.25 stored it. **Do:** nothing, unless your code writes below such a field.
  - **Members set aside don't run:** a union doesn't run a member the values certainly fail, by its kind or by a field that takes only some values, so that member's predicates, transforms and getters don't run for them, and a union whose async members are all set aside answers at once. **Do:** nothing, unless a member's predicate, transform or getter does something besides checking, such as counting or logging, that must happen for every value: move it to a step that runs for every value, before the union.
  - **The same `Result` no longer promised:** a union reached again for the same part of a value may give a new `Result`, where its answer was the same object. **Do:** nothing, unless your code compares a validator's answers by identity; compare what they hold.
  - **What `partsOf()` says of a check of one value:** `{ kind: 'value' }`, with the kind it takes (`takes`) and its fixed values (`values`) when it says them, and checks of different kinds no longer say one shared object. **Do:** nothing, unless code of yours reads what a schema says: test `parts.kind === 'value'`, not the object's identity.
  - **A second argument that is no array is no path:** a validator called with the index `map()` passes, as `values.map(string())` calls it, which the types reject, checks the value at the root path, where it put the index in each error's path or threw. **Do:** nothing.
  - **New: `lazy()`,** for a schema that names itself. The form reads through it as it reads a getter: `children: required(array(lazy(() => category)))` is asked at every depth.

## To 0.25

- **Requires pipelines 0.17.**
  - **A value nested 500 keys deep or more fails:** `object()`, `array()`, `tuple()` and `tupleOf()` at a path of 500 keys or more fail with `Nested too deep: 500 keys or more` there, before they read the value. A form whose values nest that deep shows that error where a write threw a `RangeError`. **Do:** nothing, unless your values nest that deep.
  - **`curry()` with `flow()`, `uncurry()` and `untupled()`:** `curry(flow(…))` waits for every argument of the first function, as its types said, where it called it with one; not when the first function comes from `uncurry()` or `untupled()`: then what `curry()` gives is typed one argument per call and calls it on the first. `curry(uncurry(f))` and `curry(untupled(g))` give a value that can't be called, whose type names the reason. **Do:** curry a function whose parameters are all required.
  - **A read budget is for one walk:** a `PartsBudget` kept after its walk doesn't see a key added to a record it listed. **Do:** take a new budget for each walk, as the form does.

## To 0.24

- **Requires pipelines 0.16.**
  - **Errors in schema order:** an object's, a list's and a tuple's errors come in schema order whether a check answers now or later. When two fields report at one path, which only a validator that ignores its `path` does, the form shows the later one in schema order. **Do:** nothing, unless a validator of yours reports at a path it wasn't given.
  - **Async steps and predicates are awaited:** `chain()`, `refine()`, `refineAt()` and `when()` given one that answers later wait for it, where they took its promise for the answer (`refine(async …)` passed every value). Their types call such a schema one that may answer later, which the form handles as it handles any async schema.
  - **`unique()`'s key types:** a list check whose key's type fits a promise (`unknown`, `object`, or `unique<Item>(…)` with an object key) is typed as one that may answer later. **Do:** give the key its type, or put the item's type on the parameter: `unique('Duplicate', (item: Item) => item.id)`.
  - **`curry()` refuses a validator,** whose `path` is optional, and any function with an optional, defaulted or rest parameter, since its run-time length disagrees with its types. **Do:** wrap such a function in one whose parameters are all required.
  - **The taps wait for an async side effect:** `tap()` and `tapErr()` given one give `Result | Promise<Result>`, where they gave the Result at once, and the four taps are typed by what their side effect answers, so one that answers with a promise only sometimes, or whose answer is typed `unknown`, gives `Result | Promise<Result>` too. A side effect typed `(v) => void` that is async at run time, such as an `async onSave` in a `void`-typed prop, is typed sync but awaited, so the promise it gives is typed as a Result. **Do:** await what an async tap gives, and type a side effect that may be async as returning a promise.

## To 0.23

- **Requires pipelines 0.15.**
  - **A time zone for `dateRange()` and `dayOf()`:** they take `{ timeZone }`, as the day checks do. A form's own checks read days in the browser, so nothing changes there. **Do:** on a server that checks the same schema, give every check that reads a day the user's time zone, `dateRange()` included: one left without it reads a picker's moment as the server's day. See pipelines' recipe [Today on a Server](https://github.com/sakobu/railway-ts/blob/main/packages/pipelines/docs/RECIPES.md#today-on-a-server).
- **A `DOMException` from another realm in a form's values, or a subclass of it with a type tag of its own, compares as an `Error`.** A real one holds its message in a getter, so it compares as before.

## To 0.22

- **Requires pipelines 0.14.**
  - **Messages of a list:** the default message of `oneOf()` and `stringEnum()` is made when a value fails, from the list as it is then, so options added to the list after the schema is built are named. It names each value once, and an empty list gives `No value is allowed`, where it gave `Value must be one of: ` and nothing. `dateRange()` names its bounds as they are when a value fails, and `literal()` names an object by the string it gives then.
  - **`stringEnum()` refuses a list that is no list,** with a `TypeError` as the schema is built, as `oneOf()` does. **Do:** pass the allowed values as an array.
  - **A schema's validator that answers with a promise of another realm, or any other thenable, is awaited,** as a field validator's already was. `object()` and `array()` threw a `TypeError` for one.

## To 0.21

- **Requires pipelines 0.13.**
  - **`parseDate()` text:** with a railway schema, `parseDate()` fails a text field's date unless it is a day (`YYYY-MM-DD`), an ISO datetime, or what a `Date` writes of itself with `toString()` or `toUTCString()`. Typed and local forms, such as `'12/14/2026'`, `'Dec 14, 2026'` or `'2026-12-14 19:30'`, fail with its message, where each engine read them its own way, some as another day. A date input's and a `datetime-local` input's text pass as before. **Do:** bind a date field to `<input type="date">`, or read typed text with a date library and set the `Date`.
  - **Messages:** a message given to `date()`, `parseBigInt()` or `stringEnum()` shows for every failure, where an invalid date showed `'Invalid Date'`, a number that is no integer showed `'Cannot convert non-integer number to BigInt'`, and a value that is no string showed `'Value must be a string'`.
- **A date field compares days with the day checks.** `pastDate()` and `futureDate()` compare moments, and to them a day is the moment midnight UTC: a birth date checked with `pastDate()` took tomorrow's date from 6pm in Chicago in winter. **Do:** check a field that holds a day with the new `todayOrPast()`, `beforeToday()` or `afterToday()`, or with `todayOrFuture()`. Keep `pastDate()` and `futureDate()` for a field with a time of day.
- **Test doubles of `Date`:** under one that holds a time past what a `Date` holds, such as `Infinity`, a date input shows that date as empty, and two such dates compare equal, as two invalid dates do.

## To 0.20

- **A path under a list names an item only by an index written as JavaScript writes one.** A write to `items.01`, or to any other key under a list that is no index, such as `items.name`, is refused and logged, where `items.01` wrote item 1. **Do:** build item paths from numbers, `` `items.${index}` ``, and read an index from a select's text with `Number()` first. An array helper's index can still be a string of digits.
- **`setValues` takes only a plain object or a class instance with fields.** A `Map`, a `Set`, a `Date`, a typed array or an `Error` is refused and logged. **Do:** pass `Object.fromEntries(map)` for a `Map`'s entries, or spread a value's fields into a plain object.
- **Two `Error`s compare by what they carry.** A form that holds an `Error` turns dirty when it is replaced by one with another message, cause or inner errors, and stays clean for an equal one, where it compared fields only, or identity. One whose message is a getter, as a `DOMException`'s is, compares as before.
- **Every method that acts on the form stays the same function.** `setFieldValue`, `setValues`, `setFieldTouched`, `handleSubmit`, `resetForm` and `validateForm` read the latest commit's schema, mode, `onSubmit`, `savedValues` and `messages`, as each needs them, when they are called, where a change of those made them new functions. An effect that lists one of them among its dependencies no longer runs again when those options change, even with an inline `onSubmit`. A `handleSubmit` kept from an earlier render checks with the latest schema and calls the latest `onSubmit`, where it used its own render's.
- **`push` and `insert` stop at a tuple's end.** With a railway schema, adding an item where the schema has no field at the list's new last index, as past the end of a `tuple()` or a `tupleOf()` list, is refused and logged, where it made the list longer than Save accepts.
- **A select bound to a `Date` shows its day**, `YYYY-MM-DD`, where it showed the date's JSON. **Do:** give the options of such a select `YYYY-MM-DD` values.
- **New: [`onRefusal`](./API.md#onrefusal)**, which receives each refused write in place of its `console.error` line: route it to your logger, or fail a test on it.

## To 0.19

- Requires pipelines 0.12. With a railway schema, each of these now fails with its message, where it passed: a select left on an empty option, for `parseEnum()` of a numeric enum, which gave the member whose value is 0; an empty or blank field, for `parseBigInt()`, which gave `0n`; `NaN`, for `parseNumber()`; an invalid `Date`, for `parseDate()`; and a datetime other than a day's midnight UTC, for `parseISODate()`, which reads a day: as `YYYY-MM-DD`, or as its `Date`'s JSON, `'…T00:00:00.000Z'`, which a form's own values send. A hand-written option value that spells a member's number another way, such as `value="01"` or `"1.0"` for the member 1, fails too. **Do:** where an empty option or an empty field means none, as in an optional field, wrap the parser in `emptyAsOptional()`: `optional(emptyAsOptional(parseEnum(Level)))` gives nothing for `''`, where `optional(parseEnum(Level))` gave the member whose value is 0. Make a binding of your own that stores a number input's `valueAsNumber` store `undefined` for an empty input, since `emptyAsOptional()` doesn't take `NaN` for empty. Where the empty option stood for a member, give it that member's value; write each option's value as `String()` writes the member's value, as `value={Month.Jan}` does; and read a timestamp with the new `parseISODateTime()`, but send a day as `YYYY-MM-DD` to `parseISODate()`, since a day written as local midnight with its offset is read by `parseISODateTime()` as that moment, the day before on a server in UTC for a day picked east of it.
- A date picker built from [the recipe](./RECIPES.md#date-fields-and-date-pickers) can say that a day that doesn't exist, such as 02/30, is no valid date: store `new Date(Number.NaN)` when the picker gives a date that names no day, as the recipe now does, and `parseDate()` fails it with its message. A date with a part left empty still says "Field is required": MUI X gives `null` for it. Before, the recipe stored nothing, so the field said "Field is required".

## To 0.18

- **A save that passes ends "every error shows".** After a submit attempt, every error shows until a save passes: a Save click's or an auto-save's, or with no `onSubmit`, until the checks pass. An error then waits for a touch again, as before the first Save: the fields that Save marked stay touched, so an error on one of them shows at once, while one on a path it didn't mark, such as a row added since, shows once the user touches it or saves again. An error that showed while the save ran keeps showing. A check that fails, an `err` from `onSubmit`, a throw, and a save that a newer version overtook keep every error showing. Before, every error showed from the first attempt until a reset ([`getFieldError`](./API.md#getfielderror)).
  - `setFieldTouched(field, false)` hides an error again after a save that passed.
- **The Save buttons the docs showed can get stuck.** A Save button disabled while `!form.isValid`, or while `form.submitCount > 0 && !form.isValid`, as the docs showed until 0.17, can now stay disabled with nothing on screen to say why. An error on a field the user hasn't touched waits for a touch while it keeps `isValid` false, now also after a Save that passed (a row added since) and on any auto-save form (a field a blank form's user hasn't reached), so the user can't click Save to see it.
  - **Do:** disable it while `!form.isValid && Object.keys(form.hiddenErrors).length === 0`, only while every error shows ([the recipe](./RECIPES.md#disabling-save-while-errors-show)).
- **Auto-save adds nothing to when an error shows.** With `autoSave` on, an error on a field the user hasn't touched waits for a touch, as without it, so a form that starts blank no longer shows "required" under fields the user hasn't reached. Switching auto-save on or off changes nothing that shows. Before, every error showed while auto-save was on ([`autoSave`](./API.md#autosave)).
  - **Do:** say why a save waits, in one place: `form.isDirty && Object.keys(form.hiddenErrors).length > 0`, naming the fields by its keys, their paths ([`autoSave`](./API.md#autosave) shows how). Without it, a save held back by an error on a field the user hasn't touched waits with nothing on screen.
- **Rows keep their own touches.** The array helpers' `insert`, `remove` and `swap` move each row's touches with it, where `touched` stayed by index, and `push` adds an untouched row, so an error now shows by its row's own touches. A list written whole through `setFieldValue` or `setValues` still keeps `touched` by index.
- **New: [`hiddenErrors`](./API.md#hiddenerrors)**, the errors `getFieldError` doesn't show yet. A gate of your own reads it: `form.errors.email !== undefined && form.hiddenErrors.email === undefined` is what `getFieldError('email')` tells. The gate the docs gave before, `(touched.email || submitCount > 0) && errors.email`, no longer matches.
- **An auto-save form checks a record that arrives**, in every mode, so `isValid` is false for a record the schema rejects. Before, in `submit` mode and in `blur` mode with no field touched, the record wasn't checked until the next edit. Its errors wait for a touch.
- `getFieldError('_root')` shows the form's root error by the same rule as any key. Read it from `errors._root`.

## To 0.17

- Requires pipelines 0.11.
- A date input shows the day pipelines' `dayOf()` reads: a `Date` at midnight UTC is that day in every time zone, and any other `Date` is its local day. Before, it showed every `Date`'s UTC day. **Do:** see [Date Fields and Date Pickers](./RECIPES.md#date-fields-and-date-pickers).

## To 0.16

- Requires pipelines 0.10. With a railway schema, an invalid date, or a value that is no `Date`, fails `dateRange()`, `pastDate()`, `futureDate()` and `todayOrFuture()`. **Do:** put `parseDate()` before them for a date input's text.

## To 0.15

- Requires pipelines 0.9. With a railway schema, a write to a field added to an `object()`'s record after it was built is taken, and a write to a field written as a getter that gives no validator is refused.

## To 0.14

- Requires pipelines 0.8, where `object()` takes a record only. An instance of a class that sets a type tag of its own (`Symbol.toStringTag`) under an `object()` field fails its submit with `Expected an object`. **Do:** give the form a plain object with those fields.
- The form looks inside what `object()` reads by key only. An `Error`, a value with a type tag of its own, a `String` object and a `Date` from another realm are one value: `setValues` replaces it, and nothing below it is read.

## To 0.13

- Requires pipelines 0.7.
- **A write to a field a railway schema doesn't have is refused.** `setFieldValue`, the bindings and the array helpers change nothing and log `useForm: the schema has no field "<path>", so the write was ignored.` once per path. `setValues` drops such keys.
  - A field only the screen holds, such as `confirmPassword` next to a schema of `email` and `password`: not in `initialValues`, its input stays empty and Save sends the other fields. In `initialValues`, Save fails with `Unexpected field: 'confirmPassword'`. **Do:** list it in the schema, or build the object with `{ strict: false }` ([the recipe](./RECIPES.md#dependent-fields--cross-field-validation)).
  - A field whose entry in the `object()`'s record is `undefined`, which only untyped code can write, is refused too, and the value it started with can't be changed or cleared.
- **An auto-save's save is no submit attempt.** It doesn't raise `submitCount` or mark fields touched; only a `handleSubmit()` the app calls does. A "Saved" badge keyed on `submitCount` never appears. **Do:** count saves in your `onSubmit`.
- **Array helpers.** `values` is typed `readonly TItem[]`, so `helpers.values.push(x)` and `.sort()` no longer compile, and mutating `values` on a field that holds no list throws a `TypeError`. **Do:** use the helper's methods, or copy the list (`[...helpers.values]`). A helper on a field that holds a value that is no list, `0` included, is ignored and logged; a missing field, `null` and `''` still start one.
- **A read through the prototype is blank.** A class getter (`get fullName()`) in the values reads `''` through `getFieldProps('profile.fullName')`. **Do:** hold the value as an own property, or compute it outside the form.
- A write with an empty path is ignored, and `setValues` given no object of values is ignored, each logged once.
- Every error showed once a submit was attempted, and while auto-save was on. 0.18 narrows both (above).
