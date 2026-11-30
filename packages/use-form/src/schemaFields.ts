import { partsOf, type SchemaParts } from '@railway-ts/pipelines/schema';

import { normalizePath } from './utils';

import type { FieldPath } from './types';

/** What a schema says of a path: it has a field there, it has none, or it doesn't say. */
export type Known = 'field' | 'none' | 'unknown';

/** What a form learns by asking its schema. */
export type SchemaFields = {
  /** Whether the schema says anything: a railway schema does, another library's or a validator of your own doesn't. */
  canAsk: boolean;
  /** What the schema says of a path, in dot or bracket notation. */
  knows: (path: FieldPath) => Known;
  /** What the schema says of the keys that lead to a field, each taken as one key, whatever characters it holds. */
  knowsKeys: (keys: readonly string[]) => Known;
};

/** A list index, as a path segment. */
const INDEX = /^\d+$/;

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
 * One answer for several validators, asked in turn: a field when one has it, and then no other is asked. Else no
 * answer when one of them doesn't say, else none.
 */
const anyOf = (candidates: readonly unknown[], segments: readonly string[]): Known => {
  let answer: Known = 'none';
  for (const candidate of candidates) {
    const known = knowsFrom(candidate, segments);
    if (known === 'field') return known;
    if (known === 'unknown') answer = known;
  }
  return answer;
};

/** What a validator says of the path below it. A path that ends here is a field, whatever the validator holds. */
const knowsFrom = (validator: unknown, segments: readonly string[]): Known => {
  const [segment, ...rest] = segments;
  if (segment === undefined) return 'field';
  const shape = shapeOf(validator);
  if (shape === undefined) return 'unknown';
  switch (shape.kind) {
    case 'object': {
      // A key the object doesn't list is one it rejects, unless it isn't strict: then it lets the key through
      if (Object.hasOwn(shape.fields, segment)) return knowsFrom(shape.fields[segment], rest);
      return shape.strict ? 'none' : 'unknown';
    }
    case 'array': {
      // A list that says a length has no field at or past it
      const isRow = INDEX.test(segment) && (shape.length === undefined || Number(segment) < shape.length);
      return isRow ? knowsFrom(shape.item, rest) : 'none';
    }
    case 'tuple': {
      const item = INDEX.test(segment) ? shape.items[Number(segment)] : undefined;
      return item === undefined ? 'none' : knowsFrom(item, rest);
    }
    case 'union': {
      return anyOf(shape.members, segments);
    }
    case 'discriminatedUnion': {
      return anyOf(Object.values(shape.variants), segments);
    }
    case 'value': {
      // A validator that checks one value has nothing below it
      return 'none';
    }
  }
};

/**
 * Asks a schema about its fields.
 *
 * @param schema - What the form was given: a railway schema, a Standard Schema, or any validator
 * @returns What the schema says. When it says nothing, every path is `unknown`.
 */
export const schemaFieldsOf = (schema: unknown): SchemaFields => {
  const canAsk = shapeOf(schema) !== undefined;
  const knowsKeys = (keys: readonly string[]): Known => {
    // A write names a field: the schema as a whole isn't one
    if (keys.length === 0) return canAsk ? 'none' : 'unknown';
    return knowsFrom(schema, keys);
  };
  return {
    canAsk,
    knows: (path) =>
      knowsKeys(
        normalizePath(path)
          .split('.')
          .filter((segment) => segment !== ''),
      ),
    knowsKeys,
  };
};
