import { isPlainObject } from '@railway-ts/pipelines/schema';

import { DIGITS, getValueByPath, isMergeTarget, LISTED, missesItem, pathSegments, withoutPaths } from './utils';

import type { Known, SchemaFields } from './schemaFields';
import type { FieldPath, ParentKinds, Refusal } from './types';

/** Why an item binding names no field: its path names none, or its index names none ({@link itemFieldsOf}). */
type NoFieldReason = 'path' | 'index';

/** The field an item binding names, or why it names none. */
export type ItemField = { readonly path: FieldPath } | { readonly noField: NoFieldReason };

/**
 * What the form logs when it refuses a write: the schema says it has no field at the path. Once per field.
 *
 * @param path - The path as the caller wrote it, or the keys that lead to the field joined with dots
 * @returns The line
 */
const refusedWriteMessage = (path: FieldPath): string =>
  `useForm: the schema has no field "${path}", so the write was ignored.`;

/** What the form logs once when a write has no path segment: it names no field, whatever the schema. */
const EMPTY_PATH_MESSAGE = 'useForm: a write needs a field path, so the write was ignored.';

/**
 * What the form logs when an array helper that writes finds no list at its field: the field holds a value that is no
 * list and isn't empty, empty being missing, `null` or `''`. Once per field, whatever the schema.
 *
 * @param path - The path as the caller wrote it
 * @returns The line
 */
const noListMessage = (path: FieldPath): string => `useForm: "${path}" holds no list, so the write was ignored.`;

/**
 * What the form logs when a write goes into a list the values hold with a segment that is no index of it, such as
 * `items.01` or `items.first`, whatever the schema. Once per path.
 *
 * @param path - The path as the caller wrote it, or the key `setValues` was given
 * @returns The line
 */
const noItemMessage = (path: FieldPath): string =>
  `useForm: "${path}" names no item of the list it goes into, so the write was ignored.`;

/** What the form logs once when `setValues` is given no object of values, whatever the schema. */
const NOT_VALUES_MESSAGE = 'useForm: setValues needs an object of values, so the call was ignored.';

/** What the form logs once when a list operation is given an index that is no whole number, whatever the schema. */
const NO_INDEX_MESSAGE = "useForm: an array helper's index must be a whole number, so the call was ignored.";

/**
 * What the form logs once when an array helper's item binding is written or touched with an index, or a number
 * sub-field, that is no whole number from 0 up, whatever the schema.
 */
const NO_ITEM_INDEX_MESSAGE =
  "useForm: an array helper's item index must be a whole number from 0 up, so the write was ignored.";

// The keys the lines logged once per form are logged under: symbols, so no path can equal one, and no path can
// suppress such a line or be suppressed by it. Each line has a key of its own, so it shows whichever of the others a
// form has logged.
const NO_PATH = Symbol('no path');
const NOT_VALUES = Symbol('not values');
const NO_INDEX = Symbol('no index');
const NO_ITEM_INDEX = Symbol('no item index');

/**
 * The key a line that names a path is logged under: the path's segments, so one field is logged once however its path
 * is spelled (`a[0]`, `a.0`, `a.0.`), and a key that holds a dot is told apart from the path its characters spell.
 *
 * @param segments - The path's segments
 * @returns The key
 */
const lineKey = (segments: readonly string[]): string => JSON.stringify(segments);

/**
 * Reports a refusal as a form without `onRefusal` does: its line, with `console.error`.
 *
 * @param refusal - The refusal
 */
const logRefusal = (refusal: Refusal): void => {
  console.error(refusal.message);
};

/** Whether a value is a list: its items are whatever it holds, so they read as `unknown`, not `any`. */
const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);

/**
 * Whether a value is a whole number from 0 up, as an item's index or a sub-field that is a number must be: a number
 * that is a safe integer and not negative, or a bigint that isn't negative. Each prints as its digits.
 */
const isWholeFromZero = (value: unknown): boolean =>
  typeof value === 'bigint' ? value >= 0n : typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Whether an item's index names a row: a whole number from 0 up, or a string of digits. */
const isItemIndex = (index: unknown): boolean =>
  typeof index === 'string' ? DIGITS.test(index) : isWholeFromZero(index);

/**
 * An item's index as a path writes it, as JavaScript writes an index: a string of digits without its
 * leading zeros, so `'01'` names item 1, and a number or a bigint as it prints.
 */
