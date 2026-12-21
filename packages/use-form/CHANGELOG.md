# @railway-ts/use-form

## 0.26.1

### Patch Changes

- 3b17354: **Docs:** three examples (GETTING_STARTED's dynamic list, and two in RECIPES) write `required(chain(string(), email()))`, as the other examples do: `email()` checks a string, so wrapping it in `required()` alone failed to type-check (TS2769). UPGRADING's note on a write below a check of one value takes an example that type-checks, `tags: required(array(oneOf(['a', 'b'])))`, where it showed `required(dateRange(from, to))`, which doesn't, and says that of a chain the form reads the first step only.

## 0.26.0

### Minor Changes

- 2161e0c: Requires `@railway-ts/pipelines` 0.18.

  - **Breaking:** the form needs `@railway-ts/pipelines` 0.18.
  - **What pipelines 0.18 changes for a form with a railway schema:**
    - a `union()` that fails reports the errors of the members the values fit, so the form shows the errors of the member meant: under a union of a circle and a square tagged by `kind`, `{ kind: 'circle', radius: 'big' }` shows `radius: Must be a number`, where it showed `radius: Unexpected field: 'radius'`, `kind: Value must be 'square'` and `side: Must be a number`. Values no member fits show one error for each place, saying what was expected there, such as `kind: Value must be one of: circle, square` or `Expected a string or a number`, or the union's new `message`: the fields of the members the values matched furthest, so a card-or-bank union given `{ method: 'card', network: 'amex' }` shows `network` alone, and a union set aside inside another shows its own `message` and `errorPrefix`;
    - `discriminatedUnion()` shows `Value must be one of: text, image` at its field for a tag that names no variant, is missing or is no string, where it showed `Invalid discriminant value for 'type': 'video'` or `Missing or invalid discriminant field 'type'`, and its `fallbackMessage` as given, now for a missing tag or one that is no string too;
    - `integer()`, `finite()`, `isoDate()`, `dateRange()`, `pastDate()`, `futureDate()`, `todayOrFuture()`, `todayOrPast()`, `beforeToday()`, `afterToday()`, `matches()` and `oneOf()` of primitives say what they take, as `string()` does, so the form refuses a write below such a field and logs it, such as `setFieldValue('startDate.x', 1)` for a `dateRange()` field, which 0.25 stored;
    - a schema can name itself through `lazy()`, which the form reads through as it reads a getter.
  - **Cost**, against 0.25.0 with pipelines 0.17.1, under Node 26 and Bun 1.4, in three runs (medians): a keystroke, a `setValues`, a submit and a render of typical forms cost at most 0.9% more under Node, and a live write in a form of 500 rows 15% less; at most 0.6% more under Bun, but for a live write in a form of 60 fields, +3.6% (20.2 µs, where it took 19.5; best against best +1.0%), and mounting and unmounting a form, +3.1% (31.0 µs, where it took 30.1; best against best +2.5%), which eleven runs of an earlier build of this release measured at +0.1% (median).
  - **Size:** use-form takes 13.38 kB, as before. The two packages take 30.89 kB together, where they took 25.11 kB, under a limit raised from 26 to 31 kB.

## 0.25.0

### Minor Changes

- 0f462cd: Requires `@railway-ts/pipelines` 0.17, and walks a form's values without a call frame for each level. Fixes #101 with pipelines 0.17.

  - **Breaking:** the form needs `@railway-ts/pipelines` 0.17.
  - **Fixed (#101):** the form's walks over its values keep a stack of their own: the paths a write touches, the comparison behind `isDirty` and the per-edit diffs, `setValues`' merge, and its check of the keys a railway schema refuses. A write threw a `RangeError` in them before the schema ran: with initial values as deep as the write, from 950 levels under Node. Every form operation runs on values 5,000 levels deep with a third of Node's stack. A plain object `setValues` was given that contains itself, merged into values that contain themselves along the same keys, or checked under a schema that names itself, is written as given where its merge would begin again, where it threw a `RangeError` once the stack ran out.
  - **What pipelines 0.17 changes for a form with a railway schema:** a value nested 500 keys deep or more fails with one error at that path, `Nested too deep: 500 keys or more`, where a write threw; a walk of what the schema says lists a record many members share once.
  - **Still growing with depth:** a text input or a select bound to a whole object or list shows it through `JSON.stringify`, which throws from the render past about 1,800 levels under Node. The form keys its state by paths, which grow with depth: a field touched, an error, or a live write at a deep path keeps a path for each of its parents, so memory grows with the square of the depth, about 0.4 GB at 5,000 levels and 1.2 GB at 10,000 under Node, and at 20,000 the page runs out of memory, where it threw a `RangeError` from about 1,000 levels; and a submit, which marks every path touched, takes 5 s at 2,000 levels and 57 s at 5,000, where it threw. A value that grows as it is read, such as one whose getter builds a new level each time, has no bottom: the form's walks follow it until memory runs out, where it threw a `RangeError` at once.
  - **Cost**, against 0.24.0 under Node 26 and Bun 1.4, in two runs: a keystroke, a `setValues`, a submit and a render of typical forms cost as before, within 4%: the largest are `setValues` of a nested object under Node and a keystroke in a form of 50 rows under Bun, each +4%, where rows whose code didn't change moved by up to 11%.
  - **Size:** use-form takes 13.38 kB, where it took 12.44 kB, for the walks' stacks, under a limit raised from 13 to 14 kB. The two packages take 24.71 kB together, under a limit raised from 24 to 25 kB.

## 0.24.0

### Minor Changes

- 44b8d4f: Requires `@railway-ts/pipelines` 0.16.

  - **Breaking:** the form needs `@railway-ts/pipelines` 0.16.
  - **What pipelines 0.16 changes for a form with a railway schema:**
    - an object's, a list's and a tuple's errors come in schema order whether a field's check answers now or later, so the form's errors are the same for a sync and an async check. When two fields report at one path, which only a validator that ignores its `path` does, the form, which keeps the last error listed for a path, shows the later one in schema order, where it showed the one that settled last;
    - `chain()`, `refine()`, `refineAt()` and `when()` wait for a step or a predicate that answers later, such as a lookup, so a field check written with them is async where it silently passed;
    - `unique()` waits for a key that answers later. Its types call a list check whose key's type fits a promise, such as `unknown`, one that may answer later, and so a schema holding it.
  - **Size:** use-form takes 12.44 kB. The two packages take 23.63 kB together, where they took 23.17 kB, under their 24 kB limit.

## 0.23.0

### Minor Changes

- 31a46ff: Requires `@railway-ts/pipelines` 0.15.

  - **Breaking:** the form needs `@railway-ts/pipelines` 0.15.
  - **What pipelines 0.15 changes for a form with a railway schema:** `dateRange()` and `dayOf()` take the time zone a moment's day is read in, as the day checks do. A form's checks read days in the browser, so nothing changes there; a server that checks the same schema can give every check that reads a day the user's time zone.
  - **Fixed:** a `DOMException` from another realm in a form's values, or a subclass of it that sets a type tag of its own, such as Node's `QuotaExceededError`, is an `Error` when the form compares values, as pipelines reads one. A real one holds its message in a getter on its prototype, so it compares as before. Since the prototype chain of two class instances that are no `Error` is now looked up, comparing them costs within 14 ns of 0.22.0 when they hold fields, and 26–38 ns more under Node and 6–27 ns more under Bun when they hold none, measured on one Mac in three sessions; with three classes above them, 67–76 ns more under Node and 7–40 ns more under Bun, in the two sessions that measured it. Each figure is the range of the sessions' medians.
  - **Size:** use-form takes 12.44 kB. The two packages take 23.17 kB together, where they took 22.84 kB, and their limit rises to 24 kB.

## 0.22.0

### Minor Changes

- 5f6c125: Requires `@railway-ts/pipelines` 0.14.

  - **Breaking:** the form needs `@railway-ts/pipelines` 0.14.
  - **What pipelines 0.14 changes for a form with a railway schema:**
    - The default message of `oneOf()` and `stringEnum()` is made when a value fails, from the list as it is then: options added to the list after the schema is built are named, each value once, and an empty list gives `No value is allowed`. `dateRange()` names its bounds as they are when a value fails.
    - `stringEnum()` throws a `TypeError` as the schema is built when it is given no list.
    - A schema's validator that answers with a promise of another realm, or any other thenable, is awaited, as a field validator's already was.
  - **Size:** the two packages take 22.84 kB together, where they took 22.35 kB, under the 23 kB limit.

## 0.21.0

### Minor Changes

- 9146bfe: Requires `@railway-ts/pipelines` 0.13.

  - **Breaking:** the form needs `@railway-ts/pipelines` 0.13.
  - **What pipelines 0.13 changes for a form with a railway schema:**
    - `parseDate()` fails text that isn't one of the forms it reads: a day, an ISO datetime, or what a `Date` writes of itself. So a text field that holds `'12/14/2026'` or `'Dec 14, 2026'` fails, where the engine read it. A date input's text and a `datetime-local` input's text pass as before.
    - A message given to `date()`, `parseBigInt()` or `stringEnum()` shows for every failure.
  - **The date-field recipe** names the new day checks, `todayOrPast()`, `beforeToday()` and `afterToday()`, for a field that holds a day. `pastDate()` and `futureDate()` compare moments, so `pastDate()` took tomorrow's date as past from 6pm in Chicago in winter ([Date Fields and Date Pickers](https://github.com/sakobu/railway-ts/blob/main/packages/use-form/docs/RECIPES.md#date-fields-and-date-pickers)).
  - **Size:** the two packages take 22.35 kB together, where they took 21.49 kB. The limit goes from 22 kB to 23 kB.

## 0.20.0

### Minor Changes

- 41eda26: A new `onRefusal` option receives each write the form refuses, the setters act on the form as it is when they are called, and writes, reads, bindings and comparisons that disagreed with the docs now follow them. Fixes #71, #72, #73, #90, #91, #92, #119 and #120, and the `submitCount` item of #20.

  - **New:** `onRefusal`, a form option that receives each write or call the form refuses, as `{ message, path }`, in place of its `console.error` line, which stays the default in every build. It is reported once per path, as the line is, and `path` is `undefined` for a line that names none. The `Refusal` type is exported (#71).
  - **Breaking:** a segment under a list is an index only as JavaScript writes one: `0`, or digits with no leading zero. A write to `items.01` wrote item 1 while a read of it read nothing; now it is refused, with a railway schema by the line for a field it has none at, and with any other schema by a new line, `useForm: "items.01" names no item of the list it goes into, so the write was ignored.`, once per path. Any other key under a list, such as `items.name`, now gets that line too, where a schema that says nothing of its fields let it drop in silence. An index given to a list operation or an item binding still takes a string of digits as its number, so `getFieldProps('01', 'label')` binds `items.1.label`, where it bound `items.01.label`. Under a plain object, `01` is still a key (#92).
  - **Breaking:** `setValues` takes only a plain object, or a class instance with fields of its own that sets no type tag of its own. Anything else changes nothing and logs `useForm: setValues needs an object of values, so the call was ignored.`: a `Map`, a `Set`, a `Date`, a `RegExp` or a class instance with no fields, which changed nothing in silence, and a typed array or an `Error` with fields, whose fields were written. Pass `Object.fromEntries(map)` for a `Map`'s entries. Values that are themselves a list stay a list: `setValues({ 1: 'z' })` writes item 1, as `setFieldValue('1', 'z')` does, where it turned them into an object, and any other key is refused with #92's line (#91).
  - **Breaking:** two `Error`s of one class that hold their messages as fields compare by what they carry, their messages, their causes, an `AggregateError`'s `errors` and a `SuppressedError`'s `error` and `suppressed`, and their own fields, where an `Error` with fields compared by its fields only and one with none by identity. So replacing `'Card declined'` with `'Card expired'` is an edit, `isDirty` turns true, and an `Error` built inline in `initialValues` is no new version on each render, where it made the form loop; a subclass of this realm that sets a type tag of its own is an `Error` too (one of another realm is told by its tag, so it compares as any value with a type tag of its own: by its own fields, or by identity with none). An `Error` whose message is a getter, its own or its prototype's, as a `DOMException`'s is, compares as before: by its own fields, or by identity when it has none. Their stacks, and where the engine says they were made, don't count (#90).
  - **Breaking:** every method that acts on the form reads it as it is when it is called, the schema, the validation mode, `onSubmit`, `savedValues` and `messages` of the latest commit, as each needs them, and is the same function for as long as the form is mounted. Before, `setFieldValue`, `setValues`, `setFieldTouched`, `handleSubmit`, `resetForm` and `validateForm` were new functions when the schema changed; the setters and `handleSubmit` also when the mode did (`resetForm` when it moved into or out of `mount`), and `handleSubmit` also when `onSubmit`, `savedValues` or a message did (with an inline `onSubmit` or `savedValues`, on every render). `setServerErrors` and `clearServerErrors` already stayed the same. So a method kept from an earlier render, in an effect, a subscription or a timer, writes a field a new schema added, refuses one it dropped, touches and checks as the new mode says, and a kept `handleSubmit` checks with the latest schema and calls the latest `onSubmit`, where it checked and saved with its own render's. A submission takes the schema, `onSubmit`, `savedValues` and `messages` as it starts, so one already running keeps its own, and one that starts after a `resetKey` switch retired its record uses those of the last call that queued or joined it, as before, so it never saves through the next record's `onSubmit`. An effect that lists one of these methods among its dependencies no longer runs again when those options change (#72).
  - Fixed: `push` and `insert` are refused where the schema has no field at the list's new last index, as past the end of a `tuple()` or a `tupleOf()` list, with the line a write there gets (`the schema has no field "rgb.3"`), so a tuple can't grow to hold an item no binding can write and Save rejects (#73).
  - **Breaking:** a select bound to a `Date` shows the day it stands for, `YYYY-MM-DD`, as a text input does, where it showed its JSON, and an invalid one as empty, where it showed `null`, so its options need day values (#120).
  - Fixed: `getFieldProps` and `getSelectFieldProps` show a bigint as its digits, where they threw during render, and inside the JSON of a list or an object, each bigint as its digits in a string (`[1n, 2n]` shows `["1","2"]`). A slider shows a bigint as its number, where it showed 0 (#120).
  - Fixed: two RegExps compare by source and flags, one of another realm too, so an equal one is no edit, and one built inline in `initialValues` no longer makes the form loop; a subclass's own `toString` no longer runs (#119). A `Map`, a `Set`, a `WeakMap` and a `WeakSet` of another realm compare by identity, as one of this realm does, where one with a field of its own compared by that field (#90).
  - Fixed: a submission whose values throw as they are walked to mark them touched, as a getter that throws does, counts in `submitCount`, as one counts "whatever its outcome" (#20).
  - Known limits: `remove` can still make a tuple shorter than the schema says, and a whole list written with `setFieldValue` can still be longer; the schema's check reports both at the list. A text input or a select still throws for a cyclic object or a value whose `toJSON` throws. A form whose rows each write a field the schema lacks still reports once per row, since each row's path is its own.
  - Cost: comparing two values the form treats as one value, as `isDirty` and a new `initialValues` version do, costs 10 to 22% more for two `File`s, `Map`s or `Error`s (about 1.8 µs a pair under Node, and 0.35 to 0.7 µs under Bun), and 29 to 50% less for two RegExps, under Node and Bun; comparing plain values, lists, strings and dates costs about the same or less.
  - Size: use-form is 12.4 kB minified and brotli-compressed, where 0.19.0 is 11.53 kB, and both packages together 21.49 kB, where they were 20.61 kB. The limits go from 12 kB to 13 kB and from 21 kB to 22 kB.

## 0.19.0

### Minor Changes

- f36597c: Requires `@railway-ts/pipelines` 0.12.

  - **Breaking:** the form needs `@railway-ts/pipelines` 0.12.
  - What pipelines 0.12 changes for a form with a railway schema: a select left on an empty option fails `parseEnum()` of a numeric enum, where it gave the member whose value is 0, and so does an option whose value spells a member's number another way, such as `value="01"`; an empty or blank field fails `parseBigInt()`, where it gave `0n`; `parseNumber()` fails `NaN`; `parseDate()` fails an invalid `Date`; and `parseISODate()` reads a day, as `YYYY-MM-DD` or as its `Date`'s JSON (`'…T00:00:00.000Z'`, which a form's own values send), so any other moment fails it: read a moment with the new `parseISODateTime()`, and send a day as `YYYY-MM-DD`, since a day written as local midnight with its offset is read by `parseISODateTime()` as that moment. An optional field whose empty option or empty input means none now fails too: wrap its parser in `emptyAsOptional()`, as in `optional(emptyAsOptional(parseEnum(Level)))`. The form asks the schema as before.
  - The date-picker recipe stores an invalid `Date` for a date whose parts are all filled in but name no day, such as 02/30, so the field says "Must be a valid date", where it said "Field is required". A date with a part left empty still says "Field is required": MUI X gives `null` for it ([Date Fields and Date Pickers](https://github.com/sakobu/railway-ts/blob/main/packages/use-form/docs/RECIPES.md#date-fields-and-date-pickers)).

## 0.18.0

### Minor Changes

- 02d5315: A save that passes ends "every error shows", auto-save adds nothing to when an error shows, and `hiddenErrors` holds the errors waiting for a touch. Fixes #68, #69, #70 and #75. An upgrade guide covers every change since 0.12 (#80).

  - **Breaking:** after a submit attempt, `getFieldError` and the array helpers' `getFieldError` show every error until a save passes: a Save click's or an auto-save's, or with no `onSubmit`, until the checks pass. A check that fails, an `err` from `onSubmit`, a throw, and a save that a newer version overtook leave every error showing; `resetForm()` and a `resetKey` change end it, as before. Once a save passes, an error waits for a touch again, as before the first submit: the fields that Save marked stay touched, so an error on one of them shows at once, while one on a path it didn't mark waits. An error that showed while the save ran, such as on a row added meanwhile, keeps showing: the save that answers the attempt marks the paths of the errors the form has then. So a row added after a Save that passed shows its errors once the user touches it or saves again (#68), where it showed them at once, and `setFieldTouched(field, false)` hides an error again. A row added after a Save that failed still shows its errors at once.
  - **Breaking:** auto-save adds nothing to when an error shows. With `autoSave` on, an error on a field the user hasn't touched waits for a touch, as without it, so a form that starts blank no longer shows "required" under fields the user hasn't reached (#69). Switching auto-save on or off changes nothing that shows. A save held back by such an error waits with nothing on the field: say why in one place, while `form.isDirty && Object.keys(form.hiddenErrors).length > 0`.
  - **Breaking:** a Save button disabled while `!form.isValid`, or while `form.submitCount > 0 && !form.isValid`, as the docs showed until 0.17 (the `useForm` example, API.md and the MUI, Chakra and shadcn recipes), can now stay disabled with nothing on screen to say why. An error on a field the user hasn't touched now waits for a touch while it keeps `isValid` false in two more places: after a Save that passed, such as on a row added since, and on any auto-save form, such as on a field a blank form's user hasn't reached. The user then can't click Save to see it. Disable the button while `!form.isValid && Object.keys(form.hiddenErrors).length === 0`: only while every error shows. The same goes for a gate of your own written as the docs gave it, `(touched.x || submitCount > 0) && errors.x`: read `hiddenErrors` instead.
  - **New:** `hiddenErrors`, the entries of `errors` that `getFieldError` doesn't show, under the same keys, and one frozen empty object while there are none.
  - **Type change:** `UseFormReturn` has the new required member `hiddenErrors`, so a hand-written object typed as `UseFormReturn`, such as a test fake, needs it too.
  - Fixed: an auto-save form checks a record that arrives, as new `initialValues` or as a save's answer, in every mode (#70). Before, in `submit` mode and in `blur` mode with no field touched, a form that had only saved quietly didn't check it, so `isValid` was true for values the schema rejects. Its errors wait for a touch, and `hiddenErrors` holds them. The record an auto-save form starts with is still checked as the mode says: in `submit` and `blur` modes, with auto-save's first check after an edit.
  - Fixed: the array helpers' `insert`, `remove` and `swap` move each row's touches with the row, where `touched` stayed by index, and `push` adds its item as an insert at the end, so it starts untouched even where a list written shorter left touches past its end. So a row a helper adds after a Save that passed waits for a touch wherever it lands (#68), and before any submit a row inserted above one the user typed in no longer shows its errors at once. `replace` moves no row, and a list written whole through `setFieldValue` or `setValues` keeps `touched` by index, so one it grows can land on touches left past the end.
  - `getFieldError('_root')` shows the form's root error by the same rule as any key, as since 0.13 (#75). The docs now say so; read it from `errors._root`.
  - Docs: a new [upgrade guide](https://github.com/sakobu/railway-ts/blob/main/packages/use-form/docs/UPGRADING.md); `setFieldTouched` says when un-touching hides an error; the cross-field recipe shows how to hold a field only the screen holds; API.md names a record entry that is `undefined`; the README says what a pipelines version outside the peer range does (#80).
  - Size: use-form is 11.53 kB minified and brotli-compressed, where 0.17.0 is 11.03 kB, and both packages together 20.42 kB, where they were 19.92 kB. The combined limit goes from 20 kB to 21 kB. `getFieldError`, the array helpers' `getFieldError` and `hiddenErrors` look a touched path up in a set made once per change of `touched`, where `getFieldError` went through every touched path for each error. Under Bun, a keystroke in a form of 500 rows in error, 250 of them touched, takes 0.44 ms with `getFieldError` read on every row, where 0.17.0 takes 7.5 ms, and 0.36–0.39 ms with no error read, where 0.17.0 takes 0.31–0.32 ms: that is what `hiddenErrors` adds.

## 0.17.0

### Minor Changes

- 916b806: Requires `@railway-ts/pipelines` 0.11. A date input shows the day a `Date` stands for. Fixes #118.

  - **Breaking:** the form needs `@railway-ts/pipelines` 0.11.
  - **Breaking:** a date input shows the day pipelines' `dayOf()` reads: a `Date` at midnight UTC, such as `parseDate()` makes of the input's text, is that day in every time zone, and any other `Date`, such as `new Date(2024, 2, 15)` or `new Date()`, is its local day. Before, it showed every `Date`'s UTC day: east of UTC, the day before for a `Date` made in local time, and west of UTC, the next day for one made in the evening, so `new Date()` at 21:30 on 15 March in New York showed the 16th. A form rendered on a server shows such a moment as the server's day until the browser renders it, where before both showed its UTC day.
  - What pipelines 0.11 changes for a form with a railway schema: `todayOrFuture()` and `dateRange()` compare days read the same way, and `todayOrFuture()` takes the time zone to read today and a moment's day in. The form asks the schema as before.
  - The recipes show a date input and a date picker: a dayjs or Luxon value goes in as the `Date` a native date input gives. Fixes #107.

## 0.16.0

### Minor Changes

- ff3f36f: Requires `@railway-ts/pipelines` 0.10.

  - **Breaking:** the form needs `@railway-ts/pipelines` 0.10.
  - What pipelines 0.10 changes for a form with a railway schema: an invalid date fails `dateRange()`, `pastDate()`, `futureDate()` and `todayOrFuture()`, and so does a value that is no `Date`, such as the string of a date input with no `parseDate()` before them; `todayOrFuture()` reads today each time it checks; `date()` and `parseDate()` take a `Date` from another realm; `enumValue()` of a numeric enum fails the enum's names; `parseEnum()` takes every member, whatever its name, and the name of a numeric member that is no integer, such as a select's `'Half'` of `Half = 0.5`, gives its value; and `dateRange()` throws as it is built when a bound is no valid date. The form asks the schema as before.
  - Fixed: the form tells a `Date` and reads its time as the schema does, with pipelines' new `isDate()`, `timeOf()` and `dayOf()`. A date input shows a `Date` from another realm, or one made under a clock fake that replaces `Date`, as its day, where it showed the date's JSON. Two such dates of the same time are equal, so `isDirty` stays false and a record that holds them is no new version of `initialValues`, where they differed. A `Date` whose own `getTime` or `toISOString` throws is read by the time it holds, where the form threw.

## 0.15.0

### Minor Changes

- 7c73795: Requires `@railway-ts/pipelines` 0.9, where a schema says what it is made of when it is asked, by the rule it runs by.

  - **Breaking:** the form needs `@railway-ts/pipelines` 0.9.
  - What pipelines 0.9 changes for a form with a railway schema:
    - A write to a field added to the record of an `object()` after it was built is taken, as the schema checks it. Before, it was refused.
    - A write to a field or a variant written as a getter that gives no validator, or below it, is refused, as the schema skips its key when it runs. Before, it was not refused.
    - While a getter in the record of an `object()`, or in the variants of a `discriminatedUnion()`, throws, nothing below it is refused, and the form doesn't take what it holds from the schema: a parent a write needs below it is made from the next key. Before, the fields and the variants it could read still counted.
    - A write reads every getter of each object on its path, not only the one its path goes through, and `setValues` asks once for each key it is given.
  - The form reads at most 100,000 for a path as it walks a schema, counted by `partsOf` as it reads (`PartsBudget`): one for each validator it asks, one for each index of a list an ask reads, and one for each key of a record an ask reads, every key `Object.keys` gives. It asks each validator once at a key, however many ways lead to it there: each one the key is taken below, and each one reached from it without taking a key, what `required()`, `optional()`, `emptyAsOptional()` or a `withParts` wrapper wraps, a chain's first step, a union's member and a discriminated union's variant. For `setFieldValue`, it takes the keys in order, every validator at one key before any at the next, so past the 100,000 it says nothing from the key it stopped at on, and each key before says what its parent is. For each key `setValues` is given, it goes depth first and stops at the first field it finds. A union of 900 objects of 99 fields is read whole at a key when the rest of the path reads little, and one of 1,000 is not. So its walk ends, having read no more than that, for a schema that comes to name itself after it is built, such as a union whose list builds new unions of itself each time it is read, however many, and the walk takes no call frame for a key of the path, nor for a union nested in another. A validator built by another copy of `@railway-ts/pipelines`, as a second install of it builds, reads its own list or record by that copy's code, which the count doesn't reach.

  The form's walk of a schema costs more under Bun and less under Node than 0.14.0's on pipelines 0.8.1, as the asks it makes do. For a write to `address.city` in a form of five fields, it takes about 340 ns under Bun, where it took 230 ns, and 570 ns under Node, where it took 820 ns; to a field of an `object()` of 50 fields, about 500 ns under Bun, where it took 220 ns, and 1.1 µs under Node, where it took 3.1 µs; and below a `discriminatedUnion()` of 10 variants of 20 fields, about 2.6 µs under Bun, where it took 1.4 µs, and 6.9 µs under Node, where it took 14.9 µs. The check of each key `setValues` is given changes by about as much: up to 124% more under Bun, and from 66% less to 12% more under Node.

## 0.14.0

### Minor Changes

- aa6d86d: Requires `@railway-ts/pipelines` 0.8, where `object()` takes a record only. The form looks inside what `object()` reads.

  - **Breaking:** the form needs `@railway-ts/pipelines` 0.8. It asks pipelines' `isPlainObject` what a plain object is, where it had a test of its own, so the form and the schema give one answer.
    - The two tests differ for a list whose prototype was set to `null` or to a root object, such as `Object.prototype`, and for a value with a type tag of its own whose prototype is `null` or a root object: an object literal or an `Object.create(null)` given a tag, `arguments`, `Math`, `JSON` and a module namespace. `setValues` took each for a plain object: it merged it into the object before it, and looked inside it for keys the schema has no field for. Now it replaces the value before it, and is stored as given.
  - **Breaking:** the form looks inside what `object()` reads by key, pipelines' `isObjectRecord`: a plain object, and a class instance with fields of its own, as well as a list. Before, it looked inside any object with fields of its own but a `Date`, `RegExp`, `Map`, `Set`, `WeakMap`, `WeakSet`, typed array or `Blob` of this realm. An `Error`, a value with a type tag of its own, a `String` object, an `arguments` object and a `Date` from another realm are one value now, whatever fields they hold: `setValues` replaces them, and the form lists no field inside them. Nothing below one is read either: `getFieldProps` and a field validator read nothing inside it, and the array helpers find no list there. A write below one with `setFieldValue` replaces it, keeping nothing it held, with the parent created as for a missing one: as the schema says it is, or, where it doesn't say, a list when the next key is all digits and an object otherwise. Before, the form read the fields it held and wrote into a copy of them. The same holds for a string, whose characters the form read and wrote into a copy of, for a function, and for values that are themselves such a value, which a write or `setValues` starts from an empty object. Two of one class still compare by their fields, so one built anew on every render in `initialValues` is no new version.
  - What pipelines 0.8 changes for a form with a railway schema:
    - A form that holds an instance of a class that sets a type tag of its own (`Symbol.toStringTag`) under an `object()` field fails its submit with `Expected an object` at that field. Before, `object()` read its fields. Give the form a plain object with those fields, or validate the instance with a validator of your own.
    - A write of an all-digit key under a parent the values don't hold, where the schema doesn't say what that parent is, creates the parent as a list, as before. The submit then fails with `Expected an object` at the parent. Before, it passed, because `object()` read the keys of a list. The schema doesn't say what the parent is when it is a function of your own without `withParts`, and when a part on the way to the parent says nothing: a chain whose first step is `parseJSON()`, or a field that is a function of your own. Give such an object an initial value. A railway schema that says the parent is an object creates an object, as before.
    - A field named `__proto__` that the schema declares reaches `onSubmit` when it was written with `setFieldValue`. Before, `object()` dropped it. `setValues` still ignores a key named `__proto__` in what it is given.

## 0.13.0

### Minor Changes

- 0c539d9: Once a submit was attempted, every error shows, and the form asks a railway schema which fields it has. Requires `@railway-ts/pipelines` 0.7.

  - **Breaking:** `getFieldError` and the array helpers' `getFieldError` return every error as soon as it exists once a submit was attempted, until `resetForm()` or a `resetKey` change. In `mount` mode, and while `autoSave` is on, they do from the start. Otherwise an error still waits for a touch. This holds with every schema.
    - It fixes an error the form had and didn't show. With `address: optional(object({ city: required(string()), zip: optional(string()) }))` and only the zip filled in, the first submit set `errors['address.city']` and `getFieldError('address.city')` still returned `undefined`: the error showed only at the second submit. That happened wherever no check had run before the first submit: in `submit` mode; in `blur` mode with the zip field not yet blurred; in `mount` mode with the zip typed after mount; and, outside `mount` mode, for a record that started with only the zip. (In `live` mode a typed zip is checked as it is typed, so the first submit showed the error.) In `mount` mode, a record that started with only the zip had the error from the mount on, hidden until the first submit.
    - With `autoSave` on, such an error stopped the form saving with nothing shown. It shows now. An auto-save form that starts blank shows its errors once its first check has run.
    - In `live` mode after a submit, an error on a row just added, or on a field that only then came to exist, shows at once. Before, it waited for a blur or the next submit.
    - `setFieldTouched(field, false)` no longer hides an error after a submit, in `mount` mode, or with `autoSave` on.
    - A submit that passed counts.
    - What a submit does to `touched` is unchanged: it marks the fields the values hold and the paths of the errors already there. A gate of your own needs the count too: `(touched[x] || submitCount > 0) && errors[x]`. In `mount` mode or with `autoSave` on, show `errors[x]` always.
  - **Breaking:** an auto-save's save is not a submit attempt. It no longer raises `submitCount` or marks fields touched: only a `handleSubmit()` the app calls does. Before, each quiet save did both, as a Save click does. So once `autoSave` is switched off, an error waits for a touch again, whatever was saved before. A `handleSubmit()` that joins an auto-save's save already running counts, at that call.
    - One kind of error stays shown: a field error that `onSubmit` returned is marked touched, as `setServerErrors` marks it, whichever kind of save it was. An error that auto-save's own check found, a field validator's included, waits for a touch.
    - A record that arrives (new `initialValues`, or a version that came in while a save ran) is no longer re-checked because auto-save had saved. When the form has no errors, no check is running and no submit was attempted, then in `submit` mode, and in `blur` mode with no field touched, the record's errors wait for the next edit, as for the record the form started with. `live` and `mount` modes check it as before. Use `mount` mode to see a record's errors as it arrives.
  - **Breaking:** with a railway schema, `setFieldValue` does nothing for a path the schema has no field at, and logs `useForm: the schema has no field "<path>", so the write was ignored.` once per path. Before, the value was stored: `setFieldValue('nmae', 1)` added a key, and `setFieldValue('name.first', 'A')` turned the string `name` into an object. A tuple index past its end, an index at or past the length of a `tupleOf` list, and a segment under a list that isn't an index are refused too. The bindings and the array helpers write through it, so they follow. Not refused: a field under an object that isn't there yet, an item of an `array()` list at any index, any path below a validator of your own, a field or variant written as a getter while the getter gives no validator, a `parseJSON()` or `parseString()` field or a `literal()` of an object, and the other keys of an object built with `{ strict: false }`. A field or variant written as a getter is asked when the form writes, so a schema that names itself through one (`get children() { return required(array(node)); }`) is refused, and has its missing parents created, at every depth.
    - A touch is not refused by the schema. `setFieldTouched` changes no value, and it can show an error that `refineAt` or the server placed at a path that is no field, as before.
    - The typed bindings can offer a path the form refuses, because `values` is typed as what the schema returns while the form holds what was typed in: `getFieldProps('home.href')` under `home: parseURL()`, or a key of the object that a chain makes from a string. A write there is ignored and logged. Before, it turned the string into an object of its characters.
  - **Breaking:** with a railway schema, `setValues` drops each key the schema has no field for, in the plain objects it is given wherever the schema has a field, logs it once, and applies the rest. An object that loses every key it was given this way is dropped with them, so the field keeps what it held: `setValues({ name: { first: 'A' } })` leaves the string in `name` as it was. Before, the keys were merged in, and that call replaced the string with the object.
  - **Breaking:** a write with an empty path is ignored, with every schema. `setFieldValue('', x)` and `setFieldTouched('')` change nothing and log `useForm: a write needs a field path, so the write was ignored.` once. Before, `setFieldValue('', x)` replaced the whole of `values` with `x`, which a field with an empty name could do on a keystroke. A path that isn't a string, such as a name that comes out `undefined` in untyped code, is treated the same: before, the setters and `getFieldError` threw a `TypeError` on one. A read with such a path reads as a field that isn't there (`''`, unchecked, `[]`): before, `getFieldProps('').value` was the whole of `values` as JSON, and the item bindings of `arrayHelpers('')` read a top-level field named `0`.
    - An array helper's item member names no field either when its index is no whole number from 0 up (`-1`, which `findIndex` gives when nothing matches, `NaN`, `1.5`, `undefined`), or when its sub-field is a number that is none. Its binding reads blank, has no error, and its write is ignored and logs `useForm: an array helper's item index must be a whole number from 0 up, so the write was ignored.` once. Before, such an index was written into the path as it printed (`items.-1.label`): a write there was dropped with nothing logged, and a symbol threw a `TypeError`. Where the rows are themselves lists, `1.5` wrote into row 1, its dot being read as the path's.
  - **Breaking:** `setValues` needs an object of values. Given `null`, `undefined`, a primitive, a list or a function it changes nothing and logs `useForm: setValues needs an object of values, so the call was ignored.` once, with every schema. Before, `null` and `undefined` threw a `TypeError`, a string or a list was spread into keys `0`, `1` and so on, and a number, a boolean or a function changed nothing, silently. Any other object is read by its own keys, as before.
  - **Breaking:** an array helper called on a field that holds no list is ignored. `arrayHelpers('age').push(x)` where `age` holds a number, a boolean, a non-empty string or an object changes nothing and logs `useForm: "<path>" holds no list, so the write was ignored.` once per path. A field that is missing, `null` or `''` still starts a list. Before, the helper threw a `TypeError` on `true`, an object, or a number other than `0` and `NaN`; on a non-empty string it stored the string's characters as a list; and on `0`, `NaN` or `false` it started a list.
    - The helper's `values` is always a list: `[]` where the field holds none. Before, it was the field's own value when that was `true`, a number other than `0` and `NaN`, a non-empty string or an object, so mapping over it threw.
    - That empty list is one frozen list, the same object on every render, for a missing field too. Before, it was a new list each time, so an effect keyed on `values` re-ran on every render. Mutating `values` directly on a field that holds no list now throws a `TypeError`. Before, on a missing field, `null`, `''`, `0` or `false`, the mutation was silently lost.
    - A list operation (`remove`, `insert`, `replace`, `swap`) given an index that is no whole number does nothing and logs `useForm: an array helper's index must be a whole number, so the call was ignored.` once. Before, `remove(NaN)`, `remove(undefined)` and `remove(null)` removed the first row, and `remove(1.5)` row 1: `remove(Number(el.dataset.index))` with the attribute missing deleted row 0. `insert` put the item at the start for `NaN` and at 1 for `1.5`, `replace` left the rows as they were and put a stray key on the list, a symbol threw, and a bigint threw in `remove` and `insert`. A whole number is handled as before: out of range, `remove`, `replace` and `swap` do nothing and `insert` adds at the nearer end.
    - **Type change:** the helper's `values` is typed `readonly TItem[]`, where it was `TItem[]`. `helpers.values.push(x)` or `.sort()` no longer compiles, nor does passing `values` where a mutable array is asked for: use the helper's methods, or copy the list (`[...helpers.values]`). The list was never to be mutated: it is the form's own state, or the frozen empty list.
  - **Breaking:** the form reads a key only when the object itself holds it, as it writes one. A value an object inherits reads as missing: with a class instance in the values, a getter written in the class (`getFieldProps('profile.fullName')` with `get fullName()`) gives `''`, where before it gave the getter's value. The same goes for what a `File` or a `Date` exposes through its prototype (`avatar.name`); the value itself (`avatar`) reads as before. Hold such a value as an own property, or compute it outside the form.
    - It fixes a field named like a member of `Object.prototype`: `constructor`, `toString` or `__proto__` that the values don't hold yet reads as blank. Before, its binding's `value` was `undefined` for `constructor` and `toString` and the text `{}` for `__proto__`, and `arrayHelpers('__proto__').push(…)` threw.
  - A schema from another library (Zod, Valibot, ArkType), or a validator of your own, says nothing about its fields, so the form refuses no write for a field it doesn't have, as before. A function of your own around a railway schema, such as a debounced one, says nothing either: `withParts(debounce(userSchema, 300), { kind: 'wrapper', inner: userSchema })`, with `withParts` from `@railway-ts/pipelines/schema`, builds a validator the form can ask. Build it once, at module scope or in `useMemo`.
  - Fixed: a field of an object whose key is all digits. An error on a top-level one was keyed `.42` and never showed: it is keyed `42`. And `setFieldValue('42', 'y')` and the bindings changed nothing, since any all-digit segment was taken as a list index: they write the field. A list is indexed as before. With a railway schema this holds under an object that isn't in the values yet too: the form creates it as the object the schema says it is, where before it created a list (`setFieldValue('prices.101', 5)` gives `{ prices: { 101: 5 } }`). With a schema that doesn't say its fields, an all-digit segment under a missing parent still creates a list, so give such an object an initial value. The form now keys an error by its own path, and no longer through `formatErrors`. Bracket notation in an error's path (`['addresses[0]', 'city']`) still gives the dot path.
  - Fixed: a field named `__proto__`. Its error was dropped: it is in `errors` and can show. Unless the values already held the key, `setFieldValue('__proto__', x)` wrote nothing for a value that isn't an object and replaced the prototype of `values` for an object, and a write below a `__proto__` segment replaced the prototype too. Each now writes an own key, and no write changes a prototype. `setValues` still ignores a key named `__proto__` in what it is given. And a railway `object()` still drops a field named `__proto__` from what it returns, so `onSubmit` doesn't receive it.

## 0.12.0

### Minor Changes

- 8e1acec: A field validator lists the fields it reads with the new `withDeps`, and its error lasts only while they hold the values it checked (#58). Validation asked for inside `onFieldChange` runs once, after the outermost call returns (#57). Every error the form shows now describes the values it holds.

  **Breaking:** a function in `fieldValidators` gets only its value, and the `values` argument is gone. A validator that read other fields lists them with `withDeps(deps, validate)`, where `validate(value, depValues)` gets only the listed fields, or the rule moves into the schema with `refineAt`.

  - New: `fieldValidators: { slug: withDeps(['workspaceId'], (slug, { workspaceId }) => …) }`. Each listed value comes in typed, and reading a field the validator didn't list is a type error. Write `withDeps` inside the `fieldValidators` entry, where it takes the form's types, or give its type arguments (`withDeps<Form, string, readonly ['workspaceId']>(…)`) to declare it elsewhere: one built for another form doesn't fit. Editing a listed field re-checks the validator in `live` mode, blurring one does in `blur` mode, and the next submit does in every mode.
  - New type exports: `FieldValidatorWithDeps`, `DepValues`, `FieldValidatorAnswer` and `FieldTypeAtPath`, so a validator declared on its own can be typed, and exported from a package that emits declarations.
  - **Breaking (types):** a validator's value, and each value `withDeps` lists, is typed `T | undefined` when an object on its path is optional or nullable: the form holds `undefined` there while that object is missing, and a submit, or an edit that clears the object, calls the validator with it. A tuple item's path is typed by index (`'pair.0' | 'pair.1'`), so a validator at a tuple item gets its item's type, and an index past the end no longer compiles.
  - **One rule for every error:** an error shows only while the form holds the values it describes. An edit drops the schema and server errors at, inside or above each path whose value it changed, and each field-validator error whose field or listed field it changed, in every mode, and `isValid` follows. Clearing or removing an object, or removing an array item, counts as a change at its own path, so every schema and server error inside it goes. A Save button disabled while `!isValid`, and auto-save, no longer get stuck on an error for values the form no longer holds. An edit that sets equal values keeps every error: a server error used to clear on any write to its field, and the submit error on any edit. A schema check that lands after an edit, and a failed save's `err` after an edit during the save, place their errors only where the values still match. So does `validateForm(values)` with values the form doesn't hold: the form shows only the errors at the paths where they match, and the result holds them all. **Breaking** in `blur`, `submit` and `mount` modes: typing in a field hides its schema error until the next check, where it used to stay until the next blur or submit. A whole-form schema error (path `[]`, as an object-level `refine` gives) describes every field, so any edit that changes a value drops it: put a cross-field rule on its field with `refineAt` to keep it until that field changes.
  - `setValues` that validates (by default in `live` mode, or with `shouldValidate: true` in any mode) runs the field validators of the values it changed.
  - An edit re-checks a validator when a value it reads changed: editing `address.city` re-checks a validator on `address`, and setting `address` re-checks one on `address.city` when the city changed. An array helper re-checks the array's validator, not those of the items it left as they were. A key an edit adds or removes is a change, even one holding `undefined`. Setting a field to its own value still re-checks its validator and those of the objects around it.
  - A schema error at, inside or above the validator's field or a listed field holds it back, so no request goes out with an input the schema rejects. A held-back check shows no error and no spinner, and runs once a schema check of the values the form holds accepts its inputs, whichever field the fix was in: fixing the email a rule on `username` reads runs the `username` lookup. **Breaking** for a validator on an object field: it no longer runs while a schema error sits inside that object. **Breaking** too: a root schema error sits above every field, so it holds back every validator until it clears: put a cross-field rule on its field with `refineAt` to keep the other lookups running.
  - A field check of values the form no longer holds ends with no error, such as a submit's check of a field edited while the submit's schema check ran. `handleSubmit`'s `err` still includes it.
  - A submit whose schema or field checks fail on values the form no longer holds when it returns (after an edit, a follow of new `initialValues` or `resetForm()`) now says so: the submit error reads "The values changed while they were checked, so nothing was saved. Review them and save again.", and `err` holds it at path `[]` after the errors. A blur's re-check of unchanged values that answers differently doesn't count. The new `messages.changedWhileChecking` replaces the text. Not while auto-save can save the changed values on its own: with auto-save on and the form not stale.
  - A `withDeps` validator's error shows through `getFieldError` once its field or a field it lists is touched, so picking another workspace shows that the slug is taken there. Only `getFieldError` and the array helpers' `getFieldError` apply this rule, since `touched` is unchanged: a form that renders `touched.slug && errors.slug` itself still hides the error until the slug is touched.
  - The array helpers' `getFieldError(index, subField)` shows an error by the same rules as `form.getFieldError`, so a group error at an item's path also shows once a field inside it is touched, where it used to need a touch at that exact path.
  - A follow of new `initialValues` changes the values as an edit does. In `live` mode it re-runs each field validator whose field or listed field it changed, even one that passed, so a refetch can send lookups: a check like "username taken" that should accept the record's own value lists the record's id with `withDeps`. In every mode, a check whose values it left as they were keeps running and lands, as through an edit, where a follow used to end every running check. A follow that only server errors preceded now re-validates too, as one that other errors preceded does. **Breaking:** a follow no longer re-runs a validator only because it showed an error. One whose values the follow left as they were keeps its error, and outside `live` mode one whose values it changed loses its error and waits for the next blur or submit.
  - A `resetForm()` from a layout effect in the commit of new `initialValues` that only make the form stale no longer turns into a follow, so it clears all errors as documented.
  - Follows made while the form sits in a hidden `<Activity>` re-check what they changed once it's shown.
  - `shouldValidate: true` on an edit that makes the form follow new `initialValues` now checks the edit's fields too, along with the follow's own checks.
  - `setFieldTouched(field, true, true)` now checks the schema and the field validators the field reaches in every mode. In `live` mode it used to check only the schema on a first touch, and nothing after. Left out, `shouldValidate` still lets the mode decide, and `false` never checks.
  - Validation asked for inside `onFieldChange` runs once, after the outermost call returns. A cascade no longer runs a validator twice, and the schema runs once per call.
  - A sync throw from a check asked for inside `onFieldChange` reaches the outermost call, and so does one from a check that the call's schema check releases or moves on. A sync throw from the schema in `resetForm()` (in `mount` mode), or from the schema or a field validator in a follow an edit caused, reaches the caller instead of being logged. An event with no caller that starts inside a call, such as a `resetKey` reset committed with `flushSync` in `onFieldChange`, runs as its own once that call has returned, and logs its throws.

  Fixes #58, Fixes #57

## 0.11.0

### Minor Changes

- b3e61f7: Auto-save is now a `useForm` option, and it saves a dirty form as soon as nothing blocks it (#54).

  **Breaking:** `useFormAutoSubmission` is removed. Replace `useFormAutoSubmission(form, 500)` with `autoSave: { delay: 500 }` in `useForm`'s options (`autoSave: true` waits 200 ms). A form-like object that isn't a `useForm` form is no longer supported.

  - A form that turns valid without an edit is saved, for example after a field validator is switched off or `clearServerErrors()` clears the error that blocked it.
  - Values that went out aren't sent again until they change, whatever the server answered. To retry, call `clearServerErrors()` then `handleSubmit()`.
  - In `live` mode auto-save reuses the form's own checks, so an edit runs the schema once less. In the other modes it checks the schema once the delay ends instead of on every edit.
  - Edits made while `isStale` go out as soon as it clears, without another delay.
  - A Save click that is running holds auto-save instead of queueing it. Once the Save settles, auto-save sends any newer edits.
  - After a `resetKey` switch, the new record's auto-save waits for every submission the previous record still runs, Save clicks included, not only its auto-save.
  - `autoSave` can be switched at runtime. Switching it off drops an edit waiting out its delay.

## 0.10.0

### Minor Changes

- f4bb1f2: Switching a field validator off now drops the error it set. Leaving its key out of `fieldValidators`, or setting it to `undefined`, clears its error and validating flag in the same render, and a check of it still running never lands, even if the validator is switched back on. A submit waiting on that check still waits for it to settle, then counts it as never run, and calls `onSubmit` if nothing else fails. Fixes #42.

  Every validation check now lives in the form state, and only the newest check of the schema or of a field lands its result. Other changes you can see:

  - While a submit runs its field checks, `validatingFields` and `isValidating` show them.
  - A field check waiting on a schema check that a newer one replaced moves on with the newer check's result when the newer check checked the values the form held when it started, so it doesn't wait on a result that may not come, such as from a debouncer that resolves only the last call. `isValidating` stays true until it ends.
  - A field's error stays while a check of the same value runs, so resubmitting or blurring an unchanged value, or following a version that leaves it unchanged, no longer blinks it off and on. In `live` mode, typing a new value hides the old error at once, even while an async schema check runs.
  - A submit's field check replaces a check of that field still running from typing, so only one result lands.
  - A submit whose field validator throws or rejects waits for its other field checks to settle before it fails, where it used to fail at once.
  - Methods use the latest render's field validators, and keep their identity when an inline `fieldValidators` object changes.
  - A bracket path such as `setFieldValue('r1[0]', …)` finds the `r1.0` field validator.
  - Following new `initialValues` re-checks a field whose check it interrupted.
  - A thenable that isn't a native `Promise`, such as a library's promise or one from another realm, is now awaited wherever an answer can be async: a field or schema validator's when typing or blurring (a submit already awaited it), a Standard Schema's result, and `validateForm`'s in `useFormAutoSubmission`.
  - A field named after an `Object.prototype` member, such as `constructor`, now gets its field validator. Before, the form read the inherited member as a schema error for the field, and skipped it. Such a field is also marked touched on change in `live` mode now, so `getFieldError` shows its error, and it reads no error where the field has none.

## 0.9.0

### Minor Changes

- eac7478: Requires `@railway-ts/pipelines` 0.6.

  `useForm`'s options, each `fieldValidators` entry, `FormMessages`, and `useFormAutoSubmission`'s `isStale` accept an explicit `undefined`. With `exactOptionalPropertyTypes` on, a conditional option such as `validationMode: mode` or `fieldValidators: on ? { … } : undefined` now type-checks. At runtime, `undefined` already meant "not set". Part of #41.

  - **Breaking with `exactOptionalPropertyTypes`:** passing a `FormMessages` to your own type written without `| undefined` no longer type-checks; add `| undefined` there. Without the flag, nothing changes.

## 0.8.1

### Patch Changes

- 265e765: A `fieldValidators` entry set to `undefined` no longer fails every submit. `handleSubmit` called every entry, so an `undefined` one threw `TypeError: validatorFn is not a function`, which was logged with `console.error`. The submit then ended with the generic submit error (`messages.submitFailed`), and `onSubmit` never ran. An entry set to `undefined` is now skipped at submit, as a missing one is, and as it already was when a field changed. Fixes #40.

## 0.8.0

### Minor Changes

- c42edbb: Requires `@railway-ts/pipelines` 0.5.

  In 0.5, `object()` leaves out an optional key its input doesn't have. So the values `onSubmit` receives, the `ok` value of `handleSubmit()` and `validateForm()`, and what `savedValues` reads when `onSubmit` returns nothing no longer hold an optional key that the form values don't have. A key the form values hold as `undefined` is kept.

## 0.7.0

### Minor Changes

- e869dd3: `setValues` stores a `File`, `Blob`, `Map`, `Set`, typed array or class instance as given. Before, when the field already held an object, the new value was merged into it as a plain object: picking a second file stored `{}` instead of the `File`, and a dayjs value lost its methods. A plain object in `setValues` still merges into the object there, as `setFieldValue` on each of its keys would, including a plain object from another realm, such as an iframe or a test runner reading JSON from Node's own `fetch`. A `__proto__` key in the data, as `JSON.parse` can produce, is skipped instead of replacing the prototype of the form's values.

  **Breaking:** a class instance passed to `setValues` replaces the value before it. Before, one that held only some fields, such as a model from a PATCH response, merged into it. Spread it into a plain object to merge it: `setValues({ address: { ...patch } })`.

  **Breaking:** `setValues`'s type takes arrays, readonly ones and tuples too, and any value with methods, such as a `Date`, `File`, `Map`, `Set`, `URL`, Temporal or dayjs value, whole. Before, a partial of a `Map`, `Set`, `URL`, Temporal or dayjs value compiled, such as `{}`, as did partial items for a readonly array, and at runtime it replaced the value or lost its methods.

  An array no longer equals an object with the same keys, such as `['x']` and `{ 0: 'x' }`, for `isDirty`, following new `initialValues`, auto-save and repeated submits. Before, a change between them could read as no change and skip a save. Also in these comparisons:

  - A `Map` or `Set` subclass with fields of its own compares by identity, as a `Map` or `Set` does. Before, it compared by those fields alone, so different entries read as equal.
  - A typed array compares by identity. Before, it was compared one byte at a time.
  - Two invalid Dates are equal. Before, an `initialValues` holding an invalid Date counted as a new version on every render.
  - A value that contains itself, such as a tree node with a `parent`, no longer overflows the stack when compared or when submit marks every field touched.

  Marking every field touched on submit no longer adds an entry for every byte of a typed array, or entries inside a `File` (`avatar.name`, `avatar.type`) in test DOMs such as happy-dom, whose `File` has fields of its own.

## 0.6.0

### Minor Changes

- ce8875d: Forms now follow new `initialValues`. **Behavior change:** before, a form kept the values it mounted with when `initialValues` changed. Now, when the form has no unsaved edits, it shows the new values in the same render, with no flash of the old ones. When it has edits, they stay, and the new `isStale` flag turns true if someone else changed the record, so you can hold Save and offer a Reload (`resetForm()`). An edit that undoes every unsaved edit makes the form show the latest version, as a form with no edits does. After a successful submit, the saved record passed back in is followed even if the server changed it, for example by trimming a value. That holds whether it arrives before or after `onSubmit` returns. The new `savedValues` option maps `onSubmit`'s `ok` value to the form values the save stored, so the form knows which version is the save's answer: an optimistic write of the submitted values isn't taken for it, and a change by someone else that arrives during the save shows as `isStale`. Without it, a saved record equal to the version before the save, as when the server trims the only edit away, leaves the typed values and the form dirty, and an optimistic write is taken for the answer. `isStale` reads false while `isSubmitting`, since a version that arrives then may be the save's own answer. A save doesn't overwrite a newer version that its caller hadn't seen: when one arrives while the save validates, or a running save hid `isStale`, `onSubmit` isn't called, and the submit error says the record changed. An `onSubmit` that fires and forgets (`mutation.mutate`) counts as saved when it returns: in an edit form, return the save's promise or a `Result`. A `handleSubmit` with no `onSubmit` only validates: nothing is saved, so the values stay edits, and a newer version raises `isStale` rather than replacing them. Save in `onSubmit`, so the form follows the saved record. The new `messages` option replaces the submit errors `useForm` writes itself, for other wording or a translation: `changedWhileSaving` for this one, and `submitFailed` for the existing "Something went wrong. Please try again." Values that equal the latest `initialValues` count as having no edits, except while `isSubmitting`, so the form follows the next version.

  `useFormAutoSubmission` pauses while `isStale` is true, so an auto-save can't overwrite someone else's newer change. Once `isStale` clears, it saves the edits made meanwhile. An edit made during a running auto-save still goes out as soon as that save settles, with the same timing as before, but no longer if the save ended with the form stale or invalid. Its form parameter accepts an optional `isStale`, and its `handleSubmit` may return anything.

  New `resetKey` option: pass the loaded record's id (`resetKey: data?.id`). When it changes, the form starts over as if remounted, without remounting the component. Results of a save or validation still running for the previous record don't land on the new one.

  `initialValues` must be built the same way on every render. A value that changes on its own, such as `crypto.randomUUID()`, `new Date()` or storage read during render, makes renders look like new versions. `useForm` now logs an error naming the cause when it notices one. A form that shows `isStale` after every edit is the other sign. Create generated values once, at module scope or with `useState(() => …)`. A `Set`, `Map` or Temporal value compares by identity, so build it with `useMemo`, keyed on the data it comes from, or use an array or plain object.

  `resetForm()` no longer lets an async validation still running for the discarded values write its errors onto the reset form.

  A validation that finishes at once now replaces one still running. Before, the older async result could land over it. For example, a field validator that checks a username on the server but rejects a short one at once showed the server's answer for the older, longer value. The same goes for a schema error over a field validator still running.

  This replaces the workarounds for loading new values: calling `setValues` during render, a `key` on the form's component, or `resetForm()` in an effect.

  Also in this release: `useFormAutoSubmission` logs a `handleSubmit` that throws or rejects with `console.error` and keeps auto-saving. It no longer submits values whose async validation is still running, which used to fail and mark every field touched. It saves values that differ from `initialValues`, so pass what was saved back in: the docs' examples now do. After a `resetKey` switch, the new record's auto-save waits for the previous record's running auto-save, then goes out. An edit auto-save hasn't sent when the record switches or the form unmounts is dropped, like the form's other unsaved edits, whether it was still in its delay, being validated, or waiting for a running save: before, one waiting for its validation could still be saved after unmount. `useDebounce` now ignores a call made after unmount. `useDebounce` now runs the callback from the latest render, even when its timer fires before that render's effects. A submission's own validation no longer lands after a follow or `resetForm()`. In `mount` mode, `resetForm()` now marks every field touched, as on mount, so the errors of the values it resets to show. The maps the form returns (`touched`, `errors`, `clientErrors`, `serverErrors`, `fieldErrors`, `validatingFields`) are now typed read-only: an empty one is a shared frozen object, so writing into it throws. Copy one before changing it. A failed save's error for a field the user changed during the save no longer lands on that field, so the change can still be auto-saved. A validator that throws during a validation the form starts on its own, on mount, after a reset or on a follow, is logged with `console.error('Form validation error:', …)` instead of breaking the render. An async schema or field validator that rejects is logged the same way, and no longer leaves `isValidating` stuck at true. `isValidating` now stays true until a submission's validation ends, even when a check started by typing ends first. A submission whose validation passes now clears the errors of an earlier attempt: before, in `submit` mode, an error the user had fixed still showed after a successful submit. A submission's validation errors no longer land over a check of values the user edited during it. `useFormAutoSubmission` logs a `validateForm` that throws or rejects with `console.error`, instead of breaking the render, and doesn't save the values it checked.

## 0.5.0

### Minor Changes

- c72a664: Form methods now see the calls made before them in the same handler. Before, they read the state from the last render, so:

  - `setFieldValue`, `setValues`, `resetForm` or an array helper followed by `handleSubmit` submitted the old values. If a submission of the old values was running, the edit was never submitted.
  - Two array helper calls in a row, such as two `push`es, kept only the last change.
  - Validation after a second call, or after `setFieldTouched`, could show an error for a value that had already changed.
  - A `setFieldValue` called from a child component's effect right after a re-render ran the previous render's `onFieldChange`.
  - In `'mount'` validation mode, a `resetForm` kept from an earlier render validated that render's `initialValues` instead of the values it reset to.
  - `isDirty` only updated on the next edit, so passing a saved record back in as `initialValues` left the form dirty. It now always compares the current values with the latest `initialValues`.

  **Breaking:** `setFieldValue` now stores the new value before calling `onFieldChange`, so any form call made inside `onFieldChange` applies on top of the change. Before, the outer write was applied last. A nested write to the same field now wins, and a nested `resetForm()` or `setValues()` now also resets or overwrites the field that just changed. To reset the other fields when one changes, call `setValues({ ...defaults, [field]: value })` inside `onFieldChange`.

  The form's state now lives outside React, in a store React renders from with `useSyncExternalStore`. As a result:

  - Calling a form method while rendering makes React log a warning. Call methods from event handlers and effects. To load new values when a prop changes, give the form's component a `key`, or pass them as `initialValues` and call `resetForm()` in an effect.
  - Form updates made inside `startTransition` render right away instead of in the background.
  - `resetForm` keeps the same identity across renders, so an effect can list it as a dependency.

## 0.4.1

### Patch Changes

- 07c3e36: Correct the bundle sizes quoted in the README, and the TypeScript badge (6.0+).

## 0.4.0

### Minor Changes

- 62f9376: Requires `@railway-ts/pipelines` 0.4.

## 0.3.0

### Minor Changes

- 39a1975: `useForm(schema, …)` now infers the form values from the schema alone (for pipelines schemas, exactly `InferSchemaType`, including optional fields), even when `initialValues` comes from a variable. Two cases need attention:

  - A validator whose output type is `never` or too loose now needs an explicit `useForm<T>`.
  - An explicit `useForm<T>` whose `T` writes optional fields as required `x: number | undefined` keys no longer matches a pipelines schema. Write `x?: number`, or use `S.InferSchemaType<typeof schema>`.

- 49eb211: `onSubmit` can return a `Result`, and `setServerErrors` takes `ValidationError[]`.

  - `onSubmit` returns nothing on every path, or a `Result` on every path. `handleSubmit` resolves with `onSubmit`'s `ok` value or its `err`, and the `err` lands on the fields.
  - **Breaking:** `setServerErrors` takes `ValidationError[]` (`{ path, message }`) instead of a record. Per-path errors land on their fields and mark those paths touched.
  - **Upgrading:** a server that still returns a `{ field: message }` record must be converted to `ValidationError[]` (`{ path: string[]; message: string }[]`) before it reaches `setServerErrors` or `onSubmit`'s `err`. `res.json()` is `any`, so TypeScript won't catch it.
  - **Breaking:** an `onSubmit` that returns a value that is neither `undefined` nor a `Result` now fails with the generic submit error, which is logged. Before, it resolved `ok(values)`. The typical trap is a prop typed `(v: T) => void` that the parent fills with `(v) => api.save(v)`, which returns a `Response` or `mutateAsync`'s data: it type-checks, then fails at runtime. Return nothing (`async (v) => { await save(v); }`) or return a `Result`.
  - A server error at path `[]`, or any failed submission, is the submit error: shown at `errors._root`, not counted by `isValid`, and cleared by any edit.
  - `handleSubmit` never rejects. A throw in a validator, a field validator or `onSubmit`, or a non-`Result` `onSubmit` value, returns the generic `_root` error ("Something went wrong. Please try again."), is logged, and resets `isSubmitting` and `isValidating`. Field errors placed during a submission, for example by `setServerErrors` in a mutation's `onError`, stay when it then fails.
  - **Breaking:** a thrown `onSubmit` used to be logged and resolve `ok(values)`, with nothing shown. It now resolves `err`, and the generic `_root` message appears.
  - **Breaking:** a throwing schema validator or field validator used to make `handleSubmit` reject. It now resolves `err`, so code relying on `.catch` goes quiet.
  - Edits also clear server errors on the groups that contain the edited field.
  - Overlapping submits: with unchanged values, a submit shares the running one, which fixes `onSubmit` running twice on a double-click during a slow request. With changed values, it runs afterwards, so auto-save no longer misses edits made during a save.
  - `File`s and `Blob`s, and objects whose state is hidden (`Map`, `Set`, `Temporal` values), now compare by identity. Before, any two of them compared equal. Replacing a file now marks the form dirty and triggers auto-submit. Date-library values like dayjs still compare by content.
  - `handleSubmit` takes a `SyntheticEvent` (was `FormEvent`, which `@types/react` 19.3 deprecates).
  - Types: `useForm<T>(…)` with only `T` given, plus an `onSubmit` that returns `Result<U, …>`, is a type error. Write `useForm(schema, …)` or `useForm<T, U>(…)`. With explicit `useForm<T, U>`, pass an `onSubmit` that returns a `Result`: one that returns nothing (for example a forgotten `return`) is a type error, and with no `onSubmit` the `ok` value is not checked (it is the form values, typed `U`).
  - **Breaking:** `UseFormReturn<V>`'s second type parameter now defaults to `unknown`, so a component typed `UseFormReturn<V>` accepts any form of shape `V`. A component that reads `handleSubmit`'s `ok` value as the values writes `UseFormReturn<V, V>`.

- 2c5dbc2: Requires React 19 (was 18 or 19), TypeScript 6.0 or later (was 5.0), Node.js 22.12 or later (was 18), and `@railway-ts/pipelines` 0.3.

## 0.2.1

### Patch Changes

- 71a4aec: `useForm` and `isStandardSchema` now accept Standard Schemas that are functions, such as ArkType's. Before, passing an ArkType schema to `useForm` crashed with a `TypeError`.

## 0.2.0

### Minor Changes

- 3587cac: Requires `@railway-ts/pipelines` 0.2: the peer range is now `^0.2.0`, and pipelines 0.1 is no longer supported. Upgrade pipelines first; its 0.2.0 changelog lists the breaking changes.

### Patch Changes

- ae052e8: TypeScript is now an optional peer dependency. npm, pnpm and Yarn no longer install TypeScript into JavaScript projects that use the package; in TypeScript projects the `>=5.0` requirement is still checked.

## 0.1.34

### Patch Changes

- 89e8f83: Accept `@railway-ts/pipelines` 0.2 (the peer range is now `^0.1.27 || ^0.2.0`). Built with tsdown instead of tsup; the declarations file is now `dist/index.d.mts`. Repository links now point to the `railway-ts` monorepo.
