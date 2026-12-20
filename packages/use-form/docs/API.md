# API Reference

Complete API documentation for @railway-ts/use-form.

## useForm

Main hook for form management.

### Signature

```typescript
function useForm<TValues extends Record<string, unknown>, TResult = TValues>(
  validator: MaybeAsyncValidator<unknown, TValues> | StandardSchemaV1<unknown, TValues>,
  options: FormOptions<TValues, TResult>,
): UseFormReturn<TValues, TResult>;
```

`TResult` is the value `handleSubmit` resolves to on success. It is the form values unless your `onSubmit` returns a `Result<U, ValidationError[]>`, in which case it is `U`; TypeScript infers it from `onSubmit`.

**Explicit type arguments.** `useForm<T>(…)` with only `T` given leaves `TResult` at its default, the form values, so an `onSubmit` that returns `Result<U, …>` is a type error. Write `useForm(schema, …)` and let both be inferred, or give both: `useForm<T, U>(…)`. With explicit `useForm<T, U>`, pass an `onSubmit` that returns a `Result`: an `onSubmit` that returns nothing (for example a forgotten `return`) is a type error, and with no `onSubmit` at all the `ok` value is not checked. It is the form values, typed `U`.

### Parameters

#### validator

Type: `MaybeAsyncValidator<unknown, TValues> | StandardSchemaV1<unknown, TValues>`

A Railway-oriented validator from @railway-ts/pipelines, **or** any Standard Schema v1 compliant object (Zod 3.23+, Valibot v1+, ArkType 2.0+). Standard Schema objects are detected automatically by checking for the `~standard` property -- no adapters needed.

```typescript
// Railway-ts schema
import { object, string, required } from '@railway-ts/pipelines/schema';
const validator = object({
  email: required(string()),
  password: required(string()),
});

// Or a Zod schema (Standard Schema v1)
import { z } from 'zod';
const validator = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

// Or a Valibot schema (Standard Schema v1)
import * as v from 'valibot';
const validator = v.object({
  email: v.pipe(v.string(), v.email()),
  password: v.pipe(v.string(), v.minLength(8)),
});
```

