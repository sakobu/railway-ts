// An ESM consumer of the built package. `bun run test:package` type-checks this
// with skipLibCheck off; every @ts-expect-error below must stay an error.
import { pipe } from '@railway-ts/pipelines/composition';
import { mapToResult, some, type Option } from '@railway-ts/pipelines/option';
import { mapToOption, ok, type Result } from '@railway-ts/pipelines/result';
import {
  array,
  isObjectRecord,
  isPlainObject,
  lazy,
  minLength,
  number,
  object,
  optional,
  parseURL,
  partsOf,
  required,
  string,
  tuple,
  validate,
  withParts,
  type AsyncValidator,
  type InferSchemaType,
  type MaybeAsyncValidator,
  type PartsBudget,
  type SchemaParts,
  type ValidationError,
  type Validator,
  type ValueKind,
  type ValuePrimitive,
} from '@railway-ts/pipelines/schema';

export const fromResult: Option<number> = mapToOption(ok(1));
export const fromOption: Result<number, string> = mapToResult(some(1), 'missing');
export const piped: number = pipe(1, (n: number) => n + 1);

// The brand keeps Result and Option nominal: a hand-made object must not pass.
// @ts-expect-error a forged Result is not a Result
export const forgedResult: Result<number, string> = { ok: true, value: 1 };
// @ts-expect-error a forged Option is not an Option
export const forgedOption: Option<number> = { some: true, value: 1 };

// tuple() keeps its element types in the published declarations (they used to
// point at a stripped `TupleType`). `as const` is needed for tuple inference.
type PairOf<V> = V extends Validator<unknown, infer O> ? O : never;
const pair = tuple([string(), number()] as const);
export const validatePair: typeof pair = pair;
export const goodPair: PairOf<typeof pair> = ['a', 1];
// @ts-expect-error element types are [string, number]
export const badPair: PairOf<typeof pair> = [1, 'a'];

// object() output makes undefined-accepting keys optional, keeping undefined: { age?: number | undefined }.
type OutputOf<V> = V extends Validator<unknown, infer O> ? O : never;
const user = object({ name: required(string()), age: optional(number()) });
export const withoutAge: OutputOf<typeof user> = { name: 'a' };
export const undefinedAge: OutputOf<typeof user> = { name: 'a', age: undefined };
declare const maybeAge: number | undefined;
export const fromMaybe: InferSchemaType<typeof user> = { name: 'a', age: maybeAge };
declare const out: OutputOf<typeof user>;
// @ts-expect-error the output can hold age: undefined, so it isn't { age?: number } under the flag
export const notExact: { name: string; age?: number } = out;
// @ts-expect-error age is a number when present
export const badAge: OutputOf<typeof user> = { name: 'a', age: '1' };
export const validated: Result<{ name: string; age?: number | undefined }, ValidationError[]> = validate({}, user);

// InferSchemaType is the validator's output type, unchanged.
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
export const inferIsOutput: Equal<InferSchemaType<typeof user>, OutputOf<typeof user>> = true;
type Hand = Validator<unknown, { a: number | undefined; list: { b: string | undefined }[] }>;
export const handInferred: Equal<
  InferSchemaType<Hand>,
  { a: number | undefined; list: { b: string | undefined }[] }
> = true;
const site = object({ home: required(parseURL()) });
export const urlKept: Equal<InferSchemaType<typeof site>, { home: URL }> = true;
class Money {
  #cents = 0;
  get cents(): number {
    return this.#cents;
  }
}
declare const money: Validator<unknown, Money>;
export const classKept: Equal<InferSchemaType<typeof money>, Money> = true;
const priced = object({ price: money });
export const nestedClassKept: Equal<InferSchemaType<typeof priced>, { price: Money }> = true;
const atLeast3 = minLength(3);
export const nonUnknownInput: Equal<InferSchemaType<typeof atLeast3>, string> = true;
declare const fetchName: AsyncValidator<unknown, string>;
export const asyncInferred: Equal<InferSchemaType<typeof fetchName>, string> = true;

declare const slow: MaybeAsyncValidator<unknown, string>;
const userAsync = object({ name: slow, age: optional(number()) });
type AsyncOutputOf<V> = V extends MaybeAsyncValidator<unknown, infer O> ? O : never;
export const asyncOut: Equal<AsyncOutputOf<typeof userAsync>, { name: string; age?: number | undefined }> = true;
export const asyncInferIsOutput: Equal<InferSchemaType<typeof userAsync>, AsyncOutputOf<typeof userAsync>> = true;

