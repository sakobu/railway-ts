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
 * what its places said last where members expected different things (`last`), given again while they expect the same.
 * One for each union, made as it is built.
 */
export type Voice = { readonly message: string | undefined; readonly prefix: string | undefined; readonly last: Last };

/**
 * What a union's places said last where members expected different things, and what they expected: each kind, and each
 * list of values, which is frozen, so one that is the same list holds the same values.
 */
type Last = { expected: readonly Expected[] | undefined; message: string };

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
  last: { expected: undefined, message: '' },
});

/** Whether a union says something of its own at its places: a `message` or an `errorPrefix`. */
const isHeard = (voice: Voice | undefined): voice is Voice =>
  voice !== undefined && (voice.message !== undefined || voice.prefix !== undefined);

/**
 * The checks that set members aside, in member order, and, for each, the unions between it and the union that reports
 * that say something of their own ({@link isHeard}), the outermost first: undefined while none does.
 */
type Checks = { readonly checks: readonly CheckMisfit[]; readonly voices: (readonly Voice[])[] | undefined };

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
 * The checks that set members aside, in member order: a member that is a union whose members are all set aside counts
 * as its members, however deep, read with a stack of its own, and the unions between that say something of their own
 * are kept beside each check.
 *
 * @param misfits - Why each member is set aside
 * @returns Each check, and the unions between
 */
const checksOf = (misfits: readonly Misfit[]): Checks => {
  if (allChecks(misfits)) return { checks: misfits, voices: undefined };
  const checks: CheckMisfit[] = [];
  const voices: (readonly Voice[])[] = [];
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
  return { checks, voices: heard ? voices : undefined };
};

/**
 * Which checks give the places: those that set a member aside at a field, when one did, and of them those after which
 * the most fields of fixed values matched, all of them on a tie; else every check, at the union's own path.
 *
 * @param checks - The checks that set members aside, in member order
 * @returns Their indexes, in order, and whether they are at fields
 */
