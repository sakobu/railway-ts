import { partsOf, type SchemaParts } from '@railway-ts/pipelines/schema';

import { INDEX } from './utils';

import type { ContainerKind, ParentKinds } from './types';

/** What a schema says of a path: it has a field there, it has none, or it doesn't say. */
export type Known = 'field' | 'none' | 'unknown';

/** What a form learns by asking its schema. Each key is taken as one key, whatever characters it holds. */
export type SchemaFields = {
  /**
   * What the schema says of the keys that lead to a field. The walk stops at the first field it finds where the keys
   * end. No keys end at the schema itself, a validator, so they are a field there with every schema.
   */
  knowsKeys: (keys: readonly string[]) => Known;
  /**
   * What the schema says of a write to the field these keys lead to, and of each parent on the way, from one walk of
   * the schema. No keys are a field with no parent, with every schema: the form doesn't ask, since it refuses a write
   * with no path segment before it asks.
   */
  forWrite: (keys: readonly string[]) => {
    /** What the schema says of the path: it has a field there, it has none, or it doesn't say. */
    known: Known;
    /** What the schema says each parent on the way is. */
    parents: ParentKinds;
  };
};

/**
 * The parts that say what a value is made of, not the five kinds that lead to another validator: four wrap one, and a
 * chain is read by its first step.
 */
type Shape = Exclude<SchemaParts, { kind: 'required' | 'optional' | 'emptyAsOptional' | 'wrapper' | 'chain' }>;

/**
 * The most steps the walk takes in a row without taking a key, far above any real nesting: from a wrapper to what it
 * wraps, from a chain to its first step, from a union to a member, and from a discriminated union to a variant.
 */
const MOST_STEPS = 100;

/** Whether parts say what a value is made of ({@link Shape}), and don't lead to another validator. */
const isShape = (parts: SchemaParts): parts is Shape => {
  switch (parts.kind) {
    case 'required':
    case 'optional':
    case 'emptyAsOptional':
    case 'wrapper':
    case 'chain': {
      return false;
    }
    default: {
      return true;
    }
  }
};

/**
 * What a validator holds, as the form reads it to create a parent a write needs: a list, an object, `none` when
 * nothing is written below it, or `unknown` when it doesn't say.
 */
type Holds = ContainerKind | 'none' | 'unknown';

/**
 * One answer for two validators that may each be the one holding the value: `none` adds nothing, since nothing is
 * written below it, and two other answers say something only when they are the same and not `unknown`.
 */
const agree = (a: Holds, b: Holds): Holds => (a === 'none' || a === b ? b : b === 'none' ? a : 'unknown');

/** What a parent is, from what the validators at it agree they hold: a list, an object, or undefined. */
const containerKindOf = (held: Holds | undefined): ContainerKind | undefined =>
  held === 'list' || held === 'object' ? held : undefined;

/**
 * What one walk of a schema keeps as it goes. The walk takes the keys one at a time, and a depth is how many it has
 * taken: the validators at depth `d` are the ones the first `d` keys lead to, and below a union, its members too.
 *
 * What each depth holds (`held`), and the answers kept in `met`, are whole only when the walk doesn't stop early. One
 * that stops at the first field it finds (`firstField`) can stop inside a union, and that union's answer then covers
 * only the members it visited before the stop. Nothing reads them then: that walk is asked only whether it found a
 * field.
 */
type Walk = {
  readonly keys: readonly string[];
  /** Whether it stops at the first field it finds where the keys end, for a caller that needs no more. */
  readonly firstField: boolean;
  /**
   * For each depth, the validators met there and what each holds. A validator met again at a depth is walked once: met
   * again, it would find the fields it found and meet the parts it met, which add nothing to an answer, so the walk
   * takes what it holds from here. So nested unions whose members are one validator are walked once each, not twice
   * per union, and the walk is linear in the schema's size.
   */
  readonly met: Map<unknown, Holds>[];
  /**
   * For each depth, what the validators the keys lead to there agree they hold. Below a union, every member that has a
   * field there counts, whatever it says of the keys after it, and a member that has none is left out.
   */
  readonly held: Holds[];
  /**
   * The depth of the shallowest part that doesn't say what is below it: a validator that says nothing, or an object
   * that isn't strict, at a key it doesn't list. The number of keys when the walk met none. Nothing is said of a parent
   * below it, nor of the path when no field is found.
   */
  silentFrom: number;
  /** Whether a validator is where the keys end: a field there, whatever the validator holds. */
  found: boolean;
};

/** Whether the walk has its answer: it stops at the first field, and found one. */
const isDone = (walk: Walk): boolean => walk.firstField && walk.found;

/**
 * The walk reaches a validator the first `depth` keys lead to. Where the keys end, it is a field there, whatever it
 * holds, and its parts aren't read. Otherwise the next key is taken below it, and what it holds counts toward what the
 * validators at its depth hold.
 */
const reach = (validator: unknown, depth: number, walk: Walk): void => {
  const key = walk.keys[depth];
  if (key === undefined) {
    walk.found = true;
    return;
  }
  walk.held[depth] = agree(walk.held[depth] ?? 'none', take(validator, key, depth, walk, 0));
};

