import type { UnknownFunction } from './types';

/** The parameter lists curry() takes: 0 to 5 parameters, each one required. */
type CurryableParameters =
  | []
  | [unknown]
  | [unknown, unknown]
  | [unknown, unknown, unknown]
  | [unknown, unknown, unknown, unknown]
  | [unknown, unknown, unknown, unknown, unknown];

/** Why curry() refuses a function of parameters P. */
type CurryRefusal<P extends unknown[]> = [P] extends [
  [unknown, unknown, unknown, unknown, unknown, unknown, ...unknown[]],
]
  ? 'curry() takes a function of at most 5 parameters'
  : 'curry() takes a function whose parameters are all required: no ?, default or ...rest';

/**
 * The return type curry() asks of a function of parameters P: R when it takes them, else the reason it refuses them. It
 * refuses fn wherever curry is used, called or handed to another function.
 */
type CurryReturn<P extends unknown[], R> = [P] extends [CurryableParameters] ? R : CurryRefusal<P>;

/** P's first parameter, with its name, as a list ([] when P is empty). */
type FirstParameter<P extends unknown[]> = P extends [unknown, ...infer Rest]
  ? P extends [...infer First, ...Rest]
    ? First
    : never
  : [];

/** P after its first parameter. */
type OtherParameters<P extends unknown[]> = P extends [unknown, ...infer Rest] ? Rest : [];

/** A function of parameters P that returns R, as curry() runs it: one call per parameter, R after the last. */
type Curried<P extends unknown[], R> = P extends []
  ? R
  : (...args: FirstParameter<P>) => Curried<OtherParameters<P>, R>;

/** The first N parameters of P, with their names. */
type FirstParameters<P extends unknown[], N extends number, Taken extends unknown[] = []> = Taken['length'] extends N
  ? Taken
  : P extends []
    ? Taken
    : FirstParameters<OtherParameters<P>, N, [...Taken, ...FirstParameter<P>]>;

/** A function whose type states its `length`, as the five schema functions that have a default do (`dateRange` 2). */
type StatedLength = ((...args: never[]) => unknown) & { readonly length: 0 | 1 | 2 | 3 | 4 | 5 };

/** A function curried as its stated length says: one call per parameter JavaScript counts in it. */
type CurriedToLength<F extends StatedLength> = F extends (...args: infer P) => infer R
  ? (
      ...args: FirstParameter<FirstParameters<P, CalledWith<F['length'], P>>>
    ) => Curried<OtherParameters<FirstParameters<P, CalledWith<F['length'], P>>>, R>
  : never;

/**
 * How many arguments `curry()` calls a function of `length` `L` with: `L`, or one when `L` is 0 and the function
 * takes a required parameter, since each call gives at least one.
 */
type CalledWith<L extends number, P extends unknown[]> = L extends 0 ? (RequiredParameters<P> extends [] ? 0 : 1) : L;

/**
 * For a function whose return type is `any` or `never`, which CurryReturn's check can't refuse, since either fits the
 * reason: a property the function doesn't have, named for the reason, so the call doesn't compile and its error says
 * why. For every other function, nothing.
 */
type RefusedWhenUnchecked<P extends unknown[], R> = (
  0 extends 1 & R ? true : [R] extends [never] ? true : false
) extends true
  ? [P] extends [CurryableParameters]
    ? unknown
    : { readonly refused: CurryRefusal<P> }
  : unknown;

/** The parameters of `P` up to its first that isn't required: the ones `fn.length` counts. */
type RequiredParameters<P extends unknown[]> = P extends [unknown, ...infer Rest]
  ? [P[0], ...RequiredParameters<Rest>]
  : [];

/** A tuple of `N` slots, `N` from 1 to 5. */
type Slots<N extends number, Taken extends unknown[] = []> = Taken['length'] extends N
  ? Taken
  : Slots<N, [...Taken, unknown]>;

/** The reason `curry()` gives for a function it would call before it has its required arguments. */
type CalledEarly =
  'curry() would call it on its first call: its length, as its type states, is less than its required parameters';

