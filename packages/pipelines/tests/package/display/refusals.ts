// Compiled by check.mjs, which expects tsc to refuse it and reads the error: a function curry() refuses is refused
// with the reason, also when its return type is any, which the reason fits; and what curry() gives for a function it
// would call on the first call, such as uncurry()'s, names the reason where it is called.
import { curry, uncurry } from '@railway-ts/pipelines/composition';

export const parsed = curry(JSON.parse);
export const calledEarly = curry(uncurry((a: number) => (b: number) => a + b))(1);
