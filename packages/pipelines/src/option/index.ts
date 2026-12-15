/**
 * Option type module - A functional way to handle optional values
 *
 * @module option
 */
export * from './option';
// The types the async overloads give, so that a consumer's declarations can name them
export type { AnswersNow, IfLater } from '../internal/answers';
export type { MaybeAsync } from '../composition';
