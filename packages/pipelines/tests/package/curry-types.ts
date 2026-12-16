// A consumer of the built package, type-checked by `bun run test:package`. curry()'s types say what it does: it waits
// for as many arguments as `fn.length` says (#81).
import { curry, flow, flowAsync, uncurry, untupled } from '@railway-ts/pipelines/composition';
import {
  date,
  dateRange,
  dayOf,
  literal,
  minLength,
  object,
  oneOf,
  parseBigInt,
  string,
  stringEnum,
  type Validator,
} from '@railway-ts/pipelines/schema';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

// 0 to 5 required parameters, one call each
const zero = curry(() => 1);
export const curryZero: Equal<typeof zero, () => number> = true;
const one = curry((x: number) => x * 2);
export const curryOne: Equal<typeof one, (x: number) => number> = true;
const add = curry((a: number, b: number) => a + b);
export const curryTwo: Equal<typeof add, (a: number) => (b: number) => number> = true;
const five = curry((a: number, b: number, c: number, d: number, e: number) => a + b + c + d + e);
export const curryFive: Equal<
  typeof five,
  (a: number) => (b: number) => (c: number) => (d: number) => (e: number) => number
> = true;

// A generic function stays generic, its type parameter bound by the first call
type Joined = <T>(a: T) => (b: T[]) => T[];
const joined = curry(<T>(a: T, b: T[]) => [a, ...b]);
declare const joinedLike: Joined;
export const genericAssignable: Joined = joined;
export const genericAssignableBack: typeof joined = joinedLike;
export const genericUse: string[] = joined('x')(['y']);
// @ts-expect-error T is bound by the first call: a number[] is no string[]
export const genericBound = joined('x')([1]);

// The five schema functions that set their length for curry() state it, and are curried as it says
const inRange = curry(dateRange);
export const curryDateRange: Equal<typeof inRange, (min: Date) => (max: Date) => Validator<Date>> = true;
export const curriedRange: Validator<Date> = inRange(new Date(0))(new Date(1));
const roles = curry(stringEnum)(['admin', 'user']);
export const curryStringEnum: Validator<unknown, string> = roles;
// A generic one is curried with its type parameter's constraint: what curry(literal) gives is typed as any value
const literalA = curry(literal)('a');
export const curryLiteral: Equal<typeof literalA, Validator<unknown, unknown>> = true;
export const curryDate: Validator<unknown, Date> = curry(date)();
export const curryParseBigInt: Validator<unknown, bigint> = curry(parseBigInt)();
// The lengths they state, which tests/composition/curry.test.ts checks against the lengths they have at run time
export const statedLengths: [
  Equal<(typeof dateRange)['length'], 2>,
  Equal<(typeof stringEnum)['length'], 1>,
  Equal<(typeof literal)['length'], 1>,
  Equal<(typeof date)['length'], 0>,
  Equal<(typeof parseBigInt)['length'], 0>,
] = [true, true, true, true, true];
// dayOf's last signature takes the value alone, so it is curried on one argument, as it runs (its length is 1)
const dayOfDate = curry(dayOf);
export const curryDayOf: Equal<typeof dayOfDate, (value: unknown) => string | undefined> = true;

// Refused: a parameter that is optional, has a default, or is a rest parameter, and more than five
// @ts-expect-error optional
export const refusedOptional = curry((x: number, y?: number) => x + (y ?? 0));
// @ts-expect-error default
export const refusedDefault = curry((x: number, y: number = 1) => x + y);
// @ts-expect-error rest
export const refusedRest = curry((...xs: number[]) => xs.length);
// @ts-expect-error a validator, whose path is optional
export const refusedValidator = curry(string());
// @ts-expect-error a validator of an object
export const refusedObject = curry(object({ a: string() }));
// @ts-expect-error a factory whose message is optional, with no length stated
export const refusedFactory = curry(minLength);
// @ts-expect-error oneOf(values, message?), with no length stated
export const refusedOneOf = curry(oneOf);
const six = (a: number, b: number, c: number, d: number, e: number, f: number) => a + b + c + d + e + f;
// @ts-expect-error six parameters
export const refusedSix = curry(six);

