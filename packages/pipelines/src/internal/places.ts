// What a union reports when a value fits none of its members: one error for each place, saying what was expected
// there. Made only when the union reports it, from why each member was set aside ({@link Misfit}), in a loop with a
// stack of its own, and in time in proportion to the number of members, however many there are.
//
// Not part of the package's API.

import { holdsSame, nameInMessage, oneOfMessage } from '../schema/plain';

import { below, pathOf, type At } from './paths';

import type { ValidationError } from '../schema/core';
import type { ValuePrimitive } from '../schema/parts';
import type { CheckMisfit, Expected, MembersMisfit, Misfit } from './own';

/**
 * What a union says at the places where a value fits none of its members: its own `message` and `errorPrefix`, and
 * what the checks at its places expected (`seen`), given again while they expect the same: by what the first of them
 * expected, the sets of checks with that first, in the order they were kept. One for each union, made as it is built;
 * `seen` made as it first fails at a place of several checks.
 */
export type Voice = {
  readonly message: string | undefined;
  readonly prefix: string | undefined;
  seen: Map<Expected, Seen[]> | undefined;
};

/**
 * What the checks at one of a union's places expected when it made that place: each kind, and each list of values,
 * which is frozen, so one that is the same list holds the same values; in member order (`given`), and each once
 * (`once`); and, where that is more than one thing, the message that says them, made when first said (`message`). A
 * union whose value fits no member most often fails as it did for a value before, so a place whose checks expect the
 * same kinds and the same lists, in the same order, is said with nothing made ({@link expectedAt}).
 */
type Seen = { readonly given: readonly Expected[]; readonly once: readonly Expected[]; message: string | undefined };

/**
 * How many first expectations a union keeps sets of checks by: a place whose checks take turns, as when values fail by
 * one tag and by another in turn, is said from what was kept for each, and a union whose members are swapped for
 * others, each with lists of its own, keeps no more. Once it holds that many, it keeps no new one ({@link expectedAt}).
 */
export const FIRSTS_KEPT = 32;

/** How many sets of checks with the same first expectation a union keeps; once it holds that many, it keeps no more. */
export const SETS_KEPT = 4;

/**
 * What a union says at its places: its own `message` and `errorPrefix`, an empty prefix being none, as it is for the
 * errors a union reports.
 *
 * @param message - Its `message`, or undefined
 * @param prefix - Its `errorPrefix`, or undefined
 * @returns Its voice
 */
export const voiceOf = (message: string | undefined, prefix: string | undefined): Voice => ({
  message,
  prefix: prefix === '' ? undefined : prefix,
  seen: undefined,
});

/** Whether a union says something of its own at its places: a `message` or an `errorPrefix`. */
const isHeard = (voice: Voice | undefined): voice is Voice =>
  voice !== undefined && (voice.message !== undefined || voice.prefix !== undefined);

/**
 * For each check that set a member aside, the unions between it and the union that reports that say something of their
 * own ({@link isHeard}), the outermost first.
 */
type Voices = (readonly Voice[])[];

/** No union between a check and the union that reports it says anything of its own. */
const NONE: readonly Voice[] = /* @__PURE__ */ Object.freeze([]);

/**
 * Whether no member set aside is a union: then each is a check.
 *
 * @param misfits - Why each member is set aside
 * @returns Whether each is a check
 */
const allChecks = (misfits: readonly Misfit[]): misfits is readonly CheckMisfit[] => {
  for (const misfit of misfits) if (misfit.by === 'members') return false;
  return true;
};

/**
 * The checks that set members aside, in member order, where a member is a union whose members are all set aside: it
 * counts as its members, however deep, read with a stack of its own, and the unions between that say something of their
 * own are kept beside each check.
 *
 * @param misfits - Why each member is set aside: a union among them
 * @returns Each check, and the unions between, undefined when none says anything of its own
 */