const indexText = (index: unknown): string =>
  typeof index === 'string' ? index.replace(/^0+(?=\d)/, '') : String(index);

/** Whether a sub-field is given as a number or a bigint: an index, when it is a whole number from 0 up. */
const isNumberOrBigint = (subField: unknown): boolean => typeof subField === 'number' || typeof subField === 'bigint';

/**
 * A list operation's index as a number, or undefined when it is no whole number. A number with no fraction is one,
 * negative or infinite too, which is out of range; a bigint and a string of digits are their number. `NaN`, a number
 * with a fraction, and any other value are none.
 */
const wholeIndex = (index: unknown): number | undefined => {
  if (typeof index === 'bigint') return Number(index);
  if (typeof index === 'string') return DIGITS.test(index) ? Number(index) : undefined;
  return typeof index === 'number' && Math.trunc(index) === index ? index : undefined;
};

/**
 * The fields the item bindings of an array helper name, for the helper's list path: a function that gives, for an
 * item's index and sub-field, the list path, the index and the sub-field joined with dots, or why they name none. The
 * list path is judged once, here, and the index and the sub-field at each call. The index is a whole number from 0 up
 * or a string of digits, written as JavaScript writes an index, so `'01'` binds item 1 (`items.1.label`); the sub-field
 * is a string, which is a path below the item, or a whole number from 0 up, which names that index
 * (`getFieldProps(0, 1)` binds `matrix.0.1`). The types take any number as the index, `-1` and `NaN` included; anything
 * else only untyped code passes. The parts are judged in order, the list path first, and the first that names no field
 * decides:
 * - a list path that names none (no segment, or not a string), or a sub-field of a kind that is no path (`undefined`,
 *   `null`, a boolean, an object, a symbol), names no field for its path, so `''` gives no `.0.label`. A write or a
 *   touch through it logs the empty-path line.
 * - an index that is no whole number from 0 up, or a number sub-field that is none, names no field for its index, so
 *   `-1` gives no `matrix.-1.1`. A write or a touch through it logs the item-index line.
 *
 * @param listPath - The array helper's list path
 * @returns For an item's index, and the path or the index below the item, the field's path, or why the item names none
 */
export const itemFieldsOf = (listPath: FieldPath): ((index: number, subField: string) => ItemField) => {
  if (pathSegments(listPath).length === 0) return () => ({ noField: 'path' });
  return (index, subField) => {
    if (!isItemIndex(index) || (isNumberOrBigint(subField) && !isWholeFromZero(subField))) return { noField: 'index' };
    return typeof subField === 'string' || isNumberOrBigint(subField)
      ? { path: `${listPath}.${indexText(index)}.${subField}` }
      : { noField: 'path' };
  };
};

/**
 * The writes and calls a form refuses, each reported with one line, once: to the form's `onRefusal`, or else with
 * `console.error`. With every schema: a write or a touch whose path names no field, an item binding that names no field
 * ({@link itemFieldsOf}), a write into a list the values hold with a segment that is no index of it
 * ({@link missesItem}), an array helper's write to a field that holds no list, a list operation's index that is no
 * whole number, and `setValues` given no object of values. And a write to a path the schema says it has no field at: a
 * railway schema says what it is made of; any other schema says nothing, so no write is refused for what it says. A
 * path the schema doesn't say anything of (`unknown`) is never refused. A refused write changes nothing, and no setter
 * throws.
 *
 * Each check that asks the schema is given what it says ({@link SchemaFields}), so a form whose schema changes asks the
 * new one, with the same memory of the lines it has logged.
 */
