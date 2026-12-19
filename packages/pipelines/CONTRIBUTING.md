# Contributing to @railway-ts/pipelines

Setup, commands, changesets, pull requests and commit format are in the [repo-wide CONTRIBUTING.md](../../CONTRIBUTING.md). This file covers what is specific to `@railway-ts/pipelines`.

**Prerequisites:** functional programming basics.

## Project Structure

```
src/
├── option/           # Option<T>
├── result/           # Result<T, E>
├── schema/           # Validators
├── composition/      # pipe, flow, curry
└── index.ts          # Root exports

tests/                # Mirrors src/
examples/             # Working examples
docs/                 # Documentation
```

## Code Rules

### No Exceptions

- `any` types forbidden - use `unknown` for untrusted input
- Pure functions only - no side effects except in examples
- Data-last parameters for composition
- Explicit returns (except arrow functions)

### TypeScript

- Use `readonly` for object properties
- Prefer `const` over `let`
- Type guards with predicates: `(x): x is Type`
- All public APIs need JSDoc with examples

### Composition Functions

Must use `this: void` for referential transparency:

```typescript
export function myFunction<A, B>(this: void, input: A, transform: (this: void, a: A) => B): B {
  return transform(input);
}
```

### JSDoc Format

```typescript
/**
 * Brief description of what the function does.
 *
 * @example
 * const result = map(some(5), (x) => x * 2);
 * // some(10)
 *
 * @param option - Description
 * @param fn - Description
 * @returns Description
 */
export function map<T, U>(option: Option<T>, fn: (value: T) => U): Option<U> {
  return option.some ? some(fn(option.value)) : none();
}
```

## Testing

Tests mirror `src/` structure. Test both success and error paths.

```typescript
import { describe, test, expect } from 'bun:test';

describe('Option.map', () => {
  test('transforms Some values', () => {
    const result = map(some(5), (x) => x * 2);
    expect(result).toEqual(some(10));
  });

  test('preserves None', () => {
    const result = map(none<number>(), (x) => x * 2);
    expect(result).toEqual(none());
  });

  test('does not call function on None', () => {
    let called = false;
    map(none<number>(), () => {
      called = true;
      return 0;
    });
    expect(called).toBe(false);
  });
});
```

## Adding Validators

When adding schema validators:

1. Add to appropriate file in `src/schema/`
2. Export from `src/schema/index.ts`
3. Add JSDoc with examples
4. Add tests in `tests/schema/`
5. Add example in `examples/schema/`
6. Decide what it says it is made of, and add it to the table in `tests/schema/exports.test.ts`, which fails for an export it doesn't list
7. Add a call that builds it to the table in `tests/package/runtime.mjs`, which fails for an export it doesn't list, and for a validator that has a name or a length other than 1

```typescript
export function myValidator(config: Config): Validator<Input, Output> {
  return (value, path = []) => {
    if (!isValid(value)) {
      return err([{ path, message: 'error message' }]);
    }
    return ok(transform(value));
  };
}
```

What a validator says is read with `partsOf`, by `@railway-ts/use-form` among others, to learn which fields a schema has:

