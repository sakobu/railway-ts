// Values nested deep, for the tests that the form's walks take no call frame for each level.

/** A value nested `levels` deep: `leaf`, wrapped by `wrap` that many times. */
export const nest = <T>(levels: number, leaf: T, wrap: (inner: T) => T): T => {
  let value = leaf;
  for (let level = 0; level < levels; level += 1) value = wrap(value);
  return value;
};

/** What lies `levels` levels down a value, following `key` at each: undefined below a level that holds no object. */
export const descend = (value: unknown, levels: number, key: string): unknown => {
  let at = value;
  for (let level = 0; level < levels; level += 1) {
    at = typeof at === 'object' && at !== null ? Reflect.get(at, key) : undefined;
  }
  return at;
};
