// A consumer of the built package, type-checked by `bun run test:package` with exactOptionalPropertyTypes on.
// An option whose absence means "use the default" must accept an explicit undefined, so a conditional option
// like `{ strict: maybe }` compiles.
import { flow } from '@railway-ts/pipelines/composition';
import {
  dateRange,
  dayOf,
  number,
  object,
  string,
  todayOrFuture,
  todayOrPast,
  union,
  validate,
} from '@railway-ts/pipelines/schema';

import type { Result } from '@railway-ts/pipelines/result';
import type {
  DayOptions,
  TodayOptions,
  TodayOrFutureOptions,
  UnionOptions,
  ValidateOptions,
  ValidationError,
  Validator,
} from '@railway-ts/pipelines/schema';

/** The optional keys of T that reject an explicit undefined. Needs exactOptionalPropertyTypes: without it, every optional key is listed. */
type KeysRejectingUndefined<T> = {
  [K in keyof T]-?: Partial<Pick<T, K>> extends Pick<T, K> ? (undefined extends Required<T>[K] ? never : K) : never;
}[keyof T];

/** `{}` fits only when every optional key of T accepts undefined; otherwise the error names the keys that don't. */
type AcceptsUndefined<T> = Record<KeysRejectingUndefined<T>, never>;

export const validateOptions: AcceptsUndefined<ValidateOptions> = {};
export const validationError: AcceptsUndefined<ValidationError> = {};
export const unionOptions: AcceptsUndefined<UnionOptions> = {};
export const todayOrFutureOptions: AcceptsUndefined<TodayOrFutureOptions> = {};
export const todayOptions: AcceptsUndefined<TodayOptions> = {};
export const dayOptions: AcceptsUndefined<DayOptions> = {};
export const objectOptions: AcceptsUndefined<NonNullable<Parameters<typeof object>[1]>> = {};

declare const maybe: boolean | undefined;
declare const maybeText: string | undefined;
declare const maybeCause: ValidationError[] | undefined;
declare const maybeOptions: ValidateOptions | undefined;
declare const maybePath: string[] | undefined;

// Each result is typed sync: if only an async overload accepted the argument, the call would still compile, with a
// MaybeAsyncValidator or a Result | Promise<Result>
export const validated: Result<number, ValidationError[]> = validate(1, number(), { abortEarly: maybe });
export const validatedWithOptions: Result<number, ValidationError[]> = validate(1, number(), maybeOptions);
export const validatedAtPath: Result<number, ValidationError[]> = validate(1, number(), maybePath);
export const validatedWithBoth: Result<number, ValidationError[]> = validate(1, number(), maybePath, maybeOptions);
export const syncObject: Validator<unknown, { a: string }> = object({ a: string() }, { strict: maybe });
export const either: Validator<unknown, string | number> = union([string(), number()], {
  collectAllErrors: maybe,
  errorPrefix: maybeText,
  message: maybeText,
});
export const error: ValidationError = { path: [], message: 'Invalid', cause: maybeCause };
export const today: Validator<Date> = todayOrFuture(undefined, { timeZone: maybeText });
export const born: Validator<Date> = todayOrPast(undefined, { timeZone: maybeText });
export const inSeason: Validator<Date> = dateRange(new Date(0), new Date(1), undefined, { timeZone: maybeText });
export const day: string | undefined = dayOf(new Date(0), { timeZone: maybeText });
// dayOf() handed to map() is given the index too, which is no time zone, as before it took one
export const days: Array<string | undefined> = [new Date(0)].map(dayOf);
// And composed point-free, its one argument the value
export const dayLabel: (value: unknown) => string = flow(dayOf, (found) => found ?? 'none');
// And composed, then handed to map(), which passes the index too
export const labels: string[] = [new Date(0)].map(flow(dayOf, (found) => found ?? 'none'));