const checksOf = (misfits: readonly Misfit[]): readonly [CheckMisfit[], Voices | undefined] => {
  const checks: CheckMisfit[] = [];
  const voices: Voices = [];
  let heard = false;
  // The next misfit is the last on the stack, with the unions above it: a list goes on it from its end
  const stack: (readonly [Misfit, readonly Voice[]])[] = [];
  const pushAll = (list: readonly Misfit[], above: readonly Voice[]): void => {
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
    for (let i = list.length - 1; i >= 0; i -= 1) stack.push([list[i]!, above]);
  };
  pushAll(misfits, NONE);
  for (let next = stack.pop(); next !== undefined; next = stack.pop()) {
    const [misfit, above] = next;
    if (misfit.by !== 'members') {
      checks.push(misfit);
      voices.push(above);
      continue;
    }
    const { voice } = misfit;
    if (!isHeard(voice)) {
      pushAll(misfit.misfits, above);
      continue;
    }
    heard = true;
    pushAll(misfit.misfits, [...above, voice]);
  }
  return [checks, heard ? voices : undefined];
};

/**
 * What a union that no member fits reports: one error for each place. The places are the fields members were set aside
 * at, in member order, when the value is a record some member was set aside at a field of, and of those the fields of
 * the members after which the most fields of fixed values matched, all of them on a tie; members set aside by kind or
 * by value add nothing then. Else the union's own path. Each place says the union's own `message`, when it has one, or
 * what the checks that set members aside there expected ({@link saidAt}).
 *
 * @param misfits - Why each member is set aside, in member order
 * @param at - The union's path
 * @param voice - What the union says at its places
 * @returns The errors, one for each place
 */
export const placesOf = (misfits: readonly Misfit[], at: At, voice: Voice): ValidationError[] => {
  let checks: readonly CheckMisfit[];
  let voices: Voices | undefined;
  if (allChecks(misfits)) checks = misfits;
  else [checks, voices] = checksOf(misfits);
  // How many fields of fixed values the members set aside furthest matched; -1 when none was set aside at a field
  let most = -1;
  for (const check of checks) if (check.key !== undefined && check.matched > most) most = check.matched;
  if (most === -1) return [{ path: pathOf(at), message: voice.message ?? saidAt(checks, voices, undefined, voice) }];
  // The fields of the members set aside furthest, each once, in member order, and the checks at each: the first field's
  // apart, as most often every check is at the one field, and any other in a Map
  let first: string | undefined;
  const atFirst: number[] = [];
  let others: Map<string, number[]> | undefined;
  for (let i = 0; i < checks.length; i += 1) {
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
    const { key, matched } = checks[i]!;
    if (key === undefined || matched !== most) continue;
    if (first === undefined || key === first) {
      first = key;
      atFirst.push(i);
      continue;
    }
    const there = (others ??= new Map()).get(key);
    if (there === undefined) others.set(key, [i]);
    else there.push(i);
  }
  const places: ValidationError[] = [
    { path: pathOf(below(at, first!)), message: voice.message ?? saidAt(checks, voices, atFirst, voice) },
  ];
  if (others === undefined) return places;
  for (const [key, there] of others) {
    places.push({ path: pathOf(below(at, key)), message: voice.message ?? saidAt(checks, voices, there, voice) });
  }
  return places;
};

/**
 * What one place says, as a check's own message is said: where the checks there expected one thing, what the first
 * says, its own message or its default; where they expected different things, what each expected
 * ({@link expectedMessage}), but where they all count as one union set aside, which says what it says there. A union
 * between that says something of its own is one of them: its `message`, when it has one, is what it says, and its
 * `errorPrefix` goes before what it says, so the outermost's prefix comes first. Members' own messages are never joined.
 *
 * @param checks - The checks that set members aside, in member order
 * @param voices - The unions between each and the union that reports, which say something of their own
 * @param there - The indexes of the checks at the place, in member order, one at least; undefined for every check
 * @param voice - What the union that reports says
 * @returns The message
 */
const saidAt = (
  checks: readonly CheckMisfit[],
  voices: Voices | undefined,
  there: readonly number[] | undefined,
  voice: Voice,
): string => {
  // One check expects one thing: nothing to tell apart, and nothing to keep
  const seen = (there === undefined ? checks.length : there.length) > 1 ? expectedAt(checks, there, voice) : undefined;
  return voices === undefined ? saidByChecks(checks, there, seen) : saidThrough(checks, voices, there, seen);
};

