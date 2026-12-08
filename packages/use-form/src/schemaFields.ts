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

/** A shape the walk takes the key below at once: any but a union and a discriminated union, whose members it takes. */
type Leaf = Exclude<Shape, { kind: 'union' | 'discriminatedUnion' }>;

/**
 * The most the walk spends at one key, far above any real schema: one for each validator it asks there, and one for
 * each validator the list or the record in that validator's parts holds, which the ask reads ({@link widthOf}). The
 * validators it asks there are each one the key is taken below, and each one reached from it without taking a key,
 * from a wrapper to what it wraps, from a chain to its first step, from a union to a member and from a discriminated
 * union to a variant.
 */
const MOST_SPENT = 10_000;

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
   * For each depth, the validators met there and what each holds. A validator met again at a depth isn't walked again:
   * the walk takes what it held when it was walked. So nested unions whose members are one validator are walked once
   * each, not twice per union, and the walk is linear in the schema's size.
   */
  readonly met: Map<unknown, Holds>[];
  /** For each depth, what the walk spent there ({@link ask}): it asks nothing more there once it is {@link MOST_SPENT}. */
  readonly spent: number[];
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
  walk.held[depth] = agree(walk.held[depth] ?? 'none', take(validator, key, depth, walk));
};

/** How many validators the list or the record in a validator's parts holds: what an ask of it has read. */
const widthOf = (parts: SchemaParts | undefined): number => {
  switch (parts?.kind) {
    case 'object': {
      return Object.keys(parts.fields).length;
    }
    case 'discriminatedUnion': {
      return Object.keys(parts.variants).length;
    }
    case 'tuple': {
      return parts.items.length;
    }
    case 'union': {
      return parts.members.length;
    }
    case 'chain': {
      return parts.steps.length;
    }
    default: {
      return 0;
    }
  }
};

/**
 * What a validator at `depth` says it is made of, while the walk has spent less than {@link MOST_SPENT} there; past
 * that, nothing. An ask spends one, and one for each validator its list or its record holds, so at one key the walk
 * reads no more than {@link MOST_SPENT} validators, and the list or the record of the last one it asks.
 */
const ask = (validator: unknown, depth: number, walk: Walk): SchemaParts | undefined => {
  const spent = walk.spent[depth] ?? 0;
  if (spent >= MOST_SPENT) return undefined;
  const parts = partsOf(validator);
  walk.spent[depth] = spent + 1 + widthOf(parts);
  return parts;
};

/**
 * What a validator at `depth` is made of: required(), optional(), emptyAsOptional() and a wrapper of your own are what
 * they wrap, and a chain what its first step is.
 */
const shapeAt = (validator: unknown, depth: number, walk: Walk): Shape | undefined => {
  let parts = ask(validator, depth, walk);
  for (;;) {
    if (parts === undefined) return undefined;
    switch (parts.kind) {
      case 'required':
      case 'optional':
      case 'emptyAsOptional':
      case 'wrapper': {
        parts = ask(parts.inner, depth, walk);
        break;
      }
      case 'chain': {
        parts = ask(parts.steps[0], depth, walk);
        break;
      }
      default: {
        return parts;
      }
    }
  }
};

/** The validators met at `depth`, and what each holds. */
const metAt = (depth: number, walk: Walk): Map<unknown, Holds> => (walk.met[depth] ??= new Map<unknown, Holds>());

/**
 * A union or a discriminated union the walk is in, at one depth: it takes the key below its members, or its variants,
 * one at a time.
 */
type Open = {
  readonly validator: unknown;
  readonly members: readonly unknown[];
  /** Whether it holds what its members agree on, as a union does, or an object whatever they hold. */
  readonly agrees: boolean;
  /** The index of the member it takes next. */
  next: number;
  /** What it holds, from the members taken so far. */
  held: Holds;
};

/**
 * Meets a validator at `depth`, and returns what it holds so far. A union or a discriminated union is opened, to take
 * the key below its members in turn, and holds nothing yet; the key is taken below any other at once ({@link takeBelow}).
 * The validator is marked as met before it is walked, so one met again inside its own walk isn't walked again.
 */
