import { describe, test, expect } from 'bun:test';

import { deepEqual } from '../../src/utils.ts';

/** A chain of `levels` errors, each holding the one before as a `cause` assigned after it was made. */
const assignedChain = (levels: number, root = 'root'): Error => {
  let error = new Error(root);
  for (let i = 0; i < levels; i += 1) {
    const next = new Error('wrapped');
    next.cause = error;
    error = next;
  }
  return error;
};

/** The same chain, with each `cause` given to the constructor, where it is not enumerable. */
const constructedChain = (levels: number, root = 'root'): Error => {
  let error = new Error(root);
  for (let i = 0; i < levels; i += 1) error = new Error('wrapped', { cause: error });
  return error;
};

describe('errors whose cause was assigned compare each cause once (#152)', () => {
  test('a chain of 22 assigned causes compares in linear time', () => {
    const a = assignedChain(22);
    const b = assignedChain(22);
    const start = performance.now();
    expect(deepEqual(a, b)).toBe(true);
    // Walked twice at each level, 22 levels take minutes; walked once, well under a millisecond
    expect(performance.now() - start).toBeLessThan(1000);
  });

  test('chains of assigned causes still differ where a cause differs', () => {
    expect(deepEqual(assignedChain(6), assignedChain(6))).toBe(true);
    expect(deepEqual(assignedChain(6), assignedChain(6, 'other'))).toBe(false);
    expect(deepEqual(assignedChain(6), assignedChain(5))).toBe(false);
  });

  test('an assigned cause compares like one given to the constructor', () => {
    expect(deepEqual(assignedChain(3), constructedChain(3))).toBe(true);
    expect(deepEqual(assignedChain(3), constructedChain(3, 'other'))).toBe(false);
  });

  test('assigned errors and suppressed values of AggregateError and SuppressedError are compared', () => {
    const aggregate = (inner: unknown): AggregateError => {
      const error = new AggregateError([], 'm');
      (error as { errors?: unknown }).errors = [inner];
      return error;
    };
    expect(deepEqual(aggregate(assignedChain(3)), aggregate(assignedChain(3)))).toBe(true);
    expect(deepEqual(aggregate(1), aggregate(2))).toBe(false);

    const suppressed = (error: unknown, by: unknown): SuppressedError => {
      const result = new SuppressedError(undefined, undefined, 'm') as SuppressedError & {
        error: unknown;
        suppressed: unknown;
      };
      result.error = error;
      result.suppressed = by;
      return result;
    };
    expect(deepEqual(suppressed(1, 2), suppressed(1, 2))).toBe(true);
    expect(deepEqual(suppressed(1, 2), suppressed(1, 3))).toBe(false);
    expect(deepEqual(suppressed(1, 2), suppressed(9, 2))).toBe(false);
  });

  test('other own fields of an error are still compared', () => {
    const coded = (code: string): Error => {
      const error = new Error('m') as Error & { code: string };
      error.cause = 1;
      error.code = code;
      return error;
    };
    expect(deepEqual(coded('A'), coded('A'))).toBe(true);
    expect(deepEqual(coded('A'), coded('B'))).toBe(false);
  });
});