- A rule that is a step of a chain, like the one above, says nothing: `'nothing'` in the table. But one that every value of another kind fails, as `integer()` fails every value that is no number, says the kind it takes, as below.
- A validator that checks one value on its own and accepts only a value that has nothing below it, as `string()` does, returns `markValue((value, at: At = []) => { … }, TAKES_STRING)`: `'value'`. The marker registers it as one of the library's own, so it isn't also wrapped in `own()`, which is for a check that says nothing, as `minLength()` is. The second argument is what it says it takes (`ValueKind` in `src/schema/parts.ts`): the object of a kind when every value of another kind fails it, a value of no kind included, and none when it takes several, as `parseNumber()` does, which says `VALUE`. One that takes one fixed value returns `markFixed(…, value)`, as `literal()` does, and one that reads its fixed values from a list each time it runs returns `markValuesAsked(…, list)`, as `oneOf()` does. One that also accepts a list or an object, as `parseString()` does, returns unmarked, because the form refuses a write below a validator that says `value`.
- A combinator returns `mark((value, path = []) => { … }, { kind, … })` with the validators it was given, as `array()` does: `mark` reads them as the combinator is built, so it is for parts that hold no list or record. One whose parts hold a list or a record, as `object()`, `discriminatedUnion()`, `union()`, `tuple()` and `chain()` do, returns through `markAsked`, which reads nothing as it is built and reads the parts again each time the validator is asked, by the rule it runs by. A new kind is a new member of `SchemaParts` in `src/schema/parts.ts`. The same file fails to compile until the kind is in three more places: `KINDS`, the kinds the package knows; `bodyOf`, which reads that kind's members from the parts given and returns `false` when one isn't what the kind must hold; and `answerOf`, which reads each list (`listOf`) or record (`recordOf`) of that kind into the frozen answer a validator gives, and returns `false` when one holds something that is no validator. A kind whose parts hold no list or record is also named in `PartsWithNoList`, the parts `mark` takes, or a combinator can't record it with `mark`. The form's reader, `packages/use-form/src/schemaFields.ts`, must handle it too.
- A combinator built from `chain`, `union` or the like returns `withParts(built, parts)`, a new validator around what those built. `stringEnum()` is the example.
- A combinator that runs its children registers its inner form, `own(validator, inner)`, as `object()` does. When some values certainly fail it before it runs any child, it also says why, `own(validator, inner, misfit)`, so that a `union()` sets it aside for them: `object()` for a value that is no record, or whose own property under a field that takes only some values isn't one of them; `array()` for a value that is no list. The `misfit` reads nothing a member would not read when it runs, and runs no getter of what the combinator was given, but where it keeps what it read: `object()` reads which fields of its record hold data again only when the record's keys change, so a field redefined from data to a getter under the same keys has its getter run. The `misfit` makes why the combinator is set aside only when the union asks for it (`why`), and says only `SET_ASIDE` otherwise, so a union that reports nothing of it makes nothing. A combinator that hands its child's answer on, as `required()`, `optional()` and `lazy()` do, passes the union's `trying` on to its child, so that a `union()` there is tried rather than read twice. A combinator that may pass any value, as `when()` does, registers none, and a union always tries it. A check of one value is set aside by what it says it takes, so it says a kind or values only when every value outside them fails it, and `number()`'s kind is a number that isn't `NaN`, as every check that says `'number'` and no values fails `NaN`. One that says its values once (`markFixed`: `literal()`, `matches()`) must take exactly them, compared as `literal()` compares its value, since a union decides it by them without running it.

`mark` and `markAsked` write on the function they are given, so they are only for the function a combinator has just built, and aren't exported from the package. `withParts` is the public one: it returns a new validator.

Write the function where it is passed to `mark` or `markAsked`, as the validator above is written where it is returned. A function assigned to a `const` first takes that name, and a log or a snapshot of a schema then shows it under Node. `bun test` can miss it. The table in `tests/package/runtime.mjs`, which runs under Node, doesn't, and the comment above it says why.

## Build System

Uses [tsdown](https://tsdown.dev) (`tsdown.config.ts`) with four entry points:

- `src/option/index.ts` → `dist/option/index.mjs`
- `src/result/index.ts` → `dist/result/index.mjs`
- `src/composition/index.ts` → `dist/composition/index.mjs`
- `src/schema/index.ts` → `dist/schema/index.mjs`

The package is ESM-only: each entry is an `.mjs` file with types in `.d.mts`, and CommonJS consumers load it through Node's `require(esm)`. Code shared between entries (Option and Result) goes into one shared chunk. Declarations come from Oxc's isolated-declarations emitter, so exported functions need explicit return types; the build fails if one is missing.

The build also runs publint and arethetypeswrong (`esm-only` profile) and fails on any problem. `bun run test:package` builds, then checks the result the way consumers see it: `tests/package` type-checks ESM and CommonJS consumer files against `dist/` with `skipLibCheck` off (`module: nodenext`), and runs runtime checks in Node, including that `require()` returns the same module as `import`, and that no validator has a name or a length other than 1.

## Good Contributions

- Bug fixes with test cases
- New validators (email, url, date ranges)
- Performance improvements with benchmarks
- Documentation improvements
- Example pipelines

## Think Twice

- New core abstractions (open issue first)
- Breaking changes (probably not pre-1.0)
- API bloat
- Anything requiring `any` types
