import { isPromiseLike } from '../internal/answers';
import { thrownMessage } from '../internal/thrown';

import type { Result } from '../result';
import type { MaybeAsyncValidator, ValidationError, Validator } from './core';

// ─── Vendored Standard Schema types (v1) ────────────────────
// Source: https://github.com/standard-schema/standard-schema
// Vendored to avoid external dependency (~30 lines, stable v1 spec)

interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly '~standard': StandardSchemaV1.Props<Input, Output>;
}

// eslint-disable-next-line @typescript-eslint/no-namespace -- required by Standard Schema spec for nested types
declare namespace StandardSchemaV1 {
  interface Props<Input = unknown, Output = Input> {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => Result<Output> | Promise<Result<Output>>;
    readonly types?: Types<Input, Output> | undefined;
  }

  type Result<Output> =
    | { readonly value: Output; readonly issues?: undefined }
    | { readonly issues: ReadonlyArray<Issue> };

  interface Issue {
    readonly message: string;
    readonly path?: ReadonlyArray<PropertyKey | PathSegment> | undefined;
  }

  interface PathSegment {
    readonly key: PropertyKey;
  }

  interface Types<Input = unknown, Output = Input> {
    readonly input: Input;
    readonly output: Output;
  }

  type InferInput<Schema extends StandardSchemaV1> = NonNullable<Schema['~standard']['types']>['input'];

  type InferOutput<Schema extends StandardSchemaV1> = NonNullable<Schema['~standard']['types']>['output'];
}

export type { StandardSchemaV1 };

// ─── Adapter ────────────────────────────────────────────────

function mapErrors(errors: ValidationError[]): StandardSchemaV1.Issue[] {
  return errors.map((e) => ({ message: e.message, path: e.path }));
}

/**
 * Whether a validator's errors are a list of issues as Standard Schema reads one: each a non-null object with a string
 * `message`, and a `path` that is a list or isn't there, as Standard Schema's issue may have none. Read as what they may
 * be at run time, whatever the types say.
 */
const isIssueList = (errors: unknown): boolean =>
  Array.isArray(errors) &&
  errors.every(
    (issue: unknown) =>
      typeof issue === 'object' &&
      issue !== null &&
      'message' in issue &&
      typeof issue.message === 'string' &&
      (!('path' in issue) || issue.path === undefined || Array.isArray(issue.path)),
  );

/**
 * The Standard Schema result for a validator's answer. An answer that can't be read as a `Result`, one whose `ok` is no
 * boolean, whose `error` is no list of issues ({@link isIssueList}), or whose reading throws, as for `undefined`, gives
 * one issue, `Validator gave no Result`, never the adapter's own `TypeError`.
 */
const issuesOf = <O>(result: Result<O, ValidationError[]>): StandardSchemaV1.Result<O> => {
  try {
    if (result.ok === true) return { value: result.value };
    if (result.ok === false && isIssueList(result.error)) return { issues: mapErrors(result.error) };
  } catch {
    // Reading it threw, as it does for undefined or a revoked Proxy: it is no Result either
  }
  return { issues: [{ message: 'Validator gave no Result' }] };
};

/** The message of the issue for a throw or a rejection whose value can't be read or made a string. */
const VALIDATOR_THREW = "Validator threw a value that can't be made a string";

/** The one issue for what a validator threw or rejected with. */
const threw = (error: unknown): StandardSchemaV1.Result<never> => ({
  issues: [{ message: thrownMessage(error, VALIDATOR_THREW) }],
});

/**
 * Wrap a validator as a Standard Schema v1 object.
 *
 * Its `validate()` never throws, and the promise it returns for an async validator never rejects: a throw or a
 * rejection of the validator becomes one issue, whose message is a string: the `Error`'s `message`, for an `Error` of
 * any realm, when that is a string, or else the value as `String` gives it, or, when making that throws,
 * `Validator threw a value that can't be made a string`. An answer that settles later, a promise of any realm or any
 * other thenable, is awaited. An answer that can't be read as a `Result`, one whose `ok` is no boolean, or whose
 * `error` is no list of issues each with a string `message` and a `path` that is a list or isn't there, gives one issue,
 * `Validator gave no Result`.
 *
 * The returned object satisfies the `StandardSchemaV1` interface, making
 * it compatible with tRPC, TanStack Form/Router, React Hook Form, Hono,
 * Next.js Server Actions, and any other tool that consumes Standard Schema.
 *
 * @example
 * const userSchema = object({
 *   name: required(string()),
 *   email: required(email()),
 * });
 *
 * // Wrap for Standard Schema consumers
 * const standardUserSchema = toStandardSchema(userSchema);
 *
 * @param validator - A sync or async validator to wrap
 * @returns A Standard Schema v1 object
 */
export function toStandardSchema<O>(validator: Validator<unknown, O>): StandardSchemaV1<unknown, O>;
export function toStandardSchema<O>(validator: MaybeAsyncValidator<unknown, O>): StandardSchemaV1<unknown, O>;
export function toStandardSchema<O>(validator: MaybeAsyncValidator<unknown, O>): StandardSchemaV1<unknown, O> {
  return {
    '~standard': {
      version: 1,
      vendor: 'railway-ts',
      validate(value) {
        try {
          const result = validator(value);
          // A thenable, or a promise of another realm, is awaited as a native promise
          if (isPromiseLike(result)) return Promise.resolve(result).then(issuesOf, threw);
          return issuesOf(result);
        } catch (error) {
          return threw(error);
        }
      },
      types: undefined as unknown as StandardSchemaV1.Types<unknown, O>,
    },
  };
}
