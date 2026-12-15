// Compiled by check.mjs, which reads the declarations tsc writes for this file. They print each export's type
// the way an editor's hover shows it to a consumer of the built package.
import { tap as tapOption, type Option } from '@railway-ts/pipelines/option';
import { filter, tap, tapWith, type Result } from '@railway-ts/pipelines/result';
import {
  discriminatedUnion,
  literal,
  number,
  object,
  required,
  unique,
  type InferSchemaType,
} from '@railway-ts/pipelines/schema';

const shape = discriminatedUnion('type', {
  circle: object({ type: required(literal('circle' as const)), r: required(number()) }),
  square: object({ type: required(literal('square' as const)), s: required(number()) }),
});

declare function inferOf<V>(validator: V): InferSchemaType<V>;

export const shapeValidator = shape;
export const shapeValue = inferOf(shape);
export const holderValue = inferOf(object({ shape: required(shape) }));

// A consumer's exported helpers, their types left to inference, emit declarations: each type these functions give can
// be named from the entry the consumer imports. In generic code, a tap reads as a Result or a promise of one.
export const tapPassedOn = <T>(given: Result<T, string>, passOn: (value: T) => T) => tap(given, passOn);
export const uniqueBy = <T, K>(keyOf: (item: T) => K) => unique('Duplicate', keyOf);
export const tapAsync = (given: Result<number, string>) => tap(given, async () => {});
export const tapWithAsync = tapWith(async (_value: number) => {});
export const filterAsync = (given: Result<number, string>) => filter(given, async (n) => n > 0, 'not positive');
export const tapOptionPassedOn = <T>(given: Option<T>, passOn: (value: T) => T) => tapOption(given, passOn);
