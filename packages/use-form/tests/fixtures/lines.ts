// The seven lines the form logs when it refuses a write or a call, as the tests expect them

/** The line for a write to a path the schema has no field at, logged once per field. */
export const refused = (path: string): string =>
  `useForm: the schema has no field "${path}", so the write was ignored.`;

/** The line for a write, a touch or an item binding that names no field, logged once per form. */
export const noPath = 'useForm: a write needs a field path, so the write was ignored.';

/** The line for an array helper that writes to a field that holds no list, logged once per path. */
export const noList = (path: string): string => `useForm: "${path}" holds no list, so the write was ignored.`;

/** The line for a write into a list with a segment that is no index of it, such as `items.01`, logged once per path. */
export const noItem = (path: string): string =>
  `useForm: "${path}" names no item of the list it goes into, so the write was ignored.`;

/** The line for setValues given no object of values, logged once per form. */
export const notValues = 'useForm: setValues needs an object of values, so the call was ignored.';

/** The line for a list operation given an index that is no whole number, logged once per form. */
export const noIndex = "useForm: an array helper's index must be a whole number, so the call was ignored.";

/**
 * The line for an item binding written or touched with an index, or a number sub-field, that is no whole number from 0
 * up, logged once per form.
 */
export const noItemIndex =
  "useForm: an array helper's item index must be a whole number from 0 up, so the write was ignored.";
