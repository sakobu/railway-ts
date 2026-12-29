import { ROOT_ERROR_KEY, isDate, isObjectRecord, isPlainObject, timeOf } from '@railway-ts/pipelines/schema';

import type { ContainerKind, FieldPath, ParentKinds } from './types';
import type { ValidationError } from '@railway-ts/pipelines/schema';

/**
 * A path segment that is an index, written as JavaScript writes one: `0`, or digits with no leading zero. Where the
 * container is a list, a segment is its index only so: `01` names no item, as `list['01']` reads none. Where it is a
 * plain object, an index is a key like any other.
 */
export const INDEX = /^(?:0|[1-9]\d*)$/;

/**
 * A segment, or an index a list operation or an item binding is given, that is all digits, `01` included. Such a key is
 * never written into a class instance, as `setFieldValue` writes it. An index given to a list operation or an item
 * binding as a string of digits is taken as its number.
 */
export const DIGITS = /^\d+$/;

/** What a write builds: a list, or an object keyed by strings. */
type Container = Record<string, unknown> | unknown[];

/**
 * The value a container the form looks inside ({@link isBranch}) holds as its own `key`, of any kind of property, an
 * accessor included: none for a key it only inherits, such as `constructor`. Below any other value, a string or a
 * function included, the form holds nothing, as below a missing one.
 *
 * A read asks first whether the container holds `key`, then {@link isBranch} with that key, which spares a record that
 * lists it counting its fields. So a read of a field a class instance holds, or of one it doesn't hold, costs the
 * same however many fields it has.
 */
const readOwn = (container: unknown, key: string | number): unknown =>
  ((typeof container === 'object' && container !== null) || typeof container === 'function') &&
  Object.hasOwn(container, key) &&
  isBranch(container, key)
    ? Reflect.get(container, key)
    : undefined;

/** The segments of a path, in canonical form: none for an empty path, such as `''` or `'.'`. */
export const pathSegments = (path: FieldPath): string[] => normalizePath(path).split('.').filter(Boolean);

/**
 * Sets `key` of the container as its own property, by defining it, so a key named `__proto__` is a key and never the
 * prototype's setter.
 */
const define = (container: Container, key: string | number, value: unknown): void => {
  Object.defineProperty(container, key, { value, writable: true, enumerable: true, configurable: true });
};

/**
 * Canonical (dot) form for a field path. Numeric bracket segments are
 * rewritten as dot segments: "users[0].name" → "users.0.name".
 *
 * Path-keyed maps stored in form state (touched, clientErrors, serverErrors,
 * and the field checks and validators) are keyed by this canonical form, so
 * lookups using either "r1.0" or "r1[0]" resolve to the same entry once normalized.
 *
 * Every path the form reads or writes at goes through here first, a field validator's inputs included; a binding's
 * `id` and `name`, and `getFieldId`, echo the path as given instead. A path that isn't a string, which only untyped
 * code passes, names no field: it is the empty path, so a write with one is refused as a write with `''` is, and a read
 * reads as one with `''` does.
 */
export const normalizePath = (path: FieldPath): FieldPath =>
  typeof path === 'string' ? path.replace(/\[(\d+)\]/g, '.$1') : '';

/**
 * The HTML id of one option of a field: its path, a dash and the option. A path that isn't a string, which only untyped
 * code passes, adds nothing, so a symbol can't make it throw: `-a`.
 *
 * @param path - The field's path, as given
 * @param optionValue - The option
 * @returns The id
 */
export const optionId = (path: FieldPath, optionValue: string | number): string =>
  `${typeof path === 'string' ? path : ''}-${String(optionValue)}`;

/**
 * The HTML id of a field's element: its path as given, or the id of one of its options ({@link optionId}).
 *
 * @param path - The field's path, as given
 * @param optionValue - The option, for one option of a checkbox group or a radio group: `undefined` is no option
 * @returns The id
 */
export const fieldId = (path: FieldPath, optionValue?: string | number): string =>
  optionValue === undefined ? path : optionId(path, optionValue);

/**
 * Validation errors as the form keeps them: each message under its field's path. The key is the path's segments
 * joined with dots, then normalized as every path is ({@link normalizePath}), so bracket notation inside a segment
 * (`['addresses[0]', 'city']`, or the one segment of `refineAt('items[0].name', …)`) gives the dot path. An error at
 * path `[]` goes to {@link ROOT_ERROR_KEY}. The later of two errors at one path wins. Built with
 * `Object.fromEntries`, so a path named `__proto__` stays an own key.
 *
 * Every `ValidationError[]` the form stores is keyed by it: a schema check's, `setServerErrors`' and `onSubmit`'s.
 *
 * @param errors - The errors, each with its path as segments
 * @returns Each error's message, by normalized path
 *
 * @example
 * errorsByPath([{ path: ['items', '0', 'label'], message: 'Required' }]); // { 'items.0.label': 'Required' }
 * errorsByPath([{ path: [], message: 'Service unavailable' }]); // { _root: 'Service unavailable' }
 */
export const errorsByPath = (errors: readonly ValidationError[]): Record<FieldPath, string> =>
  Object.fromEntries(errors.map((error) => [normalizePath(error.path.join('.')) || ROOT_ERROR_KEY, error.message]));

/**
 * The record's own entry at `key`, for a record keyed by field path. A field may be named after an `Object.prototype`
 * member, such as `constructor`, so a plain read would find the inherited member where the field has no entry.
 */
export const own = <T>(record: Readonly<Record<FieldPath, T>>, key: FieldPath): T | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

/**
 * Whether a validator's answer settles later: a promise, or any other thenable. `instanceof Promise` misses a
 * library's promise and one from another realm, such as an iframe's. `Promise.resolve` turns one into a native promise.
 */
export const isPromiseLike = (value: unknown): value is PromiseLike<unknown> =>
  typeof (value as { then?: unknown } | null | undefined)?.then === 'function';

/**
 * Applies `onAnswer` to an answer now, or once it settles. An answer that settles later, whatever thenable it is,
 * becomes a native promise, and `onFail`, when given, handles its rejection. A sync throw from `onAnswer` reaches the
 * caller.
 *
 * @param answer - The answer, or a thenable of it
 * @param onAnswer - Maps the settled answer
 * @param onFail - Handles a rejection. Without it, the promise rejects.
 * @returns What `onAnswer` returned, or a native promise of it
 */
export const mapAnswer = <T, U>(
  answer: T | PromiseLike<T>,
  onAnswer: (settled: T) => U,
  onFail?: (error: unknown) => U,
): U | Promise<U> => (isPromiseLike(answer) ? Promise.resolve(answer).then(onAnswer, onFail) : onAnswer(answer));

/**
 * Retrieves a value from a nested object using a path string.
 * Supports both dot notation for object properties and bracket notation for array indices.
 * Returns undefined if any part of the path doesn't exist. A path that names no field, one with no segment such as
 * `''` or `'.'`, or one that isn't a string, reads as a field that isn't there: undefined. Every binding and array
 * helper reads the form's values through here, so each reads such a path as a missing field.
 *
 * Internally normalizes bracket notation to dot notation (e.g., "arr[0]" → "arr.0")
 * and traverses the object tree to find the value.
 *
 * @template TObj - The object type to extract from
 * @template TValue - The expected return value type
 *
 * @param obj - The object to extract value from
 * @param path - Path to the value using dot or bracket notation
 * @returns The value at the path, or undefined if not found
 *
 * @example
 * // Simple dot notation
 * const user = { name: "John", age: 30 };
 * getValueByPath(user, "name"); // "John"
 *
 * @example
 * // Nested dot notation
 * const user = { address: { city: "NYC", zip: "10001" } };
 * getValueByPath(user, "address.city"); // "NYC"
 *
 * @example
 * // Bracket notation for arrays
 * const user = { contacts: ["email@example.com", "phone@example.com"] };
 * getValueByPath(user, "contacts[0]"); // "email@example.com"
 *
 * @example
 * // Combined notation for deeply nested structures
 * const user = { teams: [{ name: "Engineering", members: [{ name: "Alice" }] }] };
 * getValueByPath(user, "teams[0].members[0].name"); // "Alice"
 *
 * @example
 * // Missing path returns undefined
 * const user = { name: "John" };
 * getValueByPath(user, "address.city"); // undefined
 *
 * @example
 * // A path that names no field returns undefined, not the object
 * getValueByPath({ name: "John" }, ""); // undefined
 *
 * @example
 * // Below a value the form doesn't look inside, such as a string or a Date, nothing is read
 * getValueByPath({ name: "John" }, "name.0"); // undefined
 */
