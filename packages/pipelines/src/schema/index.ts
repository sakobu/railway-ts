/**
 * Schema validation functions for functional programming
 *
 * @module schema
 */

// The type unique() gives is chosen by, so that a consumer's declarations can name it
export type { AnswersNow } from '../internal/answers';
export * from './core';
export * from './utils';
export * from './array';
export * from './tuple';
export * from './number';
export * from './string';
export * from './parsers';
export * from './date';
export * from './boolean';
export * from './union';
export * from './enum';
export * from './bigint';
export * from './standard';
export * from './decode';
export * from './lazy';
export { partsOf, withParts, type PartsBudget, type SchemaParts, type ValueKind, type ValuePrimitive } from './parts';
export { isObjectRecord, isPlainObject } from './plain';
export { dayOf, isDate, timeOf, type DayOptions } from './dates';