/**
 * Takes `key` below a validator at `depth`, once per validator and depth (`met`), and returns what the validator holds.
 * `inARow` is how many steps the walk took to reach it since it last took a key. Required(), optional(),
 * emptyAsOptional() and a wrapper of your own are what they wrap, and a chain what its first step is.
 *
 * A schema says what it is made of when it is asked, so what it names can come to name it after it is built: a field
 * added to its record, a member pushed onto its list, a getter in its list or record that builds a new schema each time
 * it is read, or parts given to withParts that are changed later. The walk ends through an object or a list, since it
 * takes one key for each. Every other step takes no key: to what a wrapper wraps, to a chain's first step, to a
 * union's member and to a discriminated union's variant. It takes at most {@link MOST_STEPS} of those in a row, and
 * past them the part says nothing.
 *
 * A validator is marked as met before it is walked, so one met again inside its own walk, at the same depth, isn't
 * walked again: a union that is one of its own members, or a discriminated union whose variant, written as a getter,
 * gives the union itself, ends there, without counting its way to the bound.
 */
const take = (validator: unknown, key: string, depth: number, walk: Walk, inARow: number): Holds => {
  if (inARow > MOST_STEPS) {
    silentAt(depth, walk);
    return 'unknown';
  }
  const met = (walk.met[depth] ??= new Map<unknown, Holds>());
  const known = met.get(validator);
  if (known !== undefined) return known;
  met.set(validator, 'none');
  // Through wrappers and chains, each a step, to the parts that say what the value is made of
  let steps = inARow;
  let parts = partsOf(validator);
  while (parts !== undefined && !isShape(parts)) {
    steps += 1;
    parts = steps > MOST_STEPS ? undefined : partsOf(parts.kind === 'chain' ? parts.steps[0] : parts.inner);
  }
  const held = takeBelow(parts, key, depth, walk, steps);
  met.set(validator, held);
  return held;
};

/** Marks a part that doesn't say what is below it at `depth`. */
const silentAt = (depth: number, walk: Walk): void => {
  walk.silentFrom = Math.min(walk.silentFrom, depth);
};

/**
 * Takes `key` below what a validator at `depth` is made of, and returns what it holds: a list for `array()`, `tupleOf()`
 * and `tuple()`, an object for `object()` and `discriminatedUnion()`, `none` for a validator that checks one value,
 * whatever the key. A union holds what its members agree on ({@link agree}), so `union([object(…), nullable()])` holds
 * an object. `inARow` is how many steps the walk took to reach the shape since it last took a key ({@link take}).
 */
const takeBelow = (shape: Shape | undefined, key: string, depth: number, walk: Walk, inARow: number): Holds => {
  if (shape === undefined) {
    silentAt(depth, walk);
    return 'unknown';
  }
  switch (shape.kind) {
    case 'object': {
      // A key the object doesn't list is no field of it. A strict object rejects the key, or drops it where the
      // schema's record has it with an entry the schema skips. One that isn't strict lets the key through
      if (Object.hasOwn(shape.fields, key)) reach(shape.fields[key], depth + 1, walk);
      else if (!shape.strict) silentAt(depth, walk);
      return 'object';
    }
    case 'array': {
      // A list that says a length has no field at or past it
      if (INDEX.test(key) && (shape.length === undefined || Number(key) < shape.length)) {
        reach(shape.item, depth + 1, walk);
      }
      return 'list';
    }
    case 'tuple': {
      const item = INDEX.test(key) ? shape.items[Number(key)] : undefined;
      if (item !== undefined) reach(item, depth + 1, walk);
      return 'list';
    }
    case 'union': {
      // Each member is walked in turn, at the union's depth, until the walk has its answer
      let held: Holds = 'none';
      for (const member of shape.members) {
        if (isDone(walk)) break;
        held = agree(held, take(member, key, depth, walk, inARow + 1));
      }
      return held;
    }
    case 'discriminatedUnion': {
      // Its variants are walked, so a field below one is found and the parents below them count, but what each one
      // holds is dropped: the union holds an object whatever its variants say, since it picks one by a field of the
      // object it is given
      for (const variant of Object.values(shape.variants)) {
        if (isDone(walk)) break;
        take(variant, key, depth, walk, inARow + 1);
      }
      return 'object';
    }
    case 'value': {
      // A validator that checks one value has nothing below it
      return 'none';
    }
  }
};

/**
 * Walks the keys from a schema, once. Every answer about a path comes from this one walk.
 *
 * @param firstField - Whether it stops at the first field it finds where the keys end
 */
const walkFrom = (schema: unknown, keys: readonly string[], firstField: boolean): Walk => {
  const walk: Walk = { keys, firstField, met: [], held: [], silentFrom: keys.length, found: false };
  reach(schema, 0, walk);
  return walk;
};

/** What the schema says of the path a walk took: a field when it found one, else whether a part on the way is silent. */
const knownBy = (walk: Walk): Known => (walk.found ? 'field' : walk.silentFrom < walk.keys.length ? 'unknown' : 'none');

/**
 * Asks a schema about its fields.
 *
 * @param schema - What the form was given: a railway schema, a Standard Schema, or any validator
 * @returns What the schema says. When it says nothing, every path with a key is `unknown`, and nothing is said of a
 *   parent.
 */
export const schemaFieldsOf = (schema: unknown): SchemaFields => ({
  knowsKeys: (keys) => knownBy(walkFrom(schema, keys, true)),
  forWrite: (keys) => {
    const walk = walkFrom(schema, keys, false);
    return {
      known: knownBy(walk),
      // The parent at key `i` is at depth `i + 1`, and nothing is said of it below a silent part
      parents: keys.slice(0, -1).map((_, i) => (i < walk.silentFrom ? containerKindOf(walk.held[i + 1]) : undefined)),
    };
  },
});