/**
 * What one place says where no union between says anything of its own ({@link saidAt}): what the first check says
 * where the checks there expected one thing, else what each expected.
 *
 * @param checks - The checks that set members aside, in member order
 * @param there - The indexes of the checks at the place, in member order, one at least; undefined for every check
 * @param seen - What the checks there expected, or undefined for one check
 * @returns The message
 */
const saidByChecks = (
  checks: readonly CheckMisfit[],
  there: readonly number[] | undefined,
  seen: Seen | undefined,
): string =>
  seen !== undefined && seen.once.length > 1
    ? expectedMessage(seen)
    : checks[there === undefined ? 0 : there[0]!]!.message();

/**
 * What one place says where a union between says something of its own ({@link saidAt}).
 *
 * @param checks - The checks that set members aside, in member order
 * @param voices - The unions between each and the union that reports, which say something of their own
 * @param there - The indexes of the checks at the place, in member order, one at least; undefined for every check
 * @param seen - What the checks there expected, or undefined for one check
 * @returns The message
 */
const saidThrough = (
  checks: readonly CheckMisfit[],
  voices: Voices,
  there: readonly number[] | undefined,
  seen: Seen | undefined,
): string => {
  // What the checks expected, where it is more than one thing
  const different = seen !== undefined && seen.once.length > 1 ? seen : undefined;
  let prefix = '';
  let at = there ?? checks.map((_, i) => i);
  // Down the unions the first check is below, while the checks there count as what one of them says
  for (let depth = 0; ; depth += 1) {
    const first = at[0]!;
    // eslint-disable-next-line security/detect-object-injection -- an index of the list
    const next = voices[first]![depth];
    if (different !== undefined && (next === undefined || !allBelow(voices, at, depth, next))) {
      return `${prefix}${expectedMessage(different)}`;
    }
    // eslint-disable-next-line security/detect-object-injection -- an index of the list
    if (next === undefined) return `${prefix}${checks[first]!.message()}`;
    // eslint-disable-next-line security/detect-object-injection -- an index of the list
    if (different === undefined) at = at.filter((i) => voices[i]![depth] === next);
    if (next.prefix !== undefined) prefix = `${prefix}${next.prefix}: `;
    if (next.message !== undefined) return `${prefix}${next.message}`;
  }
};

/**
 * Whether every check at a place is below the same union, at the same depth.
 *
 * @param voices - The unions between each check and the union that reports
 * @param at - The checks at the place
 * @param depth - How many unions down
 * @param union - The union
 * @returns Whether each is below it
 */
const allBelow = (voices: Voices, at: readonly number[], depth: number, union: Voice): boolean => {
  // eslint-disable-next-line security/detect-object-injection -- an index of the list
  for (const i of at) if (voices[i]![depth] !== union) return false;
  return true;
};

/**
 * A bit for each kind a check can expect, so a place's kinds are told apart with nothing made. A switch, which compares
 * the kind with each: a lookup in a record by the kind took 10 to 15 ns more for each failing union under Node.
 *
 * @param kind - A kind
 * @returns Its bit
 */
const kindBit = (kind: Exclude<Expected, readonly unknown[]>): number => {
  switch (kind) {
    case 'string': {
      return 1;
    }
    case 'number': {
      return 2;
    }
    case 'boolean': {
      return 4;
    }
    case 'bigint': {
      return 8;
    }
    case 'null': {
      return 16;
    }
    case 'date': {
      return 32;
    }
    case 'object': {
      return 64;
    }
    case 'array': {
      return 128;
    }
  }
};

/** How many lists of values a place's are compared with each before, as with few that costs less than a Map. */
const FEW = 8;

/**
 * Lists of values, by their first value, which a Map matches as `includes` does, a list that is empty by `undefined`:
 * the first list of each first value, and the lists after it with the same first value.
 */
type ByFirst = { readonly firsts: Map<unknown, readonly ValuePrimitive[]>; more: Map<unknown, ValueLists> | undefined };

/** Lists of values. */
type ValueLists = (readonly ValuePrimitive[])[];

