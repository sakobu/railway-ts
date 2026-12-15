// What a path costs against another, for tests that pin a cost: a ratio of two timings taken side by side holds on any
// machine, where a time alone doesn't.

/**
 * How many times `slow` costs what `fast` costs: rounds of `times` calls of each alternate, so a busy machine slows
 * both alike, and the least round of each is taken, the round the machine disturbed least. Each runs once first, to
 * warm it up.
 */
export const costRatio = (slow: () => unknown, fast: () => unknown, times: number, rounds = 21): number => {
  slow();
  fast();
  let leastSlow = Number.POSITIVE_INFINITY;
  let leastFast = Number.POSITIVE_INFINITY;
  for (let round = 0; round < rounds; round += 1) {
    let start = performance.now();
    for (let i = 0; i < times; i += 1) slow();
    leastSlow = Math.min(leastSlow, performance.now() - start);
    start = performance.now();
    for (let i = 0; i < times; i += 1) fast();
    leastFast = Math.min(leastFast, performance.now() - start);
  }
  return leastSlow / leastFast;
};