export const getValueByPath = <TObj extends Record<string, unknown>, TValue = unknown>(
  obj: TObj,
  path: FieldPath,
): TValue | undefined => {
  // A path that names no field reads as a field that isn't there
  const segments = pathSegments(path);
  if (segments.length === 0) return undefined;
  let current: unknown = obj;
  for (const part of segments) {
    current = readOwn(current, part);
  }

  return current as TValue | undefined;
};

/**
 * Whether a write at the path these segments make goes into a list the values hold with a segment that is no index of
 * it ({@link INDEX}), such as `01` or `first`, so it names no item there, as a read of it reads none. The values are
 * read as {@link getValueByPath} reads them: below a value the form doesn't look inside, a write holds no list on its
 * way, since it creates what it needs.
 *
 * @param values - The form's values
 * @param segments - The path's segments
 * @returns Whether the write names no item of a list it goes into
 */
export const missesItem = (values: unknown, segments: readonly string[]): boolean => {
  let current = values;
  for (const segment of segments) {
    if (namesNoItem(current, segment)) return true;
    current = readOwn(current, segment);
  }
  return false;
};

/** Whether `key` names no item of `container`: the container is a list and the key is no index of it ({@link INDEX}). */
export const namesNoItem = (container: unknown, key: string): boolean => Array.isArray(container) && !INDEX.test(key);

/**
 * A field validator's input at `path`: the value there, as {@link getValueByPath} reads it, except that a path with
 * no segment is the whole of `values`. A validator keyed `''`, or one that lists `''` with `withDeps`, reads the values
 * so. The types reject both unless the values type has an index signature, such as `Record<string, string>`.
 * Only the field checks read through here: every other reader takes such a path as a field that isn't there.
 *
 * @param values - The values the check reads
 * @param path - The path of one of its inputs
 * @returns The input
 */
export const inputAt = (values: Record<string, unknown>, path: FieldPath): unknown =>
  pathSegments(path).length === 0 ? values : getValueByPath(values, path);

/**
 * A field validator's input at each path, read by {@link inputAt} and keyed by the path as given. Built with
 * `Object.fromEntries`, so a path named `__proto__` stays an own key.
 *
 * @param values - The values the check reads
 * @param paths - The paths of its inputs
 * @returns Each input, by path
 */
export const inputsAt = (values: Record<string, unknown>, paths: readonly FieldPath[]): Record<FieldPath, unknown> =>
  Object.fromEntries(paths.map((path) => [path, inputAt(values, path)]));

/**
 * Sets a value in a nested object using a path string, returning a new object.
 * Creates intermediate objects and arrays as needed without mutating the original.
 * All updates are performed immutably using spreading.
 *
 * Internally normalizes bracket notation to dot notation. A parent the object doesn't hold, or holds as `null`, is
 * created as `parents` says it is: a list or an object. Where `parents` doesn't say, it is created from the next
 * segment: a list when that segment is an index ({@link INDEX}), an object otherwise. Under a list, a segment that is
 * no index, such as `01`, names no item: the write stops there, and the form refuses it before. `parents` changes
 * nothing about a list or an object the form looks inside that the object holds.
 *
 * A parent that holds a value the form doesn't look inside ({@link isBranch}), such as a string, a `Date` or a value
 * with a type tag of its own, is created the same way: the write keeps nothing it held, as `setValues` keeps nothing
 * of it. So are the values themselves, which are an object: where the form doesn't look inside them, the write starts
 * from an empty one.
 *
 * @template TObj - The object type to update
 * @template TValue - The value type to set
 *
 * @param obj - The source object to set value in (not mutated)
 * @param path - Path to the value using dot or bracket notation
 * @param value - The value to set at the path
 * @param parents - What the schema says each parent on the path is ({@link ParentKinds})
 * @returns A new object with the updated value, or `obj` itself, unchanged, for a path with no segment (`''` or `'.'`),
 *   which names no field
 *
 * @example
 * // Update existing nested property
 * const user = { name: "John", address: { city: "NYC" } };
 * const updated = setValueByPath(user, "address.city", "San Francisco");
 * // updated = { name: "John", address: { city: "San Francisco" } }
 * // user is unchanged (immutable)
 *
 * @example
 * // Create missing intermediate objects
 * const user = { name: "John" };
 * const updated = setValueByPath(user, "address.city", "NYC");
 * // updated = { name: "John", address: { city: "NYC" } }
 *
 * @example
 * // Update array element
 * const user = { contacts: ["old@example.com"] };
 * const updated = setValueByPath(user, "contacts[0]", "new@example.com");
 * // updated = { contacts: ["new@example.com"] }
 *
 * @example
 * // Create missing arrays and nested properties
 * const user = {};
 * const updated = setValueByPath(user, "teams[0].name", "Engineering");
 * // updated = { teams: [{ name: "Engineering" }] }
 *
 * @example
 * // Create a missing parent as the schema says it is: an all-digit segment is then the object's key
 * const form = {};
 * const updated = setValueByPath(form, "prices.101", 5, ["object"]);
 * // updated = { prices: { 101: 5 } }
 *
 * @example
 * // Deep nested update
 * const form = { users: [{ address: { city: "NYC" } }] };
 * const updated = setValueByPath(form, "users[0].address.zip", "10001");
 * // updated = { users: [{ address: { city: "NYC", zip: "10001" } }] }
 */
export const setValueByPath = <TObj extends Record<string, unknown>, TValue>(
  obj: TObj,
  path: FieldPath,
  value: TValue,
  parents?: ParentKinds,
): TObj => {
  // A write names a field: an empty path names none
  const segments = pathSegments(path);
  if (segments.length === 0) return obj;

  // The values are held below a key of their own, as any value is, so one rule decides what a write keeps of them
  const holder = { values: obj };
  const result = { ...holder };
  const parts = ['values', ...segments];
  // What each container on the way is said to be: the values an object, then each parent as `parents` says
  const kinds: readonly (ContainerKind | undefined)[] = ['object', ...(parents ?? [])];
  let currNew: Container = result;
  let currOld: unknown = holder;

  for (const [i, segment] of parts.entries()) {
    // Where the old container is a list, a segment is its index, as JavaScript writes one, or the write is dropped.
    // Where it is a plain object, a segment is its key. Below a record that is no plain object, such as a class
    // instance with fields, only a segment that isn't all digits writes.
    const inList = Array.isArray(currOld);
    if (inList ? !INDEX.test(segment) : DIGITS.test(segment) && !isPlainObject(currOld)) break;
    const key = inList ? Number(segment) : segment;

    if (i === parts.length - 1) {
      // Final set
      define(currNew, key, value);
      break;
    }

    // Prepare next container: what is held as the key's own value, copied where the form looks inside it
    const held = readOwn(currOld, key);
    const branch = isBranch(held) ? held : undefined;
    let nextNew: Container;

    if (Array.isArray(branch)) {
      nextNew = Array.from<unknown>(branch);
    } else if (branch) {
      nextNew = { ...branch };
    } else {
      // Missing, or a value the form doesn't look inside: created as the schema says it is, or else from the next
      // segment: a list when it is an index
      const kind = kinds[i] ?? (INDEX.test(parts[i + 1] ?? '') ? 'list' : 'object');
      nextNew = kind === 'list' ? [] : {};
    }

    define(currNew, key, nextNew);
    currNew = nextNew;
    currOld = branch ?? nextNew;
  }

  return result.values;
};