/**
 * What the checks at a place expected, each once, in member order (`once`): a kind once, and a list of values once, as
 * `oneOf()` compares the values it named. Kinds told apart by a bit each, and lists, past a few, by their first value,
 * so a place where many members are set aside, each with a value of its own, costs time in proportion to their number.
 * Where the checks expect what checks at a place the union made before expected, and still keeps, the same kinds and
 * the same lists in the same order, what it found then is given again, with nothing made or compared but each with
 * what it was. Kept by what the first check expected, for the first {@link FIRSTS_KEPT} of those, and the first
 * {@link SETS_KEPT} sets of checks for each: past them, a place is made as it was before anything was kept, and nothing
 * kept is dropped. So a union whose kept firsts or sets are no longer in use makes new places anew.
 *
 * @param checks - The checks that set members aside
 * @param there - The indexes of the checks at the place, in member order, two at least; undefined for every check
 * @param voice - What the union that reports says, which keeps what its places' checks expected
 * @returns What they expected, as given and each once, kept for the next place whose checks expect the same
 */
const expectedAt = (checks: readonly CheckMisfit[], there: readonly number[] | undefined, voice: Voice): Seen => {
  const count = there === undefined ? checks.length : there.length;
  const first = checks[there === undefined ? 0 : there[0]!]!.expected;
  const kept = voice.seen?.get(first);
  if (kept !== undefined) {
    for (const before of kept) if (expectsAgain(checks, there, count, before.given)) return before;
  }
  const expected: Expected[] = [];
  let kinds = 0;
  let lists = 0;
  let byFirst: ByFirst | undefined;
  for (let k = 0; k < count; k += 1) {
    // eslint-disable-next-line security/detect-object-injection -- an index below the count
    const one = checks[there === undefined ? k : there[k]!]!.expected;
    if (typeof one === 'string') {
      const bit = kindBit(one);
      if ((kinds & bit) !== 0) continue;
      kinds |= bit;
      expected.push(one);
      continue;
    }
    if (byFirst === undefined ? holdsAmong(expected, one) : heldBy(byFirst, one)) continue;
    expected.push(one);
    lists += 1;
    // Past a few, the lists held are told apart by their first value from then on
    if (byFirst === undefined && lists > FEW) byFirst = byFirstOf(expected);
  }
  // Where no check expected what one before it did, what they expected is what each once is
  const given = expected.length === count ? expected : givenAt(checks, there, count);
  const seen: Seen = { given, once: expected, message: undefined };
  // A full table keeps no more, and drops nothing: dropping the earliest kept (Map.keys(), delete, set and a new list,
  // or shift and push) cost each place made past the bound more than keeping nothing did. 20,000 values whose 33
  // firsts take turns took 84.4 ms under Bun and 101.1 under Node dropping the earliest, 71.5 and 81.4 keeping no
  // more, where they took 75.1 and 92.1 before any place was kept; with 5 sets under one first, 21.3 and 30.2, 16.5
  // and 23.7, where they took 19.6 and 30.0
  if (kept === undefined) {
    const firsts = (voice.seen ??= new Map());
    if (firsts.size < FIRSTS_KEPT) firsts.set(first, [seen]);
  } else if (kept.length < SETS_KEPT) kept.push(seen);
  return seen;
};

/**
 * Whether the checks at a place expect what a set kept of them expected: the same kinds and the same lists, in order.
 *
 * @param checks - The checks that set members aside
 * @param there - The indexes of the checks at the place, in member order; undefined for every check
 * @param count - How many checks are at the place
 * @param given - What the set kept expected, as given
 * @returns Whether they expect it again
 */
const expectsAgain = (
  checks: readonly CheckMisfit[],
  there: readonly number[] | undefined,
  count: number,
  given: readonly Expected[],
): boolean => {
  if (given.length !== count) return false;
  for (let k = 0; k < count; k += 1) {
    // eslint-disable-next-line security/detect-object-injection -- an index below the count
    if (checks[there === undefined ? k : there[k]!]!.expected !== given[k]) return false;
  }
  return true;
};

/**
 * What the checks at a place expected, each as it said it, in member order.
 *
 * @param checks - The checks that set members aside
 * @param there - The indexes of the checks at the place, in member order; undefined for every check
 * @param count - How many checks are at the place
 * @returns What each expected
 */