const meet = (validator: unknown, key: string, depth: number, walk: Walk, open: Open[]): Holds => {
  const met = metAt(depth, walk);
  met.set(validator, 'none');
  const shape = shapeAt(validator, depth, walk);
  if (shape?.kind === 'union') {
    open.push({ validator, members: shape.members, agrees: true, next: 0, held: 'none' });
    return 'none';
  }
  if (shape?.kind === 'discriminatedUnion') {
    // Its variants are walked, so a field below one is found and the parents below them count, but what each one
    // holds is dropped: the union holds an object whatever its variants say, since it picks one by a field of the
    // object it is given
    open.push({ validator, members: Object.values(shape.variants), agrees: false, next: 0, held: 'object' });
    return 'none';
  }
  const held = takeBelow(shape, key, depth, walk);
  met.set(validator, held);
  return held;
};

/**
 * Takes `key` below a validator at `depth`, and returns what it holds, as {@link meet} and {@link takeBelow} say. A union
 * holds what its members agree on ({@link agree}), so `union([object(…), nullable()])` holds an object, and a
 * discriminated union holds an object. Each validator is walked once per depth (`met`).
 *
 * The steps that take no key, from a wrapper to what it wraps, from a chain to its first step, from a union to a member
 * and from a discriminated union to a variant, are taken on a list the walk keeps, `open`, not on the call stack, so no
 * nesting of them runs the stack out. Each member is taken in turn, until the walk has its answer ({@link isDone}).
 *
 * A schema says what it is made of when it is asked, so what it names can come to name it after it is built: a field
 * added to its record, a member pushed onto its list, a getter in its list or record that builds a new schema each time
 * it is read, or parts given to withParts that are changed later. The walk ends through an object or a list, since it
 * takes one key for each, and through a validator met again at the same depth. At each depth it spends at most
 * {@link MOST_SPENT} on what it asks and reads ({@link ask}), so it ends for every other schema too, without reading a
 * list a getter builds anew more than that allows, and past it a part says nothing.
 */
const take = (validator: unknown, key: string, depth: number, walk: Walk): Holds => {
  const met = metAt(depth, walk);
  const open: Open[] = [];
  let at = validator;
  for (;;) {
    let held = met.get(at) ?? meet(at, key, depth, walk, open);
    // What `at` holds counts toward the union it is a member of. A union whose members are all taken, or whose walk has
    // its answer, is closed, and what it holds counts toward the one it is a member of in turn
    let top = open.at(-1);
    while (top !== undefined) {
      if (top.agrees) top.held = agree(top.held, held);
      if (top.next < top.members.length && !isDone(walk)) break;
      open.pop();
      met.set(top.validator, top.held);
      held = top.held;
      top = open.at(-1);
    }
    if (top === undefined) return held;
    at = top.members[top.next];
    top.next += 1;
  }
};

/** Marks a part that doesn't say what is below it at `depth`. */
const silentAt = (depth: number, walk: Walk): void => {
  walk.silentFrom = Math.min(walk.silentFrom, depth);
};

/**
 * Takes `key` below what a validator at `depth` is made of, other than a union or a discriminated union, and returns
 * what it holds: a list for `array()`, `tupleOf()` and `tuple()`, an object for `object()`, `none` for a validator that
 * checks one value, whatever the key, and `unknown` for one that says nothing.
 */
const takeBelow = (shape: Leaf | undefined, key: string, depth: number, walk: Walk): Holds => {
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
      // An index past the list's end is no item, whatever a prototype holds there
      const item = INDEX.test(key) && Number(key) < shape.items.length ? shape.items[Number(key)] : undefined;
      if (item !== undefined) reach(item, depth + 1, walk);
      return 'list';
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
  const walk: Walk = { keys, firstField, met: [], spent: [], held: [], silentFrom: keys.length, found: false };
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
