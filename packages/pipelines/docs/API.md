# API Reference

Complete reference for every export in `@railway-ts/pipelines`.

---

## Result

```typescript
import { ... } from '@railway-ts/pipelines/result';
```

Typed success/failure. No exceptions, no try-catch pyramids.

> **Implementation note: Symbol branding.** `Result` uses a unique symbol brand (`RESULT_BRAND`) to prevent structural typing issues. Plain objects like `{ ok: true, value: 42 }` won't satisfy the `Result` type — only values created through `ok()` and `err()` are valid. This prevents subtle bugs from accidental duck typing.

> **JSON form.** `JSON.stringify` of a `Result` gives `{ "ok": true, "value": … }` or `{ "ok": false, "error": … }`, without the brand (a symbol key). That is the wire format [`decodeResult`](#decoderesult) (schema module) reads back into a `Result`.

### Constructors

#### `ok`

```typescript
function ok<T, E = never>(value: T): Result<T, E>;
```

Create a Result containing a success value.

#### `err`

```typescript
function err<E>(error: E): Result<never, E>;
```

Create a Result containing an error.

### Type Guards

#### `isOk`

```typescript
function isOk<T, E>(result: Result<T, E>): result is { ok: true; value: T };
```

Check if a Result is an Ok variant. Narrows the type so `result.value` is accessible.

#### `isErr`

```typescript
function isErr<T, E>(result: Result<T, E>): result is { ok: false; error: E };
```

Check if a Result is an Err variant. Narrows the type so `result.error` is accessible.

#### `isResult`

```typescript
function isResult(value: unknown): value is Result<unknown, unknown>;
```

Check whether any value is a `Result`. Use it where a value's type isn't known; `isOk` and `isErr` take a `Result`.

### Transformations

#### `map`

```typescript
function map<T, E, U>(result: Result<T, E>, fn: (value: T) => U): Result<U, E>;
```

Transform the Ok value. Err passes through unchanged.

#### `flatMap`

```typescript
function flatMap<T, U, E1, E2>(result: Result<T, E1>, fn: (value: T) => Result<U, E2>): Result<U, E1 | E2>;
function flatMap<T, U, E1, E2>(
  result: Result<T, E1>,
  fn: (value: T) => Result<U, E2> | Promise<Result<U, E2>>,
): Result<U, E1 | E2> | Promise<Result<U, E1 | E2>>;
```

Transform the Ok value with a function that returns a Result. Useful for chaining operations that can fail. `fn` may answer later, with a promise of a Result: it is handed back as it is. An Err, on which `fn` doesn't run, comes back as it is, so the type of what it returns then is `Result | Promise<Result>`: await it, rather than call `.then` on it.

#### `mapErr`

```typescript
function mapErr<T, E, F>(result: Result<T, E>, fn: (error: E) => F): Result<T, F>;
```

Transform the Err value. Ok passes through unchanged.

#### `bimap`

```typescript
function bimap<T, E, U, F>(result: Result<T, E>, okFn: (value: T) => U, errFn: (error: E) => F): Result<U, F>;
```

Transform both Ok and Err branches in one call.

#### `filter`

```typescript
function filter<T, E1, E2>(result: Result<T, E1>, predicate: (value: T) => boolean, error: E2): Result<T, E1 | E2>;
function filter<T, E1, E2>(
  result: Result<T, E1>,
  predicate: (value: T) => boolean | PromiseLike<boolean>,
  error: E2,
): Result<T, E1 | E2> | Promise<Result<T, E1 | E2>>;
```

Keep the Ok value if the predicate passes, otherwise return the provided error. Err passes through unchanged. The predicate may answer later, with a promise of any realm or any other thenable: it is awaited, and `filter` returns a native promise of the Result. An Err, which it doesn't test, comes back as it is, so the type of what it returns then is `Result | Promise<Result>`.

### Side Effects

#### `tap`

```typescript
function tap<T, E, A>(result: Result<T, E>, fn: (value: T) => A): Result<T, E> | Promise<Result<T, E>>; // see below
```

Execute a side effect on the Ok value without changing the Result. Useful for logging. Supports both sync and async side effects, as [`tapWith`](#tapwith) does: one that gives a promise of any realm, or any other thenable, is awaited, and `tap` returns a native promise of the Result, which rejects if the side effect rejects. An Err, which it doesn't tap, comes back as it is. The type of what it returns comes from what the side effect answers: a `Result` when no promise fits that type (`void`, a primitive, `any`, an object of a known shape), else `Result | Promise<Result>`, so a side effect that answers with a promise only sometimes is typed as one that may answer later. With only the value's and error's types given as type arguments, TypeScript infers nothing from the side effect: a primitive or `void` answer is typed sync, any other may answer later, and one typed `unknown` is typed sync, since it can't be told from `void` there. A side effect typed to return `void` that is async at run time, such as an `async` handler stored in a `void`-typed prop, is typed sync too, since TypeScript lets an async function pass as one that returns `void`, but it is awaited, so what comes back is a promise the types don't show: type a side effect that may be async as returning a promise.

#### `tapErr`

```typescript
function tapErr<T, E, A>(result: Result<T, E>, fn: (error: E) => A): Result<T, E> | Promise<Result<T, E>>; // as for tap
```

Execute a side effect on the Err value without changing the Result. Supports both sync and async side effects, as [`tap`](#tap) does, and returns an Ok, which it doesn't tap, as it is. Its type comes from what the side effect answers, as `tap`'s does.

### Recovery

#### `orElse`

```typescript
function orElse<T1, E1, T2, E2>(result: Result<T1, E1>, fn: (error: E1) => Result<T2, E2>): Result<T1 | T2, E2>;
function orElse<T1, E1, T2, E2>(
  result: Result<T1, E1>,
  fn: (error: E1) => Result<T2, E2> | Promise<Result<T2, E2>>,
): Result<T1 | T2, E2> | Promise<Result<T1 | T2, E2>>;
```

Recover from an Err by applying `fn` to the error. Ok passes through unchanged. `fn` may answer later, with a promise of a Result: it is handed back as it is, and an Ok comes back as it is, so the type of what `orElse` returns then is `Result | Promise<Result>`.

### Pattern Matching

#### `match`

```typescript
function match<T, E, R1, R2>(result: Result<T, E>, patterns: { ok: (value: T) => R1; err: (error: E) => R2 }): R1 | R2;
```

Handle both Ok and Err cases, returning a single value.

```typescript
const message = match(result, {
  ok: (value) => `Got ${value}`,
  err: (error) => `Failed: ${error}`,
});
```

### Unwrap

#### `unwrap`

```typescript
function unwrap<T, E>(result: Result<T, E>, errorMsg?: string): T;
```

Extract the Ok value, throwing if Err. **Prototyping only** — prefer `match` or `unwrapOr`. It throws an `Error` whose message is `errorMsg`, or else `Cannot unwrap an error Result: ` and the error as `String` gives it, or `its error can't be made a string` when that throws, as it does for an object with no prototype.

#### `unwrapOr`

```typescript
function unwrapOr<T, E>(result: Result<T, E>, defaultValue: T): T;
```

Extract the Ok value, or return a default if Err.

#### `unwrapOrElse`

```typescript
function unwrapOrElse<T, E>(result: Result<T, E>, defaultFn: () => T): T;
function unwrapOrElse<T, E>(result: Result<T, E>, defaultFn: () => T | Promise<T>): T | Promise<T>;
```

Extract the Ok value, or compute a default lazily if Err. `defaultFn` may answer later: its promise is handed back as it is, and an Ok's value comes back as it is, so the type is then `T | Promise<T>`.

### Combining

#### `combine`

```typescript
function combine<T, E>(results: readonly Result<T, E>[]): Result<T[], E>;
```

Combine an array of Results into a single Result. Short-circuits on the first Err. Preserves tuple types for up to 10 elements.

```typescript
combine([ok(1), ok(2), ok(3)]); // ok([1, 2, 3])
combine([ok(1), err('fail'), ok(3)]); // err('fail')
```

#### `combineAll`

```typescript
function combineAll<T, E>(results: readonly Result<T, E>[]): Result<T[], E[]>;
```

Like `combine`, but collects **all** errors instead of short-circuiting.

```typescript
combineAll([ok(1), err('a'), err('b')]); // err(['a', 'b'])
```

> **Implementation note: Tuple preservation.** Both `combine` and `combineAll` use 10 overloads to preserve exact tuple types instead of widening to arrays. `combine([ok(42), ok('hello')])` returns `Result<[number, string], E>`, not `Result<(number | string)[], E>`. This gives you type-safe destructuring at each position. Arrays longer than 10 elements fall back to union array types.

#### `partition`

```typescript
function partition<T, E>(results: Result<T, E>[]): { successes: T[]; failures: E[] };
```

Separates an array of Results into successes and failures. Unlike `combineAll` which is all-or-nothing, `partition` preserves both sides — useful for batch processing where partial success is meaningful.

```typescript
partition([ok(1), err('a'), ok(2), err('b')]);
// { successes: [1, 2], failures: ['a', 'b'] }
```

### Conversions

#### `mapToOption`

```typescript
function mapToOption<T, E>(result: Result<T, E>): Option<T>;
```

Convert to Option. Ok becomes Some, Err becomes None.

#### `fromTry`

```typescript
function fromTry<T>(f: () => T): Result<T, string>;
```

Execute a function that might throw. Returns Ok on success, Err with the error message on throw. The error is always a string: the `Error`'s `message`, for an `Error` of any realm, such as an iframe's or `node:vm`'s, a `DOMException` and its subclasses included, when that is a string; or else the thrown value as `String` gives it; or, when making that throws, `Function threw a value that can't be made a string`. It never throws itself. An `Error` of another realm is told by its type tag, `[object Error]` or `[object DOMException]`, or by a prototype on its chain tagged `DOMException`, as a subclass of it that sets a tag of its own has, such as Node's `QuotaExceededError`. One whose class sets any other tag of its own can't be told from any other object, so it is read as `String` gives it.

#### `fromTryWithError`

```typescript
function fromTryWithError<T>(f: () => T): Result<T, Error>;
```

Like `fromTry`, but preserves the full Error object (stack trace, custom properties). An `Error` of any realm, a `DOMException` and its subclasses included, is kept as it is, so `error.name === 'AbortError'` holds for an aborted `fetch`. Any other thrown value becomes a new `Error`, whose message is the value as `String` gives it, or, when that throws, `Function threw a value that can't be made a string`, an `Error` of another realm whose class sets a tag of its own that isn't `DOMException`'s included (see [`fromTry`](#fromtry)). It never throws itself.

#### `fromPromise`

```typescript
function fromPromise<T>(promise: Promise<T>): Promise<Result<T, string>>;
```

Convert a Promise to a Result. Rejects become Err with the error message as a string: the `Error`'s `message`, for an `Error` of any realm, a `DOMException` and its subclasses included, when that is a string; or else the value as `String` gives it; or, when making that throws, `Promise rejected with a value that can't be made a string`. It never rejects itself.

#### `fromPromiseWithError`

```typescript
function fromPromiseWithError<T, E = unknown>(
  promise: Promise<T>,
  errorFn?: (error: unknown) => E,
): Promise<Result<T, E>>;
```

Like `fromPromise`, but lets you transform the error with a custom function.

#### `toPromise`

```typescript
function toPromise<T, E>(result: Result<T, E>): Promise<T>;
```

Convert a Result to a Promise. Ok resolves, Err rejects.

### Curried Variants (Point-Free)

These return functions suitable for use in `pipe` and `flow`.

#### `mapWith`

```typescript
function mapWith<T, U>(fn: (value: T) => U): <E>(result: Result<T, E>) => Result<U, E>;
```

#### `flatMapWith`

```typescript
function flatMapWith<T, U, E2>(fn: (value: T) => Result<U, E2>): <E1>(result: Result<T, E1>) => Result<U, E1 | E2>;
function flatMapWith<T, U, E2>(
  fn: (value: T) => Result<U, E2> | Promise<Result<U, E2>>,
): <E1>(result: Result<T, E1>) => Result<U, E1 | E2> | Promise<Result<U, E1 | E2>>;
```

Supports both sync and async step functions. An Err, on which `fn` doesn't run, comes back as it is, so for a step that answers later the type of what the function returns is `Result | Promise<Result>`: await it, rather than call `.then` on it.

#### `mapErrWith`

```typescript
function mapErrWith<E, F>(fn: (error: E) => F): <T>(result: Result<T, E>) => Result<T, F>;
```

#### `filterWith`

```typescript
function filterWith<T, E2>(
  predicate: (value: T) => boolean,
  error: E2,
): <E1>(result: Result<T, E1>) => Result<T, E1 | E2>;
function filterWith<T, E2>(
  predicate: (value: T) => boolean | PromiseLike<boolean>,
  error: E2,
): <E1>(result: Result<T, E1>) => Result<T, E1 | E2> | Promise<Result<T, E1 | E2>>;
```

The predicate may answer later, as for [`filter`](#filter).

#### `tapWith`

```typescript
function tapWith<T, A>(fn: (value: T) => A): <E>(result: Result<T, E>) => Result<T, E> | Promise<Result<T, E>>; // as for tap
```

Supports both sync and async side effects. A side effect that gives a promise of any realm, or any other thenable, whatever it settles to, is awaited, and the function returns a native promise of the Result. An Err, which it doesn't tap, it returns as it is, so the type of what it returns for an async side effect is `Result | Promise<Result>`: await it, rather than call `.then` on it. Its type comes from what the side effect answers, as [`tap`](#tap)'s does.

#### `tapErrWith`

```typescript
function tapErrWith<E, A>(fn: (error: E) => A): <T>(result: Result<T, E>) => Result<T, E> | Promise<Result<T, E>>; // as for tap
```

Supports both sync and async side effects, as [`tapWith`](#tapwith) does, and returns an Ok, which it doesn't tap, as it is.

#### `orElseWith`

```typescript
function orElseWith<E1, T2, E2>(fn: (error: E1) => Result<T2, E2>): <T1>(result: Result<T1, E1>) => Result<T1 | T2, E2>;
function orElseWith<E1, T2, E2>(
  fn: (error: E1) => Result<T2, E2> | Promise<Result<T2, E2>>,
): <T1>(result: Result<T1, E1>) => Result<T1 | T2, E2> | Promise<Result<T1 | T2, E2>>;
```

`fn` may answer later, as for [`orElse`](#orelse).

---

## Option

```typescript
import { ... } from '@railway-ts/pipelines/option';
```

Nullable handling without null checks.

> **Implementation note: Symbol branding.** Like `Result`, `Option` uses a unique symbol brand (`OPTION_BRAND`). Only values created through `some()` and `none()` satisfy the `Option` type.

### Constructors

#### `some`

```typescript
function some<T>(value: T): Option<T>;
```

Create an Option containing a value.

#### `none`

```typescript
function none<T = never>(): Option<T>;
```

Create an Option containing nothing.

### Type Guards

#### `isSome`

```typescript
function isSome<T>(option: Option<T>): option is { some: true; value: T };
```

Check if an Option is a Some variant.

#### `isNone`

```typescript
function isNone<T>(option: Option<T>): option is { some: false };
```

Check if an Option is a None variant.

### Transformations

#### `map`

```typescript
function map<T, U>(option: Option<T>, fn: (value: T) => U): Option<U>;
```

Transform the Some value. None passes through.

#### `flatMap`

```typescript
function flatMap<T, U>(option: Option<T>, fn: (value: T) => Option<U>): Option<U>;
function flatMap<T, U>(
  option: Option<T>,
  fn: (value: T) => Option<U> | Promise<Option<U>>,
): Option<U> | Promise<Option<U>>;
```

Transform the Some value with a function that returns an Option. `fn` may answer later, with a promise of an Option: it is handed back as it is, and a None comes back now, so the type of what it returns then is `Option | Promise<Option>`.

#### `bimap`

```typescript
function bimap<T, U>(option: Option<T>, someFn: (value: T) => Option<U>, noneFn: () => Option<U>): Option<U>;
function bimap<T, U>(
  option: Option<T>,
  someFn: (value: T) => Option<U> | Promise<Option<U>>,
  noneFn: () => Option<U> | Promise<Option<U>>,
): Option<U> | Promise<Option<U>>;
```

Handle both Some and None branches, each returning a new Option. Either function may answer later, with a promise of an Option: it is handed back as it is.

#### `filter`

```typescript
function filter<T>(option: Option<T>, predicate: (value: T) => boolean): Option<T>;
function filter<T>(
  option: Option<T>,
  predicate: (value: T) => boolean | PromiseLike<boolean>,
): Option<T> | Promise<Option<T>>;
```

Keep the Some value if the predicate passes, otherwise return None. The predicate may answer later, with a promise of any realm or any other thenable: it is awaited, and `filter` returns a native promise of the Option. A None, which it doesn't test, comes back now.

### Side Effects

#### `tap`

```typescript
function tap<T, A>(option: Option<T>, fn: (value: T) => A): Option<T> | Promise<Option<T>>; // see below
```

Execute a side effect on the Some value without changing the Option. Supports both sync and async side effects, as [`tapWith`](#tapwith-1) does: one that answers later is awaited, and `tap` returns a native promise of the Option, which rejects if the side effect rejects. A None, which it doesn't tap, comes back as it is. The type of what it returns comes from what the side effect answers: an `Option` when no promise fits that type (`void`, a primitive, `any`, an object of a known shape), else `Option | Promise<Option>`, so a side effect that answers with a promise only sometimes is typed as one that may answer later. With only the value's type given as a type argument, TypeScript infers nothing from the side effect: a primitive or `void` answer is typed sync, any other may answer later, and one typed `unknown` is typed sync, since it can't be told from `void` there. A side effect typed to return `void` that is async at run time, such as an `async` handler stored in a `void`-typed prop, is typed sync too, since TypeScript lets an async function pass as one that returns `void`, but it is awaited, so what comes back is a promise the types don't show: type a side effect that may be async as returning a promise.

### Pattern Matching

#### `match`

```typescript
function match<T, R1, R2>(option: Option<T>, patterns: { some: (value: T) => R1; none: () => R2 }): R1 | R2;
```

Handle both Some and None cases, returning a single value.

### Unwrap

#### `unwrap`

```typescript
function unwrap<T>(option: Option<T>, errorMsg?: string): T;
```

Extract the Some value, throwing if None. **Prototyping only** — prefer `match` or `unwrapOr`.

#### `unwrapOr`

```typescript
function unwrapOr<T>(option: Option<T>, defaultValue: T): T;
```

Extract the Some value, or return a default if None.

#### `unwrapOrElse`

```typescript
function unwrapOrElse<T>(option: Option<T>, defaultFn: () => T): T;
function unwrapOrElse<T>(option: Option<T>, defaultFn: () => T | Promise<T>): T | Promise<T>;
```

Extract the Some value, or compute a default lazily if None. `defaultFn` may answer later: its promise is handed back as it is, so the type is then `T | Promise<T>`.

### Combining

#### `combine`

```typescript
function combine<T>(options: readonly Option<T>[]): Option<T[]>;
```

Combine an array of Options into a single Option. Returns None if any element is None. Preserves tuple types for up to 10 elements.

> **Implementation note: Tuple preservation.** Like Result's `combine`, uses 10 overloads to preserve exact tuple types. `combine([some(1), some('a')])` returns `Option<[number, string]>`, not `Option<(number | string)[]>`.

### Conversions

#### `fromNullable`

```typescript
function fromNullable<T>(value: T | null | undefined): Option<T>;
```

Create an Option from a nullable value. `null`/`undefined` become None, everything else becomes Some.

#### `mapToResult`

```typescript
function mapToResult<T, E>(option: Option<T>, error: E): Result<T, E>;
```

Convert to Result. Some becomes Ok, None becomes Err with the provided error.

### Curried Variants (Point-Free)

#### `mapWith`

```typescript
function mapWith<T, U>(fn: (value: T) => U): (option: Option<T>) => Option<U>;
```

#### `flatMapWith`

```typescript
function flatMapWith<T, U>(fn: (value: T) => Option<U>): (option: Option<T>) => Option<U>;
function flatMapWith<T, U>(
  fn: (value: T) => Option<U> | Promise<Option<U>>,
): (option: Option<T>) => Option<U> | Promise<Option<U>>;
```

Supports both sync and async step functions. A None, on which `fn` doesn't run, comes back as it is, so for a step that answers later the type of what the function returns is `Option | Promise<Option>`: await it, rather than call `.then` on it.

#### `filterWith`

```typescript
function filterWith<T>(predicate: (value: T) => boolean): (option: Option<T>) => Option<T>;
function filterWith<T>(
  predicate: (value: T) => boolean | PromiseLike<boolean>,
): (option: Option<T>) => Option<T> | Promise<Option<T>>;
```

The predicate may answer later, as for [`filter`](#filter-1).

#### `tapWith`

```typescript
function tapWith<T, A>(fn: (value: T) => A): (option: Option<T>) => Option<T> | Promise<Option<T>>; // as for tap
```

Supports both sync and async side effects. A side effect that gives a promise of any realm, or any other thenable, whatever it settles to, is awaited, and the function returns a native promise of the Option. A None, which it doesn't tap, it returns as it is, so the type of what it returns for an async side effect is `Option | Promise<Option>`: await it, rather than call `.then` on it. Its type comes from what the side effect answers, as [`tap`](#tap-1)'s does.

#### `mapToResultWith`

```typescript
function mapToResultWith<E>(error: E): <T>(option: Option<T>) => Result<T, E>;
```

Curried version of `mapToResult`. Partially applies the error value, returning a function suitable for `pipe` and `flow`.

---

## Schema

```typescript
import { ... } from '@railway-ts/pipelines/schema';
```

Parse untrusted data into typed values. Accumulates all validation errors.

A validator of your own, a predicate, a transform and a getter don't change the value they are given, or an output they hand on, in place. A union may skip checking again a part of a value that another of its members already checked, and give the answer it gave there (see [`union`](#union)), so a change made in place may not be seen, and an output may be shared by the members that reach it.

### Core Types

#### `Validator<I, O>`

```typescript
type Validator<I, O = I> = (value: I, path?: string[]) => Result<O, ValidationError[]>;
```

A synchronous validator function. `path` is where the value sits, each error's path starting with it. A validator of the library given a second argument that is no array, which the types reject, such as the index `map()` passes (`values.map(string())`), checks the value at the root path `[]`, and hands `[]` on to a validator of your own it runs there, as `required()` runs the validator it was given.

#### `AsyncValidator<I, O>`

```typescript
type AsyncValidator<I, O = I> = (value: I, path?: string[]) => Promise<Result<O, ValidationError[]>>;
```

An asynchronous validator that always returns a Promise.

#### `MaybeAsyncValidator<I, O>`

```typescript
type MaybeAsyncValidator<I, O = I> = (
  value: I,
  path?: string[],
) => Result<O, ValidationError[]> | Promise<Result<O, ValidationError[]>>;
```

A validator that may return either sync or async. Used when mixing sync and async field validators. An answer is async when its `then` is a function: a `Promise` of any realm, such as an iframe's or `node:vm`'s, or any other thenable, as `@railway-ts/use-form` reads one. What reads the answer, a combinator such as `object()` or `union()`, or [`validate`](#validate), [`is`](#is), [`validateAndFormatResult`](#validateandformatresult) and [`toStandardSchema`](#tostandardschema), awaits it and gives a native promise. A wrapper such as `required()`, `optional()`, `emptyAsOptional()`, `withParts()`, `lazy()` or `discriminatedUnion()` hands on its validator's answer as it is.

`object()`, `array()`, `tuple()` and `tupleOf()` start each child in order and give the same answer whether a child answers now or later: their errors come in schema order (an object's unexpected keys, then its fields in the schema's order; a list's or a tuple's items by index), and an object's output has its keys in the schema's order.

#### `Schema<T>`

```typescript
type Schema<T> = { [K in keyof T]: MaybeAsyncValidator<unknown, T[K]> };
```

A validation schema where keys map to validators. Accepts both sync and async validators.

#### `SyncSchema<T>`

```typescript
type SyncSchema<T> = { [K in keyof T]: Validator<unknown, T[K]> };
```

A schema where all validators are synchronous. Preserves sync return types.

#### `ValidationError`

```typescript
type ValidationError = { path: string[]; message: string; cause?: ValidationError[] | undefined };
```

A validation error with path information and a message. `cause` holds the errors that explain this one, like `Error.cause`. [`decodeResult`](#decoderesult) sets it, and so can your own validators. Validators that combine others, such as `union`, keep it unchanged.

#### `ValidationResult<T>`

```typescript
type ValidationResult<T> = { valid: true; data: T } | { valid: false; errors: Record<string, string> };
```

The result of a validation-and-format operation.

#### `ValidateOptions`

```typescript
type ValidateOptions = { abortEarly?: boolean | undefined };
```

Options for controlling validation behavior. When `abortEarly` is `true`, a failing validation gives one error: the first a full validation lists, in schema order (an object's unexpected keys, then its fields in the schema's order; a list's items by index; a union's members in order; a chain's first failing step). The error is the same whether a validator is sync or async. Validators stop at the first failure where they can, and so do the ones that `chain`, `chainAsync`, `union`, `when` and `whenAsync` call after an `await`. That holds for the error, not for which validators run: a validator that throws or rejects can still reach you once it has started. An object's, a list's or a tuple's children start in order, so one starts while an earlier one is still waiting for its answer; a union tries each member the value fits until one passes; and a validator of your own that calls another after an `await` does its full work.

#### `UnionOptions`

```typescript
type UnionOptions = {
  collectAllErrors?: boolean | undefined;
  errorPrefix?: string | undefined;
  message?: string | undefined;
};
```

Options for [`union`](#union). When `collectAllErrors` is `true` (the default), a union whose members the value fits all fail reports the errors of each; when `false`, only the first's. `errorPrefix` is put before each error message the union reports, as `${errorPrefix}: ${message}`. `message` is what each place says when the value fits no member, in place of what the members set aside there expected: the places stay, one error for each. It has no effect when some member fits.

A union that is a member of another, or the field of an `object()` member of another, which sets it aside, says its own `message` and `errorPrefix` at its places as a check says a message of its own: where it is the only member set aside at a place, or every member there expected the same, the place says its `message`, or what its own places would say, after its `errorPrefix`; beside a member that expects something else there, the place says what each expects. The other union's own `message`, when it has one, is what each place says, and its `errorPrefix` goes first. With `shape = union([circle, square], { message: 'Pick a shape', errorPrefix: 'Shape' })`, `union([shape, nullable()])` given `{ kind: 'triangle' }` gives `kind: Shape: Pick a shape`.

#### `DayOptions`

```typescript
type DayOptions = { timeZone?: string | undefined };
type TodayOptions = DayOptions;
type TodayOrFutureOptions = DayOptions;
```

Options for what reads the day a `Date` stands for: [`dayOf`](#dayof), [`dateRange`](#daterange) and the checks against today, [`todayOrFuture`](#todayorfuture), [`todayOrPast`](#todayorpast), [`beforeToday`](#beforetoday) and [`afterToday`](#aftertoday). `TodayOptions` and `TodayOrFutureOptions` are the same type, by the names it had when only the checks against today took a time zone. `timeZone` is the IANA time zone, such as `'America/Chicago'`, that a moment's day is read in, and today, by the checks against today. Without it, they are read where the check runs. A `Date` at midnight UTC is that day in every time zone, so it needs none. On a server, give every check that reads a day, and `dayOf()`, the same time zone: one left without it reads the server's day, with no error (see the recipe [Today on a Server](./RECIPES.md#today-on-a-server)). A name that isn't an IANA time zone `Intl` knows throws a `RangeError`, as a check is built and as `dayOf()` is called, and so does an offset, such as `'+05:30'`, which `Intl` takes too. Node also takes some older ICU names, such as `'IST'`, which Bun refuses, so pass an IANA name, as `Intl.DateTimeFormat().resolvedOptions().timeZone` gives.

#### `InferSchemaType<V>`

```typescript
type InferSchemaType<V> = V extends MaybeAsyncValidator<never, infer O> ? O : never;
```

Infer the output TypeScript type from a validator or schema. It's the validator's output type, exactly what `validate()` returns, so class instances such as `URL` keep their type.

```typescript
const schema = object({ name: required(string()), age: required(number()) });
type User = InferSchemaType<typeof schema>; // { name: string; age: number }
```

A schema that names itself has its type written, and `InferSchemaType` gives that type back; the fields that don't name it can still be inferred (see [`object`](#object)).

#### `ValidatorMapOutput<M>`

```typescript
type ValidatorMapOutput<M extends Record<string, MaybeAsyncValidator<unknown, unknown>>>
```

Extract the union of output types from a validator map. Used by `discriminatedUnion`.

### Structures

#### `object`

```typescript
function object<T extends Record<string, unknown>>(
  schema: SyncSchema<T>,
  options?: { strict?: boolean | undefined },
): Validator<unknown, ObjectOutput<T>>;
function object<T extends Record<string, unknown>>(
  schema: Schema<T>,
  options?: { strict?: boolean | undefined },
): MaybeAsyncValidator<unknown, ObjectOutput<T>>;
```

Validate objects against a schema. Each key maps to a validator. The value must be a record ([`isObjectRecord`](#isobjectrecord)): a list, a `Date`, a `Map` and every other value with a type tag of its own fail with `Expected an object`. An instance of a class is read by its own keys, as an object literal is, unless its class sets a type tag of its own (`Symbol.toStringTag`). The schema's fields are the keys `Object.keys` gives of its record: its own enumerable string keys. Strict mode (default) rejects every other key of the value, with `Unexpected field`. Fields are validated in parallel when async. A key whose validator can return `undefined` (such as `optional(…)`) is an optional key in the output: `object({ age: optional(number()) })` outputs `{ age?: number | undefined }`, the same type `InferSchemaType` gives. The output has a key when the input has it as an own property, or when its validator returns a value: `{}` gives `{}`, and `{ age: null }` gives `{ age: undefined }`. A key the input inherits, like `toString` or a getter declared on a class, is missing. A field named `__proto__` is a key of the output like any other. A key of the schema whose entry is `undefined`, `null` or otherwise falsy is skipped: the input may have it, the output doesn't, and it is not among the fields the schema says it has ([`partsOf`](#partsof)). The types reject such an entry, but for an `undefined` one under an optional key when `exactOptionalPropertyTypes` is off.

```typescript
const userSchema = object({
  name: required(string()),
  age: required(chain(parseNumber(), min(18))),
});
```

The record is never read as the schema is built. The schema reads it each time it runs, and each time it is asked what it is made of (see [What a Schema Says](#what-a-schema-says)), by the same rule, so a field added to the record afterwards is both checked and said.

A schema names itself through [`lazy`](#lazy), whose function is called when the schema runs or is asked, never as it is built:

```typescript
type Category = { name: string; children: Category[] };

const category: Validator<unknown, Category> = object({
  name: required(string()),
  children: required(array(lazy(() => category))),
});
```

Its type is written because TypeScript can't infer the type of a value that names itself in its own definition: without it, `category` is an error (TS7022, `'category' implicitly has type 'any'`). The type is checked against the schema one way only: what the schema gives must fit it. So a `Category` whose `name` is a `number` fails to compile, but one wider than the schema compiles, such as one whose `name` is `string | number`, or one with an optional field the schema lacks, which the schema then rejects with `Unexpected field`. Only the field that names the schema needs its type written by hand; the others can be written once and their type inferred with [`InferSchemaType`](#inferschematypev), so they can't drift from the schema:

```typescript
const taskFields = { title: required(string()), note: optional(string()) };
const taskBase = object(taskFields);
type Task = InferSchemaType<typeof taskBase> & { subtasks: Task[] };

const task: Validator<unknown, Task> = object({
  ...taskFields,
  subtasks: required(array(lazy(() => task))),
});
```

A getter in the record does the same, and costs the same: it is read when the schema runs or is asked, never as it is built.

```typescript
let children: Validator<unknown, Category[]> | undefined;

const category: Validator<unknown, Category> = object({
  name: required(string()),
  get children(): Validator<unknown, Category[]> {
    return (children ??= required(array(category)));
  },
});
```

Either way the schema says it has the field `children`, and what it holds: what `lazy()`'s function or the getter gives when the schema is asked, here an array of `category` itself. A record whose keys are getters that each give a validator, as a bundler makes of `import * as fields from './fields'`, says what the plain record says. A getter reaches a schema only from an object's field; `lazy()` names one anywhere, such as a list's item or a union's member.

The getter above keeps what it built, so it builds `required(array(category))` once. One that builds it each time it is read (`return required(array(category));`) builds it once for each object the schema checks, and once each time the schema is asked, so the schema checks slower. A union built so is a new union each time it is read, so it keeps no answer for another union's members to reach again: for a tree written with [`union`](#union) whose members overlap, each level doubles the time. For the same reason, `lazy()`'s function should give the same validator each time.

A field that is a function of your own, `children: (value: unknown, path?: string[]) => required(array(category))(value, path)`, works too, but the schema says nothing below it, and it costs more: the library calls it with a path array made for it, and takes the list of errors it gives, at each level, so a value that fails costs time in proportion to its size times its depth. Through `lazy()` or a getter, a value costs time in proportion to its size at any depth, and one that fails also to the size of its list of errors.

A value can be nested deeper than a schema can check it. `object`, `array`, `tuple` and `tupleOf` don't run at a path of 500 keys or more: called there, they fail at once with one error at that path, `Nested too deep: 500 keys or more`, before they read the value, whatever it is. A sync run takes call frames in proportion to a value's depth, so without this a value nested deep enough would run the stack out and throw a `RangeError`, as JSON a sender nests could make a server's check do: under Node, the `category` schema above ran out at about 1,200 levels, 2,400 keys, on a body of about 31 KB, through `lazy()`, and at about 1,520 levels, 39 KB, through the getter. The limit is the same on every engine, and leaves a margin: under Node, the densest shape measured, an object whose optional field names a union of `null` and that object through `lazy()`, ran out at about 1,140 keys. After an `await` a run goes on from a fresh stack, but the path is what's counted, so the limit holds there too. A union runs its members at its own path, so the `object` or `array` inside counts. What it doesn't cover: a validator of your own that calls itself, or a schema with many more validators to a key than those measured, can still run the stack out first, and so can a caller already deep in it. The `RangeError` then comes out of the validator, and [`toStandardSchema`](#tostandardschema)'s `validate()` turns it into one issue, as it does any throw.

#### `array`

```typescript
function array<I, O>(itemValidator: Validator<I, O>): Validator<unknown, O[]>;
function array<I, O>(itemValidator: MaybeAsyncValidator<I, O>): MaybeAsyncValidator<unknown, O[]>;
```

Validate arrays where each item is validated by the provided validator. The array is read by its indexes, from 0 up to its length: no method of the array is called. `tuple`, `tupleOf` and `unique` read it the same way.

#### `tuple`

```typescript
function tuple<V extends ReadonlyArray<Validator<unknown, unknown>>>(validators: V): Validator<unknown, TupleType<V>>;
function tuple<V extends ReadonlyArray<MaybeAsyncValidator<unknown, unknown>>>(
  validators: V,
): MaybeAsyncValidator<unknown, TupleType<V>>;
```

Validate a heterogeneous tuple where each position has its own validator. The list of validators is read by index, as [`union`](#union) reads its list: no method of the list, such as an `entries()` of its own, is called. It is read each time the tuple runs, and each time it is asked what it is made of, never as it is built. Its length is read once, as a run given an array or an ask starts. The run checks the array against it, so it is ok only when it checked every item: an entry a validator adds to the list as the tuple runs is no item of that run, and one it takes out before the run reaches it throws a `TypeError`, as a hole in the list does. An ask says the items a run checks, by the same rule.

```typescript
const validate = tuple([string(), number(), boolean()]);
validate(['a', 1, true]); // ok(["a", 1, true])
```

#### `tupleOf`

```typescript
function tupleOf<T>(elementValidator: Validator<unknown, T>, length: 3): Validator<unknown, [T, T, T]>;
function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: 3,
): MaybeAsyncValidator<unknown, [T, T, T]>;
// Typed overloads for lengths 1–10 preserve exact tuple types; longer tuples fall back to T[]
function tupleOf<T>(elementValidator: Validator<unknown, T>, length: number): Validator<unknown, T[]>;
function tupleOf<T>(
  elementValidator: MaybeAsyncValidator<unknown, T>,
  length: number,
): MaybeAsyncValidator<unknown, T[]>;
```

Validate a homogeneous tuple with a fixed length. All elements share the same type.

```typescript
const point3D = tupleOf(number(), 3); // [number, number, number]
```

#### `lazy`

```typescript
function lazy<I, O>(get: () => Validator<I, O>): Validator<I, O>;
function lazy<I, O>(get: () => MaybeAsyncValidator<I, O>): MaybeAsyncValidator<I, O>;
```

A validator that runs the validator `get` gives, with the value and the path it is given, and hands on its answer as it is: the library's way for a schema to name itself, as a list of itself, a member of a union of itself, or any part below it. A schema that names itself still needs its type written, as TypeScript can't infer a value that names itself in its own definition (TS7022); the fields that don't name it can be inferred with [`InferSchemaType`](#inferschematypev) (see [`object`](#object)).

```typescript
type Nested = string | number | boolean | null | Nested[];

const nested: Validator<unknown, Nested> = union([
  string(),
  number(),
  boolean(),
  nullable(),
  array(lazy(() => nested)),
]);

nested([1, ['a', [true]]]); // ok([1, ['a', [true]]])
nested([1, ['a', [{}]]]); // err([{ path: ['1', '1', '0'], message: 'Expected a string, a number, a boolean, null or an array' }])
```

`get` is never called as the validator is built, so it may name a schema built after it. It is called each time the validator runs, and each time it is asked what it is made of, which says `{ kind: 'wrapper', inner }` with what `get` gives then ([`partsOf`](#partsof)), as `object()` reads a getter in its record. A [`union`](#union) that has it as a member, or reaches it through `required()`, `optional()`, `emptyAsOptional()` or `chain()`, calls `get` to tell whether the value fits what it gives; one that has it as the field of an `object()` member calls `get` once at each check of the field, to tell whether what it gives takes only some values, and reads the value's property by them only where it does. So `get` can be called more than once in a run. `get` should give the same validator each time: a union built anew at each call is a new union each time, so one whose members overlap keeps no answer for the next to reach again, and the time doubles with each level of a value. A `get` that throws as the validator is asked makes it say nothing; one that throws as it runs throws out of the validator.

Through `lazy()`, a value costs time in proportion to its size at any depth, and one that fails also to the size of its list of errors, as through a getter in an object's record; through a function of your own, one that fails costs its size times its depth (see [`object`](#object)).

#### `isObjectRecord`

```typescript
function isObjectRecord(value: unknown): value is Record<string, unknown>;
```

Whether a value is a record, an object read by its own keys: a non-null object that is no list, whose type tag is `Object`, as `Object.prototype.toString` gives it. An object literal, what `JSON.parse` gives for `{…}`, an `Object.create(null)`, an instance of a class that sets no type tag of its own, Node's `process.env` and an object literal from another realm, such as an iframe or `node:vm`, are records. So is an object whose tag can't be read, such as a strict config object behind a Proxy that throws for a key it doesn't hold: it is read by its own keys.

A list is not, whatever its prototype or its tag was set to. Nor is a value with a type tag of its own: a `Date`, a `Map`, a `Set`, a `RegExp`, a typed array, a `FormData`, a `URLSearchParams`, an `Error`, a promise, `Math`, `JSON` or `arguments`. Nor is a `Blob`, a `File` among them, even where a DOM library such as happy-dom builds one without a tag of its own. happy-dom builds a `FormData` without a tag too, and there it is a record with no fields of its own: a test run under happy-dom that gives one to `object()` sees its fields missing, where Node and the browsers give `Expected an object`.

[`object`](#object), [`discriminatedUnion`](#discriminatedunion) and [`decodeResult`](#decoderesult) take a record only.

Every plain object ([`isPlainObject`](#isplainobject)) is a record.

The guard is meant for a value typed `unknown`. Given a value whose type is already an object type alias, such as an `InferSchemaType`, TypeScript takes the `false` branch for unreachable (`never`), though a list or a `Date` with those fields gets there when the code runs.

```typescript
isObjectRecord({ name: 'Ada' }); // true
isObjectRecord(new (class User {})()); // true
isObjectRecord([]); // false
isObjectRecord(new Date()); // false
isObjectRecord(new Map()); // false
```

#### `isPlainObject`

```typescript
function isPlainObject(value: unknown): value is Record<string, unknown>;
```

Whether a value is a plain object: a record ([`isObjectRecord`](#isobjectrecord)) whose prototype is `null` or a root object, meaning one whose own prototype is `null`. An object literal, an `Object.create(null)` and what `JSON.parse` gives for `{…}` are plain. So is a plain object from another realm: an iframe, `node:vm`, or a test runner reading JSON from Node's own `fetch`.

An instance of a class is a record, and is not plain. Neither is an object made with `Object.create(proto)`, unless `proto` is itself a root object, which is what another realm's `Object.prototype` is.

The guard is meant for a value typed `unknown`. Given a value whose type is already an object type alias, such as an `InferSchemaType`, TypeScript takes the `false` branch for unreachable (`never`), though an instance of a class with those fields gets there when the code runs.

```typescript
isPlainObject({ name: 'Ada' }); // true
isPlainObject(Object.create(null)); // true
isPlainObject([]); // false
isPlainObject(new Date()); // false
isPlainObject(new (class User {})()); // false
```

#### `isDate`

```typescript
function isDate(value: unknown): value is Date;
```

Whether a value is a `Date`, valid or not, as the `Date` in effect makes them (see [Date Constraints](#date-constraints)). With `Date` as the realm gives it, a `Date` from another realm, such as an iframe or `node:vm` makes, is one, told without running the value's own code, and a value that only inherits from `Date.prototype`, such as `Object.create(Date.prototype)`, is none. [`date`](#date) and [`parseDate`](#parsedate) tell a `Date` with it, and so does `@railway-ts/use-form`, for a date input's value and for `isDirty`.

```typescript
isDate(new Date()); // true
isDate(new Date('nope')); // true: an invalid date is a Date
isDate('2023-06-15'); // false
```

#### `timeOf`

```typescript
function timeOf(value: unknown): number;
```

The time of a `Date` ([`isDate`](#isdate)), as its `getTime()` gives it, or `NaN` for an invalid date and for anything that is no `Date`. A time past what a `Date` holds, ±8.64e15 ms, is `NaN` too, as a real `Date` holds it, so a test double that holds a time past it, such as `Infinity`, holds an invalid date. It reads with the `valueOf` of the dates the `Date` in effect makes: `Date.prototype.valueOf`, which runs none of the value's own code, so a subclass whose `getTime` says another time is read by the time it holds. The date validators read every time with it.

```typescript
timeOf(new Date('2023-06-15T00:00:00Z')); // 1686787200000
timeOf(new Date('nope')); // NaN
timeOf(1686787200000); // NaN: a number is no Date
```

#### `dayOf`

```typescript
function dayOf(value: unknown, options?: DayOptions): string | undefined;
function dayOf(value: unknown): string | undefined;
```

The day a `Date` ([`isDate`](#isdate)) stands for, as `YYYY-MM-DD`, or `undefined` for an invalid date and for anything that is no `Date`. A `Date` at exactly midnight UTC is that day, wherever it is read: the `Date` that `parseDate()` makes of `'2024-03-15'`, a date input's `valueAsDate`, and either of them back from JSON. Any other `Date` is a moment, and its day is the local one, in the time zone where the check runs: `new Date(2024, 2, 15)`, a date library's `toDate()`, or now. A moment that falls exactly on midnight UTC is read as that day, which west of UTC is the next one: see [Date Constraints](#date-constraints). Given a time zone, `options.timeZone`, a moment's day is read there instead, through `Intl`: a server reads the day the user picked of a moment a browser sent, such as a date picker's `toDate()`, with the user's time zone, the one it gives the checks that read a day (see [`DayOptions`](#dayoptions)). A name that isn't an IANA time zone `Intl` knows, or an offset, throws a `RangeError`, whatever the value. It has two signatures, the one with the value alone last: TypeScript infers from an overloaded function's last signature, as `flow()`, a wrapper or `Parameters` do, so a `dayOf` handed on has the type it had before it took a time zone, and `dates.map(dayOf)` and `dates.map(flow(dayOf, f))` type-check as before. At run time whatever is passed second is read as options: an index has no `timeZone`, so the day is read where it runs, but an object that has one, as some libraries pass a callback, is read as the zone. To hand on a `dayOf` that reads a day in a zone, write `(date) => dayOf(date, { timeZone })`. A year outside 0 to 9999 has its sign and six digits, as in `toISOString()`. It reads the time as [`timeOf`](#timeof) does, so it runs none of the value's own code: a `Date` with no prototype, a subclass that overrides `toISOString` and a mock of `toISOString` don't change it. A moment's local day is read from a date made of its time by the `Date` in effect, so a replacement that sets the time zone, as timezone-mock's does, sets it, and under one that makes no date of the time, or whose dates can't say their day, a moment's day is its UTC day. [`dateRange`](#daterange) and the day checks, [`todayOrFuture`](#todayorfuture), [`todayOrPast`](#todayorpast), [`beforeToday`](#beforetoday) and [`afterToday`](#aftertoday), compare days read the same way, and `@railway-ts/use-form` gives a date input its value with it.

```typescript
dayOf(new Date('2024-03-15')); // '2024-03-15', in every time zone
dayOf(new Date(2024, 2, 15)); // '2024-03-15', in every time zone
dayOf(new Date('2024-03-15T20:00:00Z')); // '2024-03-15' in Chicago, '2024-03-16' in Tokyo
dayOf(new Date('2024-03-14T15:00:00Z'), { timeZone: 'Asia/Tokyo' }); // '2024-03-15', wherever it runs
dayOf(new Date('nope')); // undefined
dayOf('2024-03-15'); // undefined: a string is no Date
```

### Field Modifiers

#### `required`

```typescript
function required<I, O>(validator: Validator<I, O>, message?: string): Validator<I | undefined | null, O>;
function required<I, O>(
  validator: MaybeAsyncValidator<I, O>,
  message?: string,
): MaybeAsyncValidator<I | undefined | null, O>;
```

Require a value to be defined (not null or undefined).

#### `optional`

```typescript
function optional<I, O>(validator: Validator<I, O>): Validator<I | undefined | null, O | undefined>;
function optional<I, O>(validator: MaybeAsyncValidator<I, O>): MaybeAsyncValidator<I | undefined | null, O | undefined>;
```

Allow null/undefined values. Returns `undefined` for missing values, otherwise applies the validator.

#### `nullable`

```typescript
function nullable(message?: string): Validator<unknown, null>;
```

Accept only `null` values. It wraps no validator: a value that may be null is a `union` with it.

```typescript
const deletedAt = union([date(), nullable()]); // Date | null
const address = union([object({ city: required(string()) }), nullable()]); // { city: string } | null
```

#### `emptyAsOptional`

```typescript
function emptyAsOptional<I, O>(validator: Validator<I, O>): Validator<I | undefined | null, O | undefined>;
function emptyAsOptional<I, O>(
  validator: MaybeAsyncValidator<I, O>,
): MaybeAsyncValidator<I | undefined | null, O | undefined>;
```

Treat an empty string, an empty array, an empty plain object ([`isPlainObject`](#isplainobject)), the `File` a blank file input sends, which has no name and no bytes, and an empty `FileList`, such as `input.files` of a blank file input, as optional (returns `undefined`). No other object is empty: a `Date`, a `File` someone chose, an empty one included, a `FileList` with a file in it, or a `Blob` goes to the validator.

#### `literal`

```typescript
function literal<T>(expectedValue: T, message?: string): Validator<unknown, T>;
```

Accept only an exact value match. Values compare as in [`oneOf`](#oneof): `NaN` matches `NaN`, and `0` and `-0` match each other. An object, an array or a function matches by reference, so only that very value passes. The default message is made when a value fails, and names a primitive, as `Value must be 'active'`. A record ([`isObjectRecord`](#isobjectrecord): a plain object, or an instance of a class that sets no type tag of its own) is named by the string `String` gives it then: `Value must be 'RED'` for a `Color` whose `toString` returns its name. A record that `String` can't convert, or whose string is empty or a type tag such as `[object Object]`, any other object (an array, a `Date`, a `URL`, an `Error`, a `RegExp`) and a function are named `the expected object` or `the expected function`. Naming a value never throws, so a failing value always gets its message.

```typescript
const validate = literal('active');
validate('active'); // ok("active")
validate('completed'); // err(...)
```

### Primitives

#### `string`

```typescript
function string(message?: string): Validator<unknown, string>;
```

Ensure the value is a string.

#### `number`

```typescript
function number(message?: string): Validator<unknown, number>;
```

Ensure the value is a number (not NaN).

#### `boolean`

```typescript
function boolean(message?: string): Validator<unknown, boolean>;
```

Ensure the value is a boolean.

#### `date`

```typescript
function date(message?: string): Validator<unknown, Date>;
```

Ensure the value is a valid Date object. A `Date` from another realm, such as an iframe or `node:vm`, is one. Its time is read without running the value's own code, and a value that only inherits from `Date.prototype`, such as `Object.create(Date.prototype)`, is none. A message given is used for every failure. With none, a value that is no `Date` fails with `'Must be a Date object'`, and an invalid date with `'Invalid Date'`.

#### `bigint`

```typescript
function bigint(message?: string): Validator<unknown, bigint>;
```

Ensure the value is a bigint.

### Parsers

Coerce untrusted input into typed values.

#### `parseNumber`

```typescript
function parseNumber(message?: string): Validator<unknown, number>;
```

Parse strings and numbers into numbers. `'25'` becomes `25`. `NaN` fails, as the string `'NaN'` does and as [`number`](#number) fails it, so a number input's `valueAsNumber` left empty fails. `Infinity` passes, as `number()` passes it: add [`finite`](#finite) to fail it.

#### `parseString`

```typescript
function parseString(message?: string): Validator<unknown, string>;
```

Coerce non-null/undefined values to strings. `12345` becomes `'12345'`. A value that `String` can't convert fails with the message instead of throwing: an object without a prototype, a `toString` that throws, or JSON such as `{"toString":1}`.

#### `parseBool`

```typescript
function parseBool(message?: string): Validator<unknown, boolean>;
```

Parse booleans, `0`/`1`, and strings like `'true'`/`'false'`, `'yes'`/`'no'`.

#### `parseBigInt`

```typescript
function parseBigInt(message?: string): Validator<unknown, bigint>;
```

Parse BigInt values, strings, and integer numbers into bigints. An empty or blank string fails, as [`parseNumber`](#parsenumber) fails one, though `BigInt()` reads it as `0n`. A message given is used for every failure, a number that is no integer included. With none, such a number, as `1.5`, `NaN` or `Infinity`, fails with `'Cannot convert non-integer number to BigInt'`, and anything else with `'Must be a valid BigInt'`.

#### `parseDate`

```typescript
function parseDate(message?: string): Validator<unknown, Date>;
```

Parse Date objects, date strings, and numeric timestamps into Date objects. A valid `Date`, one from another realm included, passes as it is, and an invalid one fails. A string passes only in these forms, read with calendar arithmetic, so the answer is the same in every engine and time zone:

- a day, `YYYY-MM-DD`, as a date input gives it: the `Date` of that day at midnight UTC, which the date checks read as that day everywhere (see [Date Constraints](#date-constraints));
- an ISO datetime, `YYYY-MM-DDTHH:mm`, with seconds and a fraction of them if any, and `Z` or `±HH:mm`, as JSON, dayjs, Luxon and Postgres's JSON write one, or `±HHmm`, as Python's `strftime('%z')`, PHP's `DATE_ISO8601` and `date +%z` write an offset: that moment. With no zone, as a `datetime-local` input gives it, it is local time where the check runs;
- a year of a sign and six digits in either, as `toISOString()` writes one outside 0 to 9999, such as `'+275760-09-13T00:00:00.000Z'`;
- what a `Date`'s `toString()` and `toUTCString()` write, as `String(date)` and an HTTP date give them, with the weekday its day falls on: that moment. The zone's name that `toString()` writes in brackets is the engine's own, in any language: V8 writes it in the locale, with brackets of its own in some, such as Hebrew's, and one in Wolof leaves a bracket open. So it is read as V8 and Safari's engine read it, as a comment that runs to the end of the text: anything in it is taken, at any depth of brackets, closed or not. Text after it once it closes, such as `'(a) GMT+0500 (b)'`, which Node reads as another day, fails.

Only `T` and `Z` in capitals, an hour to 23, and a minute and a second to 59. Any other text fails, since each engine reads it its own way, and some as another day than the one typed: a year or a month alone (`'2026'`, or `'2026-12'`, as a month input gives it), a space in place of the `T` (`'2026-12-14 19:30:00'`, as Postgres's text output and Python's `str()` write it), text around the date, a day the calendar doesn't have (`'2021-02-30'`, which Node reads as 2 March), and every typed or local form, such as `'12/14/2026'`, `'Dec 14, 2026'` or `'nope 1'`. Read those with a date library and pass the `Date`.

```typescript
parseDate()('2021-05-15'); // ok(Date): 2021-05-15T00:00:00.000Z
parseDate()('2021-05-15T10:00:00+05:30'); // ok(Date): 2021-05-15T04:30:00.000Z
parseDate()('Sat, 15 May 2021 10:00:00 GMT'); // ok(Date): 2021-05-15T10:00:00.000Z
parseDate()('2021-02-30'); // err: 'Must be a valid date'
parseDate()('May 15 2021'); // err: 'Must be a valid date'
```

#### `parseISODate`

```typescript
function parseISODate(message?: string): Validator<unknown, Date>;
```

Parse an ISO date (`YYYY-MM-DD`) into the Date of that day at midnight UTC, which the date checks read as that day in every time zone (see [Date Constraints](#date-constraints)). It also takes a datetime in the form [`parseISODateTime`](#parseisodatetime) takes whose moment is exactly midnight UTC and whose written date is that day, as JSON writes a day's `Date` (`'2021-05-15T00:00:00.000Z'`), so the values a form checked with it pass the same schema on its server. Midnight UTC written on the day before, west of UTC, fails, so a 7pm event in New York on the 14th (`'2021-05-14T19:00:00-05:00'`) is never read as the 15th. Any other datetime fails, and so does text before or after the day: read a moment, such as a timestamp a server sends, with [`parseISODateTime`](#parseisodatetime). A day a date library writes as local midnight with its offset east of UTC, such as `'2021-05-15T00:00:00+05:30'`, is 18:30 UTC on the 14th, so it fails: send a day as `YYYY-MM-DD`. It validates calendar correctness with calendar arithmetic, so its answer and its date are the same in every time zone.

#### `parseISODateTime`

```typescript
function parseISODateTime(message?: string): Validator<unknown, Date>;
```

Parse an ISO datetime that names its zone into the Date of that moment: `YYYY-MM-DDTHH:mm:ss`, a fraction of a second if any, and `Z` or `±HH:mm`, as JSON writes a `Date` (`'2021-05-15T10:00:00.000Z'`) and a server writes a timestamp (Postgres's JSON, as Supabase sends it, and Python's `isoformat()` write UTC as `'2021-05-15T10:00:00+00:00'`). It takes that full form only, with an uppercase `T` and `Z`: a timestamp without seconds (`'2021-05-15T10:00Z'`), with a space for the `T` (Python's `str()`, Postgres's text output), with a lowercase `t` or `z`, or with an offset written `+0000` or `+00` fails. [`parseDate`](#parsedate) reads a timestamp without seconds, and an offset written `+0000`. A datetime that names no zone, such as `'2021-05-15T10:00:00'`, fails: its moment would depend on where it is read. So does a day alone: read a day with [`parseISODate`](#parseisodate). A day written as a datetime is read as that moment: dayjs's `format()` and Luxon's `toISO()` write a picked day as local midnight with its offset, such as `'2024-03-15T00:00:00+05:30'` in India, which is 18:30 UTC on the 14th, the day before on a server in UTC. Send a day as `YYYY-MM-DD` and read it with [`parseISODate`](#parseisodate). It works the moment out with calendar arithmetic and makes the `Date` from that time, so its answer and its date are the same in every time zone. A fraction past the millisecond is cut off.

#### `parseJSON`

```typescript
function parseJSON(message?: string): Validator<unknown, unknown>;
```

Parse JSON strings into objects. Already-parsed objects pass through.

#### `parseURL`

```typescript
function parseURL(message?: string): Validator<unknown, URL>;
```

Parse string URLs into URL objects.

#### `parseEnum`

```typescript
function parseEnum<T extends Record<string, string | number>>(
  enumObject: T,
  message?: string,
): Validator<unknown, T[keyof T]>;
```

Parse input into TypeScript enum values: a member's value, or its name, gives the member's value. A string is a member's value, then a member's name, then a member's value as `String()` writes it, such as `'1'` for 1 or `'0.5'` for 0.5, then a member's name whatever its case. So of a numeric enum an empty or blank string fails, as a select left on an empty option gives one, and so does any other way to write a member's number, such as `' 1 '`, `'1.0'`, `'+1'` or `'0x1'`. Every member counts, whatever its name: a member named `'01'` or `200` is found by its value, or by its name as a string such as `'200'`, and the name of a numeric member such as `Half = 0.5` gives `0.5`. It gives the member's own value: `-0` gives the member `0`. The enum is read by the keys `Object.keys` gives, each time the validator runs, so a member added to it afterwards is found.

```typescript
enum Status {
  Pending = 'PENDING',
  Approved = 'APPROVED',
}
const validate = parseEnum(Status);
validate('pending'); // ok("PENDING")
```

### String Constraints

These check a value that is already a string, so they go after [`string`](#string) or [`parseString`](#parsestring) in a [`chain`](#chain): `required(chain(string(), email()))`.

#### `minLength`

```typescript
function minLength(min: number, message?: string): Validator<string>;
```

Ensure a string has at least `min` characters.

#### `maxLength`

```typescript
function maxLength(max: number, message?: string): Validator<string>;
```

Ensure a string has at most `max` characters.

#### `pattern`

```typescript
function pattern(regex: RegExp, message?: string): Validator<string>;
```

Ensure a string matches a regular expression.

#### `nonEmpty`

```typescript
function nonEmpty(message?: string): Validator<string>;
```

Ensure a string is not empty after trimming whitespace.

#### `email`

```typescript
function email(message?: string): Validator<string>;
```

Ensure a string is a valid email address.

#### `url`

```typescript
function url(message?: string): Validator<string>;
```

Ensure a string is a valid URL. Uses the WHATWG URL parser.

#### `phoneNumber`

```typescript
function phoneNumber(message?: string): Validator<string>;
```

Ensure a string is a valid phone number. Accepts international formats with `+`, spaces, dashes, and parentheses.

#### `uuid`

```typescript
function uuid(message?: string): Validator<string>;
```

Ensure a string is a valid RFC 4122 UUID.

#### `isoDate`

```typescript
function isoDate(message?: string): Validator<string>;
```

Ensure a string is a valid ISO 8601 date (`YYYY-MM-DD`). Validates both format and calendar correctness (rejects Feb 30, etc.), with calendar arithmetic: it makes no `Date`, so a test double of `Date` or a mock of one of its methods, such as `toISOString`, changes nothing.

#### `isoTime`

```typescript
function isoTime(message?: string): Validator<string>;
```

Ensure a string is a valid ISO 8601 / RFC 3339 time. Format: `HH:mm:ss[.fractional][Z|±HH:mm]`. Timezone is optional.

#### `isoDateTime`

```typescript
function isoDateTime(message?: string): Validator<string>;
```

Ensure a string is a valid ISO 8601 / RFC 3339 datetime. Format: `YYYY-MM-DDTHH:mm:ss[.fractional][Z|±HH:mm]`. Validates both date calendar correctness and time bounds. Its day is checked as [`isoDate`](#isodate) checks one, so no test double or mock of `Date` changes it. A datetime without seconds, or with an offset written `+0530`, fails: [`parseDate`](#parsedate) reads both.

#### `isoDuration`

```typescript
function isoDuration(message?: string): Validator<string>;
```

Ensure a string is a valid ISO 8601 duration (`PnYnMnDTnHnMnS` or `PnW`).

### Number Constraints

These check a value that is already a number, so they go after [`number`](#number) or [`parseNumber`](#parsenumber) in a [`chain`](#chain): `required(chain(parseNumber(), min(18)))`.

#### `min`

```typescript
function min(value: number, message?: string): Validator<number>;
```

Ensure a number is at least `value` (inclusive).

#### `max`

```typescript
function max(value: number, message?: string): Validator<number>;
```

Ensure a number is at most `value` (inclusive).

#### `between`

```typescript
function between(min: number, max: number, message?: string): Validator<number>;
```

Ensure a number is between `min` and `max` (inclusive).

#### `integer`

```typescript
function integer(message?: string): Validator<number>;
```

Ensure a number is an integer.

#### `positive`

```typescript
function positive(message?: string): Validator<number>;
```

Ensure a number is greater than zero.

#### `negative`

```typescript
function negative(message?: string): Validator<number>;
```

Ensure a number is less than zero.

#### `nonZero`

```typescript
function nonZero(message?: string): Validator<number>;
```

Ensure a number is not zero.

#### `divisibleBy`

```typescript
function divisibleBy(divisor: number, message?: string): Validator<number>;
```

Ensure a number is divisible by `divisor`.

#### `precision`

```typescript
function precision(maxDecimalPlaces: number, message?: string): Validator<number>;
```

Ensure a number has at most `maxDecimalPlaces` decimal places.

#### `finite`

```typescript
function finite(message?: string): Validator<number>;
```

Ensure a number is finite (not `Infinity` or `-Infinity`).

### Date Constraints

These check a value that is already a `Date`, so they go after [`date`](#date), [`parseDate`](#parsedate), [`parseISODate`](#parseisodate) or [`parseISODateTime`](#parseisodatetime) in a [`chain`](#chain): `required(chain(parseISODate(), beforeToday()))` for a day, `required(chain(parseISODateTime(), pastDate()))` for a moment.

`dateRange()` and the day checks, `todayOrFuture()`, `todayOrPast()`, `beforeToday()` and `afterToday()`, compare days, and read the day a `Date` stands for as [`dayOf`](#dayof) does. A `Date` at exactly midnight UTC is that day, in every time zone: `parseDate()` and `parseISODate()` make one of `'2024-03-15'`, and a date input's `valueAsDate` is one. Any other `Date` is a moment, such as `new Date(2024, 2, 15)` or `new Date()`, and its day is the local one, in the time zone where the check runs. So a moment's day depends on where the check runs: on a server in UTC, it is the UTC day. `dateRange()`, the day checks and `dayOf()` can be given the user's time zone to read a moment's day in, and the day checks today (see [`DayOptions`](#dayoptions)). On a server, give each of them the same time zone: one left without it reads the server's day, with no error.

The rule has one blind spot: a moment that falls exactly on midnight UTC is read as that day. West of UTC, midnight UTC is a local time on the day before: 7pm in New York in winter (8pm in summer), 6pm in Chicago in winter, 4pm in Los Angeles in winter. A date-and-time value at that time is read as the next day, so 7pm on 31 December in New York is outside `dateRange(new Date('2023-01-01'), new Date('2023-12-31'))`. Check a field that holds a date and a time with `pastDate()` and `futureDate()`, which compare moments, not with `dateRange()` or the day checks. Check a field that holds a day with the day checks, not with `pastDate()` and `futureDate()`: to them a day is the moment midnight UTC, so `pastDate()` takes tomorrow's date from 6pm in Chicago in winter, and today's from 9am in Tokyo. A date picker's value, such as a dayjs or Luxon date, goes in as the day it names: see use-form's recipe [Date Fields and Date Pickers](https://github.com/sakobu/railway-ts/blob/main/packages/use-form/docs/RECIPES.md#date-fields-and-date-pickers).

The `Date` in effect at each check decides what a date is, known by its `prototype`: no check calls it to learn that. Only as the schema module loads, and only when that `prototype` holds no date, as under a clock fake written as a plain function and installed before, is it called once, with `0`, to find the real `Date`. Every validator that checks or makes a date, these and `date()`, `parseDate()`, `parseISODate()` and `parseISODateTime()`, finds the constructor of its dates through the global `Date`'s `prototype`, again each time the global `Date` is another, and reads every time, now's included, with the `valueOf` their prototype held when they were found ([`timeOf`](#timeof)), which gives a date's time as `getTime` does. With `Date` as the realm gives it, a `Date` of any realm is a date, read without running its own code, with the `valueOf` taken as the schema module loads. Now, which `pastDate()`, `futureDate()` and the day checks read, is the date `new Date()` makes at each run. To read a moment's local day, `dateRange()` and the day checks make a date of its time with the constructor found, but one given a time zone reads it through `Intl` and makes none, and so does `dayOf()` given one; no other check calls `Date`. They read that day with the date's `getFullYear`, `getMonth` and `getDate`, as [`dayOf`](#dayof) does, and a time zone given needs none of them. Under a double that makes no date of a moment's time, or whose dates lack them or give `undefined` or `NaN` from them, a moment's day is its UTC day, as every `Date`'s was before 0.11.0, and the checks, `dayOf()` and `@railway-ts/use-form` read that day. No date is made for an invalid date or a value that is no `Date`, so under any double or mock the checks fail them, and `dayOf()` of them is `undefined`. A double that holds a time past what a `Date` holds, ±8.64e15 ms, holds an invalid date, as a real `Date` would: the checks fail it, `dateRange()` throws for it as a bound, and `dayOf()` of it is `undefined`. So a test double that replaces `Date`, installed before the import or after, works with the validators as it does for the code under test, and stops counting once it is removed. A clock fake that is a subclass, as Jest's, Vitest's and Sinon's are, or a plain function or a spy that returns a date, sets now and changes nothing else: a string or a timestamp still parses to the date it names, and a one-shot implementation, such as `mockImplementationOnce` sets, is left to the code under test unless a check against now runs first, or the schema module loads under it. A replacement that wraps a date of its own, as timezone-mock's does, makes what is a date while it is installed, read with its own `valueOf`, and the parsers make its dates. One whose prototype holds no date and that gives none leaves now unknown: every check against now fails, and none throws. A mock of `Date.now` or of `Date.prototype.getTime` changes nothing, and so does one of `Date.prototype.valueOf` set after the schema module loads. One of `valueOf` set before it loads is the `valueOf` it reads with: every date then reads as the mock says, and [`isDate`](#isdate) is true for any object the mock gives a time for, so `date()` and `parseDate()` take it, and so does `@railway-ts/use-form` for a date. A mock of another method of `Date.prototype`, such as `toISOString`, reaches the dates the validators make, as it did before. `isoDate()` and `isoDateTime()` make no date: they check a day with calendar arithmetic, so no double or mock changes what they take.

#### `dateRange`

```typescript
function dateRange(min: Date, max: Date, message?: string, options?: DayOptions): Validator<Date>;
```

Ensure a Date is on a day within a range, both days included. It compares days, read as [`dayOf`](#dayof) reads them: a `Date` at midnight UTC, such as `new Date('2023-12-31')`, is that day, and any other `Date` is a moment, whose day is the local one where the check runs. So the whole of the last day passes, but for the rule's blind spot: west of UTC, a moment at the local time that is midnight UTC, such as 7pm in New York in winter, is read as the next day (see [Date Constraints](#date-constraints)). Given a time zone, `options.timeZone`, it reads a moment's day, and each bound's, there instead: a server that checks a moment a browser sent gives it the user's time zone, the one it gives the day checks, so the value is one day to every check (see [`DayOptions`](#dayoptions)). A bound with a time of day stands for its day. An invalid date fails, and so does a value that is no `Date`, such as a timestamp or a date string. Each bound must be a valid `Date`: building it with one that isn't, such as `new Date('nope')`, throws a `TypeError`, with a message given or not. Then a name that isn't an IANA time zone `Intl` knows, or an offset, throws a `RangeError`. The bounds are read at each run, so a bound changed afterwards is the range then, and one made invalid fails every date. The default message is made when a value fails, and names the bounds' days as that run read them, or `Invalid Date` for a bound made invalid; it is given again while a run reads the same days.

```typescript
const in2023 = dateRange(new Date('2023-01-01'), new Date('2023-12-31'));
in2023(new Date('2023-12-31')); // ok(Date)
in2023(new Date(2023, 11, 31, 18, 30)); // ok(Date): 6:30pm on the last day, where the check runs
in2023(new Date('2024-01-01')); // err: 'Must be between 2023-01-01 and 2023-12-31'

// On a server, with the user's time zone: a date picker's 1 January, midnight in Tokyo, still 2022 in UTC
const inTokyo = dateRange(new Date('2023-01-01'), new Date('2023-12-31'), undefined, { timeZone: 'Asia/Tokyo' });
inTokyo(new Date('2022-12-31T15:00:00Z')); // ok(Date), wherever it runs
```

#### `pastDate`

```typescript
function pastDate(message?: string): Validator<Date>;
```

Ensure a Date is in the past. It compares moments, for a field with a time of day. To it a day, such as `parseDate()` makes of `'2024-03-15'`, is the moment midnight UTC, so it takes tomorrow's date from 6pm in Chicago in winter: check a field that holds a day with [`todayOrPast`](#todayorpast) or [`beforeToday`](#beforetoday). An invalid date fails, and so does a value that is no `Date`, such as a timestamp or a date string.

#### `futureDate`

```typescript
function futureDate(message?: string): Validator<Date>;
```

Ensure a Date is in the future. It compares moments, for a field with a time of day. To it a day, such as `parseDate()` makes of `'2024-03-15'`, is the moment midnight UTC, so it takes today's date until 9am in Tokyo: check a field that holds a day with [`todayOrFuture`](#todayorfuture) or [`afterToday`](#aftertoday). An invalid date fails, and so does a value that is no `Date`, such as a timestamp or a date string.

#### `todayOrFuture`

```typescript
function todayOrFuture(message?: string, options?: DayOptions): Validator<Date>;
```

Ensure a Date is on today or a later day. It compares days, read as [`dayOf`](#dayof) reads them, so `chain(parseDate(), todayOrFuture())` takes today's date in every time zone. West of UTC, a moment at the local time that is midnight UTC, such as 7pm in New York in winter, is read as the next day, so 7pm yesterday passes as today (see [Date Constraints](#date-constraints)). Today is the local date of now, read at each run, so a validator built before midnight takes only the new day after it. Local means where the check runs, or in the IANA time zone `timeZone` when it is given: today is the date there, and a moment counts as its day there. Any other `timeZone` throws a `RangeError` as the validator is built: see [`DayOptions`](#dayoptions) for which names it takes. An invalid date fails, and so does a value that is no `Date`, such as a timestamp or a date string.

A server that checks what a browser sent has a today of its own: on a server in UTC it is already tomorrow from 6pm in Chicago in winter. Build its check with the user's time zone, which the browser reads with `Intl.DateTimeFormat().resolvedOptions().timeZone`: see the recipe [Today on a Server](./RECIPES.md#today-on-a-server), which also covers a zone the client made up. Give [`dateRange`](#daterange) and [`dayOf`](#dayof) the same time zone: one left without it reads a moment's day where the server runs, with no error. A day sent as a day, as a date input gives it, is that day to every check, with a time zone or without.

```typescript
todayOrFuture()(new Date()); // ok(Date)
todayOrFuture(undefined, { timeZone: 'America/Chicago' })(new Date('2024-03-15')); // ok(Date) through 15 March 2024 in Chicago
```

#### `todayOrPast`

```typescript
function todayOrPast(message?: string, options?: DayOptions): Validator<Date>;
```

Ensure a Date is on today or an earlier day, as a birth date is. It compares days as [`todayOrFuture`](#todayorfuture) does, so `chain(parseDate(), todayOrPast())` takes today's date and fails tomorrow's in every time zone, at any hour, where `pastDate()` takes tomorrow's date from 6pm in Chicago in winter. Today, a moment's day and `timeZone` are as for `todayOrFuture()`. An invalid date fails, and so does a value that is no `Date`. The default message is `'Must be today or a past date'`.

#### `beforeToday`

```typescript
function beforeToday(message?: string, options?: DayOptions): Validator<Date>;
```

Ensure a Date is on a day before today. It compares days as [`todayOrFuture`](#todayorfuture) does, so `chain(parseDate(), beforeToday())` fails today's date and later ones in every time zone, at any hour. Today, a moment's day and `timeZone` are as for `todayOrFuture()`. An invalid date fails, and so does a value that is no `Date`. The default message is `'Must be a date before today'`.

#### `afterToday`

```typescript
function afterToday(message?: string, options?: DayOptions): Validator<Date>;
```

Ensure a Date is on a day after today. It compares days as [`todayOrFuture`](#todayorfuture) does, so `chain(parseDate(), afterToday())` fails today's date and earlier ones in every time zone, at any hour, where `futureDate()` takes today's date until 9am in Tokyo. Today, a moment's day and `timeZone` are as for `todayOrFuture()`. An invalid date fails, and so does a value that is no `Date`. The default message is `'Must be a date after today'`.

```typescript
// On 15 March 2024, in every time zone, at any hour
todayOrPast()(new Date('2024-03-15')); // ok(Date)
beforeToday()(new Date('2024-03-15')); // err: 'Must be a date before today'
afterToday()(new Date('2024-03-16')); // ok(Date)
```

### Boolean Constraints

#### `matches`

```typescript
function matches(expected: boolean, message?: string): Validator<boolean>;
```

Ensure a boolean matches the expected value.

### Array Constraints

These check a value that is already an array, so they go after [`array`](#array) in a [`chain`](#chain): `required(chain(array(string()), minItems(1)))`.

#### `minItems`

```typescript
function minItems<T>(min: number, message?: string): Validator<T[], T[]>;
```

Ensure an array has at least `min` items.

#### `maxItems`

```typescript
function maxItems<T>(max: number, message?: string): Validator<T[], T[]>;
```

Ensure an array has at most `max` items.

#### `notEmpty`

```typescript
function notEmpty<T>(message?: string): Validator<T[], T[]>;
```

Ensure an array is not empty.

#### `unique`

```typescript
function unique<T>(message?: string, keyExtractor?: undefined): Validator<T[], T[]>;
function unique<T, K>(
  message: string | undefined,
  keyExtractor: ((item: T) => K) | undefined,
): Validator<T[], T[]> | MaybeAsyncValidator<T[], T[]>; // MaybeAsyncValidator when a thenable fits K
```

Ensure all array elements are unique. Optional `keyExtractor` for comparing objects. A key may answer later, such as a hash from `crypto.subtle.digest`: every key from it on is read, and the list is checked in index order once they settle, so the duplicate reported is the one sync keys would give, and the validator gives a native promise of the `Result`. The types say so: the validator is a `MaybeAsyncValidator` when the key's type fits a thenable (a promise, `unknown`, `object`), and a `Validator` otherwise, a key typed `any` included, as `any` is read by every helper. With the item's type given and the key's left out (`unique<Item>(…)`), TypeScript infers no key type, so a primitive key is read now and any other may answer later. Without `keyExtractor`, each item is its own key, compared as it is.

```typescript
unique<{ id: number }>('Duplicate ID', (item) => item.id);
unique('Duplicate file', async (file: File) => hex(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())));
```

### Enums

#### `stringEnum`

```typescript
function stringEnum<T extends string>(allowedValues: T[], message?: string): Validator<unknown, T>;
```

Validate that a value is a string and one of the allowed values. Combines `string()` + membership check. A message given is used for every failure, a value that is no string included. With none, a value that is no string fails with `'Value must be a string'`, and a string that isn't allowed with `'Value must be one of: '` and the allowed values, made as [`oneOf`](#oneof) makes it: from the list as it is when the value fails, each value once, or `No value is allowed` for an empty list. The list is read each time the validator runs. Building it with anything but a list, such as a string, throws a `TypeError`.

#### `enumValue`

```typescript
function enumValue<T extends Record<string, string | number>>(
  enumObject: T,
  message?: string,
  excludedValues?: T[keyof T][],
): Validator<unknown, T[keyof T]>;
```

Validate against a TypeScript enum's values. Of a numeric enum it takes the values only: a name, such as `'Low'` of `enum Level { Low }`, fails, as [`parseEnum`](#parseenum) reads the enum, and the default message lists the values only. Every member counts, whatever its name, such as `'01'` or `200`. It gives the member's own value, as `parseEnum` does: `-0` gives the member `0`. Supports excluding specific values. The enum is read by the keys `Object.keys` gives, each time the validator runs, so a member added to it afterwards passes. The default message is made when a value fails, and lists the values that pass then, each once: an excluded value is left out, and so is a second member with the same value. With every value excluded, it is `No value is allowed`. It is given again while a later failure finds the same enum and excluded values.

#### `oneOf`

```typescript
function oneOf<T>(allowedValues: T[], message?: string): Validator<T>;
```

Ensure a value is one of the allowed values. Values compare as `includes` compares them: `NaN` matches `NaN`, and `0` and `-0` match each other. An object, an array or a function matches by reference. The list is read each time the validator runs, so a value added to it afterwards passes, and one taken out fails. The default message is made when a value fails, from the list as it is then, and given again while a later failure finds the list holding the same values, when every value is a primitive, so failing values share one message: it names each allowed value once, as `includes` matches them, as [`literal`](#literal) names it, without quotes, and a hole in the list as `undefined`: `Value must be one of: pending, approved`. For an empty list it is `No value is allowed`. Building it with anything but a list, such as a string, throws a `TypeError`. Naming the values never throws, so a failing value always gets its message.

### Unions

#### `union`

```typescript
function union<I, O1, O2>(
  validators: [Validator<I, O1>, Validator<I, O2>],
  options?: UnionOptions,
): Validator<I, O1 | O2>;
```

Try validators in order, and return the first success. Supports up to 5 typed variants, plus a generic fallback. Async-aware. Its options are a [`UnionOptions`](#unionoptions).

```typescript
const shape = union([
  object({ kind: literal('circle'), radius: number() }),
  object({ kind: literal('square'), side: number() }),
]);
shape({ kind: 'square', side: 2 }); // ok({ kind: 'square', side: 2 })
shape({ kind: 'circle', radius: 'big' }); // err([{ path: ['radius'], message: 'Must be a number' }])
shape({ kind: 'triangle' }); // err([{ path: ['kind'], message: 'Value must be one of: circle, square' }])
shape('circle'); // err([{ path: [], message: 'Expected an object' }])

const id = union([string(), number()]);
id('hello'); // ok("hello")
id(42); // ok(42)
id(true); // err([{ path: [], message: 'Expected a string or a number' }])
```

**Which members a value fits.** A union comes to its members in order, and sets aside each that the value certainly fails, by what the member says it takes ([`partsOf`](#partsof)):

- a check of one value that takes another kind, such as `string()` for a number, or `number()` for `NaN`, or that takes only some values the value isn't, such as `literal('a')` for `'b'`;
- an `object()` or a `discriminatedUnion()` for a value that is no record ([`isObjectRecord`](#isobjectrecord)), and an `array()`, `tuple()` or `tupleOf()` for a value that is no array;
- an `object()` whose field takes only some values that the value's own property there, `undefined` when it has none, isn't one of: the first such field in the schema's order. A field takes only some values when its validator reads fixed values, every value it takes being one of them but those it takes itself: a `literal()`, `matches()`, `oneOf()` or `stringEnum()`; a `union()` whose members all do; `lazy()` whose `get` gives one; a `chain()` or `chainAsync()` whose leading kind checks lead to one; and `required()`, `optional()` or `emptyAsOptional()` of one. It is read as a member is (below): `optional()` takes a missing property, and `emptyAsOptional()` an empty one too, and `required()` refuses a missing one. So `union([object({ kind: union([literal('a'), literal('b')]) }), object({ kind: literal('c') })])` given `{ kind: 'z' }` gives `kind: Value must be one of: a, b, c`, and so does `{}` with `kind: required(union([literal('a'), literal('b')]))` as the first `kind`; with `kind: chain(string(), literal('a'))` there, `{ kind: 5 }` gives `kind: Expected a string or 'c'`. A union at the field is set aside there as its members, and says its own `message` and `errorPrefix` there as a union member does ([`UnionOptions`](#unionoptions));
- a `discriminatedUnion()` at its field, for a record whose own tag names no variant, is missing or is no string, as it reads the tag: it expects its variants there, so the union names them beside what its other members take there;
- a `union()` whose members are all set aside, which it tries to tell, and which runs none of them then;
- `lazy()` as what its `get` gives is set aside;
- `chain()` and `chainAsync()` as their leading `string()`, `number()`, `boolean()` and `bigint()` checks are, each for a value not of its kind, and then as the step after them is: such a check hands on every value of its kind as it is, so `chain(string(), literal('a'))` is set aside for `'b'`, expecting `'a'`. A parser that says a kind, such as `parseISODate()`, hands on another value, and a chain is not read past it;
- `required()`, `optional()` and `emptyAsOptional()`, for a value they hand their validator, as it is; and `required()` for `null` or `undefined`, which it refuses, when its validator reads fixed values that don't hold it: it expects them. Alone at its place it says its own message (`Field is required`, or yours); beside members that expect something else, the union says what each expects in its place, at a member as at a field, so `union([required(literal('a'), 'Pick one'), number()])` given `undefined` gives `Expected 'a' or a number`, where 0.17.1 gave `Pick one` and `Must be a number`. `union(members, { message })` sets a message of your own.

Any other member is tried: `when()`, `whenAsync()`, a check that says no kind, such as `parseNumber()`, or nothing, such as `minLength()` or `refine()`, a validator of your own, one [`withParts`](#withparts) gave, whatever its parts say, a validator of another copy of the package, and a `Proxy` around one. A member set aside would fail, so the union passes the values it passed before, with the same output. The first member tried that passes is the answer, and no member after it is tried.

A member set aside doesn't run for that value: its predicates, transforms and getters don't run, and a union whose async members are all set aside answers at once. To tell, the union runs no getter of a member's record, nor of a `discriminatedUnion()`'s map: a field held through a getter is passed over unread, and a variant held through one counts as a variant. It reads which fields of an `object()`'s record hold their validator as data again only when the keys `Object.keys` gives of the record change, so a field redefined from data to a getter under the same keys has its getter run by that check. It reads the value's own property only under a field that takes only some values, and the member it tries reads it again: a getter there runs once more. Under any other field it reads no property, so no getter of the value runs there for it: a field of `union([string(), number()])`, of `lazy(() => object(…))`, of `when()`, of a validator [`withParts`](#withparts) gave, whatever its parts say, or of your own. Whether a field's validator takes only some values is read at each check, as the union reads what the validator holds: a union's members as it reads them as it runs, up to the first that doesn't, and what `lazy()`'s `get` gives, `get` called once to tell. A member whose record or property throws as it is read is tried, and throws as it does, and a `get` that throws there is called again at the next check.

**What a failure reports.**

- **Some members fit, and all fail:** their errors, each once, in the order the union tried them, or only the first's with `collectAllErrors: false`. Members set aside add nothing.
- **No member fits:** one error for each place, so a form shows it whole. The places are the fields members were set aside at, in member order, when there is one, and of those the fields of the members set aside after the most fields of fixed values the value matched, all of them on a tie, so a field the value got right for the member it is meant for gets no error; members set aside by kind or by value add nothing then. Else the union's own path. A member that is a union whose members are all set aside counts as its members, and says its own `message` and `errorPrefix` as a check says its own message ([`UnionOptions`](#unionoptions)). A card-or-bank union given `{ method: 'card', network: 'amex' }` gives `network: Value must be one of: visa, mc` alone, as [`discriminatedUnion`](#discriminatedunion) does; given `{ method: 'cash' }`, which matches no member's first tag, `method: Value must be one of: card, bank`. Where one check set members aside at a place, or several that expected the same, the place says that check's message, its own or its default. Where they expected different things: when each expected fixed values, the message [`oneOf`](#oneof) gives for them (`Value must be one of: circle, square`); else `Expected ` and what each takes, in member order, each once, a kind by its noun (`a string`, `a number`, `a boolean`, `a bigint`, `null`, `a Date`, `an object`, `an array`) and a value as [`literal`](#literal) names it, joined by commas and a last `or` (`Expected 'auto' or a number`). Members' own messages are not joined. `message`, when given, is what each place says. `collectAllErrors` has no effect here.

`errorPrefix` goes before every error the union reports. With `abortEarly`, the first error of the list.

**What it costs, and what it may skip.** In one run, a call of [`validate`](#validate), [`validateAndFormatResult`](#validateandformatresult), [`is`](#is), a Standard Schema's `validate`, or of the union itself outside them, while a union tries a member that could reach a part of the value (any member but a check of one value), and a later member fits the value too, the unions below keep their answers: one reached again there for the same object at the same path gives the answer it gave, and doesn't try its members again. So a union may skip checking again a part of a value that another of its members already checked, and members that overlap check each part once. A union whose members take different fixed values, as a tree's tagged nodes do, keeps nothing. A value then costs time in proportion to its size, and one that fails also to the size of its list of errors, each error with its whole path, which is at most 500 keys: at any depth, for a schema of the library's validators, one that names itself through [`lazy`](#lazy) or a getter included (see [`object`](#object)). Validators, predicates, transforms and getters don't change what they are given or what they hand on ([Schema](#schema)), so a part checked once gives the answer it would give again. Each error keeps the place it was first listed at, in the order the union tried its members, so `abortEarly` gives the error a full validation lists first. Runs at the same time keep their answers apart, and a run's answers go when it ends. A value that is no object or function is tried each time. A union built anew each time it is read, as by a getter that returns `union([...])`, is a new union each time: build it once and name it. A validator of your own that calls a union after an `await` starts a new run.

The list is read by its indexes, from 0 while the index is below its length, which is read again before each index: no method of the list is called. It is read each time the union runs, as the union comes to each member, and each time it is asked what it is made of ([`partsOf`](#partsof)), never as it is built. A union above that tells whether the value fits this one without trying it, as it looks ahead or through `chain()`, reads it then too, up to the first member the value fits. Where every member has a tag of its own in one field, [`discriminatedUnion`](#discriminatedunion) picks one by that field and tries no other, which is faster for many variants.

#### `discriminatedUnion`

```typescript
function discriminatedUnion<const M extends Record<string, Validator<unknown, unknown>>>(
  discriminantField: string,
  validatorMap: M,
  fallbackMessage?: string,
): Validator<unknown, ValidatorMapOutput<M>>;
function discriminatedUnion<const M extends Record<string, MaybeAsyncValidator<unknown, unknown>>>(
  discriminantField: string,
  validatorMap: M,
  fallbackMessage?: string,
): MaybeAsyncValidator<unknown, ValidatorMapOutput<M>>;
```

Select a validator based on a discriminant field's value. More efficient than `union` for tagged objects. The value must be a record, as for [`object`](#object): any other fails with `Expected an object`. The discriminant is read from the input's own properties, as `object` reads its fields, and its value must be one of the map's own keys.

```typescript
const content = discriminatedUnion('type', {
  text: object({ type: required(literal('text')), content: required(string()) }),
  image: object({ type: required(literal('image')), url: required(string()) }),
});
content({ type: 'text', content: 'hello' }); // ok({ type: 'text', content: 'hello' })
content({ type: 'video' }); // err([{ path: ['type'], message: 'Value must be one of: text, image' }])
```

Its variants are the keys `Object.keys` gives of the map, as an object's fields are. A record whose discriminant field holds any other value, an `Object.prototype` name like `'toString'` included, or no string, or that has no such field of its own, fails at that field with the message [`union`](#union) gives where its members take only some values there: the variants as [`oneOf`](#oneof) names its values, `Value must be one of: text, image`, made when a value fails, from the map as it is then. `fallbackMessage`, when given, is the message in its place, as given, for a tag that names no variant, is missing or is no string alike. The map is read as [`object`](#object) reads its record: each time the union runs, and each time it is asked what it is made of, never as it is built, so a variant can name the union through a getter. A key of the map whose entry is `undefined`, `null` or otherwise falsy is no variant: its value fails as any other key's does, and it is not among the variants the union says it has; a data entry that is falsy is not in the message either. The message names a variant held through a getter without running the getter, so a value that fails runs no getter of the map but the one its discriminant names. Which entries are held through a getter is read again only when the keys `Object.keys` gives of the map change, as `object()` reads its record's, so an entry redefined from data to a getter under the same keys has its getter run as a failing value's message is made.

As a member of a [`union`](#union), it is set aside at its field for a record whose tag names no variant, is missing or is no string, expecting its variants there, so the union names them beside what its other members take there: `union([object({ type: literal('a') }), discriminatedUnion('type', { b, c })])` given `{ type: 'z' }` gives `type: Value must be one of: a, b, c`. The union tells it without running a getter of the map: a key held through a getter names a variant.

### Combinators

#### `chain`

```typescript
function chain<A, B>(v1: Validator<A, B>): Validator<A, B>;
function chain<A, B, C>(v1: Validator<A, B>, v2: Validator<B, C>): Validator<A, C>;
// ... up to 10 validators
// The same with MaybeAsyncValidator steps, giving a MaybeAsyncValidator
function chain<A, B, C>(v1: MaybeAsyncValidator<A, B>, v2: MaybeAsyncValidator<B, C>): MaybeAsyncValidator<A, C>;
```

Compose validators in sequence. Each output feeds into the next. Short-circuits on first error. A step may answer later, as [`MaybeAsyncValidator`](#maybeasyncvalidatori-o) says: the chain waits for it and goes on with the next step, and then gives a native promise of the `Result`. While every step answers now, it answers now.

```typescript
const validate = chain(string(), nonEmpty(), minLength(8));
validate('password123'); // ok("password123")
```

#### `chainAsync`

```typescript
function chainAsync<A, B>(v1: MaybeAsyncValidator<A, B>): AsyncValidator<A, B>;
function chainAsync<A, B, C>(v1: MaybeAsyncValidator<A, B>, v2: MaybeAsyncValidator<B, C>): AsyncValidator<A, C>;
// ... up to 10 validators
```

Like `chain`, but always returns an `AsyncValidator`: a promise, even when every step answers now.

```typescript
const validate = chainAsync(
  string(),
  email(),
  refineAsync(async (e) => !(await db.users.exists({ email: e })), 'Taken'),
);
```

#### `transform`

```typescript
function transform<I, O>(transformer: (value: I) => O): Validator<I, O>;
```

Create a validator that transforms a value during validation.

```typescript
const normalize = chain(
  string(),
  email(),
  transform((s) => s.toLowerCase()),
);
```

#### `refine`

```typescript
function refine<T>(predicate: (value: T) => boolean, message?: string): Validator<T, T>;
function refine<T>(
  predicate: (value: T) => boolean | PromiseLike<boolean>,
  message?: string,
): MaybeAsyncValidator<T, T>;
```

Create a validator with a custom predicate. A predicate may answer later, such as a lookup: the validator then gives a native promise of the `Result`.

```typescript
const isEven = refine<number>((n) => n % 2 === 0, 'Must be even');
```

#### `refineAsync`

```typescript
function refineAsync<T>(predicate: (value: T) => Promise<boolean>, message?: string): AsyncValidator<T, T>;
```

Like `refine` given an async predicate, but always returns an `AsyncValidator`. Use for database lookups, API checks, etc.

### Cross-Field Validation

#### `refineAt`

```typescript
function refineAt<T>(targetPath: string | string[], predicate: (value: T) => boolean, message: string): Validator<T, T>;
function refineAt<T>(
  targetPath: string | string[],
  predicate: (value: T) => boolean | PromiseLike<boolean>,
  message: string,
): MaybeAsyncValidator<T, T>;
```

Validate across fields, attaching the error to a specific field path. Receives the entire parent object. A predicate may answer later, as for [`refine`](#refine).

```typescript
const validate = chain(
  object({ password: required(string()), confirm: required(string()) }),
  refineAt('confirm', (d) => d.password === d.confirm, 'Passwords must match'),
);
```

#### `refineAtAsync`

```typescript
function refineAtAsync<T>(
  targetPath: string | string[],
  predicate: (value: T) => Promise<boolean>,
  message: string,
): AsyncValidator<T, T>;
```

Like `refineAt` given an async predicate, but always returns an `AsyncValidator`.

```typescript
const validate = chainAsync(
  object({ username: required(string()) }),
  refineAtAsync('username', async (d) => !(await db.users.exists({ username: d.username })), 'Taken'),
);
```

### Conditional Validation

#### `when`

```typescript
function when<T>(
  predicate: (data: T) => boolean,
  thenValidator: Validator<T, T>,
  elseValidator?: Validator<T, T>,
): Validator<T, T>;
function when<T>(
  predicate: (data: T) => boolean | PromiseLike<boolean>,
  thenValidator: MaybeAsyncValidator<T, T>,
  elseValidator?: MaybeAsyncValidator<T, T>,
): MaybeAsyncValidator<T, T>;
```

Apply different validators based on a runtime predicate. When the predicate returns `true`, `thenValidator` runs. When `false`, `elseValidator` runs (if provided), otherwise the value passes through unchanged. The predicate may answer later, and a branch may be a validator that answers later: `when` picks the branch once the predicate settles and hands on the branch's answer as it is.

```typescript
const validate = chain(
  object({
    contactMethod: required(stringEnum(['email', 'phone'] as const)),
    email: required(string()),
    phone: required(string()),
  }),
  when<FormData>(
    (d) => d.contactMethod === 'email',
    refineAt('email', (d) => d.email.includes('@'), 'Valid email required'),
    refineAt('phone', (d) => d.phone.length >= 10, 'Phone must be at least 10 digits'),
  ),
);
```

#### `whenAsync`

```typescript
function whenAsync<T>(
  predicate: (data: T) => boolean | PromiseLike<boolean>,
  thenValidator: MaybeAsyncValidator<T, T>,
  elseValidator?: MaybeAsyncValidator<T, T>,
): AsyncValidator<T, T>;
```

Like `when`, but always returns an `AsyncValidator`. Use when the predicate or the branch validators involve async operations (database checks, API calls, etc.).

```typescript
const validate = chainAsync(
  object({ role: required(string()), license: required(string()) }),
  whenAsync<StaffForm>(
    (d) => d.role === 'doctor',
    refineAtAsync('license', async (d) => await verifyMedicalLicense(d.license), 'Invalid license'),
  ),
);
```

### Validation & Formatting

#### `validate`

```typescript
function validate<T>(value: unknown, validator: Validator<unknown, T>): Result<T, ValidationError[]>;
function validate<T>(
  value: unknown,
  validator: Validator<unknown, T>,
  path: string[] | undefined,
): Result<T, ValidationError[]>;
function validate<T>(
  value: unknown,
  validator: Validator<unknown, T>,
  options: ValidateOptions | undefined,
): Result<T, ValidationError[]>;
function validate<T>(
  value: unknown,
  validator: Validator<unknown, T>,
  path: string[] | undefined,
  options: ValidateOptions | undefined,
): Result<T, ValidationError[]>;
// MaybeAsync overloads mirror the above, returning Result | Promise<Result>
```

Run a validator against a value. Returns sync when the validator is sync.

Pass `{ abortEarly: true }` to get only the first error, the one a full validation lists first ([`ValidateOptions`](#validateoptions)). The third argument can be either a base `path` (string array) for error reporting, or an options object. When both are needed, pass `path` third and `options` fourth.

#### `is`

```typescript
function is(value: unknown, validator: Validator<unknown, unknown>): boolean;
function is(value: unknown, validator: MaybeAsyncValidator<unknown, unknown>): boolean | Promise<boolean>;
```

Check if a value passes validation. Returns `true` if valid, `false` if not. Shorthand for `isOk(validate(value, validator))`.

Uses `abortEarly` internally for efficiency: validators stop at the first failure where they can. Returns a `Promise<boolean>` when given an async validator.

```typescript
is('hello', string()); // true
is(42, string()); // false
await is('dave', asyncValidator); // true (async)
```

#### `validateAndFormatResult`

```typescript
function validateAndFormatResult<T>(
  input: unknown,
  schema: Validator<unknown, T>,
  options?: ValidateOptions,
): ValidationResult<T>;
function validateAndFormatResult<T>(
  input: unknown,
  schema: MaybeAsyncValidator<unknown, T>,
  options?: ValidateOptions,
): ValidationResult<T> | Promise<ValidationResult<T>>;
```

Validate and format in one call. Returns `{ valid: true, data }` or `{ valid: false, errors }`.

Pass `{ abortEarly: true }` as the third argument to get only the first error, as [`validate`](#validate) gives it.

#### `formatErrors`

```typescript
function formatErrors(errors: ValidationError[]): Record<string, string>;
```

Convert validation errors to a flat object. Array paths use bracket notation. Each path is a key of the object's own, one named `__proto__` included.

```typescript
formatErrors([
  { path: ['name'], message: 'Required' },
  { path: ['items', '1'], message: 'Invalid' },
]);
// { name: 'Required', 'items[1]': 'Invalid' }
```

#### `decodeResult`

```typescript
function decodeResult<T>(
  value: unknown,
  schema: Validator<unknown, T>,
  message?: string, // default 'Unexpected response'
): Result<T, ValidationError[]>;
```

Read a `Result` that crossed the wire as JSON back into a typed `Result`, with no cast. A `Result` serializes to `{ ok: true, value }` or `{ ok: false, error }`, so the server sends it as is:

- `{ ok: true, value }`, where `schema` accepts `value`: `ok` with the parsed value.
- `{ ok: false, error }`, where `error` is a non-empty `ValidationError[]`: `err` with those errors, keeping only `path` and `message` from each.
- Anything else, such as a value that is no record ([`isObjectRecord`](#isobjectrecord)), an error page's JSON or a value `schema` rejects: one error at path `[]` with `message`. Its `cause` lists why, with paths into the response, for example `[{ path: ['value', 'createdAt'], message: 'Must be a Date object' }]`.

```typescript
// shared
import * as S from '@railway-ts/pipelines/schema';

// Non-strict, so the server can add fields without breaking clients that don't know them yet
export const createdUser = S.object({ id: S.required(S.string()) }, { strict: false });

// server: result is a Result<{ id: string }, S.ValidationError[]>
return Response.json(result, { status: result.ok ? 201 : 422 });

// client
const res = await fetch('/api/signup', { method: 'POST', body: JSON.stringify(values) });
const decoded = S.decodeResult(await res.json(), createdUser); // Result<{ id: string }, S.ValidationError[]>
```

- The status code isn't read: the body says whether it's `ok`.
- A body that isn't JSON makes `res.json()` throw before `decodeResult` runs. use-form's `handleSubmit` turns that throw into its generic submit error.
- With use-form, the form shows only the message. To see why a response was rejected, log the `err`'s `cause`.
- Write each `S.object` in a response schema with `{ strict: false }`. A strict one rejects any field the server adds later, so every reply becomes "Unexpected response", even when the request succeeded. Non-strict still outputs only the declared keys.
- JSON sends a `Date` as an ISO string, so use `S.parseISODateTime()` for dates in response schemas, not `S.date()`. A day, sent as `YYYY-MM-DD` or as its `Date`'s JSON (`'…T00:00:00.000Z'`), goes through `S.parseISODate()`.

#### `ROOT_ERROR_KEY`

```typescript
const ROOT_ERROR_KEY = '_root';
```

The key used in formatted errors for root-level validation errors (empty path).

### Standard Schema

#### `toStandardSchema`

```typescript
function toStandardSchema<O>(validator: Validator<unknown, O>): StandardSchemaV1<unknown, O>;
function toStandardSchema<O>(validator: MaybeAsyncValidator<unknown, O>): StandardSchemaV1<unknown, O>;
```

Wrap a validator as a Standard Schema v1 object for interop with tRPC, TanStack Form, React Hook Form, and other consumers. Its `validate()` never throws, and the promise it returns for an async validator never rejects: a throw or a rejection of the validator becomes one issue, whose message is a string: the `Error`'s `message`, for an `Error` of any realm, such as an iframe's or `node:vm`'s, a `DOMException` and its subclasses included, when that is a string, or else the value as `String` gives it, or, when making that throws, `Validator threw a value that can't be made a string`. An answer that settles later, a promise of any realm or any other thenable, is awaited. An answer that can't be read as a `Result`, one whose `ok` is no boolean, or whose `error` is no list of issues each with a string `message` and a `path` that is a list or isn't there, gives one issue, `Validator gave no Result`.

```typescript
const standardSchema = toStandardSchema(
  object({ name: required(string()), email: required(chain(string(), email())) }),
);
```

#### `StandardSchemaV1`

```typescript
interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => Result<Output> | Promise<Result<Output>>;
  };
}
```

The Standard Schema v1 interface type. Re-exported for type annotations.

### What a Schema Says

A validator built by a combinator says which combinator built it and the validators it was given. It is a plain function, and what it says changes nothing about how it runs: what it says sits under a symbol key, so `Object.keys`, spread and `JSON.stringify` don't see it. `@railway-ts/use-form` reads it to learn which fields a schema has.

#### `partsOf`

```typescript
function partsOf(validator: unknown, budget?: PartsBudget): SchemaParts | undefined;

type PartsBudget = { left: number };
```

What a validator says about itself, or `undefined` when it says nothing. It reads the parts only when the validator holds them as its own: a function that inherits them, from its prototype or from `Function.prototype`, says nothing.

```typescript
const name = required(string());
const user = object({ name, tags: array(string()) });

const parts = partsOf(user);
// { kind: 'object', fields: { name, tags }, strict: true }
if (parts?.kind === 'object') parts.fields['name']?.('Ada'); // ok('Ada'): a field is a validator of its own

partsOf(name); // { kind: 'required', inner: <string()> }
partsOf(string()); // { kind: 'value', takes: 'string' }
partsOf(minLength(3)); // undefined
```

| Built by                                                       | It says                                                          |
| -------------------------------------------------------------- | ---------------------------------------------------------------- |
| `object(fields, { strict })`                                   | `{ kind: 'object', fields, strict }`                             |
| `array(item)`                                                  | `{ kind: 'array', item }`                                        |
| `tuple(items)`                                                 | `{ kind: 'tuple', items }`                                       |
| `tupleOf(item, n)`                                             | `{ kind: 'array', item, length: n }`                             |
| `union(members)`                                               | `{ kind: 'union', members }`                                     |
| `discriminatedUnion(field, variants)`                          | `{ kind: 'discriminatedUnion', field, variants }`                |
| `required(inner)`, `optional(inner)`, `emptyAsOptional(inner)` | `{ kind: 'required' \| 'optional' \| 'emptyAsOptional', inner }` |
| `chain(...steps)`, `chainAsync(...steps)`                      | `{ kind: 'chain', steps }`                                       |
| `lazy(get)`                                                    | `{ kind: 'wrapper', inner }`, `inner` what `get` gives then      |
| a validator that checks one value                              | `{ kind: 'value' }`, with `takes` or `values` when it says them  |
| `withParts(validator, parts)`                                  | the `parts` you gave it, such as `{ kind: 'wrapper', inner }`    |

`tupleOf` says a length of 0 when `n` is no whole number from 0 to the largest array length (`2 ** 32 - 1`), because its validator accepts no array then.

The `fields` record of an `object` and the `variants` record of a `discriminatedUnion` are frozen records with no prototype, so `parts.fields[key]` and `key in parts.fields` answer for the schema's own fields only: `parts.fields['constructor']` is `undefined` unless the schema has a field named so. A field named `__proto__` is an own key of the record, like any other. The two records hold the validators the schema runs: an entry that is `undefined`, `null` or otherwise falsy, which `object()` and `discriminatedUnion()` skip when they run, is left out, so `object({ name, nickname: undefined })` says the one field `name`.

What a validator says is read when it is asked, by the rule it runs by. A combinator doesn't read the list or the record it is given as it is built: `partsOf` reads it each time it is asked, as the validator reads it each time it runs. So what a validator says is what it would run at that moment: a field added to the record after the schema is built is checked and said, and one replaced is run and said as it is then. Each ask returns a new answer, frozen, but for a check of one value that doesn't read its values from a list: every check that says the same kind and no values says one frozen object, such as `{ kind: 'value', takes: 'string' }`, and a `literal()` or a `matches()` says the one frozen object it made as it was built. A list or a record in the answer is one an earlier ask said, while what it holds is the same: `partsOf(user).fields` is the same record at each ask until a field of `user` changes. A validator keeps that copy no longer than it lives itself. When its key is read other than by the `partsOf` of the copy of the package that built it, such as by another copy's `partsOf`, the answer it built there, and the list or the record in it, is also held until the `partsOf` of the copy that built it is next called. Parts that `partsOf` finds some other way, such as parts another copy of the package set, keep theirs no longer than the list or the record they hold.

The parts `partsOf` finds are read by this rule whatever set them, this copy of the package or another one in the same program: a falsy entry is left out of a record, a key that is a symbol is dropped, and while looking for them or reading them throws, the validator says nothing. So does a validator that is a revoked Proxy, or a Proxy whose traps throw.

A value planted on `Object.prototype` is outside what a schema promises, with one exception: while `Object.prototype` holds a `length`, an array's parts say only a `length` they hold as their own, so a `length` planted there doesn't make every `array()` say one, and a getter planted there never runs. An answer holds what it says as its own. `length`, which an `array()` that takes any length doesn't say, is read through the answer's prototype like any member an object lacks, so code that must not see a planted one reads it with `Object.hasOwn(parts, 'length')`, as the form does.

`budget` bounds what a call reads, for code that walks what a schema says (see the end of [`withParts`](#withparts)). Each call spends 1 for the validator it is given, 1 for each index of a list it reads, the one whose entry ends the read included, and 1 for each key `Object.keys` gives of a record, every key, before its first entry is read, whether an entry is kept, left out as falsy, or ends the read. A call that would spend more than `left` reads no further, sets `left` to 0 and returns `undefined`. So every call given a budget once it is spent says nothing, and so does a call under way whose getter spends it while the call has more of its own to pay for, such as an index of its list; one with nothing more to pay for reads on and says what it read, as a record does, whose keys are all paid for before its first entry is read. A record with more keys than are left isn't read at all, so no getter in it runs. A budget is for one walk, and lists each record's keys once: a later read of the record on the same budget takes the keys from the first, still spends 1 for each, and still reads every entry, so a getter in it runs on each read. So a walk costs its budget and one `Object.keys` for each record it reads, however many keys of its own the record holds that `Object.keys` steps over, such as ones set not enumerable and symbols; a record many members share is listed once. A key added to a record after a budget listed it isn't seen on that budget, so a budget kept after its walk doesn't see one: a new walk takes a new budget. All a budget doesn't bound is that one `Object.keys` of each record, and what a getter's own code does. What a getter reads during a call, by `partsOf` with the same budget or by reading a validator's key, is spent from it too; a validator's key read once the call has returned spends nothing. Without a budget, or with a `left` of `Infinity`, `partsOf` reads all there is, and lists a record's keys on every read. An array method passes its index as a second argument, which `partsOf` would take as the budget, so hand it one through a function of one argument: `members.map((member) => partsOf(member))`. It writes what is left to `left`, so a budget it can't write, such as a frozen one, lets the `TypeError` out as the call starts, before anything is read. A validator built by another copy of the package reads its own list or record as that copy's code runs, which no budget of this copy reaches; what this copy reads of the answer it gives is spent.

```typescript
const budget: PartsBudget = { left: 100_000 };
partsOf(union([string(), number()]), budget); // budget.left is now 99_997
```

A record's fields, and a map's variants, are the keys `Object.keys` gives of it, each read once with the record as `this`, so a getter runs then:

- A getter that gives a validator: that validator is the field, the one the getter gives now. A getter that keeps what it built gives the same one each time; one that builds a schema each time it is read builds one each time the record is asked.
- A getter that gives `undefined`, `null` or anything else falsy: its key is no field, as the schema skips it when it runs.
- A getter that gives anything else: the validator says nothing, as it throws when it runs.

A getter is never run as the schema is built, so it may name a schema that isn't there yet (see [`object`](#object)). A list's entries are read the same way: index by index from 0, while the index is below the list's length, which `union()` and `chain()` read again before each index, and `tuple()` once, as each run or ask starts. No method of the list is called, and a getter at an index runs when the list is read.

A list or a record that is a Proxy is read through its traps. One whose traps disagree with each other, or answer differently from one read to the next, is outside what a schema promises: what it says and what it runs can differ.

When reading the list or the record throws (a getter that throws, a Proxy whose trap throws, a module namespace read in a cycle of modules before its bindings are there), the validator says nothing at that moment, and asking throws nothing. It says what it is made of once reading no longer throws. Run, it lets the error out.

A validator that checks one value says `{ kind: 'value' }`, and with it what it takes, which a [`union`](#union) reads to tell which members a value fits ([`SchemaParts`](#schemaparts)):

- `takes`, the kind every value it takes is, when every value of another kind fails it, a value of no kind such as `undefined` or a plain object included: `'string'` for `string`, `stringEnum`, `isoDate`, `parseISODate`, `parseISODateTime` and `parseURL`; `'number'` for `number`, `integer` and `finite`; `'boolean'` for `boolean`; `'bigint'` for `bigint`; `'null'` for `nullable`; `'date'` for `date`, `dateRange`, `pastDate`, `futureDate`, `todayOrFuture`, `todayOrPast`, `beforeToday` and `afterToday`. A value of that kind can still fail it, as `NaN` fails `number()` and an invalid `Date` fails `date()`.
- `values`, the values it takes, compared as `includes` compares them: `literal` and `matches` of a primitive, the one they take, with the kind of their value when it has one (`undefined` and a symbol have none), and `oneOf` and `stringEnum` of primitives, the values their list holds, read by its indexes each time they are asked, as they read it each time they run. A list with an `includes` of its own may take others, which is why a union decides such a check by running it: as a member, the check runs first, and the union reads its list by its indexes only for a value the check fails, to tell whether it says values now, and which; at a field of an `object()`, the union reads the list first, to tell whether the field takes only some values, before it reads the value's property there. A `oneOf` whose list holds an object, a list or a function says nothing while it does, as a `literal` of one says nothing.
- Neither, for one that takes several kinds: `parseNumber`, `parseBigInt`, `parseEnum`, `parseDate`, `parseBool` and `enumValue`.

`nullable()` is a check of one value because it accepts `null` alone: an object that may be null is `union([object({ … }), nullable()])`, and the union says both members. A union reads what the library's own checks say, and nothing [`withParts`](#withparts) says: a validator it gave sets no member aside, whatever its parts.

Every other validator says nothing: a rule that is a step of a chain and says no kind above (`minLength`, `pattern`, `min`, `refineAt`, `when`, …), `parseJSON()` (its result can be an object), a `literal()` of an object, an array or a function (it matches by reference, so it can hold more than one value), `parseString()` (it accepts a list or an object too), a `lazy()` whose `get` throws as it is asked, or gives something that is no validator, a validator of your own, and a schema from another library. So does anything under the key that isn't parts of a kind this copy of the package knows, such as one set by a newer version, or whose body isn't the shape that kind has (an `object` without `fields`, a `chain` without `steps`), and a key the function only inherits: `partsOf` returns `undefined` for it. A combinator given what the types reject in place of the list, the record or the one validator it takes, such as `union(5)`, `object(null)` or `required(5)`, or given a `strict` that is no boolean, builds and says nothing too. Parts name validators only, so a list or a record that holds something that is no validator says nothing as well: `union([5])` and `object({ a: 5 })` build and say nothing, and `partsOf` returns `undefined` for such parts under the key. The one exception is above: an entry that `object()` and `discriminatedUnion()` skip when they run is left out, and the rest is said. A list is looked at from index 0 up to its first entry that is no validator, a hole included; a record key by key, in the order `Object.keys` gives, up to its first entry that is no validator and isn't falsy, and a getter after that entry isn't run.

#### `withParts`

```typescript
function withParts<I, O>(validator: Validator<I, O>, parts: SchemaParts): Validator<I, O>;
function withParts<I, O>(validator: AsyncValidator<I, O>, parts: SchemaParts): AsyncValidator<I, O>;
function withParts<I, O>(validator: MaybeAsyncValidator<I, O>, parts: SchemaParts): MaybeAsyncValidator<I, O>;
```

A new validator that runs `validator` and says `parts`. As every combinator does, it returns a new function and leaves the one it was given as it was, so it takes any validator, any number of times, and throws nothing. It reads `parts` when it is asked, as the combinators read what they are given ([`partsOf`](#partsof)), and never as it is called: a change to the parts later is said, and a getter of them that throws makes the validator say nothing while it throws. A `Validator` gives a `Validator`, and an `AsyncValidator` an `AsyncValidator`.

It says the kind of `parts` and that kind's members, each read once at each ask, wherever it lives on the object you gave it: a member a class instance has through a getter, or one an object inherits, is said, but for an array's `length` while `Object.prototype` holds one, which is said only when the parts hold it as their own. Only a kind's own members are said, for every kind: `withParts(v, { kind: 'wrapper', inner, note: 1 })` says `{ kind: 'wrapper', inner }`. Of a `value`, it says `takes` and `values` too, read at each ask, and says nothing for a kind the package doesn't know, or values that are no list of primitives. A [`union`](#union) reads neither, so the validator it returns sets no member aside. A list or a record in the parts is read as the combinators read theirs, so an entry of `fields` or `variants` that is `undefined`, `null` or otherwise falsy is left out. Given parts that `partsOf` can't read, which the types reject (`null`, a kind it doesn't know, a kind without its body, such as `{ kind: 'object' }`, or a list or a record that holds something that is no validator, such as `{ kind: 'union', members: [5] }`), the validator it returns still runs `validator`, and says nothing.

A function of your own around a schema says nothing. A debounced schema says what the schema holds like this:

```typescript
const debounced = debounce(userSchema, 300);
const schema = withParts(debounced, { kind: 'wrapper', inner: userSchema });
// `schema` is a new function: `debounced` keeps its own members, such as `cancel`
```

It returns a new function on every call, so build it once: at module scope, or in `useMemo` inside a component.

A combinator of your own built from `chain`, `union` or the like returns a validator that says what those built. Pass it through `withParts` to say what yours is:

```typescript
const slug = (): Validator<unknown, string> => withParts(chain(string(), pattern(/^[a-z-]+$/)), { kind: 'value' });
```

What a validator says is read when it is asked, so it can name a validator built after it, and come to name itself: a schema that names itself through a getter, a union whose list was given itself as a member after it was built, or parts given to `withParts` that are changed later. So code that walks everything a schema says needs a bound on how much it reads. A [`PartsBudget`](#partsof) is one: give the same budget to every `partsOf` call it should bound, such as every call one walk of a path makes, and every call made once it is spent says nothing. A depth alone isn't one: a union whose list builds two new unions of itself each time it is read doubles at each level. Nor is a count of the validators asked: each ask reads the whole list or record, and a list can build as many new unions as it holds each time it is read. Noting the validators it has met ends the walk only where the same validator comes back, not where a getter builds a new one each time it is read.

#### `SchemaParts`

```typescript
type SchemaParts =
  | {
      readonly kind: 'object';
      readonly fields: Readonly<Record<string, MaybeAsyncValidator<unknown, unknown>>>;
      readonly strict: boolean;
    }
  | {
      readonly kind: 'array';
      readonly item: MaybeAsyncValidator<never, unknown>;
      readonly length?: number; // set only by `tupleOf`
    }
  | { readonly kind: 'tuple'; readonly items: readonly MaybeAsyncValidator<unknown, unknown>[] }
  | { readonly kind: 'union'; readonly members: readonly MaybeAsyncValidator<never, unknown>[] }
  | {
      readonly kind: 'discriminatedUnion';
      readonly field: string;
      readonly variants: Readonly<Record<string, MaybeAsyncValidator<never, unknown>>>;
    }
  | {
      readonly kind: 'required' | 'optional' | 'emptyAsOptional' | 'wrapper';
      readonly inner: MaybeAsyncValidator<never, unknown>;
    }
  | { readonly kind: 'chain'; readonly steps: readonly MaybeAsyncValidator<never, unknown>[] }
  | { readonly kind: 'value'; readonly takes?: ValueKind; readonly values?: readonly ValuePrimitive[] };

type ValueKind = 'string' | 'number' | 'boolean' | 'bigint' | 'null' | 'date';
type ValuePrimitive = string | number | boolean | bigint | null | undefined | symbol;
```

`length` is set only by `tupleOf(item, n)`, and is the exact length of the array: `n`, or 0 when `n` is no valid array length, which no array has. `array(item)` says no length. `fields` and `variants` are records with no prototype. `MaybeAsyncValidator<never, unknown>` is a validator whatever it takes and returns. An object's fields and a tuple's items take anything, so they can be called directly.

`takes` and `values` are said by a check of one value ([`partsOf`](#partsof) lists which say what). `takes` is the kind every value the check takes is (`ValueKind`), each told as the checks that say it tell it: `typeof` for `'string'`, `'number'`, `'boolean'` and `'bigint'`, `=== null` for `'null'`, and [`isDate`](#isdate) for `'date'`. `values` are the values it takes (`ValuePrimitive`), compared as `includes` compares them: `NaN` matches `NaN`, and `0` matches `-0`. For `oneOf` and `stringEnum` they are the values their list holds, read by its indexes: a list with an `includes` of its own may take others.

---

## Composition

```typescript
import { ... } from '@railway-ts/pipelines/composition';
```

Build pipelines. No nested function calls.

> **Implementation note: `this: void`.** All callback parameters in `pipe`, `flow`, `pipeAsync`, and `flowAsync` are annotated with `this: void`. This ensures composed functions don't depend on `this` context — TypeScript will catch methods that rely on `this` being bound, enforcing referential transparency.

### Types

#### `MaybeAsync<T>`

```typescript
type MaybeAsync<T> = T | Promise<T>;
```

A value that may or may not be wrapped in a Promise. Also exported from `@railway-ts/pipelines/result` and `@railway-ts/pipelines/option`, whose async overloads give it.

#### `AnswersNow<A>` and `IfLater<A, Then>`

```typescript
type AnswersNow<A> = /* true when no thenable fits A, or A is any; else false */;
type IfLater<A, Then> = AnswersNow<A> extends true ? never : Then;
```

What the taps and `unique()` are typed by: a side effect or a key whose type no thenable fits answers now, and one a thenable fits (a promise, `unknown`, `object`, or a type that holds a promise) may answer later. A tap gives `Result<T, E> | IfLater<A, Promise<Result<T, E>>>`, a Result or a promise of one, and `unique()` a `Validator` or a `MaybeAsyncValidator` by `AnswersNow<K>`. Exported from `@railway-ts/pipelines/result` and `@railway-ts/pipelines/option` (both), and `@railway-ts/pipelines/schema` (`AnswersNow`), so that the declarations TypeScript writes for a helper of your own can name the type these functions give.

### Sync

#### `pipe`

```typescript
function pipe<A, B>(value: A, fn1: (a: A) => B): B;
function pipe<A, B, C>(value: A, fn1: (a: A) => B, fn2: (b: B) => C): C;
// ... up to 9 functions
```

Execute a value through a series of functions. Each output feeds into the next.

```typescript
const result = pipe(
  5,
  (x) => x * 2,
  (x) => x + 1,
); // 11
```

#### `flow`

```typescript
function flow<A, B>(fn1: (a: A) => B): (a: A) => B;
function flow<A, B, C>(fn1: (a: A) => B, fn2: (b: B) => C): (a: A) => C;
// ... up to 10 functions
```

Compose functions left-to-right into a reusable pipeline. Like `pipe` but returns a function. The function it returns has the first function's `length`, which `curry` reads.

```typescript
const process = flow(
  (x: number) => x * 2,
  (x) => x + 1,
);
process(5); // 11
```

#### `curry`

```typescript
// A function of 0 to 5 parameters, all required: one call per parameter
function curry<R, P extends unknown[]>(fn: (...args: P) => R): (a: P[0]) => (b: P[1]) => … => R;
// A function whose type states its length: one call per parameter that length counts
function curry<F extends ((...args: never[]) => unknown) & { readonly length: 0 | 1 | 2 | 3 | 4 | 5 }>(fn: F): …;
```

Convert a multi-argument function into a chain of single-argument functions. `curry` waits for as many arguments as `fn.length` says, and its types say the same: `curry((a: number, b: number) => a + b)` is `(a: number) => (b: number) => number`, `curry((x: number) => x)` is `(x: number) => number`, and a generic function stays generic. A function with a parameter that is optional, has a default or is a rest parameter doesn't compile, since JavaScript's `length` leaves out a parameter with a default and every one after it, and a rest parameter, but counts a `?` one, and the types can't tell those apart: a validator (whose `path` is optional) is refused, and so is `minLength`. Wrap such a function in one whose parameters are all required: `curry((min: number, value: string) => minLength(min)(value))`. `dateRange` (2), `stringEnum` (1), `literal` (1), `date` (0) and `parseBigInt` (0) state their length in their types, so `curry(dateRange)` is `(min: Date) => (max: Date) => Validator<Date>`; a generic one such as `literal` is curried with its type parameter's constraint. Your own function can state its length the same way:

```typescript
export function between(min: number, max: number, message = 'Out of range') {
  /* … */
}
export declare namespace between {
  export const length: 2;
}
curry(between); // (min: number) => (max: number) => …
```

A function made by `flow` or `flowAsync` has the first function's length, so `curry` curries it as its types say. A length the first function's type states doesn't pass to the type of the function they return, since a signature that took it would lose a generic function's type parameters: `curry(flow(uncurry(f), g))` is typed one argument per call, and calls it on the first. One made by `uncurry` or `untupled` of 2 to 5 parameters has a length of 0, since they can't tell how many parameters it takes as they run, and their types state it. `curry` calls a function of length 0 on its first call, so for one of these it gives a value that can't be called, whose type names the reason; the error shows where that value is called, since a signature that refused the call would lose a generic function's type parameters. To curry `untupled(sumPair)`, curry a function whose parameters are all required instead: `curry((a: number, b: number) => sumPair([a, b]))`.

#### `uncurry`

```typescript
function uncurry<A, B, R>(fn: (a: A) => (b: B) => R): ((a: A, b: B) => R) & { readonly length: 0 };
function uncurry<A, B, C, R>(fn: (a: A) => (b: B) => (c: C) => R): ((a: A, b: B, c: C) => R) & { readonly length: 0 };
// ... up to 5 parameters
```

Reverse of `curry`. Convert a curried function back to multi-argument form. The function it returns takes its arguments however many there are, so its `length` is 0, and for 2 to 5 parameters its type says so (`& { readonly length: 0 }`): `curry` doesn't curry it (see [`curry`](#curry)).

#### `tupled`

```typescript
function tupled<A, B, R>(fn: (a: A, b: B) => R): (args: [A, B]) => R;
function tupled<A, B, C, R>(fn: (a: A, b: B, c: C) => R): (args: [A, B, C]) => R;
function tupled<A, B, C, D, R>(fn: (a: A, b: B, c: C, d: D) => R): (args: [A, B, C, D]) => R;
function tupled<A, B, C, D, E, R>(fn: (a: A, b: B, c: C, d: D, e: E) => R): (args: [A, B, C, D, E]) => R;
```

Convert a multi-argument function into one that takes a single tuple argument.

```typescript
const add = (a: number, b: number) => a + b;
const tupledAdd = tupled(add);
tupledAdd([1, 2]); // 3
```

#### `untupled`

```typescript
function untupled<A, B, R>(fn: (args: [A, B]) => R): ((a: A, b: B) => R) & { readonly length: 0 };
function untupled<A, B, C, R>(fn: (args: [A, B, C]) => R): ((a: A, b: B, c: C) => R) & { readonly length: 0 };
function untupled<A, B, C, D, R>(
  fn: (args: [A, B, C, D]) => R,
): ((a: A, b: B, c: C, d: D) => R) & { readonly length: 0 };
function untupled<A, B, C, D, E, R>(
  fn: (args: [A, B, C, D, E]) => R,
): ((a: A, b: B, c: C, d: D, e: E) => R) & { readonly length: 0 };
```

Reverse of `tupled`. Convert a tuple-argument function back to multi-argument form. As with `uncurry`, the function it returns has a length of 0, and its type says so: `curry` doesn't curry it (see [`curry`](#curry)).

### Async

#### `pipeAsync`

```typescript
function pipeAsync<A, B>(value: MaybeAsync<A>, fn1: (a: A) => MaybeAsync<B>): Promise<B>;
// ... up to 9 functions
```

Like `pipe`, but awaits each step. Accepts both sync and async functions.

```typescript
const data = await pipeAsync(userId, fetchUser, validateUser, enrichProfile);
```

#### `flowAsync`

```typescript
function flowAsync<A, B>(fn1: (a: A) => MaybeAsync<B>): (a: A) => Promise<B>;
function flowAsync<A, B, C>(fn1: (a: A) => MaybeAsync<B>, fn2: (b: B) => MaybeAsync<C>): (a: A) => Promise<C>;
// ... up to 10 functions
```

Like `flow`, but returns an async pipeline. Accepts both sync and async functions. As with `flow`, the function it returns has the first function's `length`, with one function too.

```typescript
const processOrder = flowAsync(validateOrder, chargePayment, createShipment);
await processOrder(orderInput);
```