/**
 * Checks if a field path is affected by changes to another path.
 * Used internally for determining which errors to clear when a field value changes.
 *
 * A path is considered affected if:
 * 1. It exactly matches the change path
 * 2. The change path is a parent of the path (e.g., "address" affects "address.city")
 *
 * Paths are normalized before comparison so bracket notation is handled correctly.
 *
 * @param path - The path to check if affected (e.g., error path)
 * @param changePath - The path that was changed (e.g., field that was updated)
 * @returns True if the path is affected by the change, false otherwise
 *
 * @example
 * // Exact match
 * isPathAffected("email", "email"); // true
 *
 * @example
 * // Parent affects child
 * isPathAffected("address.city", "address"); // true
 * isPathAffected("address.city", "address.city"); // true
 *
 * @example
 * // Child does not affect parent
 * isPathAffected("address", "address.city"); // false
 *
 * @example
 * // Unrelated paths
 * isPathAffected("address.city", "name"); // false
 *
 * @example
 * // Array notation (normalized internally)
 * isPathAffected("contacts[0].email", "contacts"); // true
 * isPathAffected("contacts[0].email", "contacts[0]"); // true
 * isPathAffected("contacts[0].email", "contacts[1]"); // false
 *
 * @example
 * // Practical use case: clearing server errors
 * const serverErrors = {
 *   "address.city": "City is required",
 *   "address.zip": "Invalid ZIP"
 * };
 * // When user updates "address", both errors should be cleared
 * Object.keys(serverErrors).filter(path => isPathAffected(path, "address"));
 * // Returns ["address.city", "address.zip"]
 */
export const isPathAffected = (path: FieldPath, changePath: FieldPath): boolean => {
  if (path === changePath) return true;

  const normalizedPath = normalizePath(path);
  const normalizedChangePath = normalizePath(changePath);

  // Parent affects child
  return normalizedPath === normalizedChangePath || normalizedPath.startsWith(`${normalizedChangePath}.`);
};

/**
 * Every path a touched field is at or below: each touched path, normalized, and each of its parents. So some touched
 * path `t` has `isPathAffected(t, path)` exactly when the set has `normalizePath(path)`, and a read of it is one
 * lookup, not one per touched path. Only `true` entries count.
 *
 * @param touched - The form's touched map
 * @returns The touched paths and their parents, normalized
 *
 * @example
 * touchedReach({ 'items[0].label': true, name: false }); // Set { 'items.0.label', 'items', 'items.0' }
 */
export const touchedReach = (touched: Readonly<Record<FieldPath, boolean>>): ReadonlySet<FieldPath> => {
  const reach = new Set<FieldPath>();
  for (const [key, isTouched] of Object.entries(touched)) {
    if (!isTouched) continue;
    const path = normalizePath(key);
    reach.add(path);
    for (let dot = path.indexOf('.'); dot !== -1; dot = path.indexOf('.', dot + 1)) reach.add(path.slice(0, dot));
  }
  return reach;
};

/**
 * Checks whether two paths overlap: one is the other, or one contains the other.
 * Symmetric form of {@link isPathAffected}.
 *
 * @param a - First path (dot or bracket notation)
 * @param b - Second path (dot or bracket notation)
 * @returns `true` if either path is affected by a change at the other
 *
 * @example
 * pathsOverlap("address.city", "address"); // true
 * pathsOverlap("address", "address.city"); // true
 * pathsOverlap("address.city", "address.zip"); // false
 */
export const pathsOverlap = (a: FieldPath, b: FieldPath): boolean => isPathAffected(a, b) || isPathAffected(b, a);

/**
 * Whether a path overlaps any of `paths` ({@link pathsOverlap}).
 *
 * @example
 * overlapsAny("address.city", ["name", "address"]); // true
 * overlapsAny("address.city", ["address.zip"]); // false
 */
export const overlapsAny = (path: FieldPath, paths: readonly FieldPath[]): boolean =>
  paths.some((other) => pathsOverlap(path, other));

/**
 * Whether the error at `errorPath` describes any of `paths`: it sits at, inside or above one ({@link overlapsAny}), or
 * it's a whole-form error ({@link ROOT_ERROR_KEY}), which describes every field. The schema gate and the error rule
 * ({@link outdatedBy}) both match errors to paths by it.
 *
 * @example
 * describesAny("address", ["address.city"]); // true
 * describesAny("_root", ["name"]); // true
 * describesAny("email", ["name"]); // false
 */
export const describesAny = (errorPath: FieldPath, paths: readonly FieldPath[]): boolean =>
  errorPath === ROOT_ERROR_KEY || overlapsAny(errorPath, paths);

/**
 * A path-keyed record without the entries whose path `drops` matches, or the record itself when it matches none, so
 * an unchanged record keeps its identity. Built with `Object.fromEntries`, so a path named `__proto__` stays an own key.
 *
 * @example
 * withoutPaths({ "address.city": "Required", name: "Too short" }, (path) => isPathAffected(path, "address"));
 * // { name: "Too short" }
 */
export const withoutPaths = <T>(
  record: Readonly<Record<FieldPath, T>>,
  drops: (path: FieldPath) => boolean,
): Readonly<Record<FieldPath, T>> => {
  const entries = Object.entries(record);
  const kept = entries.filter(([path]) => !drops(path));
  return kept.length === entries.length ? record : Object.fromEntries(kept);
};

/**
 * Whether the form looks inside a value, or treats it as one value. What the form reads ({@link getValueByPath}) and
 * writes ({@link setValueByPath}), `setValues` ({@link deepMerge}), {@link deepEqual}, {@link replacedPaths},
 * {@link changedPaths} and {@link collectFieldPaths} all follow it, so they agree on the shape of form values: below a
 * value it doesn't look inside, the form holds nothing.
 *
 * The form looks inside arrays, and records ({@link isObjectRecord}) that keep their state in their own fields: plain
 * objects, even empty ones, and class instances with fields, such as a record class or a dayjs value. That is what
 * `object()` reads by key, and how `setFieldValue` edits them. Every other value is one value: primitives, values with
 * a type tag of their own, such as a `Date`, `RegExp`, `File`, `Blob`, `Map`, `Set`, typed array, `Error` or Temporal
 * value, whatever fields they hold, and records with no fields of their own, such as classes with only private fields.
 *
 * A value it looks inside is typed as a record read by key, as any object can be: each field reads as `unknown`.
 *
 * @param value - Any form value
 * @param key - A key the value is read at, if any: a record that lists it has a field of its own, so its fields aren't
 * counted, and a read through a class instance costs the same however many it has
 * @returns Whether the form looks inside the value
 */
const isBranch = (value: unknown, key?: string | number): value is Readonly<Record<string, unknown>> =>
  Array.isArray(value) ||
  isPlainObject(value) ||
  (isObjectRecord(value) && ((key !== undefined && listsKey(value, key)) || Object.keys(value).length > 0));

/** The path of `key` inside the value at `path`, where `''` is the root. */
const join = (path: FieldPath, key: string | number): FieldPath => (path ? `${path}.${key}` : `${key}`);

/** A branch {@link walkPaths} is walking: its entries, read as it was met, the next one to walk, and its path. */
type BranchWalk = {
  readonly branch: object;
  readonly entries: readonly (readonly [string, unknown])[];
  next: number;
  readonly at: FieldPath;
};

