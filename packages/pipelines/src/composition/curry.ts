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
      ...args: FirstParameter<FirstParameters<P, F['length']>>
    ) => Curried<OtherParameters<FirstParameters<P, F['length']>>, R>
  : never;

/**
 * For a function whose return type is `any` or `never`, which CurryReturn's check can't refuse, since either fits the
 * reason: a property the function doesn't have, named for the reason, so the call doesn't compile and its error says
 * why. For every other function, nothing.
 */
type RefusedWhenUnchecked<P extends unknown[], R> = 0 extends 1 & R
  ? [P] extends [CurryableParameters]
    ? unknown
    : { readonly refused: CurryRefusal<P> }
  : [R] extends [never]
    ? [P] extends [CurryableParameters]
      ? unknown
      : { readonly refused: CurryRefusal<P> }
    : unknown;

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
 * that length says.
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
 * // Refused: JavaScript's `length`, which curry reads, leaves out a parameter with a default and every one after it,
 * // and a rest parameter, and counts a `?` one. The types can't tell a default from a `?`, so curry takes neither.
 * curry((x: number, y?: number) => x); // error: curry() takes a function whose parameters are all required
 *
 * @param fn - The multi-argument function to transform into a unary curried chain
 * @returns A curried function that takes one argument at each application step
 */
// A function whose type states its length is curried as that length says, so curry(dateRange) takes the two bounds
export function curry<F extends StatedLength>(fn: F): CurriedToLength<F>;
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