// What a schema says is in the published declarations: partsOf narrows by kind, and withParts returns a validator
// of what the one it was given takes and returns, sync when that one is and async when that one is.
const said: SchemaParts | undefined = partsOf(user);
export const userFields: string[] = said?.kind === 'object' ? Object.keys(said.fields) : [];
export const arrayLength: Equal<Extract<SchemaParts, { kind: 'array' }>['length'], number | undefined> = true;
const wrapped = withParts((value: unknown, path?: string[]) => user(value, path), { kind: 'wrapper', inner: user });
export const wrappedIsSync: Equal<typeof wrapped, Validator<unknown, OutputOf<typeof user>>> = true;
const wrappedAgain = withParts(user, { kind: 'value' });
export const anyValidatorIsTaken: Equal<typeof wrappedAgain, Validator<unknown, OutputOf<typeof user>>> = true;
const wrappedAsync = withParts(fetchName, { kind: 'value' });
export const wrappedStaysAsync: Equal<typeof wrappedAsync, AsyncValidator<unknown, string>> = true;
const wrappedMaybe = withParts(slow, { kind: 'value' });
export const wrappedStaysMaybeAsync: Equal<typeof wrappedMaybe, MaybeAsyncValidator<unknown, string>> = true;
// @ts-expect-error an async validator doesn't come back as a sync one
export const notSync: Validator<unknown, string> = withParts(fetchName, { kind: 'value' });
// @ts-expect-error no combinator has this kind
export const badParts: SchemaParts = { kind: 'form' };
// A check of one value says the kind it takes and its fixed values, both optional
type ValueParts = Extract<SchemaParts, { kind: 'value' }>;
export const valueTakes: Equal<ValueParts['takes'], ValueKind | undefined> = true;
export const valueValues: Equal<ValueParts['values'], readonly ValuePrimitive[] | undefined> = true;
export const kinds: Equal<ValueKind, 'string' | 'number' | 'boolean' | 'bigint' | 'null' | 'date'> = true;
export const fixedSaid: SchemaParts = { kind: 'value', takes: 'string', values: ['a', 1, null, undefined, 1n, true] };
// @ts-expect-error no check takes this kind
export const badKind: SchemaParts = { kind: 'value', takes: 'symbol' };
// @ts-expect-error a fixed value is a primitive
export const badValue: SchemaParts = { kind: 'value', values: [{}] };
// A budget is in the published declarations, and partsOf takes it after the validator
const budget: PartsBudget = { left: 100_000 };
export const saidWithin: SchemaParts | undefined = partsOf(user, budget);
// @ts-expect-error a budget is an object holding what is left, not a number
export const badBudget: SchemaParts | undefined = partsOf(user, 100_000);
// @ts-expect-error an array method passes its index where the budget goes
export const pointFree = [user].map(partsOf);
// Through a function of one argument, it compiles
export const mapped: (SchemaParts | undefined)[] = [user].map((member) => partsOf(member));

// lazy() gives a Validator from a function that gives one, and a MaybeAsyncValidator from one that may answer later,
// so a schema that names itself through it, its type written, compiles
const named = lazy(() => user);
export const lazyIsSync: Equal<typeof named, Validator<unknown, OutputOf<typeof user>>> = true;
const namedLater = lazy(() => fetchName);
export const lazyMayAnswerLater: Equal<typeof namedLater, MaybeAsyncValidator<unknown, string>> = true;
type Category = { name: string; children: Category[] };
export const category: Validator<unknown, Category> = object({
  name: required(string()),
  children: required(array(lazy(() => category))),
});

// isObjectRecord and isPlainObject are in the published declarations, and narrow a value to a record read by key.
declare const parsed: unknown;
export const narrowed: Record<string, unknown> | undefined = isPlainObject(parsed) ? parsed : undefined;
export const guards: Equal<typeof isPlainObject, (value: unknown) => value is Record<string, unknown>> = true;
export const narrowedRecord: Record<string, unknown> | undefined = isObjectRecord(parsed) ? parsed : undefined;
export const guardsRecord: Equal<typeof isObjectRecord, (value: unknown) => value is Record<string, unknown>> = true;
