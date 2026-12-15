// Compiled by check.mjs, which expects tsc to refuse it and reads the error: a function curry() refuses is refused
// with the reason, also when its return type is any, which the reason fits.
import { curry } from '@railway-ts/pipelines/composition';

export const parsed = curry(JSON.parse);