/**
 * Walks a value and every value inside it the form looks inside (see {@link isBranch}), calling `visit` at each path,
 * outer paths first. A leaf is a value the form doesn't look inside, an empty branch, or a value met again inside
 * itself, which is walked once. A branch's entries are read as it is met, before the walk goes into any of them. It
 * keeps a stack of its own, so it takes no call frame for each level of the value.
 *
 * @param value - The value
 * @param path - The value's path
 * @param visit - Called with each path, and whether a leaf is there
 */
const walkPaths = (value: unknown, path: FieldPath, visit: (path: FieldPath, isLeaf: boolean) => void): void => {
  // The values being walked, so a value that contains itself is walked once
  const ancestors = new Set<object>();
  // The branches being walked, outermost first, each with its entries, read as it was met, and the next one to walk: a
  // stack of its own, so the walk takes no call frame for each level of the value
  const walking: BranchWalk[] = [];
  /** Visits the value at `at`, and when the form looks inside it, reads its entries and puts it on the stack. */
  const meet = (current: unknown, at: FieldPath): void => {
    const branch = isBranch(current);
    const entries = branch && !ancestors.has(current) ? Object.entries(current) : [];
    visit(at, entries.length === 0);
    if (!branch || entries.length === 0) return;
    ancestors.add(current);
    walking.push({ branch: current, entries, next: 0, at });
  };
  meet(value, path);
  for (let top = walking.at(-1); top !== undefined; top = walking.at(-1)) {
    const entry = top.entries[top.next];
    if (entry === undefined) {
      ancestors.delete(top.branch);
      walking.pop();
      continue;
    }
    top.next += 1;
    meet(entry[1], join(top.at, entry[0]));
  }
};

/**
 * Recursively collects all field paths from a nested object structure.
 * Traverses the entire object tree and generates path strings for every field,
 * including intermediate parent paths, nested objects, and array elements.
 *
 * Useful for operations that need every field the values hold, such as:
 * - Marking them touched, as a submit does, with the paths of the schema and server errors
 * - Collecting all error paths for validation
 * - Iterating over all form values
 *
 * It looks inside the values the form looks inside (see {@link isBranch}). Every other value,
 * such as a primitive, `null`, `Date`, `File` or `Map`, is a leaf. All segments are joined with
 * dot notation; numeric array indices appear as their canonical dot form (e.g. "contacts.0.email"),
 * matching the rest of form state.
 *
 * @param obj - The object to collect paths from (typically form values)
 * @param prefix - Internal parameter for recursion, starting path prefix (default: "")
 * @returns Array of all field paths found in the object
 *
 * @example
 * // Simple object
 * const user = { name: "John", age: 30 };
 * collectFieldPaths(user);
 * // Returns: ["name", "age"]
 *
 * @example
 * // Nested object
 * const user = { name: "John", address: { city: "NYC", zip: "10001" } };
 * collectFieldPaths(user);
 * // Returns: ["name", "address", "address.city", "address.zip"]
 * // Note: "address" is included as a parent path
 *
 * @example
 * // Arrays with objects
 * const form = { contacts: [{ email: "a@example.com" }, { email: "b@example.com" }] };
 * collectFieldPaths(form);
 * // Returns: ["contacts", "contacts.0", "contacts.0.email", "contacts.1", "contacts.1.email"]
 *
 * @example
 * // Mixed nesting
 * const form = {
 *   user: { name: "John" },
 *   tags: ["react", "typescript"]
 * };
 * collectFieldPaths(form);
 * // Returns: ["user", "user.name", "tags", "tags.0", "tags.1"]
 *
 * @example
 * // Practical use: marking touched every field the values hold, part of what a submit marks
 * const markHeld = () => {
 *   const allPaths = collectFieldPaths(form.values);
 *   allPaths.forEach(path => form.setFieldTouched(path, true));
 *   // An error on any of those fields now shows
 * };
 *
 * @example
 * // Leaf values (Date, null) are treated as terminals
 * const form = { createdAt: new Date(), deletedAt: null };
 * collectFieldPaths(form);
 * // Returns: ["createdAt", "deletedAt"]
 * // Does not try to traverse into Date or null
 */
export const collectFieldPaths = (obj: unknown, prefix = ''): FieldPath[] => {
  const paths: FieldPath[] = [];
  // A value that contains itself is listed once, where it repeats
  walkPaths(obj, prefix, (path) => {
    if (path) paths.push(path);
  });
  return paths;
};

/**
 * Whether a plain object in `setValues` merges into this value ({@link deepMerge}): a value the form
 * looks inside (see {@link isBranch}) that isn't an array, that is, a plain object or a class instance with fields of
 * its own and no type tag of its own. Its fields read as any object's do. `setValues` takes only such a value.
 */
export const isMergeTarget = (value: unknown): value is Record<string, unknown> =>
  isBranch(value) && !Array.isArray(value);

/**
 * How many values may be under way before a walk looks them up in an index: {@link walkDifferences}' pairs compared,
 * {@link deepMerge}'s merges, and the plain objects `setValues`' check of the keys it was given is filtering. A few, as
 * typical values give, are found fastest by searching; the many a value nested deep gives, in an index, so the walk
 * takes no longer at each level the deeper it goes.
 */
export const LISTED = 64;

/** Adds a pair to an index of the pairs under way. */
const indexPair = (index: Map<object, Set<object>>, x: object, y: object): void => {
  const others = index.get(x);
  if (others === undefined) index.set(x, new Set([y]));
  else others.add(y);
};

/** Whether the merge of `source` into `target` is under way, by a search of the stack ({@link deepMerge}). */
const isMerging = (merging: readonly Merging[], target: object, source: object): boolean => {
  for (const merge of merging) if (merge.target === target && merge.source === source) return true;
  return false;
};

/**
 * A merge {@link deepMerge} is making: what it merges into and from, the keys of `source` it applies, its result so
 * far, and the next key to merge.
 */
type Merging = {
  readonly target: Record<string, unknown>;
  readonly source: Record<string, unknown>;
  readonly applied: readonly string[];
  readonly result: Container;
  next: number;
};

/**
 * Starts merging `source` into `target` ({@link deepMerge}): puts the merge on the stack, or gives undefined when no
 * key of `source` applies, and `target` stays as it is.
 */
const startMerge = (
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  merging: Merging[],
): Merging | undefined => {
  const intoList = Array.isArray(target);
  // A key that is no index names no item of a list, as a write with it names none
  const applied = Object.keys(source).filter((key) => key !== '__proto__' && !namesNoItem(target, key));
  if (applied.length === 0) return undefined;
  // What the form looks inside is merged into, a list kept a list: anything else is replaced, as below
  const result: Container = intoList ? Array.from<unknown>(target) : isBranch(target) ? { ...target } : {};
  const merge: Merging = { target, source, applied, result, next: 0 };
  merging.push(merge);
  return merge;
};

/**
 * Merges `source` into `target` for `setValues`, returning a new object.
 *
 * A plain object in `source` is a partial update. It merges into the object there, as
 * `setFieldValue` on each of its keys would, when that object is one the form looks inside
 * (see {@link isBranch}) and isn't an array, except that an all-digit key is written into a class
 * instance, where `setFieldValue` doesn't write it. Every other value in `source` (an array, `Date`,
 * `File`, `Map`, `Set` or class instance) replaces the value before it, stored as given. A
 * `__proto__` key is skipped: `JSON.parse` makes it an own key, and assigning it would replace the
 * values' prototype. Where the form doesn't look inside `target` itself, nothing of it is kept: the result holds the
 * keys of `source` only. Where `target` itself is a list, it stays a list, as `setFieldValue` keeps it: each key that
 * is an index ({@link INDEX}) writes that item, and any other key is skipped, which the form refuses before. A
 * `source` with no key that applies changes nothing.
 *
 * @param target - The current values (not mutated)
 * @param source - The values to write over them
 * @returns A new object with `source` merged in, or `target` itself when no key of `source` applies
 *
 * @example
 * deepMerge({ address: { city: "LA", zip: "90001" } }, { address: { city: "NYC" } });
 * // { address: { city: "NYC", zip: "90001" } }
 *
 * @example
 * deepMerge({ avatar: oldFile }, { avatar: newFile }); // { avatar: newFile }
 */
