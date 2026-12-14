// What a path costs, for tests that pin a cost against another path of the same run: a ratio of two timings taken
// side by side holds on any machine, where a time alone doesn't.

/**
 * The least time, in milliseconds, that `times` calls of `run` take over seven rounds, after one call to warm it up.
 * The least is the round the machine disturbed least.
 */
export const costOf = (run: () => unknown, times: number): number => {
  run();
  let least = Number.POSITIVE_INFINITY;
  for (let round = 0; round < 7; round += 1) {
    const start = performance.now();
    for (let i = 0; i < times; i += 1) run();
    least = Math.min(least, performance.now() - start);
  }
  return least;
};