export type Refusals = {
  /**
   * Sets where each refusal goes from now on: to `onRefusal`, the form's option, or to `console.error` when it is
   * undefined. What was reported stays reported.
   */
  reportTo: (onRefusal: ((refusal: Refusal) => void) | undefined) => void;
  /**
   * What the schema says of each parent a write to the field `path` names goes through, as `setFieldValue` makes it
   * ({@link ParentKinds}). A write with no parent goes through none: an empty list.
   *
   * The write is refused when the path has no segment, before the schema is asked, when the schema says it has no
   * field there, or, whatever the schema, when it goes into a list the values hold with a segment that is no index of
   * it, such as `items.01` ({@link missesItem}). Then the answer is undefined, and no list: an item of the list is
   * undefined only in a write that goes on.
   *
   * @param path - The path, in dot or bracket notation
   * @param fields - What the schema says
   * @param values - The form's latest values
   * @returns What the schema says of each parent on the way, or undefined when the write is refused
   */
  parentsToWrite: (path: FieldPath, fields: SchemaFields, values: unknown) => ParentKinds | undefined;
  /**
   * Whether the form takes a touch of the field `path` names, as `setFieldTouched` makes it. A touch changes no value,
   * so the schema doesn't refuse it: only a path with no segment is refused.
   */
  takesTouch: (path: FieldPath) => boolean;
  /**
   * Whether `setValues` takes what it was given: an object of values, a value the form looks inside other than a list
   * ({@link isMergeTarget}), that is, a plain object or a class instance with fields of its own and no type tag of its
   * own, read by its own keys. Anything else is refused: a primitive, a list and a function, and a value the form
   * treats as one value, such as a `Map`, a `Set`, a `Date`, a `RegExp`, an `Error`, a typed array or a class instance
   * with no fields of its own.
   */
  takesValues: (given: unknown) => boolean;
  /**
   * What `setValues` applies of what it was given: each key the schema has no field for is dropped, at any depth of the
   * plain objects given, the keys that lead to one being the path it writes, each key taken as it is. It looks inside a
   * plain object only at a field the schema has, since only there can a key be refused. Any other value is kept as it
   * was given, and what it contains isn't looked at: one that isn't a plain object, such as an array or a `File`, and
   * one at a path the schema doesn't speak for. An object that loses nothing, and holds nothing that does, is kept as it
   * is, not copied.
   *
   * A plain object given with keys that loses every one of them is dropped with them, at any depth, so the field keeps
   * what it held: `{ name: { first: 'A' } }` over a string `name` drops `name`, and what was given loses every key, so
   * nothing applies: an empty object. An object given empty loses nothing.
   *
   * Into values that are themselves a list, a key that is no index of it, such as `01` or `name`, is dropped too,
   * whatever the schema, once the schema's own refusals are: as a write with it is refused
   * ({@link Refusals.parentsToWrite}).
   *
   * @param given - What `setValues` was given: an object of values ({@link Refusals.takesValues})
   * @param fields - What the schema says
   * @param values - The form's latest values
   * @returns What applies
   */
  valuesToApply: (given: Record<string, unknown>, fields: SchemaFields, values: unknown) => Record<string, unknown>;
  /**
   * The list an array helper that writes builds on: the one the field holds, or a new one when the field holds nothing
   * (missing, `null` or `''`). Refused when the path has no segment, or the field holds anything else.
   *
   * @param path - The list's path
   * @param values - The form's latest values
   * @returns The list, or undefined when the write is refused
   */
  listToWrite: (path: FieldPath, values: Record<string, unknown>) => readonly unknown[] | undefined;
  /**
   * The index a list operation was given, as a number: a whole number, out of range included, or a bigint or a string
   * of digits as its number. One that is no whole number is refused.
   *
   * @param index - What the list operation was given
   * @returns The index, or undefined when the call is refused
   */
  listIndex: (index: unknown) => number | undefined;
  /**
   * Refuses a write or a touch through an item binding that names no field ({@link itemFieldsOf}), with the line for
   * why: the empty-path line for its path, logged once with every other write that names no field, and the item-index
   * line for its index, logged once on its own.
   */
  refuseItemField: (why: NoFieldReason) => void;
};

/**
 * A plain object `setValues` was given that is being filtered of the keys it refuses: its entries, read as it began,
 * those kept so far, the next to ask, and its key in the object below it on the stack, which it goes to.
 */
type Filtering = {
  readonly given: Record<string, unknown>;
  readonly entries: readonly (readonly [string, unknown])[];
  readonly kept: [string, unknown][];
  next: number;
  readonly key: string;
};

/** Whether a plain object is being filtered already, by a search of the stack ({@link Refusals.valuesToApply}). */
const isFiltering = (filtering: readonly Filtering[], value: object): boolean => {
  for (const filtered of filtering) if (filtered.given === value) return true;
  return false;
};