export const deepMerge = <T extends Record<string, unknown>>(target: T, source: Record<string, unknown>): T => {
  // The merges being made, outermost first: a stack of its own, so a merge takes no call frame for each level
  const merging: Merging[] = [];
  const root = startMerge(target, source, merging);
  if (root === undefined) return target;
  // The merges under way by target and source, made once more than LISTED are: below that the stack is searched
  let index: Map<object, Set<object>> | undefined;
  for (let top = merging[merging.length - 1]; top !== undefined; top = merging[merging.length - 1]) {
    const key = top.applied[top.next];
    if (key === undefined) {
      merging.pop();
      index?.get(top.target)?.delete(top.source);
      continue;
    }
    top.next += 1;
    const value = top.source[key];
    const before = readOwn(top.target, key);
    if (!isPlainObject(value) || !isMergeTarget(before)) {
      define(top.result, key, value);
      continue;
    }
    // A merge met again inside itself, of a value that contains itself into values that do, would never end: the value
    // is written as given, its cycle with it
    const again = index === undefined ? isMerging(merging, before, value) : index.get(before)?.has(value) === true;
    if (again) {
      define(top.result, key, value);
      continue;
    }
    // The merge inside fills its result in place, so it goes to its key now. A plain object that applies no key to the
    // value before it keeps that value
    const nested = startMerge(before, value, merging);
    define(top.result, key, nested === undefined ? before : nested.result);
    if (nested === undefined) continue;
    if (index !== undefined) indexPair(index, before, value);
    else if (merging.length > LISTED) {
      index = new Map();
      for (const merge of merging) indexPair(index, merge.target, merge.source);
    }
  }
  return root.result as T;
};

/**
 * The path of each leaf inside a value ({@link walkPaths}): each value the form doesn't look inside (see
 * {@link isBranch}), and each empty branch. A value that is itself a leaf or an empty branch is the one leaf, at
 * `path`. A value met again inside itself is a leaf where it repeats, so it is walked once.
 *
 * @param value - The value
 * @param path - The value's path
 * @returns Each leaf's path, in dot form
 */
const leavesOf = (value: unknown, path: FieldPath): FieldPath[] => {
  const leaves: FieldPath[] = [];
  walkPaths(value, path, (at, isLeaf) => {
    if (isLeaf) leaves.push(at);
  });
  return leaves;
};

/**
 * Whether a value has `key` as one of its own enumerable keys, the ones `Object.keys` lists. The walk below treats a
 * non-enumerable own property as missing, on both sides.
 */
const listsKey = (value: object, key: string | number): boolean =>
  Object.prototype.propertyIsEnumerable.call(value, key);

/**
 * Whether a value is an object, not `null` and not a function: what a comparison reads by its fields when the form
 * doesn't look inside it. Any such object can be read by key, each field as `unknown`. A function is compared by
 * identity, whatever fields of its own it holds, since two functions with the same fields can do different things.
 */
const isReadable = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;

/**
 * The type tag of an object, as `Object.prototype.toString` gives it, such as `[object Map]`, which a value of any
 * realm has, or `''` where reading it throws. {@link isBranch} reads it too, so reading it runs no code a comparison
 * didn't.
 */
const tagOf = (value: object): string => {
  try {
    return Object.prototype.toString.call(value);
  } catch {
    return '';
  }
};

/** A built-in method or getter, called on any value. */
type BuiltIn = (this: unknown, ...args: unknown[]) => unknown;

/** Whether a value can be called as a method. */
const isBuiltIn = (value: unknown): value is BuiltIn => typeof value === 'function';

/** Any object, for a built-in method that takes one as its key. */
const PROBE = {};

/** The kinds of value that keep their contents in themselves, out of their fields, and tell them apart with `has`. */
const CONTAINERS = [Map, Set, WeakMap, WeakSet];

/** The type tags of a {@link CONTAINERS} value of any realm. */
const CONTAINER_TAGS = new Set(['[object Map]', '[object Set]', '[object WeakMap]', '[object WeakSet]']);

/**
 * This realm's built-in `has` of each {@link CONTAINERS} kind, taken as this module loads: each runs on one of its kind
 * of any realm, and throws for any other value, a Proxy of one included, without running any code of the value's own.
 */
const CONTAINER_CHECKS = CONTAINERS.map((Kind): unknown => Reflect.get(Kind.prototype, 'has')).filter(isBuiltIn);

/** Whether a built-in check runs on the value rather than throwing ({@link CONTAINER_CHECKS}). */
const passes = (check: BuiltIn, value: object): boolean => {
  try {
    check.call(value, PROBE);
    return true;
  } catch {
    return false;
  }
};

/**
 * Whether a value keeps its contents out of its own fields, as a `Map`, a `Set`, a `WeakMap`, a `WeakSet`, a typed
 * array and a `Blob` do, so only identity tells two of them apart. One of this realm is told by its class, at no cost.
 * A `Map`, `Set`, `WeakMap` or `WeakSet` of another realm, such as an iframe or `node:vm`, is told by its type tag, and
 * a built-in check that runs none of its code confirms it. happy-dom gives a `File` fields of its own, its name among
 * them, but not its contents.
 *
 * @param value - The value
 * @param tag - Its type tag ({@link tagOf})
 * @returns Whether its contents are kept out of its own fields
 */
const holdsContentsElsewhere = (value: object, tag: string): boolean =>
  // Spelled out rather than looped over CONTAINERS: under Bun a callback per kind costs a File comparison half again
  value instanceof Map ||
  value instanceof Set ||
  value instanceof WeakMap ||
  value instanceof WeakSet ||
  ArrayBuffer.isView(value) ||
  (typeof Blob !== 'undefined' && value instanceof Blob) ||
  (CONTAINER_TAGS.has(tag) && CONTAINER_CHECKS.some((check) => passes(check, value)));

/**
 * This realm's `RegExp.prototype` getters of a regular expression's source and of each of its flags, which run on a
 * `RegExp` of any realm and throw for any other value, without running any code of the value's own. A flag this engine
 * doesn't have is left out, for both sides alike.
 */
const REGEXP_READERS = [
  'source',
  'hasIndices',
  'global',
  'ignoreCase',
  'multiline',
  'dotAll',
  'unicode',
  'unicodeSets',
  'sticky',
].flatMap((key) => {
  const held = Reflect.getOwnPropertyDescriptor(RegExp.prototype, key);
  const read: unknown = held === undefined ? undefined : Reflect.get(held, 'get');
  return isBuiltIn(read) ? [read] : [];
});

/**
 * Whether `b` is a `RegExp` with the source and flags of `a`, which is one: one of this realm, a subclass's included,
 * told by its class, and one of another realm by its type tag ({@link tagOf}). Both are read part by part with
 * {@link REGEXP_READERS}, up to the first part that differs, so one of another realm reads as one of this realm and a
 * subclass's own `toString` doesn't run. A reader throws for a value that is no `RegExp`, so a value that only says it
 * is one is none.
 */
const sameRegExp = (a: object, b: object): boolean => {
  try {
    for (const read of REGEXP_READERS) if (read.call(a) !== read.call(b)) return false;
    return true;
  } catch {
    return false;
  }
};

/** The type tag a `DOMException` sets on its prototype. */
const DOM_EXCEPTION_TAG = '[object DOMException]';