const givenAt = (checks: readonly CheckMisfit[], there: readonly number[] | undefined, count: number): Expected[] => {
  const given: Expected[] = [];
  // eslint-disable-next-line security/detect-object-injection -- an index below the count
  for (let k = 0; k < count; k += 1) given.push(checks[there === undefined ? k : there[k]!]!.expected);
  return given;
};

/**
 * Whether what checks expected holds a list with the same values as `one`, in the same order: each compared.
 *
 * @param expected - What the checks before expected, each once
 * @param one - A list of values
 * @returns Whether it holds one
 */
const holdsAmong = (expected: readonly Expected[], one: readonly ValuePrimitive[]): boolean => {
  for (const each of expected) if (typeof each !== 'string' && (each === one || holdsSame(each, one))) return true;
  return false;
};

/**
 * The lists of values what checks expected holds, by their first value.
 *
 * @param expected - What the checks expected, each once
 * @returns The lists, by their first value
 */
const byFirstOf = (expected: readonly Expected[]): ByFirst => {
  const byFirst: ByFirst = { firsts: new Map(), more: undefined };
  for (const each of expected) if (typeof each !== 'string') heldBy(byFirst, each);
  return byFirst;
};

/**
 * Whether lists by their first value hold one with the same values as `one`, in the same order: else it is added.
 *
 * @param byFirst - The lists, by their first value
 * @param one - A list of values
 * @returns Whether they held one
 */
const heldBy = (byFirst: ByFirst, one: readonly ValuePrimitive[]): boolean => {
  const { firsts } = byFirst;
  const head = firsts.get(one[0]);
  if (head === undefined) {
    firsts.set(one[0], one);
    return false;
  }
  if (head === one || holdsSame(head, one)) return true;
  const after = (byFirst.more ??= new Map()).get(one[0]);
  if (after === undefined) {
    byFirst.more.set(one[0], [one]);
    return false;
  }
  for (const list of after) if (list === one || holdsSame(list, one)) return true;
  after.push(one);
  return false;
};

/** How a message names a kind a check expected. */
const NOUNS: Readonly<Record<Exclude<Expected, readonly unknown[]>, string>> = {
  string: 'a string',
  number: 'a number',
  boolean: 'a boolean',
  bigint: 'a bigint',
  null: 'null',
  date: 'a Date',
  object: 'an object',
  array: 'an array',
};

/**
 * The message of a place where checks expected different things: where they all expected fixed values, the message
 * `oneOf()` gives for those values (`Value must be one of: circle, square`); else `Expected ` and what each takes, in
 * order, each once, a kind by its noun and a value as `literal()` names it, joined by commas and a last `or`
 * (`Expected 'auto' or a number`). Made once for what the checks at a place expected, and given again while they
 * expect the same kinds and the same lists of values ({@link expectedAt}).
 *
 * @param seen - What the checks at the place expected: two things at least
 * @returns The message
 */
const expectedMessage = (seen: Seen): string => (seen.message ??= expectedNow(seen.once));

/**
 * The message of a place where checks expected different things, made now ({@link expectedMessage}).
 *
 * @param expected - What the checks expected, each once, in member order: two at least
 * @returns The message
 */
const expectedNow = (expected: readonly Expected[]): string => {
  if (expected.every((one) => typeof one !== 'string')) return oneOfMessage(expected.flat());
  const names: string[] = [];
  // Each value once, as a Set matches them: NaN once, and 0 and -0 as one
  const named = new Set<unknown>();
  for (const one of expected) {
    if (typeof one === 'string') {
      // eslint-disable-next-line security/detect-object-injection -- a kind, one of NOUNS' keys
      names.push(NOUNS[one]);
      continue;
    }
    for (const value of one) {
      if (named.has(value)) continue;
      named.add(value);
      names.push(nameInMessage(value, "'"));
    }
  }
  const last = names.pop()!;
  return `Expected ${names.length === 0 ? last : `${names.join(', ')} or ${last}`}`;
};

/**
 * Why a union is set aside when the value fits none of its members, as the union above reads it: its members' reasons,
 * and what it says at its places.
 *
 * @param misfits - Why each member is set aside, in member order
 * @param voice - What the union says at its places
 * @returns Why it is set aside
 */
export const membersMisfit = (misfits: readonly Misfit[], voice: Voice): MembersMisfit => ({
  by: 'members',
  misfits,
  voice,
});
