import { partsOf, type PartsBudget, type SchemaParts } from '@railway-ts/pipelines/schema';

import { INDEX } from './utils';

import type { ContainerKind, ParentKinds } from './types';

/** What a schema says of a path: it has a field there, it has none, or it doesn't say. */
export type Known = 'field' | 'none' | 'unknown';

/** What a form learns by asking its schema. Each key is taken as one key, whatever characters it holds. */
export type SchemaFields = {
  /**
   * What the schema says of the keys that lead to a field. The walk goes depth first, and stops at the first field it
   * finds where the keys end ({@link knownFrom}). No keys end at the schema itself, a validator, so they are a field
   * there with every schema.
   */
  knowsKeys: (keys: readonly string[]) => Known;
  /**
   * The `object()` validators the field these keys lead to resolves to, through what takes no key there: a wrapper,
   * a chain's first step, a union's members and a discriminated union's variants ({@link objectsFrom}). A getter that
   * builds the wrapper each time it is read gives a new one, but the `object()` inside it is the one it names, so a
   * schema that names itself resolves to the same `object()` at each turn. Empty where the keys lead to no field, or to
   * none that is an `object()`.
   */
  objectsAt: (keys: readonly string[]) => ReadonlySet<unknown>;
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
 * The most a walk reads for a path, far above any schema a person writes: one for each validator it asks, one for each
 * index of a list an ask reads, and one for each key of a record an ask reads, every key `Object.keys` gives
 * ({@link PartsBudget}). It asks each validator once at a key: each one the key is taken below, and each one reached
 * from it without taking a key, from a wrapper to what it wraps, from a chain to its first step, from a union to a
 * member and from a discriminated union to a variant ({@link stepFrom}). A union of 900 objects of 99 fields is read
 * whole at a key when the rest of the path reads little. A validator built by another copy of the package reads its
 * own list or record by that copy's code, which the count doesn't reach.
 */
const MOST_READS = 100_000;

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
 * What one walk for a write keeps as it goes. The walk takes the keys one at a time, and a depth is how many it has
 * taken: the validators at depth `d` are the ones the first `d` keys lead to, and below a union, its members too.
 */
type Walk = {
  readonly keys: readonly string[];
  /** What it may still read, {@link MOST_READS} at first: every ask spends from it ({@link ask}). */
  readonly budget: PartsBudget;
  /** What it keeps for each depth it has reached, at the depth's index ({@link depthOf}). */
  readonly depths: Depth[];
  /** The validators the keys lead to at the next depth, which the walk reaches once this one is walked whole. */
  next: unknown[];
  /**
   * The depth of the shallowest part that doesn't say what is below it: a validator that says nothing, or an object
   * that isn't strict, at a key it doesn't list. The number of keys when the walk met none. Nothing is said of a parent
   * below it, nor of the path when no field is found.
   */
  silentFrom: number;
  /** Whether a validator is where the keys end: a field there, whatever the validator holds. */
  found: boolean;
};

/** What the walk keeps for one depth. */
type Depth = {
  /**
   * The validators met there and what each holds. A validator met again at a depth isn't walked again: the walk takes
   * what it held when it was walked. So one reached there through several unions or wrappers is walked once, not once
   * for each way to it, and the walk is linear in the schema's size. One met again while it is still open, as in a
   * schema that names itself without taking a key, holds nothing yet, so a validator closed then keeps what it knew,
   * without what the open one comes to hold.
   */
  readonly met: Map<unknown, Holds>;
  /**
   * What the validators the keys lead to there agree they hold. Below a union, every member that has a field there
   * counts, whatever it says of the keys after it, and a member that has none is left out.
   */
  held: Holds;
};

/**
 * What the walk keeps for `depth`, made the first time the walk reaches it. Depths are made in order, so the list has
 * an entry at each index below its length, and `at` reads none past it: no read goes to a prototype, whatever has been
 * planted on `Object.prototype`.
 */
const depthOf = (depth: number, walk: Walk): Depth => {
  for (;;) {
    const kept = walk.depths.at(depth);
    if (kept !== undefined) return kept;
    walk.depths.push({ met: new Map<unknown, Holds>(), held: 'none' });
  }
};

/**
 * The walk reaches a validator the first `depth` keys lead to. Where the keys end, it is a field there, whatever it
 * holds, and its parts aren't read. Otherwise the next key is taken below it, and what it holds counts toward what the
 * validators at its depth hold.
 */
const reach = (validator: unknown, depth: number, walk: Walk): void => {
  // `at` reads no index past the end, where a value planted on Object.prototype would be
  const key = walk.keys.at(depth);
  if (key === undefined) {
    walk.found = true;
    return;
  }
  const held = take(validator, key, depth, walk);
  const kept = depthOf(depth, walk);
  kept.held = agree(kept.held, held);
};

/** What a validator says it is made of, read on a walk's budget: once the walk has read {@link MOST_READS}, nothing. */
const ask = (validator: unknown, budget: PartsBudget): SchemaParts | undefined => partsOf(validator, budget);

/** The validators met at `depth`, and what each holds. */
const metAt = (depth: number, walk: Walk): Map<unknown, Holds> => depthOf(depth, walk).met;

/**
 * A validator the walk is within, at one depth, which leads to others without taking a key ({@link Within}): it takes
 * the key below them one at a time.
 */
type Open = {
  readonly validator: unknown;
  readonly members: readonly unknown[];
  /** Whether it holds what its members agree on ({@link Within}), or an object whatever they hold. */
  readonly agrees: boolean;
  /** The index of the member it takes next. */
  next: number;
  /** What it holds, from the members taken so far. */
  held: Holds;
};

/**
 * Meets a validator at `depth`, which `met` holds the validators met at, and returns what it holds so far. One that
 * leads to others without taking a key, a wrapper, a chain, a union or a discriminated union, is opened, to take the
 * key below them in turn, and holds nothing yet but what it holds whatever they hold. It is marked as met before they
 * are taken, so one met again among them isn't walked again. The key is taken below any other at once, and what it
 * leads to is reached at the next depth ({@link stepFrom}): nothing else is met at the depth meanwhile.
 */
const meet = (
  validator: unknown,
  key: string,
  depth: number,
  walk: Walk,
  met: Map<unknown, Holds>,
  open: Open[],
): Holds => {
  const step = stepFrom(ask(validator, walk.budget), key);
  if (step.kind === 'within') {
    met.set(validator, 'none');
    const { members, agrees } = step;
    open.push({ validator, members, agrees, next: 0, held: agrees ? 'none' : 'object' });
    return 'none';
  }
  if (step.silent) walk.silentFrom = Math.min(walk.silentFrom, depth);
  if (step.to !== undefined) walk.next.push(step.to);
  met.set(validator, step.held);
  return step.held;
};

/**
 * Takes `key` below a validator at `depth`, and returns what it holds, as {@link meet} and {@link stepFrom} say. A
 * union holds what its members agree on ({@link agree}), so `union([object(…), nullable()])` holds an object, and a
 * discriminated union holds an object. Each validator is walked once per depth (`met`).
 *
 * The steps that take no key, from a wrapper to what it wraps, from a chain to its first step, from a union to a member
 * and from a discriminated union to a variant, are taken on a list the walk keeps, `open`, not on the call stack, so no
 * nesting of them runs the stack out. Each member is taken in turn.
 *
 * A schema says what it is made of when it is asked, so what it names can come to name it after it is built: a field
 * added to its record, a member pushed onto its list, a getter in its list or record that builds a new schema each time
 * it is read, or parts given to withParts that are changed later. The walk ends through an object or a list, since it
 * takes one key for each, and through a validator met again at the same depth. It reads at most {@link MOST_READS}
 * validators and entries for the whole path ({@link ask}), however the schema reads, so it ends for every other schema
 * too, and past them a part says nothing.
 */
const take = (validator: unknown, key: string, depth: number, walk: Walk): Holds => {
  const met = metAt(depth, walk);
  const open: Open[] = [];
  let at = validator;
  for (;;) {
    let held = met.get(at) ?? meet(at, key, depth, walk, met, open);
    // What `at` holds counts toward the union it is a member of. A union whose members are all taken is closed, and
    // what it holds counts toward the one it is a member of in turn
    let top = open.at(-1);
    while (top !== undefined) {
      if (top.agrees) top.held = agree(top.held, held);
      if (top.next < top.members.length) break;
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

/**
 * Where a validator leads without taking a key: to what required(), optional(), emptyAsOptional() and a wrapper of your
 * own wrap, a chain's first step, a union's members or a discriminated union's variants ({@link stepFrom}). The walk
 * reaches them at the same depth.
 */
type Within = {
  readonly kind: 'within';
  readonly members: readonly unknown[];
  /**
   * Whether it holds what they agree on ({@link agree}), as all but a discriminated union do. Its variants are walked,
   * so a field below one is found and the parents below them count, but what each one holds is dropped: it holds an
   * object whatever its variants say, since it picks one by a field of the object it is given.
   */
  readonly agrees: boolean;
};

/** Where a key leads below a validator that takes it ({@link stepFrom}). */
type Below = {
  readonly kind: 'below';
  /**
   * What the validator holds: a list for `array()`, `tupleOf()` and `tuple()`, an object for `object()`, `none` for a
   * validator that checks one value, whatever the key, and `unknown` for one that says nothing.
   */
  readonly held: Holds;
  /** The validator the key leads to, or undefined when it leads to none. */
  readonly to: unknown;
  /**
   * Whether the validator doesn't say what is below it at the key: it says nothing, or it is an object that isn't
   * strict and doesn't list the key.
   */
  readonly silent: boolean;
};

/** Where `key` leads from a validator: within it ({@link Within}), or below it ({@link Below}). */
type Step = Within | Below;

/** Where `key` leads from a validator, from what it says it is made of, as {@link Step} says. */
const stepFrom = (parts: SchemaParts | undefined, key: string): Step => {
  if (parts === undefined) return { kind: 'below', held: 'unknown', to: undefined, silent: true };
  switch (parts.kind) {
    case 'required':
    case 'optional':
    case 'emptyAsOptional':
    case 'wrapper': {
      return { kind: 'within', members: [parts.inner], agrees: true };
    }
    case 'chain': {
      // `at` reads no index past the end, so a chain with no steps leads to nothing, whatever Object.prototype holds
      return { kind: 'within', members: [parts.steps.at(0)], agrees: true };
    }
    case 'union': {
      return { kind: 'within', members: parts.members, agrees: true };
    }
    case 'discriminatedUnion': {
      return { kind: 'within', members: Object.values(parts.variants), agrees: false };
    }
    case 'object': {
      // A key the object doesn't list is no field of it. A strict object rejects the key, or drops it where the
      // schema's record has it with an entry the schema skips. One that isn't strict lets the key through
      if (Object.hasOwn(parts.fields, key))
        return { kind: 'below', held: 'object', to: parts.fields[key], silent: false };
      return { kind: 'below', held: 'object', to: undefined, silent: !parts.strict };
    }
    case 'array': {
      // A list that says a length has no field at or past it. An answer holds what it says as its own, so a length
      // planted on Object.prototype is none
      const length = Object.hasOwn(parts, 'length') ? parts.length : undefined;
      const has = INDEX.test(key) && (length === undefined || Number(key) < length);
      return { kind: 'below', held: 'list', to: has ? parts.item : undefined, silent: false };
    }
    case 'tuple': {
      // An index past the list's end is no item, whatever a prototype holds there
      const item = INDEX.test(key) && Number(key) < parts.items.length ? parts.items[Number(key)] : undefined;
      return { kind: 'below', held: 'list', to: item, silent: false };
    }
    case 'value': {
      // A validator that checks one value has nothing below it
      return { kind: 'below', held: 'none', to: undefined, silent: false };
    }
  }
};

/**
 * Walks the keys from a schema for a write, once, key by key: every validator the keys lead to at one depth is reached
 * before any at the next. So when the walk has read {@link MOST_READS} at a depth, every depth before it was walked
 * whole and says what it holds, and a long path takes no call frame for each key. Every answer about a write comes from
 * this one walk.
 */
const walkFrom = (schema: unknown, keys: readonly string[]): Walk => {
  const walk: Walk = {
    keys,
    budget: { left: MOST_READS },
    depths: [],
    next: [schema],
    silentFrom: keys.length,
    found: false,
  };
  for (let depth = 0; walk.next.length > 0; depth += 1) {
    const reached = walk.next;
    walk.next = [];
    for (const validator of reached) reach(validator, depth, walk);
  }
  return walk;
};

/** What the schema says of the path a walk took: a field when it found one, else whether a part on the way is silent. */
const knownBy = (walk: Walk): Known => (walk.found ? 'field' : walk.silentFrom < walk.keys.length ? 'unknown' : 'none');

/**
 * Whether the keys lead to a field, from a walk that goes depth first and stops at the first field it finds where the
 * keys end: a union's members are taken in order, and below each one the keys it leads to, before the next member. So
 * a field below an early member is found without reading the members after it. The walk keeps what it is still to
 * take on a list, not on the call stack, so a long path takes no call frame for each key. It reads at most
 * {@link MOST_READS} for the path, as {@link walkFrom} does, and each validator once per depth; once that is read, the
 * parts it asks say nothing, so a field only a later member holds is then `unknown`.
 */
const knownFrom = (schema: unknown, keys: readonly string[]): Known => {
  const budget: PartsBudget = { left: MOST_READS };
  const met: Set<unknown>[] = [];
  // What is still to take, the last first: a validator and how many keys lead to it
  const toTake: [validator: unknown, depth: number][] = [[schema, 0]];
  let silent = false;
  for (let next = toTake.pop(); next !== undefined; next = toTake.pop()) {
    const [validator, depth] = next;
    // `at` reads no index past the end, where a value planted on Object.prototype would be
    const key = keys.at(depth);
    if (key === undefined) return 'field';
    let seen = met.at(depth);
    if (seen === undefined) {
      seen = new Set();
      met.push(seen);
    }
    if (seen.has(validator)) continue;
    seen.add(validator);
    const step = stepFrom(ask(validator, budget), key);
    if (step.kind === 'within') {
      // Pushed last first, so the first is taken first
      for (let index = step.members.length - 1; index >= 0; index -= 1) toTake.push([step.members.at(index), depth]);
      continue;
    }
    silent ||= step.silent;
    if (step.to !== undefined) toTake.push([step.to, depth + 1]);
  }
  return silent ? 'unknown' : 'none';
};

/**
 * The `object()` validators the field the keys lead to resolves to ({@link SchemaFields.objectsAt}): the walk of
 * {@link knownFrom} to the end of the keys, taking every way a key leads there, then through what takes no key. It reads
 * at most {@link MOST_READS}, and each validator once per depth.
 */
const objectsFrom = (schema: unknown, keys: readonly string[]): ReadonlySet<unknown> => {
  const budget: PartsBudget = { left: MOST_READS };
  const met: Set<unknown>[] = [];
  const objects = new Set<unknown>();
  const toTake: [validator: unknown, depth: number][] = [[schema, 0]];
  for (let next = toTake.pop(); next !== undefined; next = toTake.pop()) {
    const [validator, depth] = next;
    let seen = met.at(depth);
    if (seen === undefined) {
      seen = new Set();
      met.push(seen);
    }
    if (seen.has(validator)) continue;
    seen.add(validator);
    const parts = ask(validator, budget);
    const key = keys.at(depth);
    // At the end of the keys an object() is what reads a plain object's keys; anything else is looked through
    if (key === undefined && parts?.kind === 'object') {
      objects.add(validator);
      continue;
    }
    const step = stepFrom(parts, key ?? '');
    if (step.kind === 'within') {
      for (const member of step.members) toTake.push([member, depth]);
      continue;
    }
    if (key !== undefined && step.to !== undefined) toTake.push([step.to, depth + 1]);
  }
  return objects;
};

/**
 * Asks a schema about its fields.
 *
 * @param schema - What the form was given: a railway schema, a Standard Schema, or any validator
 * @returns What the schema says. When it says nothing, every path with a key is `unknown`, and nothing is said of a
 *   parent.
 */
export const schemaFieldsOf = (schema: unknown): SchemaFields => ({
  knowsKeys: (keys) => knownFrom(schema, keys),
  objectsAt: (keys) => objectsFrom(schema, keys),
  forWrite: (keys) => {
    const walk = walkFrom(schema, keys);
    return {
      known: knownBy(walk),
      // The parent at key `i` is at depth `i + 1`, and nothing is said of it below a silent part
      parents: keys
        .slice(0, -1)
        .map((_, i) => (i < walk.silentFrom ? containerKindOf(walk.depths.at(i + 1)?.held) : undefined)),
    };
  },
});