/**
 * The type tags of an `Error` of another realm: `[object Error]`, which every `Error` has unless its class sets a tag
 * of its own, and {@link DOM_EXCEPTION_TAG}, which a `DOMException` has, as pipelines tells one.
 */
const ERROR_TAGS: ReadonlySet<string> = new Set(['[object Error]', DOM_EXCEPTION_TAG]);

/**
 * Whether a prototype on an object's chain has the type tag {@link DOM_EXCEPTION_TAG} ({@link tagOf}), as a subclass
 * of `DOMException` that sets a tag of its own has, such as Node's `QuotaExceededError`.
 */
const inheritsDOMException = (value: object): boolean => {
  for (let at = Reflect.getPrototypeOf(value); at !== null; at = Reflect.getPrototypeOf(at)) {
    if (tagOf(at) === DOM_EXCEPTION_TAG) return true;
  }
  return false;
};

/**
 * Whether a value is an `Error`: one of this realm, a subclass's included, by its class, even one that sets a type tag
 * of its own, and one of another realm by its type tag ({@link tagOf}, {@link ERROR_TAGS}) or by a `DOMException` on
 * its chain ({@link inheritsDOMException}). Any other class of another realm that sets a tag of its own is none.
 */
const isError = (value: object, tag: string): boolean =>
  value instanceof Error || ERROR_TAGS.has(tag) || inheritsDOMException(value);

/** What {@link messageOf} gives for a message held by a getter, which can't be read without the value's own code. */
const IN_GETTER = Symbol('a message held by a getter');

/**
 * The message an `Error` holds, read without running its own code: the value of the first `message` field on its chain,
 * its own or its prototype's, as `new Error()` takes `''` from `Error.prototype`; undefined where there is none; or
 * {@link IN_GETTER} where that field is a getter, its own or its prototype's, as a `DOMException`'s is.
 */
const messageOf = (error: object): unknown => {
  for (let at: object | null = error; at !== null; at = Reflect.getPrototypeOf(at)) {
    const held = Object.getOwnPropertyDescriptor(at, 'message');
    if (held !== undefined) return 'value' in held ? held.value : IN_GETTER;
  }
  return undefined;
};

/**
 * Whether the walk below compares a value the form doesn't look inside (see {@link isBranch}) by its own fields: an
 * object with fields of its own that holds its contents in them, such as an instance of a class that names its own
 * type. Asked only of a value {@link isBranch} has turned down, with its type tag ({@link tagOf}).
 */
const comparesByFields = (value: object, tag: string): boolean =>
  !holdsContentsElsewhere(value, tag) && Object.keys(value).length > 0;

/** A `found` for {@link walkDifferences} that stops the walk at the first place two values part. */
const never = (): boolean => false;

/** Called with a path where two values part and the values there: `false` stops the walk. */
type Found = (path: FieldPath, before: unknown, after: unknown) => boolean;

/**
 * The fields ECMAScript's error constructors give an error, besides its message, for what it carries: its `cause`, an
 * `AggregateError`'s `errors`, and a `SuppressedError`'s `error` and `suppressed`. Its stack doesn't count, nor the
 * fields an engine adds of where it was made, such as Bun's `line`, `column` and `sourceURL`.
 */
const CARRIED = ['cause', 'errors', 'error', 'suppressed'];

/** What {@link carriedBy} gives for a field an error doesn't hold as its own. */
const ABSENT = Symbol('no such field');

/**
 * What an error carries in `key` as its own field, read without running its own code: {@link ABSENT} where it holds
 * none, or {@link IN_GETTER} where a getter holds it.
 */
const carriedBy = (error: object, key: string): unknown => {
  // Most errors carry none of these: asking whether it holds the field costs less than reading its descriptor
  const held = Object.hasOwn(error, key) ? Object.getOwnPropertyDescriptor(error, key) : undefined;
  return held === undefined ? ABSENT : 'value' in held ? held.value : IN_GETTER;
};

/**
 * What the checks of two objects the form doesn't look inside say, before any walk inside them: whether they hold the
 * same, or which walk settles it:
 * - two dates, by time, read as the schema reads it: one from another realm, or made under a clock fake, too;
 * - two RegExps, by source and flags, one from another realm too ({@link sameRegExp});
 * - two `Error`s of one class, where each holds its message as a field, by what they carry, `'carried'`: their
 *   messages, their causes and inner errors ({@link CARRIED}) and their own fields. Their stacks don't count. Two whose
 *   messages are getters, their own or their prototype's, as a `DOMException`'s are, compare as the others below, and
 *   one of each kind differs from the other;
 * - two others of one class that hold their contents in fields of their own, by those fields, `'fields'`
 *   ({@link comparesByFields}).
 *
 * Any other pair holds the same only when it is one value, which the caller has ruled out. It is asked only of a pair
 * of objects, the first one the form doesn't look inside: the date check throws and catches for an object that is no
 * date, which costs far more than the rest of the walk, so a `RegExp` of this realm is told by its class before it.
 * Each value's type tag is read once, and a check that throws for what it doesn't fit runs only where the tag says it
 * fits.
 *
 * @param a - The first value
 * @param b - The second value
 * @returns Whether they hold the same, or the walk that settles it
 */