const placedBy = (checks: readonly CheckMisfit[]): { readonly indexes: number[]; readonly atFields: boolean } => {
  let most = -1;
  for (const check of checks) if (check.key !== undefined && check.matched > most) most = check.matched;
  const indexes: number[] = [];
  for (let i = 0; i < checks.length; i += 1) {
    // eslint-disable-next-line security/detect-object-injection -- numeric index over own array
    const check = checks[i]!;
    if (most === -1 || (check.key !== undefined && check.matched === most)) indexes.push(i);
  }
  return { indexes, atFields: most !== -1 };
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
  const { checks, voices } = checksOf(misfits);
  const { indexes, atFields } = placedBy(checks);
  if (!atFields) return [{ path: pathOf(at), message: voice.message ?? saidAt(checks, voices, indexes, voice) }];
  // The fields, each once, in member order, and the checks at each
  const fields = new Map<string, number[]>();
  for (const i of indexes) {
    // eslint-disable-next-line security/detect-object-injection -- an index of the list
    const key = checks[i]!.key!;
    const there = fields.get(key);
    if (there === undefined) fields.set(key, [i]);
    else there.push(i);
  }
  const places: ValidationError[] = [];
  for (const [key, there] of fields) {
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
 * @param there - The indexes of the checks at the place, in member order: one at least
 * @param voice - What the union that reports says
 * @returns The message
 */
const saidAt = (
  checks: readonly CheckMisfit[],
  voices: (readonly Voice[])[] | undefined,
  there: readonly number[],
  voice: Voice,
): string => {
  const expected = expectedAt(checks, there);
  if (voices === undefined)
    return expected.length > 1 ? expectedMessage(expected, voice) : checks[there[0]!]!.message();
  let prefix = '';
  let speaker = voice;
  let at = there;
  // Down the unions the first check is below, while the checks there count as what one of them says
  for (let depth = 0; ; depth += 1) {
    const first = at[0]!;
    // eslint-disable-next-line security/detect-object-injection -- an index of the list
    const next = voices[first]![depth];
    if (expected.length > 1 && (next === undefined || !allBelow(voices, at, depth, next))) {
      return `${prefix}${expectedMessage(expected, speaker)}`;
    }
    // eslint-disable-next-line security/detect-object-injection -- an index of the list
    if (next === undefined) return `${prefix}${checks[first]!.message()}`;
    // eslint-disable-next-line security/detect-object-injection -- an index of the list
    if (expected.length === 1) at = at.filter((i) => voices[i]![depth] === next);
    if (next.prefix !== undefined) prefix = `${prefix}${next.prefix}: `;
    if (next.message !== undefined) return `${prefix}${next.message}`;
    speaker = next;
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
const allBelow = (voices: (readonly Voice[])[], at: readonly number[], depth: number, union: Voice): boolean => {
  // eslint-disable-next-line security/detect-object-injection -- an index of the list
  for (const i of at) if (voices[i]![depth] !== union) return false;
  return true;
};

/**
 * What the checks at a place expected, each once, in member order: a kind once, and a list of values once, as `oneOf()`
 * compares the values it named. Told apart through a `Set` of kinds and lists by their first value, so a place where
 * many members are set aside, each with a value of its own, costs time in proportion to their number.
 *
 * @param checks - The checks that set members aside
 * @param there - The indexes of the checks at the place, in member order
 * @returns What they expected, each once
 */
const expectedAt = (checks: readonly CheckMisfit[], there: readonly number[]): Expected[] => {
  const expected: Expected[] = [];
  // The kinds, of which there are eight
  let kinds: Expected[] | undefined;
  // The first list of each first value, which a Map matches as includes does, a list that is empty by undefined; and
  // the lists after it with the same first value
  let firsts: Map<unknown, readonly ValuePrimitive[]> | undefined;
  let more: Map<unknown, (readonly ValuePrimitive[])[]> | undefined;
  for (const i of there) {
    // eslint-disable-next-line security/detect-object-injection -- an index of the list
    const one = checks[i]!.expected;
    if (typeof one === 'string') {
      if (kinds?.includes(one)) continue;
      (kinds ??= []).push(one);
      expected.push(one);
      continue;
    }
    const head = (firsts ??= new Map()).get(one[0]);
    if (head === undefined) {
      firsts.set(one[0], one);
      expected.push(one);
      continue;
    }
    if (head === one || holdsSame(head, one)) continue;
    const after = (more ??= new Map()).get(one[0]);
    if (after === undefined) more.set(one[0], [one]);
    else if (holdsAny(after, one)) continue;
    else after.push(one);
    expected.push(one);
  }
  return expected;
};

/**
 * Whether one of the lists holds the same values as `one`, in the same order.
 *
 * @param lists - Lists of values
 * @param one - Another
 * @returns Whether one of them does
 */
const holdsAny = (lists: readonly (readonly ValuePrimitive[])[], one: readonly ValuePrimitive[]): boolean => {
  for (const list of lists) if (list === one || holdsSame(list, one)) return true;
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
 * (`Expected 'auto' or a number`). Given again while the checks expect the same kinds and the same lists of values.
 *
 * @param expected - What the checks expected, each once, in member order: two at least
 * @param voice - What the union that says it says, whose places' last message it keeps
 * @returns The message
 */
const expectedMessage = (expected: readonly Expected[], voice: Voice): string => {
  const { last } = voice;
  if (holdsSameExpected(last.expected, expected)) return last.message;
  last.expected = expected;
  last.message = expectedNow(expected);
  return last.message;
};

/**
 * Whether a place's checks expect what they expected last: the same kinds, and the same lists of values, in order.
 *
 * @param last - What they expected last, or undefined
 * @param expected - What they expect now
 * @returns Whether it is the same
 */
const holdsSameExpected = (last: readonly Expected[] | undefined, expected: readonly Expected[]): boolean => {
  if (last?.length !== expected.length) return false;
  for (let i = 0; i < expected.length; i += 1) {
    // eslint-disable-next-line security/detect-object-injection -- an index below both lengths
    if (last[i] !== expected[i]) return false;
  }
  return true;
};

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
