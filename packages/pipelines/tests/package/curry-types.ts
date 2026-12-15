// A consumer of the built package, type-checked by `bun run test:package`. curry()'s types say what it does: it waits
// for as many arguments as `fn.length` says (#81).
import { curry } from '@railway-ts/pipelines/composition';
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