const holdsTheSame = (
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>,
): boolean | 'carried' | 'fields' => {
  if (a instanceof RegExp) return sameRegExp(a, b);
  if (isDate(a) && isDate(b)) return Object.is(timeOf(a), timeOf(b));
  const tagA = tagOf(a);
  if (tagA === '[object RegExp]') return sameRegExp(a, b);
  if (isBranch(b) || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  const tagB = tagOf(b);
  if (isError(a, tagA) && isError(b, tagB)) {
    // Two whose messages differ differ, one held by a getter and one held as a field included, since a getter's message
    // can't be read
    const message = messageOf(a);
    if (!Object.is(message, messageOf(b))) return false;
    if (message !== IN_GETTER) return 'carried';
    // Two whose messages are getters compare as any value with a type tag of its own
  }
  return comparesByFields(a, tagA) && comparesByFields(b, tagB) && 'fields';
};

/** A frame of {@link walkDifferences} that is walking two arrays' items: the next index to walk. */
type ItemsWalk = {
  readonly kind: 'items';
  readonly a: readonly unknown[];
  readonly b: readonly unknown[];
  readonly path: FieldPath;
  readonly found: Found;
  next: number;
};

/** A frame of {@link walkDifferences} that is walking two objects' fields: their keys, read as it began, and the next. */
type FieldsWalk = {
  readonly kind: 'fields';
  readonly a: Readonly<Record<string, unknown>>;
  readonly b: Readonly<Record<string, unknown>>;
  readonly path: FieldPath;
  readonly found: Found;
  readonly keys: readonly string[];
  next: number;
};

/**
 * A frame of {@link walkDifferences} that is comparing what two errors carry ({@link CARRIED}), then their fields: the
 * next field of `CARRIED` to compare. While one is compared, the pair is running.
 */
type CarriedWalk = {
  readonly kind: 'carried';
  readonly a: Readonly<Record<string, unknown>>;
  readonly b: Readonly<Record<string, unknown>>;
  readonly path: FieldPath;
  next: number;
};

/** A frame of {@link walkDifferences} that waits for whether two objects hold the same, then calls `found` if not. */
type HeldWalk = {
  readonly kind: 'held';
  readonly a: unknown;
  readonly b: unknown;
  readonly path: FieldPath;
  readonly found: Found;
};

type Walk = ItemsWalk | FieldsWalk | CarriedWalk | HeldWalk;

/** What a step of {@link walkDifferences} gives when it put a frame on the stack, whose answer comes later. */
const LATER = Symbol('answered later');

/**
 * The state of one {@link walkDifferences}: the pairs of values whose walk is running, so a pair met again inside
 * itself is settled by it, made as the first pair runs, and the frames waiting, outermost first.
 */
type DifferencesWalk = {
  readonly running: (readonly [object, object])[];
  index: Map<object, Set<object>> | undefined;
  readonly stack: Walk[];
};

/** Whether the walk of a pair is running. */
const isRunning = (walk: DifferencesWalk, x: object, y: object): boolean =>
  walk.index === undefined ? walk.running.some(([a, b]) => a === x && b === y) : walk.index.get(x)?.has(y) === true;

/** Marks a pair's walk as running, past {@link LISTED} pairs in an index by pair too. */
const run = (walk: DifferencesWalk, x: object, y: object): void => {
  walk.running.push([x, y]);
  if (walk.index !== undefined) indexPair(walk.index, x, y);
  else if (walk.running.length > LISTED) {
    walk.index = new Map();
    for (const [a, b] of walk.running) indexPair(walk.index, a, b);
  }
};

/** Marks a pair's walk as ended: the walks run nested, so it is the one that started running last. */
const stop = (walk: DifferencesWalk, x: object, y: object): void => {
  walk.running.pop();
  walk.index?.get(x)?.delete(y);
};

/** Starts walking the items or fields of two values the form goes inside, or settles a pair running already. */
const startInside = (
  walk: DifferencesWalk,
  x: Readonly<Record<string, unknown>>,
  y: Readonly<Record<string, unknown>>,
  at: FieldPath,
  found: Found,
  carried = false,
): true | typeof LATER => {
  // Met again inside itself: the walk already running on this pair settles it
  if (isRunning(walk, x, y)) return true;
  run(walk, x, y);
  if (Array.isArray(x) && Array.isArray(y)) {
    walk.stack.push({ kind: 'items', a: x, b: y, path: at, found, next: 0 });
    return LATER;
  }
  // a's keys, then b's that a doesn't list, as a set of both would order them
  const keys = Object.keys(x).filter((key) => !carried || !CARRIED.includes(key));
  for (const key of Object.keys(y)) if (!listsKey(x, key) && !(carried && CARRIED.includes(key))) keys.push(key);
  walk.stack.push({ kind: 'fields', a: x, b: y, path: at, found, keys, next: 0 });
  return LATER;
};

/** Starts walking two values: settled now, or a frame on the stack whose answer comes later. */
const startPair = (
  walk: DifferencesWalk,
  x: unknown,
  y: unknown,
  at: FieldPath,
  found: Found,
): boolean | typeof LATER => {
  if (Object.is(x, y)) return true;
  // The form's edits keep an array an array
  if (isBranch(x)) {
    return isBranch(y) && Array.isArray(x) === Array.isArray(y) ? startInside(walk, x, y, at, found) : found(at, x, y);
  }
  // Two objects the form doesn't look inside compare by what they hold, and part whole, at their own path. Any other
  // pair, two primitives or two functions among them, compares by identity, which Object.is has ruled out
  if (!isReadable(x) || !isReadable(y)) return found(at, x, y);
  const held = holdsTheSame(x, y);
  if (typeof held === 'boolean') return held || found(at, x, y);
  walk.stack.push({ kind: 'held', a: x, b: y, path: at, found });
  if (held === 'carried') {
    walk.stack.push({ kind: 'carried', a: x, b: y, path: at, next: 0 });
    return LATER;
  }
  // Their fields, a pair met again inside itself settled at once
  if (startInside(walk, x, y, at, never) === LATER) return LATER;
  walk.stack.pop();
  return true;
};

/** Takes the frame on top off the stack, ending its pair's walk, with its answer. */
const endInside = (walk: DifferencesWalk, frame: ItemsWalk | FieldsWalk | CarriedWalk, answer: boolean): boolean => {
  stop(walk, frame.a, frame.b);
  walk.stack.pop();
  return answer;
};

/**
 * Goes on with the frame on top, given the answer of the pair it waited for, or `LATER` when it is new: `LATER` when it
 * put another frame on top, or its own answer, once it is off the stack.
 */
const advance = (walk: DifferencesWalk, frame: Walk, answer: boolean | typeof LATER): boolean | typeof LATER => {
  switch (frame.kind) {
    case 'held': {
      walk.stack.pop();
      return answer === true || frame.found(frame.path, frame.a, frame.b);
    }
    case 'items': {
      if (answer === false) return endInside(walk, frame, false);
      const { a: x, b: y } = frame;
      for (let i = frame.next; i < Math.max(x.length, y.length); i++) {
        const inBoth = i < x.length && i < y.length;
        // A child both sides hold by the same reference doesn't part, so the walk skips it before building its path:
        // an edit shares every subtree it left as it was, and deepEqual and the per-edit diffs stay cheap
        if (inBoth && Object.is(x[i], y[i])) continue;
        const at = join(frame.path, i);
        frame.next = i + 1;
        const walked = inBoth ? startPair(walk, x[i], y[i], at, frame.found) : frame.found(at, x[i], y[i]);
        if (walked === LATER) return LATER;
        if (!walked) return endInside(walk, frame, false);
      }
      return endInside(walk, frame, true);
    }
    case 'fields': {
      if (answer === false) return endInside(walk, frame, false);
      const { a: x, b: y, keys } = frame;
      for (let key = keys[frame.next]; key !== undefined; key = keys[frame.next]) {
        frame.next += 1;
        const inA = listsKey(x, key);
        const inB = listsKey(y, key);
        if (inA && inB && Object.is(x[key], y[key])) continue;
        const at = join(frame.path, key);
        const walked =
          inA && inB
            ? startPair(walk, x[key], y[key], at, frame.found)
            : frame.found(at, inA ? x[key] : undefined, inB ? y[key] : undefined);
        if (walked === LATER) return LATER;
        if (!walked) return endInside(walk, frame, false);
      }
      return endInside(walk, frame, true);
    }
    case 'carried': {
      // Two errors carry the same when each field of CARRIED is the same by these rules. A pair met again inside
      // itself, as an error that is its own cause, is settled by the comparison already running on it
      const { a: x, b: y } = frame;
      // Given an answer, the frame left its pair running while a carried field was compared
      if (answer !== LATER) {
        if (!answer) return endInside(walk, frame, false);
        stop(walk, x, y);
      }
      for (let key = CARRIED[frame.next]; key !== undefined; key = CARRIED[frame.next]) {
        frame.next += 1;
        const fromA = carriedBy(x, key);
        const fromB = carriedBy(y, key);
        // Neither holds the field: nothing to compare. One that holds it and one that doesn't differ below, since no
        // value is ABSENT. One held by a getter can't be read, so it differs, unread
        if (fromA === ABSENT && fromB === ABSENT) continue;
        if (fromA === IN_GETTER || fromB === IN_GETTER) {
          walk.stack.pop();
          return false;
        }
        if (isRunning(walk, x, y)) continue;
        run(walk, x, y);
        const same = startPair(walk, fromA, fromB, frame.path, never);
        if (same === LATER) return LATER;
        if (!same) return endInside(walk, frame, false);
        stop(walk, x, y);
      }
      // Then their own fields, as any two objects compared by their fields, leaving out the fields
      // already compared as what they carry: a `cause` assigned after the error was made is an own,
      // enumerable field, and walking it again here would double the work at each level of causes
      walk.stack.pop();
      return startInside(walk, x, y, frame.path, never, true);
    }
  }
};

/**
 * Walks two values by {@link deepEqual}'s rules, calling `found` at each path where they part, until it returns
 * `false`. They part where the walk can't go on into both: at a key or item only one side has, at a value the form
 * looks inside (see {@link isBranch}) against one it doesn't, at an array against an object, and at two other values
 * that differ. `found` gets the two values there, `undefined` for a side that lacks the key. A pair met again inside
 * itself is settled by the walk already running on it, so a value that contains itself is walked once. Two objects the
 * form doesn't look inside compare by what they hold ({@link holdsTheSame}), and part whole, at their own path.
 *
 * It keeps a stack of its own, so it takes no call frame for each level of the values: each frame is a pair whose walk
 * waits for the answer of a pair inside it, and goes on with that answer as the recursion it replaces did, reading the
 * same values in the same order.
 *
 * @param a - The first value
 * @param b - The second value
 * @param path - The path of the values walked, `''` at the root
 * @param found - Called with each path where the values part, and the values there. Returning `false` stops the walk.
 * @returns `false` when `found` stopped the walk, and `true` otherwise
 */
const walkDifferences = (a: unknown, b: unknown, path: FieldPath, found: Found): boolean => {
  // Most comparisons are of one value, as an edit shares every subtree it left as it was: they need no walk
  if (Object.is(a, b)) return true;
  const walk: DifferencesWalk = { running: [], index: undefined, stack: [] };
  let answer = startPair(walk, a, b, path, found);
  for (let top = walk.stack.at(-1); top !== undefined; top = walk.stack.at(-1)) {
    answer = advance(walk, top, answer);
  }
  return answer === true;
};

/**
 * Walks two values ({@link walkDifferences}) and collects the paths `pathsAt` gives for each place they part.
 *
 * @param before - The values before
 * @param after - The values after
 * @param pathsAt - The paths to collect where the values part, given the path there and the values on each side
 * @returns The paths collected, in the order the walk meets them
 */
const collectParted = (
  before: unknown,
  after: unknown,
  pathsAt: (path: FieldPath, before: unknown, after: unknown) => readonly FieldPath[],
): FieldPath[] => {
  const paths: FieldPath[] = [];
  walkDifferences(before, after, '', (path, from, to) => {
    for (const at of pathsAt(path, from, to)) paths.push(at);
    return true;
  });
  return paths;
};

/**
 * Each path where two values part, by {@link deepEqual}'s rules: where the value there was replaced whole, so the
 * errors at, inside or above it no longer describe the values. It looks inside the values the form looks inside (see
 * {@link isBranch}) and stops where it can't go on into both: at a key or item only one side has, at an object or array
 * where the other side holds a value the form doesn't look inside, such as `undefined`, at an array against an object,
 * and at two other values that differ. So clearing or removing an object is a change at its own path.
 *
 * @param before - The values before
 * @param after - The values after
 * @returns Each path where the values part, in dot form
 *
 * @example
 * replacedPaths({ address: { city: "LA", zip: "1" } }, { address: { city: "NYC", zip: "1" } }); // ["address.city"]
 *
 * @example
 * replacedPaths({ address: { city: "LA" } }, { address: undefined }); // ["address"]
 *
 * @example
 * replacedPaths({ tags: ["a", "b"] }, { tags: ["a"] }); // ["tags.1"]
 */
export const replacedPaths = (before: unknown, after: unknown): FieldPath[] =>
  collectParted(before, after, (path) => [path]);

/**
 * The form's error rule for a change of values: which errors no longer describe the values once they change from
 * `before` to `after`. An error is outdated when it describes a path where the values part ({@link describesAny},
 * {@link replacedPaths}), so clearing or removing an object outdates every error inside it, at keys it lacked too, a
 * whole-form error goes with any change, and setting an equal value outdates none. The reducer applies it to the client
 * and server errors after every action that changes the values, and to the errors of a schema check and of a failed
 * save as they land.
 *
 * @param before - The values the errors describe
 * @param after - The values the form holds now
 * @returns Whether the error at a path is outdated, or `undefined` when the values don't part, so none is
 *
 * @example
 * const outdated = outdatedBy({ address: { city: "Oslo" } }, { address: undefined });
 * outdated?.("address.zip"); // true: a key the cleared object lacked
 * outdated?.("name"); // false
 *
 * @example
 * outdatedBy({ tags: ["a"] }, { tags: ["a"] }); // undefined
 */
export const outdatedBy = (before: unknown, after: unknown): ((path: FieldPath) => boolean) | undefined => {
  const replaced = replacedPaths(before, after);
  return replaced.length === 0 ? undefined : (path) => describesAny(path, replaced);
};

/**
 * Each path where two values differ, by {@link deepEqual}'s rules, so an edit re-checks only the validators whose
 * values it changed. Where the values part ({@link replacedPaths}) and only one side there is a value the form looks
 * inside (see {@link isBranch}), each leaf inside that side changed, and elsewhere the path where they part did. A side
 * that lacks the key counts as `undefined`. So a key holding `undefined` counts, and a missing object and one set to
 * `undefined` change the same paths.
 *
 * @param before - The values before
 * @param after - The values after
 * @returns Each path where the values differ, in dot form
 *
 * @example
 * changedPaths({ address: { city: "LA", zip: "1" } }, { address: { city: "NYC", zip: "1" } }); // ["address.city"]
 *
 * @example
 * changedPaths({ tags: ["a"] }, { tags: ["a", "b"] }); // ["tags.1"]
 *
 * @example
 * changedPaths({ address: { city: "LA" } }, {}); // ["address.city"]
 *
 * @example
 * changedPaths({ address: undefined }, { address: { city: "Oslo" } }); // ["address.city"]
 */
export const changedPaths = (before: unknown, after: unknown): FieldPath[] =>
  collectParted(before, after, (path, from, to) => {
    const branchFrom = isBranch(from);
    return branchFrom === isBranch(to) ? [path] : leavesOf(branchFrom ? from : to, path);
  });

/**
 * Compares two values the way the form sees them. Used for `isDirty`, for following new
 * `initialValues`, and for deciding whether a submit repeats the running one.
 *
 * - Values the form looks inside (see {@link isBranch}) compare by content: arrays item by item,
 *   objects field by field. An array only equals an array. An object's class doesn't count,
 *   since `setFieldValue` rebuilds the objects on a field's path as plain objects. Neither does
 *   state in a class's `#private` fields, which only the class can read.
 * - A `Date` compares by its time, and a `RegExp` by its source and flags, one of another realm too.
 *   Two invalid Dates are equal.
 * - An `Error` compares by its class and what it carries: its message, its `cause`, an
 *   `AggregateError`'s `errors`, a `SuppressedError`'s `error` and `suppressed`, and its own fields,
 *   compared by these rules. Its stack and where it was made don't count. One whose message is a
 *   getter, its own or its prototype's, as a `DOMException`'s is, compares as the values below, and
 *   differs from one whose message is a field.
 * - A value with a type tag of its own that holds its contents in fields of its own, such as an
 *   instance of a class that names its own type, compares by those fields with one of its own class,
 *   and differs from a value of any other class.
 * - Every other value compares by identity: `File`, `Blob`, `Map`, `Set`, `WeakMap`, `WeakSet` (of
 *   any realm) and typed arrays, whose contents aren't in their fields, functions, whatever fields
 *   they hold, and objects with no fields of their own, such as Temporal values and classes with only
 *   private fields.
 * - A value that contains itself compares without looping: a pair met again inside itself is
 *   settled by the comparison already running on it.
 *
 * When unsure, it calls two values different. That costs at most an extra save or an
 * "unsaved changes" prompt, where calling them equal could drop a save.
 *
 * @param a - The first value
 * @param b - The second value
 * @returns Whether the two values are equal
 *
 * @example
 * deepEqual({ tags: ["a"] }, { tags: ["a"] }); // true
 * deepEqual(new Date("2024-01-01"), new Date("2024-01-01")); // true
 * deepEqual(new File(["a"], "a.txt"), new File(["a"], "a.txt")); // false: compared by identity
 */
export const deepEqual = (a: unknown, b: unknown): boolean => walkDifferences(a, b, '', never);
