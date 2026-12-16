/**
 * Result type module - A functional way to handle operations that might fail
 *
 * @module result
 */
export * from './result';
// The types the async overloads give, so that a consumer's declarations can name them
export type { AnswersNow, IfLater } from '../internal/answers';
export type { MaybeAsync } from '../composition';
