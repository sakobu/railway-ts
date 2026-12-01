import { getValueByPath, isPlainObject, pathSegments } from './utils';

import type { Known, SchemaFields } from './schemaFields';
import type { ContainerKind, FieldPath } from './types';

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
// suppress such a line or be suppressed by it. The item-index line has a key of its own, so it shows even after the
// empty-path line has.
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
 * Logs `message` with `console.error` the first time `key` is logged into `seen`, and nothing after.
 *
 * @param seen - The keys logged so far
 * @param key - What the line is about
 * @param message - The line
 */
const logOnce = <TKey>(seen: Set<TKey>, key: TKey, message: string): void => {
  if (seen.has(key)) return;
  seen.add(key);
  console.error(message);
};

/**
 * Whether `setValues` was given an object of values: any object but a list, read by its own keys. `null`, `undefined`,
 * a primitive, a list and a function are none.
 */
const isObjectOfValues = (given: unknown): boolean =>
  typeof given === 'object' && given !== null && !Array.isArray(given);

/** Whether a value is a list: its items are whatever it holds, so they read as `unknown`, not `any`. */
const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);

/**
 * The writes a form refuses, each logged with one line, once. A write is refused when its path names no field, with
 * every schema, or when the schema says it has no field there. A railway schema says what it is made of; any other
 * schema says nothing, so no write is refused for what it says. A path the schema doesn't say anything of (`unknown`)
 * is never refused. A refused write changes nothing, and no setter throws.
 *
 * Each check that asks the schema is given what it says ({@link SchemaFields}), so a form whose schema changes asks the
 * new one, with the same memory of the lines it has logged.
 */
export type Refusals = {
  /**
   * Checks a write to the field `path` names, as `setFieldValue` makes it: refused when the path has no segment, before
   * the schema is asked, or when the schema says it has no field there.
   *
   * @param path - The path, in dot or bracket notation
   * @param fields - What the schema says
   * @returns What the schema says of each parent on the way, so a parent the values don't hold is created as that, or
   *   undefined when the write is refused
   */
  write: (path: FieldPath, fields: SchemaFields) => readonly (ContainerKind | undefined)[] | undefined;
  /**
   * Whether a touch of the field `path` names goes on. A touch changes no value, so the schema doesn't refuse it: only
   * a path with no segment is refused.
   */
  touch: (path: FieldPath) => boolean;
  /** Whether `setValues` takes what it was given: an object of values, read by its own keys. */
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
   * @param given - What `setValues` was given: an object of values ({@link Refusals.takesValues})
   * @param fields - What the schema says
   * @returns What applies
   */
  valuesToApply: (given: Record<string, unknown>, fields: SchemaFields) => Record<string, unknown>;
  /**
   * The list an array helper that writes builds on: the one the field holds, or a new one when the field holds nothing
   * (missing, `null` or `''`). Refused when the path has no segment, or the field holds anything else.
   *
   * @param path - The list's path
   * @param values - The form's latest values
   * @returns The list, or undefined when the write is refused
   */
  listToWrite: (path: FieldPath, values: Record<string, unknown>) => readonly unknown[] | undefined;
  /** Refuses a list operation given an index that is no whole number. */
  noIndex: () => void;
  /** Refuses a write or a touch through an item binding whose index, or number sub-field, is no whole number from 0 up. */
  noItemIndex: () => void;
};

/**
 * Creates the refusals of one form, which has logged no line. The form creates it once and keeps it as long as it
 * lives, so a line logged stays logged through a new schema, `resetForm()` and a `resetKey` change.
 *
 * @returns The refusals
 */
export const createRefusals = (): Refusals => {
  // The lines this form has logged, so each is logged once. A refused write is keyed by its path's segments (lineKey),
  // and a line logged once per form by its symbol. An array helper's write to a field that holds no list is keyed by
  // its path's segments in a set of its own, so it and a refusal of that path are each logged.
  const logged = new Set<string | symbol>();
  const holdsNoList = new Set<string>();

  /** Whether a path, whose segments these are, names no field: then a write there is refused, with every schema. */
  const namesNoField = (segments: readonly string[]): boolean => {
    if (segments.length > 0) return false;
    logOnce(logged, NO_PATH, EMPTY_PATH_MESSAGE);
    return true;
  };

  /**
   * What the schema says of a write to the field `segments` lead to. On `none` the write is refused, and the first
   * refusal of a field is logged, naming its path as `shown`.
   */
  const refuseIfNone = (known: Known, shown: FieldPath, segments: readonly string[]): Known => {
    if (known === 'none') logOnce(logged, lineKey(segments), refusedWriteMessage(shown));
    return known;
  };

  /**
   * What `setValues` was given below the keys `prefix`, without the keys it refuses ({@link Refusals.valuesToApply}).
   * Each key is asked as one key, whatever it holds, and logged with the keys joined with dots.
   *
   * @returns What is kept, or undefined when it was given keys and lost every one
   */
  const withoutRefused = (
    given: Record<string, unknown>,
    fields: SchemaFields,
    prefix: readonly string[],
  ): Record<string, unknown> | undefined => {
    const entries = Object.entries(given);
    let changed = false;
    const kept: [string, unknown][] = [];
    for (const [key, value] of entries) {
      const keys = [...prefix, key];
      const known = refuseIfNone(fields.knowsKeys(keys), keys.join('.'), keys);
      const lookedInside = known === 'field' && isPlainObject(value);
      const inner = lookedInside ? withoutRefused(value, fields, keys) : value;
      // A key the schema has no field for, or an object that lost every key it was given, is dropped
      if (known === 'none' || (lookedInside && inner === undefined)) {
        changed = true;
        continue;
      }
      if (inner !== value) changed = true;
      kept.push([key, inner]);
    }
    if (kept.length === 0 && entries.length > 0) return undefined;
    return changed ? Object.fromEntries(kept) : given;
  };

  return {
    write: (path, fields) => {
      const segments = pathSegments(path);
      if (namesNoField(segments)) return undefined;
      const { known, parents } = fields.forWrite(segments);
      return refuseIfNone(known, path, segments) === 'none' ? undefined : parents;
    },
    touch: (path) => !namesNoField(pathSegments(path)),
    takesValues: (given) => {
      if (isObjectOfValues(given)) return true;
      logOnce(logged, NOT_VALUES, NOT_VALUES_MESSAGE);
      return false;
    },
    valuesToApply: (given, fields) => withoutRefused(given, fields, []) ?? {},
    listToWrite: (path, values) => {
      const segments = pathSegments(path);
      if (namesNoField(segments)) return undefined;
      const held = getValueByPath(values, path);
      if (held == null || held === '') return [];
      if (isList(held)) return held;
      logOnce(holdsNoList, lineKey(segments), noListMessage(path));
      return undefined;
    },
    noIndex: () => logOnce(logged, NO_INDEX, NO_INDEX_MESSAGE),
    noItemIndex: () => logOnce(logged, NO_ITEM_INDEX, NO_ITEM_INDEX_MESSAGE),
  };
};
