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
 * What a validator holds: required(), optional(), emptyAsOptional() and a wrapper of your own hold what they wrap, and
 * a chain what its first step holds. Undefined when the validator doesn't say.
 *
 * What validators say can't lead back to where it started: a validator only names validators that were there before
 * it. So this ends, and so does every walk below.
 */
const shapeOf = (validator: unknown): SchemaParts | undefined => {
  const parts = partsOf(validator);
  if (parts === undefined) return undefined;
  if (
    parts.kind === 'required' ||
    parts.kind === 'optional' ||
    parts.kind === 'emptyAsOptional' ||
    parts.kind === 'wrapper'
  ) {
    return shapeOf(parts.inner);
  }
  return parts.kind === 'chain' ? shapeOf(parts.steps[0]) : parts;
};

/** One answer for several shapes: a field when any has it, and no answer when one of the others doesn't say. */
const anyOf = (answers: readonly Known[]): Known =>
  answers.includes('field') ? 'field' : answers.includes('unknown') ? 'unknown' : 'none';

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
      return anyOf(shape.members.map((member) => knowsFrom(member, segments)));
    }
    case 'discriminatedUnion': {
      return anyOf(Object.values(shape.variants).map((variant) => knowsFrom(variant, segments)));
    }
    default: {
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