/**
 * What `curry()` gives for a function whose type states its length: `Curried`, or, when it would call the function
 * before it has every required argument, a value that can't be called, whose type names the reason. It calls a function
 * once it has `length` arguments, and at least one. The reason shows where the value is used, since a signature can't
 * refuse the call without losing a generic function's type parameters in the other.
 */
type CalledEarlyOr<F extends StatedLength, Curried> = F extends (...args: infer P) => unknown
  ? RequiredParameters<P> extends [...Slots<F['length'] extends 0 ? 1 : F['length']>, unknown, ...unknown[]]
    ? { readonly refused: CalledEarly }
    : Curried
  : Curried;

/**
 * Curries a multi-parameter function into a sequence of unary functions.
 * Enables partial application at any depth and composes cleanly with `pipe`.
 *
 * Note: This curry is unary-only at each step to ensure compatibility with `pipe` and `flow`.
 *
 * It waits for as many arguments as `fn.length` says, and its types say the same. A function whose parameters are all
 * required is curried one parameter per call. One with a parameter that is optional, has a default or is a rest
 * parameter is refused, since JavaScript's `length` leaves out a parameter with a default and every one after it, and a
 * rest parameter, but counts a `?` one, and the types can't tell those apart. A function whose type states its
 * `length`, as `dateRange` (2), `stringEnum` (1), `literal` (1), `date` (0) and `parseBigInt` (0) do, is curried as
 * that length says. One it would call before it has every required argument, as it would the functions `uncurry` and
 * `untupled` give, whose length is 0, gives a value that can't be called, whose type names the reason: a signature
 * that refused the call would lose a generic function's type parameters. A function `flow` or `flowAsync` gives has
 * the first function's length at run time, but its type doesn't carry a length the first function's type states, so
 * `curry` of one whose first function is `uncurry`'s or `untupled`'s is typed one argument per call and calls it on
 * the first.
 *
 * @example
 * // Basic (2-arity)
 * const add = (a: number, b: number) => a + b;
 * const add5 = curry(add)(5);
 * add5(3); // 8
 *
 * @example
 * // 3-arity and partial application
 * const multiply = (a: number, b: number, c: number) => a * b * c;
 * const curriedMultiply = curry(multiply);
 * curriedMultiply(2)(3)(4); // 24
 *
 * @example
 * // With pipe
 * import { pipe } from "@/utils";
 * const divide = (divisor: number, dividend: number) => dividend / divisor;
 * const result = pipe(100, curry(divide)(2), (n) => n + 1); // 51
 *
 * @example
 * // With Result validators
 * import { ok, err, flatMap, type Result } from "@/result";
 * const between = (min: number, max: number, n: number): Result<number, string> =>
 *   n >= min && n <= max ? ok(n) : err(`Value must be between ${min} and ${max}`);
 * const validateAge = curry(between)(0)(120);
 * pipe(ok(25), (r) => flatMap(r, validateAge)); // ok(25)
 *
 * @example
 * // Refused: y is optional
 * curry((x: number, y?: number) => x); // error: curry() takes a function whose parameters are all required
 *
 * @param fn - The multi-argument function to transform into a unary curried chain
 * @returns A curried function that takes one argument at each application step
 */
export function curry<F extends StatedLength>(fn: F): CalledEarlyOr<F, CurriedToLength<F>>;
export function curry<R, P extends unknown[]>(
  fn: ((...args: P) => CurryReturn<P, R>) & RefusedWhenUnchecked<P, R>,
): (...args: FirstParameter<P>) => Curried<OtherParameters<P>, R>;

// Implementation
export function curry<T extends UnknownFunction>(fn: T): UnknownFunction {
  const arity = fn.length;

  return function curried(...args: unknown[]): unknown {
    if (args.length >= arity) {
      return (fn as UnknownFunction)(...args);
    }

    return function (...nextArgs: unknown[]): unknown {
      return curried(...args, ...nextArgs);
    };
  };
}
