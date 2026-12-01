import { partsOf, type SchemaParts } from '@railway-ts/pipelines/schema';

import { INDEX, pathSegments } from './utils';

import type { ContainerKind, FieldPath } from './types';

/** What a schema says of a path: it has a field there, it has none, or it doesn't say. */
export type Known = 'field' | 'none' | 'unknown';

/** What a form learns by asking its schema. */
export type SchemaFields = {
  /**
   * What the schema says of a path, in dot or bracket notation. A path with no segment, such as `''`, ends at the
   * schema itself, a validator, so it is a field there with every schema. The form doesn't ask: it refuses a write
   * with no path segment before it asks.
   */
  knows: (path: FieldPath) => Known;
  /**
   * What the schema says of the keys that lead to a field, each taken as one key, whatever characters it holds. No
   * keys end at the schema itself, as the empty path does.
   */
  knowsKeys: (keys: readonly string[]) => Known;
  /** What the schema says the value at these keys is: a list, an object, or undefined when it doesn't say. */
  holds: (keys: readonly string[]) => ContainerKind | undefined;
};

/**
 * The parts that say what a value is made of, not the five kinds that lead to another validator: four wrap one, and a
 * chain is read by its first step.
 */
type Shape = Exclude<SchemaParts, { kind: 'required' | 'optional' | 'emptyAsOptional' | 'wrapper' | 'chain' }>;

/**
 * What a validator holds: required(), optional(), emptyAsOptional() and a wrapper of your own hold what they wrap, and
 * a chain what its first step holds. Undefined when the validator doesn't say.
 *
 * Validators built by the package's combinators and by withParts only name validators that were there before them, so
 * this ends for those, and so does every walk below. Parts set by hand under the key that name themselves are out of
 * contract.
 */
const shapeOf = (validator: unknown): Shape | undefined => {
  const parts = partsOf(validator);
  if (parts === undefined) return undefined;
  switch (parts.kind) {
    case 'required':
    case 'optional':
    case 'emptyAsOptional':
    case 'wrapper': {
      return shapeOf(parts.inner);
    }
    case 'chain': {
      return shapeOf(parts.steps[0]);
    }
    default: {
      return parts;
    }
  }
};

/**
 * Walks the path below a validator one segment at a time, and yields each validator it finds where the path ends: one,
 * or below a union, one for each member that has a field there, in the order the walk meets them. A path that ends at
 * a validator is a field there, whatever the validator holds. Returns whether the walk met a part that doesn't say what
 * is below it: a validator that says nothing, or an object that isn't strict, at a key it doesn't list.
 *
 * Lazy, so a caller that has its answer stops the walk. Every answer about a path comes from this one walk.
 *
 * A validator met again with as much of the path left is walked once per walk: `met` holds the validators met, by how
 * many segments were left. Walked again, it would yield the validators it yielded and return what it returned, which
 * add nothing to an answer. So nested unions whose members are one validator are walked once each, not twice per union.
 */
function* validatorsAt(
  validator: unknown,
  segments: readonly string[],
  met: Set<unknown>[] = [],
): Generator<unknown, boolean> {
  const seen = (met[segments.length] ??= new Set());
  if (seen.has(validator)) return false;
  seen.add(validator);
  const [segment, ...rest] = segments;
  if (segment === undefined) {
    yield validator;
    return false;
  }
  const shape = shapeOf(validator);
  if (shape === undefined) return true;
  switch (shape.kind) {
    case 'object': {
      // A key the object doesn't list is one it rejects, unless it isn't strict: then it lets the key through
      if (Object.hasOwn(shape.fields, segment)) return yield* validatorsAt(shape.fields[segment], rest, met);
      return !shape.strict;
    }
    case 'array': {
      // A list that says a length has no field at or past it
      const isRow = INDEX.test(segment) && (shape.length === undefined || Number(segment) < shape.length);
      if (!isRow) return false;
      return yield* validatorsAt(shape.item, rest, met);
    }
    case 'tuple': {
      const item = INDEX.test(segment) ? shape.items[Number(segment)] : undefined;
      if (item === undefined) return false;
      return yield* validatorsAt(item, rest, met);
    }
    case 'union':
    case 'discriminatedUnion': {
      // Each member is walked in turn, and the walk stops where its caller stops it
      const members = shape.kind === 'union' ? shape.members : Object.values(shape.variants);
      let silent = false;
      for (const member of members) {
        if (yield* validatorsAt(member, segments, met)) silent = true;
      }
      return silent;
    }
    case 'value': {
      // A validator that checks one value has nothing below it
      return false;
    }
  }
}

/**
 * What a validator holds, as the form reads it to create a parent the values don't hold: a list, an object, `none` when
 * nothing is written below it, or `unknown` when it doesn't say.
 */
type Holds = ContainerKind | 'none' | 'unknown';

/**
 * One answer for two validators that may each be the one holding the value: `none` adds nothing, since nothing is
 * written below it, and two other answers say something only when they are the same and not `unknown`.
 */
const agree = (a: Holds, b: Holds): Holds => (a === 'none' || a === b ? b : b === 'none' ? a : 'unknown');

/**
 * What a validator holds: a list for `array()`, `tupleOf()` and `tuple()`, an object for `object()` and
 * `discriminatedUnion()`, read through what wraps them ({@link shapeOf}). A union holds what its members agree on
 * ({@link agree}), so `union([object(…), nullable()])` holds an object.
 *
 * `asked` keeps each validator's answer for one call, since what a validator says never changes. So a validator that
 * nested unions reach many times, as a member and made optional, say, is asked once, and the call is linear in the
 * schema's size.
 */
const heldBy = (validator: unknown, asked: Map<unknown, Holds>): Holds => {
  const known = asked.get(validator);
  if (known !== undefined) return known;
  const held = heldByShape(shapeOf(validator), asked);
  asked.set(validator, held);
  return held;
};

/** What a validator holds, from what it is made of ({@link heldBy}). */
const heldByShape = (shape: Shape | undefined, asked: Map<unknown, Holds>): Holds => {
  if (shape === undefined) return 'unknown';
  switch (shape.kind) {
    case 'array':
    case 'tuple': {
      return 'list';
    }
    case 'object':
    case 'discriminatedUnion': {
      return 'object';
    }
    case 'union': {
      let held: Holds = 'none';
      for (const member of shape.members) held = agree(held, heldBy(member, asked));
      return held;
    }
    case 'value': {
      // Nothing is written below a validator that checks one value
      return 'none';
    }
  }
};

/**
 * Asks a schema about its fields.
 *
 * @param schema - What the form was given: a railway schema, a Standard Schema, or any validator
 * @returns What the schema says. When it says nothing, every path with a segment is `unknown`, and `holds` is
 *   undefined for every path.
 */
export const schemaFieldsOf = (schema: unknown): SchemaFields => {
  const knowsKeys = (keys: readonly string[]): Known => {
    // The first validator the walk finds is a field there, and the walk stops at it
    const first = validatorsAt(schema, keys).next();
    if (!first.done) return 'field';
    return first.value ? 'unknown' : 'none';
  };
  return {
    knows: (path) => knowsKeys(pathSegments(path)),
    knowsKeys,
    holds: (keys) => {
      // What the validators at the path agree they hold, unless a part on the way doesn't say what is below it
      const walk = validatorsAt(schema, keys);
      const asked = new Map<unknown, Holds>();
      let held: Holds = 'none';
      let step = walk.next();
      while (!step.done) {
        held = agree(held, heldBy(step.value, asked));
        step = walk.next();
      }
      return !step.value && (held === 'list' || held === 'object') ? held : undefined;
    },
  };
};