/**
 * Whether the schema names itself where a plain object being filtered already comes back, at `keys`: the field there
 * resolves to an `object()` the field of an earlier place of the object on the stack resolves to too
 * ({@link SchemaFields.objectsAt}), so the walk below would repeat with no end. Where the schema ends instead, the
 * walk goes on, as far as the schema goes.
 *
 * @param fields - What the schema says
 * @param filtering - The plain objects being filtered, outermost first, the first at `path`'s first `base` keys
 * @param path - The keys of the plain objects being filtered
 * @param base - How many keys of `path` lead to the first
 * @param keys - Where the object comes back
 * @param value - The object
 */
const namesItself = (
  fields: SchemaFields,
  filtering: readonly Filtering[],
  path: readonly string[],
  base: number,
  keys: readonly string[],
  value: object,
): boolean => {
  const now = fields.objectsAt(keys);
  for (const [index, filtered] of filtering.entries()) {
    if (filtered.given !== value) continue;
    const before = fields.objectsAt(path.slice(0, base + index));
    for (const object of now) if (before.has(object)) return true;
  }
  return false;
};

/**
 * What a plain object keeps once filtered: itself, when it lost no key and each value is the one given, a copy of what
 * it kept, or undefined when it was given keys and lost every one.
 */
const keptOf = ({ given, entries, kept }: Filtering): Record<string, unknown> | undefined => {
  if (kept.length === 0 && entries.length > 0) return undefined;
  // Kept as it is, not copied, when it lost no key and each value is the one given
  const unchanged = kept.length === entries.length && kept.every(([, held], i) => held === entries[i]?.[1]);
  return unchanged ? given : Object.fromEntries(kept);
};

/**
 * Creates the refusals of one form, which has reported no refusal, and reports with `console.error` until
 * {@link Refusals.reportTo} says otherwise. The form creates it once and keeps it as long as it lives, so a line
 * reported stays reported through a new schema, `resetForm()` and a `resetKey` change.
 *
 * @returns The refusals
 */