**What a railway schema adds.** A schema built with @railway-ts/pipelines says what it is made of, and the form asks it which fields exist and what they are: a write to a field the schema doesn't have is refused ([`setFieldValue`](#setfieldvalue), [`setValues`](#setvalues)), and a parent a write needs that isn't in the values is created as the list or object the schema says it is ([`setFieldValue`](#setfieldvalue)). A schema from another library (Zod, Valibot, ArkType), a validator of your own, or a railway schema turned into a Standard Schema object with `toStandardSchema()`, says nothing, so the form refuses no write for a field it doesn't have.

The form asks the schema when it writes, and not before: it asks nothing as it mounts, or in `getFieldProps` and `getFieldError`. The schema says what it holds at that moment, so a field added to the record of an `object()` after it was built is written, as the schema checks it. A field or a variant written as a getter is read each time the form asks of its object or discriminated union, as the schema reads it each time it validates: a write reads every getter of each object on its path, so the getter of `children` three times for `children.0.children.1.value`, and `setValues` asks once for each key it is given. A getter that gives no validator is no field, as the schema skips it when it validates, so a write below it is refused. So is an entry of the record that is `undefined`, which the types reject but untyped code can pass: a write to it is refused and logged, a value the record started with there can't be changed or cleared, and Save sends the other fields. While a getter throws, its object says nothing. So a schema that names itself through `lazy()` (`children: required(array(lazy(() => node)))`), whose function is called each time the form asks through it, or through a getter (`get children() { return required(array(node)); }`) is asked at every depth, like any other: `setFieldValue('children.0.nmae', 1)` is refused, and `setFieldValue('children.0.children.1.value', 'b')` creates each missing list and object on the way.

The form doesn't refuse where part of a railway schema says nothing either: below a validator of your own, below an object or a discriminated union while one of its getters throws, below a `parseString()` or `parseJSON()` field, below a `literal()` of an object, at the other keys of an object built with `{ strict: false }`, and past the first 100,000 reads of the path. Those are one for each validator the walk asks (each once at a key, however many ways lead to it there; at each key, each one the key is taken below, and each one reached from it without taking a key: what `required()`, `optional()`, `emptyAsOptional()`, `lazy()` or a `withParts` wrapper wraps, a chain's first step, a union's member or a discriminated union's variant), one for each index of a list it reads as it asks, and one for each key of a record it reads, every key `Object.keys` gives, counted by `partsOf` as it reads ([`PartsBudget`](https://github.com/sakobu/railway-ts/blob/main/packages/pipelines/docs/API.md#partsof)). For `setFieldValue`, the walk takes the keys in order, every validator at one key before any at the next, so where it stops, each key before says what its parent is. For each key `setValues` is given, which needs only whether it is a field, the walk goes depth first, a union's members in order and the keys below each one before the next, and stops at the first field it finds. That is far above any schema a person writes: a union of 900 objects of 99 fields is read whole at a key when the rest of the path reads little, and one of 1,000 is not, nor is a path through two unions of 900. So the walk ends, having read no more than that, for a schema that comes to name itself after it is built, however its lists and records read, and however long the path. A validator built by another copy of `@railway-ts/pipelines`, as a second install of it builds, reads its own list or record by that copy's code, which the count doesn't reach. "Not refused" means the write is stored as it would be with a schema that doesn't say its fields, whatever the field holds, except that a missing parent the schema says is an object or a list is still created as one: with `meta: optional(object({ … }, { strict: false }))` and no `meta`, `setFieldValue('meta.5', 'x')` stores `{ meta: { 5: 'x' } }`, where a schema that says nothing makes `meta` a list. Below a string, or any other value the form doesn't look inside, the value is replaced as it is [with every schema](#setfieldvalue): `setFieldValue('name.first', 'A')` turns `'abc'` into `{ first: 'A' }`.

The form does refuse a path below a field that holds one value, even when the types offer it. `values` is typed as the schema's output, so `getFieldProps('home.href')` compiles for a `parseURL()` field, and `getFieldProps('f.a')` for a chain that takes a string and transforms it into an object, though the form holds the string. A write there is ignored and logged, and the string is kept.

**Values nested deep.** The form walks its values with a stack of its own, not a call frame for each level, so a value nested deep runs no stack out in the form: a write, `setValues`, the dirty check, `resetForm` and a submit take no more stack the deeper the values go. A railway schema checks a value up to 500 path keys deep, and fails one nested deeper with one error at that path, `Nested too deep: 500 keys or more` (see pipelines' [`object`](https://github.com/sakobu/railway-ts/blob/main/packages/pipelines/docs/API.md#object)), so a form whose values nest that deep shows that error where it threw a `RangeError`. Three things still grow with depth. A text input or a select bound to a whole object or list shows it as its JSON, through `JSON.stringify`, which throws a `RangeError` from the render past about 1,800 levels under Node. The form keeps its state by paths, which grow with depth, and a field touched, an error, or a live write at a deep path keeps a path for each of its parents, so memory grows with the square of the depth: under Node, about 0.4 GB at 5,000 levels, 1.2 GB at 10,000 and 2.3 GB at 14,000, and at 20,000 the page runs out of memory, where 0.24.0 threw a `RangeError` from about 1,000 levels. And a submit, which marks every path the values hold touched, takes seconds at thousands of levels: 5 s at 2,000 under Node. A value that grows as it is read, such as one whose getter builds a new level each time, has no bottom: the form's walks follow it until memory runs out, where 0.24.0 threw a `RangeError` at once.

A function of your own around a railway schema, such as a debounced one, says nothing. `withParts` builds a validator that runs it and says it wraps the schema, so the form can ask:

```typescript
import { withParts } from '@railway-ts/pipelines/schema';

// Built once, at module scope or in useMemo: withParts returns a new function on every call
const schema = withParts(debounce(userSchema, 300), { kind: 'wrapper', inner: userSchema });
```

The form doesn't warn about a schema that says nothing: a validator of your own is a supported choice, and the form can't tell it from a wrapped schema.

**A validator that throws.** Where a sync throw from the schema, or from a field validator after a sync schema check, goes depends on what asked for the check:

- **Called:** `setFieldValue`, `setValues`, `setFieldTouched`, `resetForm` and the array helpers (through `setFieldValue`), plus the calls made inside `onFieldChange`, which join the event, and a follow that an edit causes, which belongs to that edit's call. The first sync throw reaches the event's outermost call, including one from a held-back or waiting check that the call's own sync schema check releases or moves on. A throw from `onFieldChange` itself skips all of that call's validation, a follow's re-check included. When one pass reaches several field validators and more than one throws, each later throw is logged. A field validator's throw after an async schema check is logged.
- **No caller:** the mount check, the check after a `resetKey` change, the layout effect's follow of new `initialValues`, the follow after a save, and auto-save's check. Such an event never joins a call that is running, as one started by a `flushSync` inside `onFieldChange` would: it runs as its own once that call has returned. Every throw is logged, the first included, with `console.error('Form validation error:', error)`, and the form keeps rendering.
- **Async rejection:** logged, whatever started the check, and its validating state ends.
- **`validateForm` and `handleSubmit`:** `validateForm` throws or rejects with the validator, and a submission turns a throw into the submit error (see [`handleSubmit`](#handlesubmit)).

#### options

Type: `FormOptions<TValues, TResult>`

Configuration object. Every option but `initialValues` can be set to `undefined`, which means the same as leaving it out, so a conditional option such as `validationMode: mode` type-checks, with `exactOptionalPropertyTypes` on too.

```typescript
{
  initialValues: NoInfer<TValues>;
  // Identifies the record being edited. A change starts the form over; see resetKey below
  resetKey?: string | number | bigint | boolean | null | undefined;
  // Returning nothing is allowed only when TResult is the form values; see onSubmit below
  onSubmit?:
    | ((values: TValues) => void | Promise<void>)
    | ((values: TValues) => Result<TResult, ValidationError[]> | Promise<Result<TResult, ValidationError[]>>)
    | undefined;
  // The form values a successful save stored, from onSubmit's ok value; see savedValues below
  savedValues?: ((result: TResult) => TValues) | undefined;
  validationMode?: "live" | "blur" | "mount" | "submit" | undefined;
  fieldValidators?:
    | {
        [K in ExtractFieldPaths<TValues>]?:
          | ((value: FieldTypeAtPath<TValues, K>) => string | undefined | Promise<string | undefined>)
          | FieldValidatorWithDeps<TValues, FieldTypeAtPath<TValues, K>> // made by withDeps; see withDeps
          | undefined;
      }
    | undefined;
  onValuesChange?: ((values: TValues, prevValues: TValues) => void) | undefined;
  onFieldChange?: ((field: string, value: unknown, values: TValues) => void) | undefined;
  // Replaces the submit errors useForm writes itself; see messages below
  messages?:
    | {
        submitFailed?: string | undefined;
        changedWhileSaving?: string | undefined;
        changedWhileChecking?: string | undefined;
      }
    | undefined;
  // Receives each write the form refuses, in place of console.error; see onRefusal below
  onRefusal?: ((refusal: { message: string; path: string | undefined }) => void) | undefined;
}
```

### Return Value

Returns an object with form state, methods, and field binding helpers.

## FormOptions

Configuration options for useForm.

### Properties

#### initialValues

Type: `NoInfer<TValues>`
Required

Initial values for form fields, and the values `resetForm()` resets to. The values type comes from the validator or schema, not from `initialValues`.

```typescript
initialValues: {
  email: "",
  password: "",
}
```

The form follows new `initialValues`, such as a refetched record:

- With no unsaved edits, the form shows the new values in the same render. Its errors then describe them, as the mode says, here and wherever else the form follows a version (below): it re-validates in `live` and `mount` modes, while [`autoSave`](#autosave) is on, in `blur` mode once a field was touched, after a submit attempt, and while the form has errors or a check is running. A mode that wouldn't have validated yet still doesn't, unless auto-save is on: an auto-save form checks its values on its own, so it checks a record that arrives too, and `isValid` describes it. Its errors then show by [`getFieldError`](#getfielderror)'s rule: on a field the user touched, after a submit attempt until a save passes, and in `mount` mode as the record arrives. The others wait for a touch, and [`hiddenErrors`](#hiddenerrors) holds them. Field validators follow the edit rules, since the follow changes the values as an edit does ([`fieldValidators`](#fieldvalidators)): an error whose values it changed drops, in `live` mode each validator whose field or listed field it changed runs again, and a check of values it left as they were keeps running and lands.
- With edits, they stay, and [`isStale`](#isstale) reports that a newer version arrived. An edit that undoes every unsaved edit leaves none, so the form then shows the latest version, as a form with no edits does.
- Values that equal the latest `initialValues` count as having no edits, so the next version is followed. That covers a save made outside `onSubmit` whose record is passed back in, a wrapper that feeds the values back as `initialValues`, and typing that matches the latest version. The form doesn't see a save made outside `onSubmit`, though: when the server changes the record, for example by trimming a value, the form keeps the typed values and shows `isStale`. In an edit form, save in `onSubmit`. While `isSubmitting`, matching values still count as edits: the version may be an optimistic write that a failed save rolls back.
- New values are compared by content, so an inline object is fine. After a successful save, the saved record passed back in is followed. Pass [`savedValues`](#savedvalues) so the form knows which version is the save's answer. Without it, the form takes a version that arrived during the save, or else the next one, for the answer, so:
  - An optimistic write of the submitted values, made while the save runs, is taken for the answer. When the server then changes the record, as by trimming `'Hello '` to `'Hello'`, and the user typed during or after the save, the form shows `isStale`.
  - A saved record equal to the version before the save, as when the server trims the only edit away, can't be told apart from the same data rendered again. The form keeps the typed values and stays dirty, and until another version arrives, it takes the next one for the save's answer, so a change by someone else then doesn't raise `isStale`.
- Build `initialValues` the same way on every render. A value that changes on its own (`crypto.randomUUID()`, `new Date()`, storage read during render) makes every render look like a new version. `useForm` notices from how the new versions line up with the form's own updates, and logs an error naming the cause. It can miss a value that holds still while the user types and changes only in a render an effect causes, such as one that `onValuesChange` triggers. The sign then is `isStale` turning true after every edit. Create such values once, at module scope or with `useState(() => …)`.
- A `Date` compares by its time, as pipelines' [`timeOf`](https://github.com/sakobu/railway-ts/blob/main/packages/pipelines/docs/API.md#timeof) reads it: one from another realm, or made under a clock fake, too. A `RegExp` compares by its source and flags, one from another realm too, without running any `toString` of its own. A `Set`, a `Map`, a `WeakMap` and a `WeakSet`, of any realm, a typed array and a class instance with no own properties, such as a Temporal date, compare by identity, whatever fields they hold. Built anew on every render, they cause the same error. An `Error` compares by its class and what it carries: its message, its `cause`, an `AggregateError`'s `errors` and a `SuppressedError`'s `error` and `suppressed`, and its own fields, each compared by these rules, with one of its own class. Its stack, and where the engine says it was made, don't count, so `new Error('x', { cause: new Error('y') })` built inline is no new version. A subclass of this realm that sets a type tag of its own is an `Error` too. One of another realm is told by its tag, `[object Error]`, or `[object DOMException]` for a `DOMException`, or by a prototype on its chain tagged `DOMException`, for a subclass of it that sets a tag of its own, such as Node's `QuotaExceededError`, as pipelines tells one. Any other whose class sets a tag of its own compares as any value with a type tag of its own. An `Error` whose message is a getter, its own or its prototype's, as a `DOMException`'s is, compares as before: by its own fields, or by identity when it has none, and differs from one whose message is a field. A function compares by identity, whatever fields of its own it holds. A class instance with fields, such as a dayjs value, compares by those fields, and so does another value with a type tag of its own and fields of its own, with one of its own class; state it keeps in `#private` fields doesn't count. Build them with `useMemo`, keyed on the data they come from, or use an array or plain object, which compare by content. A `Set` rebuilt from refetched data still counts as a new version, even with the same items, so a form with edits shows `isStale`.

See [Edit Forms: Loading, Refetching, and Switching Records](./RECIPES.md#edit-forms-loading-refetching-and-switching-records).

#### resetKey

Type: `ResetKey` (`string | number | bigint | boolean | null | undefined`)
Optional

Identifies the record the form edits. When it changes, the form starts over on the current `initialValues`, as if the component had remounted, without remounting it. Values, touched state, errors and `isStale` are dropped, and edits are lost. A submission that is still running for the previous record finishes on its own, and its result doesn't touch the new record.

Key on the id of the loaded record, not the id the user selected, so the form starts over when the new record's data arrives:

```typescript
const form = useForm(contactSchema, {
  initialValues: toFormValues(data),
  resetKey: data?.id,
  onSubmit,
});
```

Only primitives are accepted, compared with `Object.is`. Passing the record itself would start the form over on every refetch.

#### onSubmit

Type: `(values: TValues) => void | Promise<void>`, or `(values: TValues) => Result<TResult, ValidationError[]> | Promise<Result<TResult, ValidationError[]>>`
Optional

Callback invoked when form is submitted with valid data. It returns nothing on every path, or a `Result` on every path. Returning nothing is allowed only when `TResult` is the form values.

```typescript
// Return nothing: handleSubmit resolves with the validated values
onSubmit: async (values) => {
  await api.submit(values);
};

// Return a Result: ok becomes handleSubmit's result, err lands on the form
onSubmit: async (values) => {
  const res = await api.register(values); // Result<User, ValidationError[]>
  return res;
};
```

An `err` is placed on the form like `setServerErrors`: per-path errors on their fields, a path-`[]` error as the submit error. An error at, inside or above a value the user changed during the save doesn't land: it's about the values they replaced, and that edit after the save would drop it anyway. The submit error lands either way.

**Without `onSubmit`, a submit only validates.** Nothing is saved, so the values stay edits: a newer `initialValues` raises `isStale` rather than replacing them.

**The save counts as done when `onSubmit` returns,** or when its promise resolves, without an `err`. A fire-and-forget call like `(v) => mutation.mutate(v)` returns at once, so the values count as saved before the request ends. That's fine while `initialValues` stays fixed. In an edit form fed by refetched `initialValues`, though, a failed request leaves the typed values unprotected: a newer version that arrives is followed and replaces them. Return the save's promise instead (`async (v) => { await mutation.mutateAsync(v); }`), or a `Result`. `isSubmitting` then also stays true while the request runs.

**Breaking change: a value that is neither `undefined` nor a `Result` is an error.** If `onSubmit` returns anything else, `handleSubmit` resolves to the generic submit error (`Something went wrong. Please try again.`) and logs `console.error('Form submission error:', error)`. Before, it resolved `ok(values)`. The usual trap is a prop typed `(v: T) => void` that the parent fills with `(v) => api.save(v)`: that returns a `Response` or `mutateAsync`'s data, type-checks, and then fails at runtime. Return nothing (`async (v) => { await save(v); }`) or return a `Result`.

#### savedValues

Type: `(result: TResult) => TValues`
Optional

Returns the form values a successful save stored, from `onSubmit`'s `ok` value (the submitted values when `onSubmit` returns nothing). In an edit form, map the saved record the way `initialValues` is mapped:

```typescript
useForm(contactSchema, {
  initialValues: toFormValues(data),
  onSubmit: (values) => saveContact(data.id, values), // Promise<Result<Contact, ValidationError[]>>
  savedValues: toFormValues,
});
```

The form then knows which version is the save's answer: the one equal to these values, whenever it arrives.

- An optimistic write of the submitted values to `initialValues`' source isn't taken for the answer, so the server's changed record, arriving after it, doesn't raise `isStale`.
- A change by someone else that arrives during the save shows as `isStale`, until the save's answer arrives after it.
- A saved record equal to the version before the save, as when the server trims the only edit away, is followed.

Without it, the form takes a version that arrived during the save, or else the next one, for the save's answer (see [`initialValues`](#initialvalues)). A throw from it is logged with `console.error('Form submission error:', error)`, and the save still succeeds: the form then finds the save's answer as it does without `savedValues`.

#### validationMode

Type: `"live" | "blur" | "mount" | "submit"`
Optional, Default: `"live"`

Controls when validation occurs.

- `live` - Validate on change and blur, mark touched on change
- `blur` - Validate on blur only
- `mount` - Validate on mount and mark the fields the values hold touched, and again on a follow of new `initialValues`, `resetForm()` or a `resetKey` change. Every error shows from the start (see [`getFieldError`](#getfielderror))
- `submit` - Validate when a submit is attempted; besides, auto-save checks before it saves (see [`autoSave`](#autosave)), and a record that arrives is checked as [`initialValues`](#initialvalues) describes

#### fieldValidators

Type: `{ [K in ExtractFieldPaths<TValues>]?: ((value: FieldTypeAtPath<TValues, K>) => string | undefined | Promise<string | undefined>) | FieldValidatorWithDeps<TValues, FieldTypeAtPath<TValues, K>> | undefined }`
Optional

A field under an optional or nullable object is typed `T | undefined`, here and in each value `withDeps` lists: the form holds `undefined` there while that object is missing, and a submit, or an edit that clears it, calls the validator with it. A tuple item's path is typed by index (`'pair.0'`), with its item's type.

Per-field validator functions for field-level async validation. Run independently from the main schema validator. An entry is one of two forms:

- A function of the field's value, `(value) => error`. The `value` parameter is typed from the field path, so no cast is needed. It reads no other field, and is called with that one argument.
- A validator made by [`withDeps(deps, validate)`](#withdeps), where `validate(value, depValues)` also gets the fields it lists, and only those. Write it inside the entry.

Return `undefined` for valid, or an error message string for invalid. An entry set to `undefined` is skipped, as a missing key is.

**The error rule.** Every error the form shows describes the values it holds. In every mode, an edit drops the schema and server errors at, inside or above each path whose value it changed, a cleared or removed object counting as a change at its own path, and a whole-form schema error on any change. Setting an equal value keeps them, and a schema check that lands after an edit places its errors only where the values still match. A field validator's error shows only while its field and its listed fields hold the values its check saw. An edit that changes one of them drops the error at once, in every mode, whatever made the edit (`setFieldValue`, `setValues`, an array helper, a follow of new `initialValues`), and `isValid` follows. So `errors`, `isValid` and auto-save agree, and a Save button disabled while `!isValid` doesn't stay stuck on an error for values the form no longer holds. It can still stay disabled on an error that waits for a touch: disable it only while every error shows (see [`hiddenErrors`](#hiddenerrors)). Undoing an edit doesn't bring the error back: it's gone until a check runs. A check of values the form no longer holds ends with no error, and a re-check of unchanged values keeps the error until it answers. A submit whose check ended that way still fails: `handleSubmit`'s `err` includes the error, and the submit error says the values changed ([`messages.changedWhileChecking`](#messages)), unless auto-save can save the changed values on its own: with auto-save on and the form not stale.

**What checks a validator again**, by mode:

- `live`: an edit of its field or of a listed field. `setValues` re-runs the validators of the values it changed.
- `blur`: a blur of its field or of a listed field.
- `submit` and `mount`: the error just drops, and the next submit checks again.
- `shouldValidate: true` on `setFieldValue`, `setValues` or `setFieldTouched` checks in any mode.
- A follow of new `initialValues` changes the values as an edit does: in `live` mode it re-checks each validator whose field or listed field it changed, even one that passed. In every mode, a check whose values the follow left as they were keeps running and lands, as through an edit. A refetch can then send lookups: a check like "username taken" that should accept the record's own value lists the record's id with `withDeps`.
- A submit runs every validator that is on, once the schema passes.
- In every mode, a schema check that accepts the inputs of a check the schema gate held back runs it, whatever asked for that schema check: a blur or edit of another field, a follow or a submit (see the schema gate, below).

A validator's own field matches by overlap, counting what an edit changed: editing `address.city` re-checks a validator on `address`, and setting `address` re-checks one on `address.city` when the city changed. An array helper re-checks the array's validator, not those of the items it left as they were. A key an edit adds or removes is a change, even one holding `undefined`. Setting a field to its own value still re-checks its validator and those of the objects around it.

**The schema gate.** A validator runs only when the schema produces **no error** that overlaps its own field or any field it lists, whether the error sits at, inside or above it: a validator on `address` is held back by an error at `address.zip`, and one that lists `address.city` is held back by an error at `address`. A root error (path `[]`, as an object-level `refine` without `refineAt` gives) sits above every field, so it holds back every validator, and any edit that changes a value drops it, since it describes every field: put a cross-field rule on its field with `refineAt` to keep the other lookups running. A check the gate holds back ends with no error and without a spinner, so no request goes out with an input the schema rejects, and it runs once a schema check of the values the form holds accepts its inputs, whichever field the fix was in. Fixing the email that a rule on `username` reads runs the held-back `username` lookup, in any mode, as soon as a schema check of the fixed values lands. An edit of the held-back check's own inputs drops it instead, and the mode's rules check them again.

Switching a validator off, by leaving its key out or setting it to `undefined`, drops its error at once. A check of it still running never lands, even if it is switched back on. A submit still waits for a check whose validator was switched off, then counts it as never run. Keys are dot paths, and bracket callers find them: `setFieldValue('r1[0]', ...)` finds the `r1.0` validator.

```typescript
const form = useForm(userSchema, {
  initialValues: { username: '', email: '' },
  fieldValidators: {
    username: async (value) => {
      const available = await checkUsernameAvailable(value);
      return available ? undefined : 'Username is already taken';
    },
  },
});

// Track per-field validation state
{form.validatingFields.username && <span>Checking...</span>}
```

Field validator errors are stored in `fieldErrors` and merged into `errors` with priority above schema errors but below server errors.

#### onValuesChange

Type: `(values: TValues, prevValues: TValues) => void`
Optional

Callback invoked whenever form values change. Fires on field edits,
programmatic updates via `setFieldValue`/`setValues`, form reset, a
follow of new `initialValues`, a `resetKey` change, and once on mount
(where `prevValues` equals `values`). Inline functions are safe — the
callback is stored in a ref internally.

```typescript
onValuesChange: (values, prevValues) => {
  if (values.altitude !== prevValues.altitude) {
    store.setAltitude(values.altitude);
  }
},
```

#### onFieldChange

Type: `(field: string, value: unknown, values: TValues) => void`
Optional

Callback invoked when an individual field changes via `setFieldValue`.
All native bindings route through `setFieldValue`, so this catches every
user interaction. Does not fire for batch updates (`setValues`, `resetForm`),
a follow of new `initialValues` or a `resetKey` change — use `onValuesChange`
for those. Inline functions are safe.

Array helper operations (`push`, `remove`, `insert`, `swap`, `replace`) also
route through `setFieldValue`, so `onFieldChange` fires for them with the
array field path (e.g., `"contacts"`) and the full new array as the value.

It runs after the field's new value is stored, so any form call made inside it
applies on top of the change. A `setFieldValue`, `setValues`, `setFieldTouched`
or `resetForm` call made inside it, or inside a callback such a call fires in
turn, joins the outermost call: validation runs once, after that outermost call
returns, on the values as they are then, and a sync throw from it reaches that
outermost call. So a cascade runs each validator and the schema once.
`validateForm` and `handleSubmit` aren't part of that: they check at once. A
throw from `onFieldChange` itself ends the outermost call without validating,
the re-check of a follow the edit caused included: the errors the edit outdated
are already gone, but schema errors at the paths it left as they were stay
shown until the next check. A `resetForm()` or `setValues()` made here can
override the field that just changed. To reset the other fields when one
changes, pass the new value along:

```typescript
onFieldChange: (field, value) => {
  if (field === 'type') form.setValues({ ...defaults, type: value });
},
```

```typescript
onFieldChange: (field, value, values) => {
  analytics.track('field_edited', { field });
},
```

#### messages

Type: `FormMessages`
Optional

Replaces the submit errors useForm writes itself, for other wording or a translation. Each one shows at `errors._root` and comes back in `handleSubmit`'s `err`. Errors from the schema, the field validators and `onSubmit` are already yours, so they aren't here.

| Key                    | When                                                                                                                                                                                                                                                                               | Default                                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `submitFailed`         | A submission threw, or `onSubmit` returned neither a `Result` nor nothing                                                                                                                                                                                                          | "Something went wrong. Please try again."                                                          |
| `changedWhileSaving`   | A save was cancelled before `onSubmit`, because a newer `initialValues` arrived that it would overwrite ([`handleSubmit`](#handlesubmit))                                                                                                                                          | "The record changed while saving, so nothing was saved. Review the latest version and save again." |
| `changedWhileChecking` | A submit's schema or field validators failed on values the form no longer holds once the submit returns, after an edit, a follow or a reset ([`handleSubmit`](#handlesubmit)). Not while auto-save is on and the form isn't stale, since auto-save saves the changed values itself | "The values changed while they were checked, so nothing was saved. Review them and save again."    |

```typescript
const form = useForm(contactSchema, {
  initialValues,
  messages: {
    submitFailed: t('form.submitFailed'),
    changedWhileSaving: t('form.changedWhileSaving'),
    changedWhileChecking: t('form.changedWhileChecking'),
  },
});
```

#### onRefusal

Type: `(refusal: Refusal) => void`, where `Refusal` is `{ message: string; path: string | undefined }`
Optional, Default: each refusal's line goes to `console.error`

Receives each write or call the form refuses, in place of the line it logs with `console.error`. These docs name each line: a write to a path the schema has no field at, one with an empty path, and one into a list with a segment that is no index of it, such as `items.01` ([`setFieldValue`](#setfieldvalue)), an array helper's write to a field that holds no list, or with an index that is no whole number ([`arrayHelpers`](#arrayhelpers)), and `setValues` given no object of values ([`setValues`](#setvalues)). `message` is the line, and `path` is the path it names, as the call gave it, or `undefined` for a line that names none. A refusal is reported as its line is logged: once per path, and once per form for a line that names no path, through a new schema, `resetForm()` and a `resetKey` change. So a table whose rows each write a field the schema lacks reports once per row. It is called in the call that was refused, so a throw from it reaches that call, which changes nothing. Inline functions are safe.

Without it, the lines go to `console.error` in every build, production included. Pass it to route them to your own logger, to turn them into test failures, or to drop them:

```typescript
useForm(schema, {
  initialValues,
  onRefusal: ({ message, path }) => logger.warn(message, { path }),
});
```

#### autoSave

Type: `boolean | AutoSaveOptions`
Optional, Default: off

Saves the form on its own as the user edits, with the submission a Save click runs ([`handleSubmit`](#handlesubmit)), except that its saves aren't submit attempts: they don't raise [`submitCount`](#submitcount), and they mark no field touched apart from the paths where field errors `onSubmit` returns land, which it marks as [`setServerErrors`](#setservererrors) does, and, when one answers a Save click's attempt, the paths of the errors the form has then. `true` waits 200 ms after the values last change, as `{}` does, and `{ delay }` sets the wait.

It adds nothing to when [`getFieldError`](#getfielderror) shows an error: an error on a field the user hasn't touched waits for a touch, as without auto-save, so a field the user hasn't reached shows no error while they type elsewhere, and switching auto-save on or off changes nothing that shows. A form that saves on its own has no Save press to reveal such an error, and an error nobody sees stops it saving, so say why a save waits in one place. [`hiddenErrors`](#hiddenerrors) holds those errors:

```tsx
// Your names for the fields, by path: the keys of hiddenErrors. A path with none, such as the form's `_root`, shows
// its message, since a default message such as "Field is required" doesn't say which field.
const fieldNames: Record<string, string> = { name: 'Name', email: 'Email' };

function SaveStatus({ form }: { form: UseFormReturn<Settings> }) {
  const waitingOn = Object.entries(form.hiddenErrors).map(([path, message]) => fieldNames[path] ?? message);
  if (!form.isDirty || waitingOn.length === 0) return null;
  return <p role="status">Not saved, check: {waitingOn.join(', ')}</p>;
}
```

A field error that `onSubmit` returned (the server's answer) is on a field the save marked, so it shows. A Save click is a submit attempt as on any form: every error then shows until a save passes, a Save click's or auto-save's.

It saves the current values once all of these hold: they have unsaved edits, they haven't gone out already, `delay` ms have passed since they last changed, the form's latest schema check passed them and the form shows them valid, the form isn't stale, and no submission is running. Whichever comes true last, it saves then. Switching off a field validator, or `clearServerErrors()`, is enough to send values their errors held. Values the schema rejected aren't sent, even with no error shown, until a later check passes them.

Values that reached `onSubmit`, or made the submission throw, aren't sent again until they change, or the form's values return to `initialValues`, whatever the server answered. To retry, call `clearServerErrors()` then `handleSubmit()`.

It pauses while `isStale` is true, and sends the edits made meanwhile once that clears.

A Save click that is running holds it. Once that Save settles, auto-save decides again, and skips the values the Save just sent. A Save click while auto-save is saving the same values shares that save, and counts as a submit attempt at the click.

In `blur`, `submit` and `mount` modes it checks the schema once the delay ends. Field validators run in the save itself.

A record that arrives while it is on, as new `initialValues` or as a save's answer, is checked in every mode, so `isValid` and `errors` describe it (see [`initialValues`](#initialvalues)). Its errors wait for a touch as any error does, and [`hiddenErrors`](#hiddenerrors) holds them; in `mount` mode they show as it arrives. The record the form starts with is checked as the mode says: in `submit` and `blur` modes, with auto-save's first check after an edit.

It saves only values that differ from `initialValues` (`isDirty`). So pass what was saved back in as `initialValues`, as an edit form does with the saved record: `isDirty` then compares against what the server holds. With `initialValues` that never change, an edit back to them after an earlier save counts as clean and isn't saved, though the server still holds the earlier save.

After a `resetKey` switch, the new record's auto-save waits for the previous record's submissions still running, auto-saves and Save clicks alike, and goes out as soon as they settle. An edit not sent yet when the record switches or the form unmounts is dropped, like the form's other unsaved edits, though a Save the user clicked still goes out. To keep the last edits, disable switching records while `form.isDirty || form.isSubmitting`.

A new `delay` applies from the next change. A delay already running keeps its length.

`AutoSaveOptions` has one property:

| Key     | Type     | Meaning                                           | Default |
| ------- | -------- | ------------------------------------------------- | ------- |
| `delay` | `number` | Milliseconds to wait after the values last change | `200`   |

```typescript
// The query last searched, passed back so clearing the box searches again
const [searched, setSearched] = useState({ search: '' });

const form = useForm(validator, {
  initialValues: searched,
  onSubmit: async (values) => {
    await fetch(`/api/search?q=${values.search}`);
    setSearched(values);
  },
  validationMode: 'live',
  // Saves 500ms after the user stops typing
  autoSave: { delay: 500 },
});
```

## Form State

Properties returned by useForm. The maps (`touched`, `errors` and the rest) are read-only: an empty one is a shared frozen object, so writing into it throws. Copy one before changing it.

### values

Type: `TValues`

Current form field values. The form reads and writes a key only as the object's own: a key the values only inherit, such as `constructor` or `toString`, reads as missing, and a write to it makes an own key. So a value an object inherits reads as missing by path: a getter written in a class (`profile.fullName`), or a property a `File` exposes through its prototype (`avatar.name`). The value itself (`profile`, `avatar`) reads as it is held: the instance, or the `File`. Hold a value the form should read as an own property.

Below a value the form doesn't look inside, nothing is read at all, whatever fields it holds: below a string, a function, a `Date`, a `Map`, an `Error` or an instance of a class that sets a type tag of its own (`Symbol.toStringTag`), every path reads as missing, a string's `'name.0'` and `'name.length'` included. So `getFieldProps` and a field validator read nothing there, and the array helpers find no list. The form looks inside a list, a plain object, and an instance of a class with fields of its own that sets no type tag of its own. Values that are themselves a value it doesn't look inside read nothing either.

```typescript
form.values.email; // "user@example.com"
form.values.password; // "password123"
```

### touched

Type: `Readonly<Record<FieldPath, boolean>>`

Record of which fields have been interacted with.

```typescript
form.touched.email; // true
form.touched.password; // false
```

A submit marks the fields the values hold then and the paths of the schema and server errors the form already has, and a save that answers it marks the paths of the errors the form has then, a field validator's included, so an error that showed while the save ran keeps showing. `mount` mode marks the fields the values hold. Otherwise an auto-save's save marks no field, apart from the paths where field errors `onSubmit` returns land: every save marks those, as [`setServerErrors`](#setservererrors) does. It isn't what decides whether an error shows after a submit attempt until a save passes, or in `mount` mode: then [`getFieldError`](#getfielderror) shows every error, also on a field this record doesn't list. The array helpers' [`insert`, `remove` and `swap`](#remove) move the touches under each row with it.

### errors

Type: `Readonly<Record<FieldPath, string>>`

Combined client, field validator, and server errors. Server errors take highest precedence (server > field > client). The submit error shows at `form.errors._root` (`ROOT_ERROR_KEY`).

```typescript
form.errors.email; // "Email is required"
form.errors['addresses.0.city']; // "City is required"
```

### hiddenErrors

Type: `Readonly<Record<FieldPath, string>>`

The entries of [`errors`](#errors) that [`getFieldError`](#getfielderror) doesn't show, under the same keys: the errors waiting for a touch. It follows `getFieldError`'s rule, so it is empty after a submit attempt until a save passes, and in `mount` mode, when every error shows. With [`autoSave`](#autosave) on, it holds the errors a save waits on that the user can't see. While it holds none, it is the same frozen empty object.

Show them in one place, such as a line that says why the form can't be saved yet, and let a Save click reveal them. A Save button disabled while `!form.isValid` would stay disabled with nothing on screen to say why, once an error waits for a touch, such as on a row added after a Save that passed. Disable it only while every error shows:

```typescript
<button type="submit" disabled={!form.isValid && Object.keys(form.hiddenErrors).length === 0}>
  Save
</button>
```

### clientErrors

Type: `Readonly<Record<FieldPath, string>>`

Validation errors from the validator function.

```typescript
form.clientErrors.email; // "Invalid email format"
```

### serverErrors

Type: `Readonly<Record<FieldPath, string>>`

Errors from the server: set by `setServerErrors(...)`, or by `onSubmit` returning `err`. The submit error (a server error at path `[]`) shows at `serverErrors._root`.

```typescript
form.serverErrors.username; // "Username already taken"
```

### isValid

Type: `boolean`

True when there are no validation errors. The submit error (a server error at path `[]`) is not a validation error and does not count: a form whose submission failed stays valid, so the user can retry.

Don't disable a Save button on `!form.isValid` alone: while an error waits for a touch it stays disabled with nothing on screen to say why. [`hiddenErrors`](#hiddenerrors) shows the button to use.

### isDirty

Type: `boolean`

True when the values differ from the current `initialValues`.

```typescript
<button disabled={!form.isDirty}>Save Changes</button>
```

### isStale

Type: `boolean`

True when a newer `initialValues` arrived that the form didn't follow, because it has unsaved edits. Someone else changed the record while the user was editing. It turns false again once the values equal the latest `initialValues`, as after `resetForm()`, or once the user undoes every edit: the form then shows the latest version. A `resetKey` change, a successful save, and the other person undoing their change clear it too.

It reads false while `isSubmitting` is true, since a version that arrives then may be the save's own answer. While the submission is still validating, before `isSubmitting` turns true, a newer version shows, and the save is then cancelled. A failed save shows it again. A Save queued behind it then isn't sent (see [`handleSubmit`](#handlesubmit)), and auto-save holds the edits until `isStale` clears (see [`autoSave`](#autosave)).

```typescript
{form.isStale && (
  <div role="alert">
    This record changed. <button onClick={() => form.resetForm()}>Reload</button>
  </div>
)}
```

### isSubmitting

Type: `boolean`

True when form is currently being submitted.

```typescript
<button disabled={form.isSubmitting}>
  {form.isSubmitting ? "Submitting..." : "Submit"}
</button>
```

### isValidating

Type: `boolean`

Derived property. True when **any** async validation is in progress -- form-level (from an async schema like `chainAsync`), a submission's, or field-level (from `fieldValidators`). A field check counts from when it starts, while it waits for the schema's result too, and a submit's field checks count while they run, unless an edit, a follow or a reset changes the values they check: such a check ends in the form at once, and the submit still waits for it. A newer schema check of the values the form held when it started moves a waiting field check on with its result when it ends, so a schema call that never settles, such as one a debouncer dropped, doesn't keep `isValidating` true. Use this to disable the submit button during any async check.

```typescript
<button disabled={form.isSubmitting || form.isValidating}>
  Submit
</button>
```

### validatingFields

Type: `Readonly<Record<FieldPath, boolean>>`

Per-field tracking for `fieldValidators` only. Shows which specific fields currently have async validators running, including a submit's field checks, until an edit, a follow or a reset changes the values they check. Use this to show inline loading indicators next to individual fields.

```typescript
{form.validatingFields.username && <span>Checking username...</span>}
```

**isValidating vs validatingFields:** `isValidating` is a single boolean covering all async validation (form-wide). `validatingFields` is a record that only tracks `fieldValidators` -- it won't show `true` for form-level async schemas.

### fieldErrors

Type: `Readonly<Record<FieldPath, string>>`

Errors from per-field validators (stored separately from schema errors).
These are merged into the `errors` object with priority above schema errors
but below server errors.

```typescript
form.fieldErrors.email; // "Email is already taken"
```

### Error Priority

The `errors` object is a merged view of three separate error layers. When multiple layers have an error for the same field, higher-priority layers win:

| Priority    | Source            | Property       | Populated when                                                                                            |
| ----------- | ----------------- | -------------- | --------------------------------------------------------------------------------------------------------- |
| 1 (lowest)  | Schema validation | `clientErrors` | Schema validator runs (on change, blur, mount, or submit depending on mode)                               |
| 2           | Field validators  | `fieldErrors`  | `fieldValidators` option runs for a field (after no schema error overlaps that field or a field it lists) |
| 3 (highest) | Server errors     | `serverErrors` | You call `setServerErrors(...)`, or `onSubmit` returns `err`                                              |

The merge is straightforward -- for each field path, the highest-priority non-empty error wins:

```typescript
// What useForm does internally:
const errors = {
  ...clientErrors, // Schema errors (base)
  ...fieldErrors, // Field validator errors (override schema for same field)
  ...serverErrors, // Server errors (highest priority)
};
```

**When each layer gets cleared:**

- `clientErrors` -- replaced when a schema check lands, except at paths edited since it started. An edit drops those at, inside or above the paths it changed, in every mode, and a root error on any change
- `fieldErrors` -- replaced when the field's validator answers. Cleared at once when an edit changes the field or a field its validator lists (in every mode). It also goes when its validator is switched off, and on `resetForm()` and a `resetKey` change. A re-check also clears it when the schema has an error at, inside or above any of the validator's inputs: the gate holds the check back, with no error, until the schema accepts them. So a schema error that appears through an edit of an unlisted field doesn't clear it until that re-check. A check of an unchanged value keeps the error until it answers, and a validator that throws or rejects leaves it as it was
- `serverErrors` -- dropped when an edit changes the value at, inside or above its path (setting an equal value keeps it); bulk-cleared on `clearServerErrors()`, a new `handleSubmit`, a follow of new `initialValues`, `resetForm()` and a `resetKey` change. The field errors a save's `onSubmit` returns don't land when a follow or `resetForm()` replaced the submitted values while it ran; its submit error still does
- the submit error (`_root`) -- cleared by any value change, `clearServerErrors()`, a follow of new `initialValues`, `resetForm()`, a `resetKey` change, and at the start of each submit. It does not count toward `isValid`

A server error stays visible until the user changes the field, even if client validation passes. That's intentional -- the server said it's wrong, and only editing should dismiss it.

### submitCount

Type: `number`

The number of submit attempts: submissions the app asked for with [`handleSubmit()`](#handlesubmit), whether they passed or not, each counted as it starts, even one that fails because its values throw as the form reads them. Calls that share a submission, as a double click does, count once. An auto-save's save doesn't count, unless a `handleSubmit()` shares it while it runs: it then counts at that call. It marks no field touched either, apart from the paths where field errors `onSubmit` returns land, and, when it answers a Save click's attempt, the paths of the errors the form has then (see [`touched`](#touched)). `resetForm()` and a `resetKey` change set it back to 0.
After an attempt, until a save passes, [`getFieldError`](#getfielderror) shows every error. The count doesn't say whether a save passed since: to disable a Save button while errors show, read [`hiddenErrors`](#hiddenerrors).

## Form Methods

Each method sees the calls made before it, even in the same handler:
`setFieldValue('status', 'published')` followed by `handleSubmit()` submits
`'published'`. The state properties above describe the last render, like any
React state.

Call form methods from event handlers and effects, not while rendering. The
form's state lives outside React, so a call during render makes React log a
warning. To load new values when a prop changes, pass them as `initialValues`:
the form follows them (see [initialValues](#initialvalues)). For a different
record, also change [`resetKey`](#resetkey).

### setFieldValue

Update a single field value.

```typescript
setFieldValue<TValue>(
  field: FieldPath,
  value: TValue,
  shouldValidate?: boolean
): void
```

**Parameters:**

- `field` - Field path, in dot or bracket notation: any string
- `value` - New value for the field, of any type
- `shouldValidate` - Whether to validate after update (default: based on validation mode)

**Example:**

```typescript
form.setFieldValue('email', 'user@example.com');
form.setFieldValue('addresses.0.city', 'New York', false);
```

A segment is an index where the values hold a list when it is written as JavaScript writes an index: `0`, or digits with no leading zero. Under a list, any other segment, such as `01` or `first`, names no item, as `list['01']` reads none: a read of `items.01` reads nothing, and a write to it is refused with every schema. A railway schema refuses it as it refuses any field it has none at (below); with any other schema, the form logs `useForm: "items.01" names no item of the list it goes into, so the write was ignored.` once per path. Under a plain object, a segment of digits is the key itself: `setFieldValue('42', 'y')` writes the field `42` of an object, and `setFieldValue('01', 'y')` the field `01`. A plain object is what pipelines' [`isPlainObject`](https://github.com/sakobu/railway-ts/blob/main/packages/pipelines/docs/API.md#isplainobject) says is one, here and wherever these docs name one: an object literal, or one with no prototype, and never a list, a `Date`, a `Map` or an instance of a class. With a railway schema, a parent that isn't in the values, or is `null` there, is created as what the schema says it is, a list or an object: with `prices: optional(object({ 101: required(number()) }))` and no `prices` in the values, `setFieldValue('prices.101', 5)` gives `{ prices: { 101: 5 } }`. With a schema that doesn't say its fields, or where a railway schema doesn't say what the parent is, it is created from the next segment, a list when that segment is an index, so give such an object an initial value. A parent that holds a value the form doesn't look inside ([`values`](#values)), such as a string, a `Date` or an instance of a class that sets a type tag of its own, is created the same way, and nothing it held is kept, as `setValues` keeps nothing of it: `setFieldValue('name.first', 'A')` turns `'abc'` into `{ first: 'A' }`, and `setFieldValue('due.0', 'x')` turns a `Date` into `['x']`. Values that are themselves such a value are an object: the write starts from an empty one. A field named `__proto__` is written as an own key, and no write changes a prototype.

**A field the schema doesn't have.** With a railway schema, a write to a path the schema says it has no field at is refused: nothing changes, `onFieldChange` isn't called, no check starts, and the form logs `useForm: the schema has no field "<path>", so the write was ignored.` once per path. That covers a key no object lists (`'emial'`), anything below a field that holds one value (`'email.first'`), a segment under a list that isn't an index (`'addresses.first'`, `'addresses.01'`), a tuple index past its end, and an index at or past the length of a `tupleOf` list. A field under an object that isn't there yet, and an item of an `array()` list at any index, are fields the schema has. The bindings and the array helpers write through `setFieldValue`, so they follow, and [`push`](#push) and `insert` are refused where the item they add would be past such an end. See [what a railway schema adds](#validator) for the schemas this doesn't apply to.

**A method kept from an earlier render.** Every method that acts on the form, `setFieldValue`, `setValues`, `setFieldTouched`, `setServerErrors`, `clearServerErrors`, `handleSubmit`, `resetForm` and `validateForm`, is the same function for as long as the form is mounted, and reads the form as it is when it is called: the schema, the validation mode, `onSubmit`, `savedValues` and `messages` of the latest commit, as each needs them. So one kept in an effect with no dependencies, a subscription or a timer writes a field a new schema added, refuses one it dropped, and touches and checks as the new mode says; a kept `resetForm` does what the latest mode does; and a kept `handleSubmit` checks with the latest schema and calls the latest `onSubmit`. Every check reads the schema it runs with when it starts. A submission takes the schema, `onSubmit`, `savedValues` and `messages` as it starts, so one already running keeps its own, and one that starts after a `resetKey` switch retired its record uses those of the last call that queued or joined it. A layout effect of the commit that passes new options already acts with them. The members that read the form's state, such as `getFieldError`, the bindings and `arrayHelpers`, are new whenever the state they read changes.

**An empty path.** A write with an empty path (`''`, or `'.'`, which has no segment) names no field, so `setFieldValue`, `setFieldTouched` and the array helpers that change a list ignore it with every schema: nothing changes, `onFieldChange` isn't called, no check starts, and the form logs `useForm: a write needs a field path, so the write was ignored.` once. A path that isn't a string, which the types reject but untyped code can pass, is taken as an empty path everywhere: a write with one is ignored and logged the same way, under the same "once". A read with a path that names no field, either kind, reads as a field that isn't there: a binding's value is empty, a checkbox or switch unchecked, a select or radio has nothing selected, and an array helper's `values` is `[]`. `getFieldError` with such a path gives the error kept under that path if there is one, and otherwise `undefined`; the usual way one gets there is a field validator keyed `''`. `setFieldValue` and `setFieldTouched` take any string, so `form.setFieldValue('', x)` compiles with any values type. The other members that take a path reject an empty one unless the values type has an index signature: the bindings, `getFieldError`, `getFieldId`, `arrayHelpers`, a `fieldValidators` key and a `withDeps` dependency. With `Record<string, string>` values, `fieldValidators: { '': … }`, `getFieldProps('')` and `arrayHelpers('')` type-check. A server error whose path is `[]` or `['']` is the form's root error, at `errors._root`. Any other path is kept under its segments joined with dots, as every error is, so `['.']` and `['', '']` are both kept under `'.'`. A field validator keyed `''` reads the whole of the values, and so does a `withDeps` that lists the empty path, or a path that isn't a string, which it gets under that value as its key (`'undefined'`, say). The item bindings of an array helper whose list path names no field name no field either, so they read blank, have no error, and their writes are ignored and logged as above, never written to a field named `0`. So do the item bindings whose sub-field is of a kind that is no path at all: `undefined`, `null`, a boolean, an object or a symbol. An item whose index, or number sub-field, is no whole number from 0 up names no field too, and reads the same way, but its write or touch logs a line of its own: see [the item members](#arrayhelpers-field-props). A binding's `id` and `name`, and `getFieldId`, give back the path as given, with two exceptions. The item members that name no field take the empty path as theirs: their `name` is empty, and so is their `id`, but for an id made with an option, which is a dash and the option: `arrayHelpers('').getRadioGroupOptionProps(0, 'status', 'a')` gives `{ id: '-a', name: '' }`, and the helper's `getFieldId(0, 'status', 'a')` gives `'-a'`. And an id made with an option takes nothing from a path that isn't a string (`-a`).

### setFieldTouched

Mark a field as touched or untouched.

```typescript
setFieldTouched(
  field: FieldPath,
  isTouched?: boolean,
  shouldValidate?: boolean
): void
```

**Parameters:**

- `field` - Field path, in dot or bracket notation: any string
- `isTouched` - Whether field is touched (default: true)
- `shouldValidate` - Whether to check the schema and the field validators the field reaches. `true` checks in any mode, and `false` never does. Left out, the mode decides: `blur` mode checks, `submit` and `mount` modes don't, and `live` mode checks only a field's first touch, and only the schema, since typing has checked the field already.

**Example:**

```typescript
form.setFieldTouched('email');
form.setFieldTouched('password', false);
```

Un-touching a field hides its error again while the form shows errors by touch: before a submit, and after a save that passed, with `autoSave` on or off. After a submit attempt until a save passes, and in `mount` mode, every error shows, so un-touching hides nothing (see [`getFieldError`](#getfielderror)).

A touch changes no value, so the schema never refuses it: `setFieldTouched` marks a path the schema has no field at too. That is where `refineAt` or the server can place an error, such as a cross-field rule's at `'range'`, and a touch there shows it. A binding's blur on such a path marks it touched the same way, while its change is refused, as [`setFieldValue`](#setfieldvalue) refuses it. Only a path that names no field is ignored, with every schema: see [an empty path](#setfieldvalue).

### setValues

Update multiple field values at once. Plain nested objects merge into the
values there, so sibling keys you don't mention are kept.

```typescript
setValues(values: DeepPartial<TValues>, shouldValidate?: boolean): void
```

**Parameters:**

- `values` - Deep-partial object with new values. A plain nested object ([`isPlainObject`](https://github.com/sakobu/railway-ts/blob/main/packages/pipelines/docs/API.md#isplainobject)) merges into the value there when the form looks inside that value and it isn't an array, that is, into a plain object or a class instance with fields that sets no type tag of its own (`Symbol.toStringTag`): as `setFieldValue` on each of its keys would, except that an all-digit key is written into a class instance, where `setFieldValue` doesn't write it. Over any other value, such as a list, a string, a `Date` or a missing one, it is stored as given. Into values that are themselves a value the form doesn't look inside, nothing is merged: the result holds the keys you pass only. Values that are themselves a list stay a list: each key that is an index writes that item, as `setFieldValue` would, and any other key is refused with the line for a segment that names no item (see [`setFieldValue`](#setfieldvalue)). A call that applies no key, given empty or losing every key it was given, changes nothing. Every other value, such as an array, `Date`, `File`, `Map`, `Set` or class instance, replaces the value before it and is stored as given. To merge a class instance that holds only some fields, such as a model from a PATCH response, spread it into a plain object: `setValues({ address: { ...patch } })`.
- `shouldValidate` - Whether to validate after update (default: based on validation mode)

`setValues` needs an object of values: a plain object, or a class instance with fields of its own that sets no type tag of its own, whose own fields are applied. Given anything else, it changes nothing, starts no check, calls no callback, and logs `useForm: setValues needs an object of values, so the call was ignored.` once per form, with every schema. That is `null`, `undefined`, a primitive (a string, a number, a boolean, a bigint, a symbol), a list, a function, such as an updater, and a value the form treats as one value, whatever fields it holds: a `Map`, a `Set`, a `Date`, a `RegExp`, an `Error`, a typed array, or a class instance with no fields of its own. To apply a `Map`'s entries, pass `Object.fromEntries(map)`.

With a railway schema, each key the schema has no field for is dropped and logged once, at any depth of the plain objects you pass, and the rest applies: `setValues({ email: 'a@b.c', emial: 'x' })` sets `email` only. A plain object you gave with keys that loses every one of them this way is dropped with them, at any depth, so the field keeps what it held: with `name` holding the string `'Ada'`, `setValues({ name: { first: 'A' } })` leaves `'Ada'` and logs `name.first`, and with no `address` in the values, `setValues({ address: { cty: 'x' } })` adds no `address`. An object you gave empty, such as `{ address: {} }`, is applied. A key the schema doesn't speak for is kept, so an object that holds one doesn't lose every key. What an array or a `File` contains isn't looked at: it is one value. Nor is anything below a path the schema doesn't speak for, such as a `parseJSON()` field: it is stored as given. Each key is one key, whatever characters it holds: `{ 'a.b': 1 }` writes the key `a.b`, not `b` inside `a`. An object with nothing to drop is stored as you gave it. `setValues` ignores a key named `__proto__` in what it is given, so it can't touch a prototype; a field of that name is written with `setFieldValue`.

A plain object you gave that contains itself is written as given where its merge would begin again: merged into values that contain themselves along the same keys, or checked under a schema that names itself, it would never end. The values hold it there, its cycle with it. Under a schema that ends, the check walks it as far as the schema goes, and drops and logs the keys the schema refuses on the way. The check tells that a schema names itself by the `object()` a field comes back to, through wrappers a getter builds each time it is read: a schema whose `object()` itself is built anew each time it is read, one written as a function, isn't seen to, and such a value is walked until each path's 100,000 reads run out.

When it validates, it runs the schema once and the field validators of the values it changed: each leaf path whose value differs, so a whole-record `setValues` doesn't re-run validators of unchanged fields. A validator runs if its field or a field it lists overlaps a changed path. An edit drops the schema and server errors at, inside or above each path whose value it changed in every mode, a cleared or removed object counting as a change at its own path, and each field-validator error whose field or listed field it changed. Validation runs once, after the outermost call returns.

**Example:**

```typescript
// Flat update
form.setValues({
  email: 'user@example.com',
  password: 'newpassword',
});

// Nested update — only city changes; street and zip are preserved
form.setValues({
  address: { city: 'NYC' },
});
```

### setServerErrors

Set server-side validation errors.

```typescript
setServerErrors(errors: ValidationError[]): void
```

**Parameters:**

- `errors` - `ValidationError[]`, each `{ path, message }`

**Example:**

```typescript
form.setServerErrors([
  { path: ['email'], message: 'Email already exists' },
  { path: ['username'], message: 'Username taken' },
  // path [] is the submit error: it describes the attempt, not a field
  { path: [], message: 'Network error. Please try again.' },
]);
```

Per-path errors land on their fields, under the same keys as client errors, and mark those paths touched. A path-`[]` error becomes the submit error, shown at `form.errors._root`. An edit that changes a value clears the server errors at, inside or above its path (an equal value keeps them); the submit error clears on any value change.

### clearServerErrors

Clear all server-side errors.

```typescript
clearServerErrors(): void
```

**Example:**

```typescript
form.clearServerErrors();
```

### handleSubmit

Submit form with validation. Returns a Railway `Result` so you can pattern-match on the outcome.

```typescript
handleSubmit(e?: SyntheticEvent): Promise<Result<TResult, ValidationError[]>>
```

**Parameters:**

- `e` - Optional event. `preventDefault` is always called on it, including when the call shares a running submission.

**Returns:** `Promise<Result<TResult, ValidationError[]>>` -- `Ok` with `onSubmit`'s `ok` value (the validated values when `onSubmit` returns nothing or is absent), `Err` with validation errors or `onSubmit`'s `err` on failure.

**It never rejects.** A throw in the schema validator, a field validator or `onSubmit`, or an `onSubmit` value that is neither `undefined` nor a `Result`, is logged with `console.error('Form submission error:', error)` and resolves to `err([{ path: [], message: 'Something went wrong. Please try again.' }])`. That error becomes the submit error at `form.errors._root`, and `isSubmitting` and `isValidating` reset. [`messages.submitFailed`](#messages) replaces the text.

**Overlapping submits:**

- Same values as the running submission: the call shares its promise, so `onSubmit` does not run twice on a double-click during a slow request. The submission counts as one submit attempt, and when auto-save started it, it counts at the first call that shares it (step 2).
- Different values: the call waits for the running submission, then submits the latest values. At most one follow-up waits, and it submits the values as they are when it starts, so edits made while it waits are included. It checks with the schema, and uses the `onSubmit`, `savedValues` and `messages`, of the latest commit as it starts, as any submission does. A follow-up that starts after a `resetKey` switch retired its record uses those of the last call that queued or joined it, so it saves through its own record's `onSubmit`.

**A save that would overwrite a newer version isn't sent.** Just before `onSubmit`, the submission checks whether a newer `initialValues` arrived that it would overwrite:

- one that arrived while it validated, and made the form stale or was followed
- one that made the form stale while a running submission hid `isStale`, as for a follow-up queued behind a save that then failed

The previous save's answer isn't a newer version: when it's still to come as the save starts, the first version to arrive is that answer.

Then `onSubmit` isn't called, and `handleSubmit` resolves to `err([{ path: [], message: 'The record changed while saving, so nothing was saved. Review the latest version and save again.' }])`, which becomes the submit error. [`messages.changedWhileSaving`](#messages) replaces the text. A save started while `isStale` read true still goes out: the app chose to overwrite. So does one the user reset the form during (`resetForm()`), as with `handleSubmit(); resetForm()` to submit and clear.

**A submit whose values changed while they were checked says so.** When its schema check or a field check fails on values that an edit, a follow of new `initialValues` or `resetForm()` changed while it ran, those errors describe values the form no longer holds. It's decided when the submit returns: a blur's re-check of unchanged values that answers differently doesn't count as a change. `handleSubmit` then resolves to `err` with the errors and `{ path: [], message: 'The values changed while they were checked, so nothing was saved. Review them and save again.' }`, which becomes the submit error, so a Save click doesn't look as if nothing happened. [`messages.changedWhileChecking`](#messages) replaces the text. Not while auto-save can save the changed values on its own: with auto-save on and the form not stale. Nor once a `resetKey` switch retired the submission's record.

**What it does:**

1. Calls `preventDefault` on the event (if provided)
2. Counts the attempt in [`submitCount`](#submitcount), and marks touched the fields the values hold and the paths of the schema and server errors the form already has: from then on, until a save passes, every error shows as soon as it exists (see [`getFieldError`](#getfielderror)). A submission counts once, however many calls share it
3. Clears existing server errors
4. Runs schema validation (awaits if async). Its errors show, or a pass clears those of an earlier attempt, unless a check of newer values started meanwhile, as typing starts one
5. If schema passes, runs the field validators that are on when it gets there, in parallel. Their checks show in `validatingFields` and `isValidating` until an edit, a follow or a reset changes the values they check: such a check ends in the form at once, and the submit still waits for it. Each result shows unless a check of that field started after the submit did. A check whose validator is switched off before it ends is still waited for, then counts as never run.
6. If everything passes and no newer version arrived that the save would overwrite, calls `onSubmit` (if provided); an `err` it returns is placed on the form, except at, inside or above what the user changed during the save. Without `onSubmit`, nothing is saved and the values stay edits.
7. Returns the `Result`

**Example:**

```typescript
// Use onSubmit callback (void discards the Promise for React 19 compatibility)
<form onSubmit={(e) => void form.handleSubmit(e)}>{/* fields */}</form>

// Advanced: onSubmit returns a Result, handleSubmit resolves with it
import { match } from "@railway-ts/pipelines/result";

const form = useForm(schema, {
  initialValues: { email: "", password: "" },
  onSubmit: async (values) => registerUser(values), // Result<User, ValidationError[]>
});

const result = await form.handleSubmit();
match(result, {
  ok: (user) => navigate(`/welcome/${user.id}`),
  err: (errors) => {
    console.error("Submission errors:", errors);
    scrollToFirstError();
  },
});
```

> **React 19 note:** React 19 form actions expect `onSubmit` handlers to not return a Promise. Use `(e) => void form.handleSubmit(e)` to discard the returned Promise and satisfy the type checker.

### resetForm

Reset form to initial values and clear errors.

```typescript
resetForm(): void
```

It resets to the `initialValues` passed in the latest render, and sets `submitCount` back to 0. In `submit`, `blur` and `live` modes, with `autoSave` on or off, an error then waits for a touch again until the next submit. In `mount` mode it then validates and marks the fields the values hold touched, as on mount, and every error shows.

**Example:**

```typescript
<button onClick={() => form.resetForm()}>Reset</button>

// Someone else changed the record: offer a Reload
{form.isStale && <button onClick={() => form.resetForm()}>Reload</button>}
```

### getFieldError

Returns the error message for a field path, while it shows.

**After a submit attempt, until a save passes, every error shows as soon as it exists**: also one on a field the values didn't hold when the submit ran, such as a required `address.city` once only the zip was typed, and one on a row added since. A submit attempt is a submission the app asked for with [`handleSubmit()`](#handlesubmit). An auto-save's save is not one (see [`submitCount`](#submitcount)). A save that passes answers the attempt: `onSubmit` returns `ok` or nothing, or with no `onSubmit`, the checks pass, whether a Save click or auto-save made the save. A check that fails, an `err` from `onSubmit`, a throw, and a save that a newer version of the record overtook leave it unanswered. `resetForm()` and a [`resetKey`](#resetkey) change end it too; a follow of new `initialValues` doesn't. Once a save passes, an error waits for a touch again, as before the first submit: the fields that Save marked stay touched, so an error on one of them shows at once, while one on a path it didn't mark, such as a row added since, shows once the user touches it or saves again. An error that showed while the save ran, such as on a row added meanwhile, keeps showing: a save that answers an attempt marks touched the paths of the errors the form has then, as a submit attempt marks the errors already there. An error whose check was still running as the save passed, such as an async schema's, never showed, so it waits for a touch. Every error also shows from the start in `mount` mode, which shows a record's errors upfront. [`autoSave`](#autosave) adds nothing: on an auto-save form an error waits for a touch as on any other, and [`hiddenErrors`](#hiddenerrors) holds it. This holds with every schema.

**The root error follows the same rule.** The form's own error, at `errors._root` (`ROOT_ERROR_KEY`), is a whole-form schema error, a server error at path `[]` or a submit error. `getFieldError('_root')` shows it by the rule above, though the types don't offer `'_root'` as a field path: after a submit attempt until a save passes, in `mount` mode, or once `'_root'` is touched. Otherwise it waits, and `hiddenErrors._root` holds it, as for a failed auto-save's root error. Read it from `errors._root`, which holds it whenever it exists.

Otherwise an error is gated on user interaction:

- **Leaf paths**: returns the error once the field itself has been touched.
- **Group / parent paths**: returns the error iff _any_ descendant field has been
  touched. Cross-field validation errors that schemas attach to a non-leaf path
  (e.g. `S.refineAt("confirm", v => v.password === v.confirm, …)` or
  `S.refineAt("r2", …)` over a tuple) surface naturally on the group container,
  without callers having to read `form.errors` and `form.touched` directly.
- **Field-validator errors**: a validator's error also shows once any field its
  check read is touched, its own or one it lists with `withDeps`. So picking a
  workspace shows that the slug is taken there. A schema or server error at the
  same path still needs a touch at or below that path. Only `getFieldError` and
  the array helpers' `getFieldError` apply this: reading
  `touched.slug && errors.slug` yourself doesn't.

Eliminates the common `touched[field] ? errors[field] : undefined` boilerplate. A gate of your own can't use [`touched`](#touched) alone: a submit marks the fields the values hold and the paths of the schema and server errors the form already has, so `touched` misses an error the submit's own check finds on a field the values don't hold, and one on a field that comes to exist later. Nor can it use `submitCount`, which doesn't say whether a save passed since. Read [`hiddenErrors`](#hiddenerrors), which follows this rule: `form.errors.email !== undefined && form.hiddenErrors.email === undefined` is what `getFieldError('email')` tells.

```typescript
getFieldError<TField extends ExtractFieldPaths<TValues>>(
  field: TField
): string | undefined
```

**Parameters:**

- `field` - Field path with autocomplete (leaf or parent)

**Returns:** The error message string if visible per the rules above, otherwise `undefined`.

**Example — leaf:**

```typescript
// Instead of:
{form.touched.email && form.errors.email && <span>{form.errors.email}</span>}

// Use:
{form.getFieldError("email") && <span>{form.getFieldError("email")}</span>}
```

**Example — group / parent path:**

```typescript
const schema = S.chain(
  S.object({
    password: S.required(S.string()),
    confirm: S.required(S.string()),
  }),
  S.refineAt('confirm', (v) => v.password === v.confirm, 'Passwords must match'),
);

// In a fieldset that owns both inputs: with auto-save on or off, before a
// submit or after a save that passed, the error shows once `confirm`, or any
// field below it, is touched. After a submit attempt until a save passes, or in
// `mount` mode, it shows as soon as the form has it.
{form.getFieldError('confirm') && <p className="err">{form.getFieldError('confirm')}</p>}
```

The descendant scan uses a path-prefix check that guards against sibling
collisions — `r2` does not match a touch on `r20`. `getFieldError` never
aggregates _across_ paths: it only returns an error attached at the queried
path. After a submit attempt until a save passes, or in `mount` mode, it
returns that error as soon as the form has it. Otherwise the error waits for a
touch of the path or any of its descendants, or, for a field-validator error,
of a field its check read.

### getFieldId

Returns a stable HTML element ID for a field without creating onChange/onBlur handlers.
Useful for linking `<label htmlFor>` to an input without calling a full props factory.

```typescript
getFieldId<TField extends ExtractFieldPaths<TValues>>(
  field: TField,
  optionValue?: string | number
): string
```

**Parameters:**

- `field` - Field path with autocomplete
- `optionValue` - Optional value for checkbox group / radio group options

**Returns:** The element ID string — the field path for simple fields, or `field-optionValue` for option fields.

**Example:**

```typescript
// Simple field — returns "username"
<label htmlFor={form.getFieldId('username')}>Username</label>
<input {...form.getFieldProps('username')} />

// Checkbox group option — returns "contacts-email"
<label htmlFor={form.getFieldId('contacts', 'email')}>Email</label>
<input type="checkbox" {...form.getCheckboxGroupOptionProps('contacts', 'email')} />
```

### validateForm

Manually trigger validation.

```typescript
validateForm(values: TValues): Result<TValues, ValidationError[]> | Promise<Result<TValues, ValidationError[]>>
```

**Parameters:**

- `values` - Values to validate

**Returns:**
Railway Result type with validated data or errors. Returns a Promise when using an async validator. The form shows the errors only at the paths where `values` match the values it holds; the returned result holds them all. A validator that throws or rejects makes `validateForm` throw or reject too, and leaves the errors as they were.

**Example:**

```typescript
import { isOk } from '@railway-ts/pipelines/result';

const result = form.validateForm(form.values);
if (isOk(result)) {
  console.log('Valid:', result.value);
} else {
  console.log('Errors:', result.error);
}
```

## Field Props Factories

Methods that return props for native HTML elements.

### getFieldProps

Props for text inputs and textareas.

```typescript
getFieldProps<TField extends ExtractFieldPaths<TValues>>(
  field: TField
): NativeFieldProps
```

**Returns:**

```typescript
{
  id: string;
  name: string;
  value: string | number;
  onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onBlur: () => void;
}
```

A bigint shows as its digits (`10n` as `'10'`), and any other value that is no string, number or `Date`, such as an object or a list, as its JSON, with each bigint inside it as its digits in a string (`[1n, 2n]` as `'["1","2"]'`). A `Date` shows as the day it stands for, as `YYYY-MM-DD`, which an `<input type="date">` takes; an invalid one shows empty. The day is the one pipelines' [`dayOf`](https://github.com/sakobu/railway-ts/blob/main/packages/pipelines/docs/API.md#dayof) reads, as `dateRange()` and the day checks, `todayOrFuture()`, `todayOrPast()`, `beforeToday()` and `afterToday()`, do: a `Date` at midnight UTC, such as `parseDate()` makes of the input's `'2024-03-15'`, shows that day in every time zone, and any other `Date`, such as `new Date(2024, 2, 15)` or `new Date()`, shows its local day. That is the local day where the form renders, so a form rendered on a server shows such a `Date` as the server's day until the browser renders it. A date input's change writes its `'YYYY-MM-DD'` text, which `parseDate()` makes that day's `Date`. See [Date Fields and Date Pickers](./RECIPES.md#date-fields-and-date-pickers).

**Example:**

```typescript
<input type="text" {...form.getFieldProps("username")} />
<input type="email" {...form.getFieldProps("email")} />
<input type="date" {...form.getFieldProps("birthDate")} />
<textarea {...form.getFieldProps("bio")} />
```

### getSelectFieldProps

Props for select elements.

```typescript
getSelectFieldProps<TField extends ExtractFieldPaths<TValues>>(
  field: TField
): NativeSelectProps
```

**Returns:**

```typescript
{
  id: string;
  name: string;
  value: string | number;
  onChange: (e: ChangeEvent<HTMLSelectElement>) => void;
  onBlur: () => void;
}
```

**Example:**

```typescript
<select {...form.getSelectFieldProps("country")}>
  <option value="us">United States</option>
  <option value="ca">Canada</option>
</select>
```

It shows the field's value as [`getFieldProps`](#getfieldprops) does: a bigint as its digits, and a `Date` as the day it stands for, or empty when it is invalid.

### getCheckboxProps

Props for boolean checkbox fields.

```typescript
getCheckboxProps<TField extends ExtractFieldPaths<TValues>>(
  field: TField
): NativeCheckboxProps
```

**Returns:**

```typescript
{
  id: string;
  name: string;
  checked: boolean;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
}
```

**Example:**

```typescript
<input type="checkbox" {...form.getCheckboxProps("agreeToTerms")} />
```

### getSwitchProps

Props for toggle switches (styled checkboxes).

```typescript
getSwitchProps<TField extends ExtractFieldPaths<TValues>>(
  field: TField
): NativeSwitchProps
```

**Returns:**

```typescript
{
  id: string;
  name: string;
  checked: boolean;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
}
```

**Example:**

```typescript
<input type="checkbox" {...form.getSwitchProps("notifications")} />
```

### getSliderProps

Props for range inputs.

```typescript
getSliderProps<TField extends ExtractFieldPaths<TValues>>(
  field: TField
): NativeSliderProps
```

**Returns:**

```typescript
{
  id: string;
  name: string;
  type: 'range';
  value: number;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
}
```

**Example:**

```typescript
<input type="range" {...form.getSliderProps("volume")} min={0} max={100} />
```

A number shows as it is, a string as the number it reads as, and a bigint as its number. Of a list, the first item shows; anything else shows `0`.

### getCheckboxGroupOptionProps

Props for checkbox groups (arrays).

```typescript
getCheckboxGroupOptionProps<TField extends ExtractFieldPaths<TValues>>(
  field: TField,
  optionValue: string | number
): NativeCheckboxGroupOptionProps
```

**Parameters:**

- `field` - Path to array field
- `optionValue` - Value this checkbox represents

**Returns:**

```typescript
{
  id: string;
  name: string;
  checked: boolean;
  value: string | number;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
}
```

**Example:**

```typescript
<label>
  <input
    type="checkbox"
    {...form.getCheckboxGroupOptionProps("preferences", "email")}
  />
  Email Notifications
</label>
<label>
  <input
    type="checkbox"
    {...form.getCheckboxGroupOptionProps("preferences", "sms")}
  />
  SMS Notifications
</label>
```

### getRadioGroupOptionProps

Props for radio button groups.

```typescript
getRadioGroupOptionProps<TField extends ExtractFieldPaths<TValues>>(
  field: TField,
  optionValue: string | number
): NativeRadioGroupOptionProps
```

**Parameters:**

- `field` - Path to field
- `optionValue` - Value this radio button represents

**Returns:**

```typescript
{
  id: string;
  name: string;
  checked: boolean;
  value: string | number;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
}
```

**Example:**

```typescript
<label>
  <input type="radio" {...form.getRadioGroupOptionProps("theme", "light")} />
  Light
</label>
<label>
  <input type="radio" {...form.getRadioGroupOptionProps("theme", "dark")} />
  Dark
</label>
```

### getFileFieldProps

Props for file input elements.

```typescript
getFileFieldProps<TField extends ExtractFieldPaths<TValues>>(
  field: TField
): NativeFileFieldProps
```

**Returns:**

```typescript
{
  id: string;
  name: string;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
}
```

**Example:**

```typescript
<input type="file" {...form.getFileFieldProps("avatar")} accept="image/*" />
```

## Array Helpers

### arrayHelpers

Get helpers for managing array fields.

```typescript
arrayHelpers<TField extends keyof TValues & string>(
  field: TField
): ArrayHelpers<GetArrayItemType<TValues, TField>, ExtractFieldPaths<GetArrayItemType<TValues, TField>>>
```

**Parameters:**

- `field` - Path to array field

**Returns:** `ArrayHelpers` object with methods and field binding helpers.

The helpers that change the list (`push`, `insert`, `remove`, `swap` and `replace`) take a field with nothing in it, one that is missing, `null` or `''`, as an empty list. On a field that holds anything else, such as a number (`0` included), a boolean (`false` included), an object or a string with text, they change nothing and log once per path, with every schema: `useForm: "<path>" holds no list, so the write was ignored.` Their `values` is always a list: when the field holds no list, one frozen empty list, the same object on every render, so an effect keyed on it doesn't run again until the field holds a list. Read `values`; to change the list, use the helpers.

**Example:**

```typescript
const helpers = form.arrayHelpers('contacts');
```

### ArrayHelpers Methods

#### values

Type: `readonly TItem[]`

Current array values. Always a list: when the field holds no list (missing, `null`, or any other value), or when its path names no field, one frozen empty list, the same object on every render. It is read-only, in its type too: it is the form's own state, or that frozen empty list, and neither is to be changed. A write to the frozen list throws, and a write to a stored one would change the form's values without the form knowing. So `helpers.values.push(x)` or `.sort()` doesn't compile, nor does passing `values` where a mutable list is asked for: change the list with the helpers, or copy it (`[...helpers.values]`).

```typescript
helpers.values; // [{ name: "John", email: "john@example.com" }, ...]
```

#### push

Add item to end of array. It starts untouched, as an inserted item does (see [`remove`](#remove)).

With a railway schema, adding an item is a write at the list's new last index too, so where the schema has no field there, as past the end of a `tuple()` or a `tupleOf()` list, the call changes nothing and is refused as a write there is: `useForm: the schema has no field "rgb.3", so the write was ignored.` once per path. The list's own path is judged first. `insert` does the same. A union of tuples grows to its longest member. `remove` can still make a tuple shorter than the schema says, which the schema's check then reports at the list.

```typescript
push(item: TItem): void
```

**Example:**

```typescript
helpers.push({ name: '', email: '' });
```

#### remove

Remove item by index. An index out of range, such as the `-1` that `findIndex` gives when nothing matches, changes nothing.

`remove`, `insert` and `swap` move each row's touches with the row: the removed row's touches go with it, an inserted item starts untouched while the rows after it keep theirs, and swapped rows trade theirs. `push` adds its item as an insert at the end, so it starts untouched even where a list written shorter left touches past its end. So a row's errors show by its own touches, and one a helper adds after a Save that passed waits for a touch wherever it lands. `replace` moves no row. A list written whole through [`setFieldValue`](#setfieldvalue) or [`setValues`](#setvalues) keeps `touched` by index, so one it grows can land on touches left past the end.

```typescript
remove(index: number): void
```

The index of `remove`, `insert`, `swap` and `replace` must be a whole number. One that isn't (`NaN`, a number with a fraction, `undefined`, `null`, a boolean, an object, a symbol, or a string that isn't digits) makes the call do nothing and log `useForm: an array helper's index must be a whole number, so the call was ignored.` once per form, with every schema. So `remove(Number(el.dataset.index))` with the attribute missing removes nothing. A bigint or a string of digits is taken as its number. The field is judged first: on a field that names none or holds no list, the call is ignored for that reason, with that line. No list operation throws.

**Example:**

```typescript
helpers.remove(2); // Remove third item
```

#### insert

Insert item at specific position. An index out of range adds the item at the nearer end: `-1` at the start, `Infinity` at the end. The index must be a whole number, as for [`remove`](#remove). The rows at and after the index keep their touches, so the new item starts untouched. Past a tuple's end it is refused, as [`push`](#push) is.

```typescript
insert(index: number, item: TItem): void
```

**Example:**

```typescript
helpers.insert(1, { name: 'Jane', email: 'jane@example.com' });
```

#### swap

Swap two items by index, and their touches with them. An index out of range changes nothing. Each index must be a whole number, as for [`remove`](#remove).

```typescript
swap(indexA: number, indexB: number): void
```

**Example:**

```typescript
helpers.swap(0, 2); // Swap first and third items
```

#### replace

Replace item at index. An index out of range changes nothing. The index must be a whole number, as for [`remove`](#remove).

```typescript
replace(index: number, item: TItem): void
```

**Example:**

```typescript
helpers.replace(1, { name: 'Updated', email: 'updated@example.com' });
```

### ArrayHelpers Field Props

Array helpers also provide field prop factories for array items. Each item member, `getFieldError` and `getFieldId` included, takes an item's index and a sub-field. The index is a whole number from 0 up: a number that is a safe integer and not negative, a bigint that isn't negative, or a string of digits, which is taken as its number, so `getFieldProps('01', 'label')` binds `items.1.label`. The sub-field is a field path below the item, or a number or bigint that is a whole number from 0 up, which names that index in an item that is a list (`getFieldProps(0, 1)` on a list of lists binds `matrix.0.1`). Anything else names no field: the binding reads as a missing field and has no error, and its change and its blur are ignored, with every schema. Nothing throws. Which line the form logs is decided by the first part that names no field, the list path first, then the index, then the sub-field:

- A list path that names no field, or a sub-field of a kind that is no path at all (`undefined`, `null`, a boolean, an object, a symbol): `useForm: a write needs a field path, so the write was ignored.`, as for a write with [an empty path](#setfieldvalue).
- An index that is no whole number from 0 up (`-1`, which `findIndex` gives when nothing matches, `NaN`, `1.5`, `Infinity`, `undefined`, a string that isn't digits), or a number or bigint sub-field that is none: `useForm: an array helper's item index must be a whole number from 0 up, so the write was ignored.`

Each is logged once per form, and each apart from the other, so the second shows even when the first already has.

#### getFieldProps

Get props for item field.

```typescript
getFieldProps<TField extends ExtractFieldPaths<TItem>>(
  index: number,
  field: TField
): NativeFieldProps
```

**Example:**

```typescript
<input {...helpers.getFieldProps(0, "name")} />
<input {...helpers.getFieldProps(0, "email")} />
```

#### getSelectFieldProps

Get select props for item field.

```typescript
getSelectFieldProps<TField extends ExtractFieldPaths<TItem>>(
  index: number,
  field: TField
): NativeSelectProps
```

**Example:**

```typescript
<select {...helpers.getSelectFieldProps(0, "country")}>
  <option value="us">US</option>
</select>
```

#### getCheckboxProps

Get checkbox props for item field.

```typescript
getCheckboxProps<TField extends ExtractFieldPaths<TItem>>(
  index: number,
  field: TField
): NativeCheckboxProps
```

**Example:**

```typescript
<input type="checkbox" {...helpers.getCheckboxProps(0, "active")} />
```

#### getSwitchProps

Get switch props for item field.

```typescript
getSwitchProps<TField extends ExtractFieldPaths<TItem>>(
  index: number,
  field: TField
): NativeSwitchProps
```

**Example:**

```typescript
<input type="checkbox" {...helpers.getSwitchProps(0, "enabled")} />
```

#### getSliderProps

Get slider props for item field.

```typescript
getSliderProps<TField extends ExtractFieldPaths<TItem>>(
  index: number,
  field: TField
): NativeSliderProps
```

**Example:**

```typescript
<input type="range" {...helpers.getSliderProps(0, "priority")} />
```

#### getFileFieldProps

Get file input props for item field.

```typescript
getFileFieldProps<TField extends ExtractFieldPaths<TItem>>(
  index: number,
  field: TField
): NativeFileFieldProps
```

**Example:**

```typescript
<input type="file" {...helpers.getFileFieldProps(0, "document")} />
```

#### getRadioGroupOptionProps

Get radio button props for item field.

```typescript
getRadioGroupOptionProps<TField extends ExtractFieldPaths<TItem>>(
  index: number,
  field: TField,
  optionValue: string | number
): NativeRadioGroupOptionProps
```

**Example:**

```typescript
<input
  type="radio"
  {...helpers.getRadioGroupOptionProps(0, "status", "active")}
/>
```

#### getFieldError

Get the validation error for an item field, shown by the same rules as [`getFieldError`](#getfielderror).

```typescript
getFieldError<TField extends ExtractFieldPaths<TItem>>(
  index: number,
  field: TField
): string | undefined
```

**Example:**

```tsx
{
  helpers.getFieldError(0, 'name') && <span>{helpers.getFieldError(0, 'name')}</span>;
}
```

#### getFieldId

Get a stable HTML element ID for an item field. Useful for `<label htmlFor>`.

```typescript
getFieldId<TField extends ExtractFieldPaths<TItem>>(
  index: number,
  field: TField,
  optionValue?: string | number
): string
```

**Example:**

```tsx
<label htmlFor={helpers.getFieldId(index, "name")}>Name</label>
<input {...helpers.getFieldProps(index, "name")} />
```

## withDeps

Makes a field validator that lists the other fields it reads. It is the second form of a [`fieldValidators`](#fieldvalidators) entry.

```typescript
function withDeps<
  TValues extends Record<string, unknown>,
  TValue,
  const D extends readonly ExtractFieldPaths<TValues>[],
>(
  deps: D,
  validate: (value: TValue, deps: DepValues<TValues, D>) => string | undefined | Promise<string | undefined>,
): FieldValidatorWithDeps<TValues, TValue>;
```

`FieldValidatorWithDeps`, `DepValues`, `FieldValidatorAnswer` and `FieldTypeAtPath` all import from `@railway-ts/use-form`.

**Parameters:**

- `deps` - The other fields the validator reads, as field paths. Only the form's field paths compile.
- `validate` - Gets the field's value, then `depValues`: an object with one own property per listed path, keyed by the path as written (`{ 'address.city': ... }`), holding the value in the values checked. It can't read any other field, at runtime or in its types.

When `deps` is a tuple, written inline or `as const`, each listed value has its exact type. When `deps` is held in a variable typed as an array, each listed value is optional (`T | undefined`), since which paths it holds is known only at runtime.

Write `withDeps` inside the `fieldValidators` entry, where it takes the form's types. One declared elsewhere gives its type arguments, `withDeps<Form, string, readonly ['workspaceId']>(…)`. Without them it has no form to take its types from, and one built for another form doesn't fit. An entry made any other way, such as a hand-written `{ deps, validate }`, is off.

A `deps` list that changes between renders applies from the validator's next check. See [`fieldValidators`](#fieldvalidators) for what checks it again, the schema gate and the error rule.

```tsx
import * as S from '@railway-ts/pipelines/schema';
import { useForm, withDeps } from '@railway-ts/use-form';

const projectSchema = S.object({
  workspaceId: S.required(S.chain(S.string(), S.nonEmpty())),
  slug: S.required(S.chain(S.string(), S.nonEmpty())),
});

const form = useForm(projectSchema, {
  initialValues: { workspaceId: '', slug: '' },
  fieldValidators: {
    // The slug must be free in the selected workspace
    slug: withDeps(['workspaceId'], async (slug, { workspaceId }) =>
      (await isSlugTaken(workspaceId, slug)) ? 'This slug is taken' : undefined,
    ),
  },
});
```

`S.nonEmpty()` matters here: `S.required` accepts `''`, and the schema gate holds the lookup back only while the schema rejects an input.

## useDebounce

Hook for debouncing a callback function. Unmounting cancels a call still waiting, and a call made after unmount does nothing, such as one from a promise that settles later.

### Signature

```typescript
function useDebounce<T extends (...args: Param) => Return>(callback: T, delay: number): (...args: Param) => void;
```

### Parameters

- `callback` - The function to debounce
- `delay` - Milliseconds to wait before invoking the callback

### Returns

A debounced version of the callback. Calling it resets the delay timer; the original callback fires once the caller stops invoking for `delay` ms.

### Example

```typescript
const debouncedSearch = useDebounce((query: string) => {
  fetchSearchResults(query);
}, 300);

// In a handler:
<input onChange={(e) => debouncedSearch(e.target.value)} />
```

## Validation Functions

Functions from `@railway-ts/pipelines/schema` for cross-field validation.

### refineAt

Create validators that target specific fields with errors while accessing the entire object.

```typescript
function refineAt<T>(targetPath: string | string[], predicate: (value: T) => boolean, message: string): Validator<T, T>;
```

**Parameters:**

- `targetPath` - Field path where error should be attached (string or array)
- `predicate` - Validation function receiving entire parent object, returns true if valid
- `message` - Error message when validation fails

**Returns:** Validator function for use with `chain` at object level

**Example:**

```typescript
import { chain, refineAt } from '@railway-ts/pipelines/schema';

// Password confirmation
const validator = chain(
  object({
    password: required(string()),
    confirmPassword: required(string()),
  }),
  refineAt('confirmPassword', (data) => data.password === data.confirmPassword, 'Passwords must match'),
);
```

**Example:**

```typescript
// Conditional required field
const baseSchema = object({
  accountType: required(stringEnum(['personal', 'business'])),
  taxId: optional(string()),
});

type AccountData = InferSchemaType<typeof baseSchema>;

const accountValidator = chain(
  baseSchema,
  refineAt<AccountData>(
    'taxId',
    (data) => data.accountType === 'personal' || !!data.taxId,
    'Tax ID is required for business accounts',
  ),
);
```

> **Tip:** For multiple conditional fields, consider [`when`](#when) for a more readable approach.

**Example:**

```typescript
// Date range validation
const bookingValidator = chain(
  object({
    checkIn: required(parseDate()),
    checkOut: required(parseDate()),
  }),
  refineAt('checkOut', (data) => data.checkOut > data.checkIn, 'Check-out must be after check-in'),
);
```

**See also:** [Recipes - Dependent Fields](./RECIPES.md#dependent-fields--cross-field-validation) for more examples

### when

Conditionally apply validators based on a runtime predicate. When the predicate returns `true`, `thenValidator` runs. When `false`, `elseValidator` runs (if provided), otherwise the value passes through unchanged.

```typescript
function when<T>(
  predicate: (data: T) => boolean,
  thenValidator: Validator<T, T>,
  elseValidator?: Validator<T, T>,
): Validator<T, T>;
```

**Parameters:**

- `predicate` - Function receiving the entire object, returns `true` to apply `thenValidator`
- `thenValidator` - Validator applied when predicate returns `true`
- `elseValidator` - Optional validator applied when predicate returns `false`

**Returns:** Validator function for use with `chain` at object level

**Example:**

```typescript
import {
  chain,
  object,
  required,
  optional,
  string,
  stringEnum,
  refineAt,
  when,
  type InferSchemaType,
} from '@railway-ts/pipelines/schema';

const baseSchema = object({
  accountType: required(stringEnum(['personal', 'business'])),
  companyName: optional(string()),
  taxId: optional(string()),
});

type AccountData = InferSchemaType<typeof baseSchema>;

const accountValidator = chain(
  baseSchema,
  when<AccountData>(
    (d) => d.accountType === 'business',
    chain(
      refineAt('companyName', (d) => !!d.companyName, 'Company name is required for business accounts'),
      refineAt('taxId', (d) => !!d.taxId, 'Tax ID is required for business accounts'),
    ),
  ),
);
```

**See also:** [Recipes - Conditional Validation](./RECIPES.md#conditional-validation) for a full React example

### whenAsync

Async version of `when`. Use when the branch validators involve async operations (database checks, API calls, etc.).

```typescript
function whenAsync<T>(
  predicate: (data: T) => boolean,
  thenValidator: MaybeAsyncValidator<T, T>,
  elseValidator?: MaybeAsyncValidator<T, T>,
): AsyncValidator<T, T>;
```

**Parameters:**

- `predicate` - Function receiving the entire object, returns `true` to apply `thenValidator`
- `thenValidator` - Sync or async validator applied when predicate returns `true`
- `elseValidator` - Optional sync or async validator applied when predicate returns `false`

**Returns:** Async validator function for use with `chainAsync` at object level

**Example:**

```typescript
import {
  chainAsync,
  object,
  required,
  optional,
  string,
  stringEnum,
  refineAtAsync,
  whenAsync,
} from '@railway-ts/pipelines/schema';

const staffValidator = chainAsync(
  object({
    role: required(stringEnum(['admin', 'doctor', 'nurse'])),
    license: optional(string()),
  }),
  whenAsync<StaffData>(
    (d) => d.role === 'doctor',
    refineAtAsync('license', async (d) => await verifyMedicalLicense(d.license), 'Invalid medical license'),
  ),
);
```

### Validation Paths

There are two patterns for where validation errors land:

**Single-field validation** -- validating the field's own value:

- Use `path: ''` in the error object
- The library attaches the error to whatever field path this validator is nested under
- Example: `avatar: required(fileValidator)` where `fileValidator` returns `err([{ path: '', message: '...' }])`

**Cross-field validation** -- validating based on other fields:

- Use `chain` at the **object level** with `refineAt` or `when`
- The first argument to `refineAt` is the field path where the error should appear
- The predicate receives the entire parent object
- Example: `refineAt('confirmPassword', (data) => data.password === data.confirmPassword, '...')`

```typescript
// Single-field: error lands on the field itself
const strongPassword = refine<string>((value) => {
  if (isStrong(value)) return ok(value);
  return err([{ path: '', message: 'Too weak' }]); // path: '' = "this field"
});

// Cross-field: error lands on the specified target
const schema = chain(
  object({ password: required(string()), confirm: required(string()) }),
  refineAt('confirm', (d) => d.password === d.confirm, 'Must match'), // target = 'confirm'
);
```

## Type Utilities

### UseFormReturn

The return type of the `useForm` hook. Use this to type variables, function parameters, or component props that accept a form instance.

```typescript
import { type UseFormReturn } from '@railway-ts/use-form';

type Props = {
  form: UseFormReturn<{ email: string; password: string }>;
};

function SubmitButton({ form }: Props) {
  return (
    <button disabled={form.isSubmitting}>
      Submit
    </button>
  );
}
```

`UseFormReturn<V>` accepts any form of shape `V`, whatever its `onSubmit` returns. Its `handleSubmit` resolves `Result<unknown, ValidationError[]>`. A component that reads the `ok` value writes `UseFormReturn<V, V>`, or `UseFormReturn<V, U>` for a form whose `onSubmit` returns `Result<U, …>`.

### InferSchemaType

Extract TypeScript type from validator schema. Works with nested objects, arrays, and composed schemas.

```typescript
import { type InferSchemaType } from '@railway-ts/pipelines/schema';

const validator = object({
  name: required(string()),
  age: required(parseNumber()),
});

type Form = InferSchemaType<typeof validator>;
// { name: string; age: number; }
```

Compose with nested schemas:

```typescript
const addressSchema = object({
  city: required(string()),
  zip: required(string()),
});

const userSchema = object({
  name: required(string()),
  addresses: array(addressSchema),
  primaryContact: required(contactSchema),
});

type User = InferSchemaType<typeof userSchema>;
type Address = InferSchemaType<typeof addressSchema>;
type UserAddresses = User['addresses']; // Address[]
```

### ExtractFieldPaths

Extract all valid dot-notation field paths from a type. Dates and variable-length arrays are terminal values. Fixed-length tuples emit indexed sub-paths.

```typescript
import { type ExtractFieldPaths } from '@railway-ts/use-form';

type User = {
  name: string;
  address: {
    city: string;
    zip: string;
  };
  tags: string[];
};

type Paths = ExtractFieldPaths<User>;
// "name" | "address" | "address.city" | "address.zip" | "tags"

// With a tuple field:
type Form = { position: [number, number, number]; tags: string[] };
type FormPaths = ExtractFieldPaths<Form>;
// "position" | "position.0" | "position.1" | "position.2" | "tags"
```

### FieldPath

String type for field paths.

```typescript
type FieldPath = string;
```

**Canonical form is dot notation.** Form state — `form.touched`, `form.errors`,
`form.hiddenErrors`, `form.clientErrors`, `form.serverErrors`, `form.fieldErrors`,
`form.validatingFields` — is always keyed in dot form, including numeric array
and tuple indices:

- `"user.name"`
- `"addresses.0"`
- `"users.2.email"`
- `"position.0"` (for a `[number, number, number]` tuple)

`ExtractFieldPaths<TValues>` only emits dot-form paths, so type-checked
callers always pass dot form to `getFieldProps`, `setFieldValue`,
`getFieldError`, etc.

**Bracket notation is accepted at API boundaries** for back-compat. When you
pass `"addresses[0]"` to a method (`setFieldValue`, `setFieldTouched`,
`getFieldError`, `setServerErrors`, …), it is normalized to `"addresses.0"`
before being written to or read from form state. So:

```typescript
form.setFieldTouched('addresses[0]', true); // OK — stored as touched["addresses.0"]
form.getFieldError('addresses[0]'); // OK — resolves to errors["addresses.0"]
```

**Direct map reads must use dot form**, because keys are stored canonically:

```typescript
form.errors['addresses.0.city']; // ✓ canonical
form.errors['addresses[0].city']; // ✗ undefined — keys aren't stored bracket-form
```

When in doubt, prefer the method-based accessors (`getFieldError`) — they
normalize the input — or the dot-form key from `ExtractFieldPaths`.

## Railway Types

Types from @railway-ts/pipelines.

### Result

```typescript
type Result<T, E> = Ok<T> | Err<E>;
```

Railway result type representing success or failure.

### Validator

```typescript
type Validator<TInput, TOutput> = (value: TInput, path?: string[]) => Result<TOutput, ValidationError[]>;
```

Function that validates input and returns typed output or errors.

### ValidationError

```typescript
type ValidationError = {
  path: string[];
  message: string;
};
```

Validation error with field path (as array) and message. `useForm` keys each
error by its path's segments joined with dots, then normalized to canonical
dot form: `["users", "0", "name"]` is read off the form as `"users.0.name"`,
and so is `["users[0]", "name"]`. An error at path `[]` is at `"_root"`.
(The `formatErrors` helper from `@railway-ts/pipelines/schema` writes
bracket notation for numeric segments, `"users[0].name"`. The form doesn't
use it.)