// A function whose return type is any or never, which the return check can't refuse, is checked by its parameters
// @ts-expect-error JSON.parse(text, reviver?) returns any
export const refusedParse = curry(JSON.parse);
// @ts-expect-error an optional parameter, returning any
export const refusedAnyOptional = curry((a: number, b?: number): any => a + (b ?? 0));
const anyTwo = curry((a: number, b: number): any => a + b);
export const curryAnyTwo: (a: number) => (b: number) => any = anyTwo;
const throwsOnOne = curry((a: number): never => {
  throw new Error(String(a));
});
export const curryNever: (a: number) => never = throwsOnOne;

// #147: flow() and flowAsync() give their function the first function's length; a length the first function's type
// states doesn't pass to their types (below). uncurry() and untupled() state the length their functions have, 0
const addTwo = (a: number, b: number) => a + b;
const doubled = (n: number) => n * 2;
const composed = flow(addTwo, doubled);
export const flowPrintsAsBefore: Equal<typeof composed, (a: number, b: number) => number> = true;
const curriedComposed = curry(flow(addTwo, doubled));
export const curryFlow: Equal<typeof curriedComposed, (a: number) => (b: number) => number> = true;
const curriedAsync = curry(flowAsync(addTwo, doubled));
export const curryFlowAsync: Equal<typeof curriedAsync, (a: number) => (b: number) => Promise<number>> = true;
// A generic first function stays generic, as it did before
export const genericFlow: <T>(x: T) => number = flow(
  <T>(x: T) => [x],
  (xs) => xs.length,
);
export const genericFlowAsync: <T>(x: T) => Promise<T> = flowAsync(
  <T>(x: T) => [x],
  <U>(xs: U[]) => xs[0],
);
// A generic first function keeps its type parameters through flow() and flowAsync(), one that states its length too
const enumFlow = flow(stringEnum, (validator) => validator);
export const flowKeepsEnum: Validator<unknown, 'a' | 'b'> = enumFlow(['a', 'b']);
export const flowKeepsLiteral: Validator<unknown, 'x'> = flow(literal, (validator) => validator)('x' as const);
export const flowAsyncKeepsEnum: Promise<Validator<unknown, 'a' | 'b'>> = flowAsync(
  stringEnum,
  (validator) => validator,
)(['a', 'b']);
const sum = uncurry((a: number) => (b: number) => a + b);
export const uncurryLength: Equal<typeof sum, ((a: number, b: number) => number) & { readonly length: 0 }> = true;
const fromTuple = untupled(([a, b]: [number, number]) => a + b);
export const untupledLength: Equal<typeof fromTuple, ((a: number, b: number) => number) & { readonly length: 0 }> =
  true;
// curry() would call them on the first call, so what it gives can't be called, and names the reason
type CalledEarly = {
  readonly refused: 'curry() would call it on its first call: its length, as its type states, is less than its required parameters';
};
const curriedSum = curry(sum);
export const curryUncurry: Equal<typeof curriedSum, CalledEarly> = true;
const curriedTuple = curry(fromTuple);
export const curryUntupled: Equal<typeof curriedTuple, CalledEarly> = true;
// A length a type states doesn't pass through flow(), so curry() of uncurry()'s function through flow() is typed one
// argument per call, though it calls it on the first: a documented gap (API.md, curry)
const curriedThroughFlow = curry(flow(sum, doubled));
export const curryThroughFlow: Equal<typeof curriedThroughFlow, (a: number) => (b: number) => number> = true;
const curriedTupleThroughFlow = curry(flow(fromTuple, doubled));
export const curryTupleThroughFlow: Equal<typeof curriedTupleThroughFlow, (a: number) => (b: number) => number> = true;
// @ts-expect-error what curry() gives for uncurry()'s function can't be called
export const calledEarly = curry(sum)(1);
// One parameter is right: curry() calls a function of length 0 on its first call, with that one argument
const single = curry(uncurry((a: number) => a * 2));
export const curryUncurryOne: Equal<typeof single, (a: number) => number> = true;
declare const statedZeroOne: ((a: number) => number) & { readonly length: 0 };
const curriedStatedZeroOne = curry(statedZeroOne);
export const curryStatedZeroOne: Equal<typeof curriedStatedZeroOne, (a: number) => number> = true;
// curry() of what curry() gives is typed as it was: its function takes one argument at a time
const twice = curry(curry((a: number, b: number) => a + b));
export const curryCurried: Equal<typeof twice, (a: number) => (b: number) => number> = true;