export const createRefusals = (): Refusals => {
  // The lines this form has reported, so each is reported once. A refused write is keyed by its path's segments
  // (lineKey), and a line reported once per form by its symbol. An array helper's write to a field that holds no list
  // is keyed by its path's segments in a set of its own, so it and a refusal of that path are each reported.
  const logged = new Set<string | symbol>();
  const holdsNoList = new Set<string>();
  // A write that names no item of a list it goes into, keyed by its path's segments in a set of its own, so it and a
  // refusal of that path by the schema are each reported
  const namesNoItem = new Set<string>();

  // Where each refusal goes the first time its line comes up: the form's onRefusal, or else console.error
  let report = logRefusal;

  /** Reports `message`, naming `path`, the first time `key` comes up in `seen`, and nothing after. */
  const logOnce = <TKey>(seen: Set<TKey>, key: TKey, message: string, path?: FieldPath): void => {
    if (seen.has(key)) return;
    seen.add(key);
    report({ message, path });
  };

  /** Logs the empty-path line, once per form, for every write, touch or item binding that names no field. */
  const logNoPath = (): void => logOnce(logged, NO_PATH, EMPTY_PATH_MESSAGE);

  /** Whether a path, whose segments these are, names no field: then a write there is refused, with every schema. */
  const namesNoField = (segments: readonly string[]): boolean => {
    if (segments.length > 0) return false;
    logNoPath();
    return true;
  };

  /**
   * Whether the schema says it has no field where `segments` lead, from what it says of a write there (`known`): then
   * the write is refused, and the first refusal of a field is logged, naming its path as `shown`.
   */
  const saysNoField = (known: Known, shown: FieldPath, segments: readonly string[]): boolean => {
    if (known !== 'none') return false;
    logOnce(logged, lineKey(segments), refusedWriteMessage(shown), shown);
    return true;
  };

  /**
   * Whether a write at `segments`, shown as `shown`, names no item of a list the values hold on its way: then it is
   * refused, and reported once per path.
   */
  const missesListItem = (values: unknown, segments: readonly string[], shown: FieldPath): boolean => {
    if (!missesItem(values, segments)) return false;
    logOnce(namesNoItem, lineKey(segments), noItemMessage(shown), shown);
    return true;
  };

  /**
   * What `setValues` was given below the keys `prefix`, without the keys it refuses ({@link Refusals.valuesToApply}).
   * Each key is asked as one key, whatever it holds, and logged with the keys joined with dots. It keeps a stack of its
   * own, so it takes no call frame for each level of the plain objects it is given.
   *
   * @returns What is kept, or undefined when it was given keys and lost every one
   */
  const withoutRefused = (
    given: Record<string, unknown>,
    fields: SchemaFields,
    prefix: readonly string[],
  ): Record<string, unknown> | undefined => {
    // The keys of the plain objects being filtered, after `prefix`, outermost first
    const path = [...prefix];
    const filtering: Filtering[] = [{ given, entries: Object.entries(given), kept: [], next: 0, key: '' }];
    let answer: Record<string, unknown> | undefined;
    // How many times each plain object is being filtered, made once more than LISTED are: below that the stack is
    // searched
    let walked: Map<object, number> | undefined;
    for (let top = filtering.at(-1); top !== undefined; top = filtering.at(-1)) {
      const entry = top.entries[top.next];
      if (entry === undefined) {
        // Filtered: what it keeps goes to its key in the object below it, and an object that lost every key it was
        // given is dropped
        filtering.pop();
        const count = walked?.get(top.given);
        if (count === undefined || count <= 1) walked?.delete(top.given);
        else walked?.set(top.given, count - 1);
        answer = keptOf(top);
        const around = filtering.at(-1);
        if (around === undefined) continue;
        path.pop();
        if (answer !== undefined) around.kept.push([top.key, answer]);
        continue;
      }
      top.next += 1;
      const [key, value] = entry;
      const keys = [...path, key];
      const known = fields.knowsKeys(keys);
      // A key the schema has no field for is dropped
      if (saysNoField(known, keys.join('.'), keys)) continue;
      // Only a plain object at a field can hold a key the schema refuses: any other value is kept as given
      if (known !== 'field' || !isPlainObject(value)) {
        top.kept.push([key, value]);
        continue;
      }
      // One met again inside itself, given a value that contains itself under a schema that names itself, would never
      // end: it is kept as given, its cycle with it. Under a schema that ends, it is walked again, as far as it goes
      const again = walked === undefined ? isFiltering(filtering, value) : walked.has(value);
      if (again && namesItself(fields, filtering, path, prefix.length, keys, value)) {
        top.kept.push([key, value]);
        continue;
      }
      path.push(key);
      filtering.push({ given: value, entries: Object.entries(value), kept: [], next: 0, key });
      if (walked !== undefined) walked.set(value, (walked.get(value) ?? 0) + 1);
      else if (filtering.length > LISTED) {
        walked = new Map();
        for (const filtered of filtering) walked.set(filtered.given, (walked.get(filtered.given) ?? 0) + 1);
      }
    }
    return answer;
  };

  return {
    reportTo: (onRefusal) => {
      report = onRefusal ?? logRefusal;
    },
    parentsToWrite: (path, fields, values) => {
      const segments = pathSegments(path);
      if (namesNoField(segments)) return undefined;
      const { known, parents } = fields.forWrite(segments);
      return saysNoField(known, path, segments) || missesListItem(values, segments, path) ? undefined : parents;
    },
    takesTouch: (path) => !namesNoField(pathSegments(path)),
    takesValues: (given) => {
      if (isMergeTarget(given)) return true;
      logOnce(logged, NOT_VALUES, NOT_VALUES_MESSAGE);
      return false;
    },
    valuesToApply: (given, fields, values) => {
      const kept = withoutRefused(given, fields, []) ?? {};
      if (!Array.isArray(values)) return kept;
      // Into values that are a list, only a key that is an index writes. `__proto__` is left for the merge to skip, as
      // it skips it in any values (deepMerge)
      return withoutPaths(kept, (key) => key !== '__proto__' && missesListItem(values, [key], key));
    },
    listToWrite: (path, values) => {
      const segments = pathSegments(path);
      if (namesNoField(segments)) return undefined;
      const held = getValueByPath(values, path);
      if (held == null || held === '') return [];
      if (isList(held)) return held;
      logOnce(holdsNoList, lineKey(segments), noListMessage(path), path);
      return undefined;
    },
    listIndex: (index) => {
      const at = wholeIndex(index);
      if (at === undefined) logOnce(logged, NO_INDEX, NO_INDEX_MESSAGE);
      return at;
    },
    refuseItemField: (why) => {
      if (why === 'path') logNoPath();
      else logOnce(logged, NO_ITEM_INDEX, NO_ITEM_INDEX_MESSAGE);
    },
  };
};
