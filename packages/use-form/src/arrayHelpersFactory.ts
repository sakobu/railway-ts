import { INDEX, pathSegments } from './utils';

import type {
  ArrayHelpers,
  ExtractFieldPaths,
  FieldPath,
  NativeSelectProps,
  NativeSliderProps,
  NativeFieldProps,
  NativeCheckboxProps,
  NativeSwitchProps,
  NativeFileFieldProps,
  NativeRadioGroupOptionProps,
} from './types';

/**
 * Whether a value is a whole number from 0 up, as an item's index or a sub-field that is a number must be: a number
 * that is a safe integer and not negative, or a bigint that isn't negative. Each prints as its digits.
 */
const isWholeFromZero = (value: unknown): boolean =>
  typeof value === 'bigint' ? value >= 0n : typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Whether an item's index names a row: a whole number from 0 up, or a string of digits. */
const isItemIndex = (index: unknown): boolean =>
  typeof index === 'string' ? INDEX.test(index) : isWholeFromZero(index);

/** Whether a sub-field is given as a number or a bigint: an index, when it is a whole number from 0 up. */
const isNumber = (subField: unknown): boolean => typeof subField === 'number' || typeof subField === 'bigint';

/**
 * A list operation's index as a number, or undefined when it is no whole number. A number with no fraction is one,
 * negative or infinite too, which is out of range; a bigint and a string of digits are their number. `NaN`, a number
 * with a fraction, and any other value are none.
 */
const wholeIndex = (index: unknown): number | undefined => {
  if (typeof index === 'bigint') return Number(index);
  if (typeof index === 'string') return INDEX.test(index) ? Number(index) : undefined;
  return typeof index === 'number' && Math.trunc(index) === index ? index : undefined;
};

/**
 * Factory function that creates an ArrayHelpers object for managing array fields in forms.
 * Provides type-safe methods to add, remove, update, and reorder array items, as well as
 * bind native HTML elements to fields within array items.
 *
 * This is typically called internally by the useForm hook's arrayHelpers() method
 * and not used directly by consumers.
 *
 * @template TItem - The type of items stored in the array
 * @template TFieldPaths - Union of valid field paths for the item type
 *
 * @param field - The path to the array field in the form
 * @param arrayValue - The field's array from the current render, exposed as `values`: one frozen empty list, the same
 *   on every render, when the field holds no list
 * @param listForWrite - Reads the field's latest array. Each method that changes the array reads it when called,
 *   so it builds on changes made since the render, and changes nothing when there is none: undefined, for a path with
 *   no segment or a field that holds no list
 * @param ignoreIndex - Logs, once per form, that a list operation was ignored for an index that is no whole number
 * @param setFieldValue - Function to update a field value in the form
 * @param getFieldProps - Function to get props for native text inputs. Each binding getter is given an item's path, or
 *   undefined for an item whose index, or number sub-field, is no whole number from 0 up: it reads as a missing field,
 *   and its change and blur are ignored and logged with a line of their own.
 * @param getSelectFieldProps - Function to get props for native select elements
 * @param getSliderProps - Function to get props for native range inputs
 * @param getCheckboxProps - Function to get props for native checkboxes
 * @param getSwitchProps - Function to get props for native switches
 * @param getFileFieldProps - Function to get props for native file inputs
 * @param getRadioGroupOptionProps - Function to get props for radio group options
 * @returns An ArrayHelpers object with methods for array manipulation and field binding
 *
 * @example
 * // Used internally by useForm
 * const contactsHelpers = form.arrayHelpers("contacts");
 * contactsHelpers.push({ name: "", email: "" });
 * contactsHelpers.remove(0);
 *
 * @example
 * // Accessing nested fields in array items
 * const helpers = form.arrayHelpers("addresses");
 * return helpers.values.map((_, index) => (
 *   <input {...helpers.getFieldProps(index, "street")} />
 * ));
 */
export const createArrayHelpers = <TItem = unknown, TFieldPaths extends string = ExtractFieldPaths<TItem>>(
  field: FieldPath,
  arrayValue: readonly TItem[],
  listForWrite: () => readonly unknown[] | undefined,
  ignoreIndex: () => void,
  setFieldValue: (field: FieldPath, value: unknown) => void,
  getFieldProps: (field: FieldPath | undefined) => NativeFieldProps,
  getSelectFieldProps: (field: FieldPath | undefined) => NativeSelectProps,
  getSliderProps: (field: FieldPath | undefined) => NativeSliderProps,
  getCheckboxProps: (field: FieldPath | undefined) => NativeCheckboxProps,
  getSwitchProps: (field: FieldPath | undefined) => NativeSwitchProps,
  getFileFieldProps: (field: FieldPath | undefined) => NativeFileFieldProps,
  getRadioGroupOptionProps: (field: FieldPath | undefined, optionValue: string | number) => NativeRadioGroupOptionProps,
  getFieldError: (field: string) => string | undefined,
  getFieldId: (field: string, optionValue?: string | number) => string,
): ArrayHelpers<TItem, TFieldPaths> => {
  // The path of a field in an item: the list path, the index and the sub-field joined with dots. The index is a whole
  // number from 0 up or a string of digits, written as it prints; the sub-field is a string, which is a path below the
  // item, or a whole number from 0 up, which names that index (`getFieldProps(0, 1)` binds `matrix.0.1`). The types
  // take any number as the index, `-1` and `NaN` included; anything else only untyped code passes. The parts are
  // judged in order, the list path first, and the first that names no field decides:
  // - a list path that names none (no segment, or not a string), or a sub-field of a kind that is no path (`undefined`,
  //   `null`, a boolean, an object, a symbol), gives the empty path, so `''` gives no `.0.label`. The form reads it as a
  //   missing field and ignores a write or a touch with the empty-path line.
  // - an index that is no whole number from 0 up, or a number sub-field that is none, gives no path: undefined, so `-1`
  //   gives no `matrix.-1.1`. The form reads it as a missing field and ignores a write or a touch with a line of its
  //   own.
  // Either way, the item has no error: the form can keep one under the empty path, from a field validator keyed `''`,
  // and the item's getFieldError, below, doesn't read it.
  const namesField = pathSegments(field).length > 0;
  const pathAt = (index: number, subField: TFieldPaths): FieldPath | undefined => {
    if (!namesField) return '';
    if (!isItemIndex(index) || (isNumber(subField) && !isWholeFromZero(subField))) return undefined;
    return typeof subField === 'string' || isNumber(subField) ? `${field}.${index}.${subField}` : '';
  };

  // A list operation's index as a number. One that is no whole number gives undefined, and the call is ignored and
  // logged. Each operation reads the list first, so a field that names none or holds no list is judged before it.
  const indexOf = (index: number): number | undefined => {
    const at = wholeIndex(index);
    if (at === undefined) ignoreIndex();
    return at;
  };

  return {
    /**
     * The current array of values for this field.
     * Use this to iterate over items when rendering the form.
     *
     * @example
     * // Render array items
     * helpers.values.map((contact, index) => (
     *   <div key={index}>
     *     <input {...helpers.getFieldProps(index, "name")} />
     *   </div>
     * ))
     */
    values: arrayValue,

    /**
     * Adds a new item to the end of the array.
     * The form state is updated immutably and all subscribed components re-render.
     *
     * @param value - The item to add to the array
     *
     * @example
     * // Add a new contact
     * const helpers = form.arrayHelpers("contacts");
     * helpers.push({ name: "", email: "", phone: "" });
     */
    push: (value: TItem) => {
      const arrayValue = listForWrite();
      if (!arrayValue) return;
      const newArray = [...arrayValue, value];
      setFieldValue(field, newArray);
    },

    /**
     * Removes an item at the specified index from the array.
     * If the index is out of bounds, no action is taken.
     * The form state is updated immutably.
     *
     * @param index - The zero-based index of the item to remove: a whole number, or the call is ignored and logged
     *   once per form
     *
     * @example
     * // Remove the second contact
     * const helpers = form.arrayHelpers("contacts");
     * helpers.remove(1);
     */
    remove: (index: number) => {
      const arrayValue = listForWrite();
      const at = arrayValue && indexOf(index);
      if (!arrayValue || at === undefined || at < 0 || at >= arrayValue.length) return;
      const newArray = [...arrayValue];
      newArray.splice(at, 1);
      setFieldValue(field, newArray);
    },

    /**
     * Inserts an item at the specified index in the array.
     * Items at and after the index are shifted to the right.
     * If the index is out of bounds, it's clamped to valid range [0, length].
     *
     * @param index - The zero-based insertion position: a whole number, or the call is ignored and logged once per form
     * @param value - The item to insert
     *
     * @example
     * // Insert a contact at the beginning
     * const helpers = form.arrayHelpers("contacts");
     * helpers.insert(0, { name: "New Contact", email: "", phone: "" });
     */
    insert: (index: number, value: TItem) => {
      const arrayValue = listForWrite();
      const at = arrayValue && indexOf(index);
      if (!arrayValue || at === undefined) return;
      const clamped = Math.max(0, Math.min(at, arrayValue.length));
      const newArray = [...arrayValue];
      newArray.splice(clamped, 0, value);
      setFieldValue(field, newArray);
    },

    /**
     * Swaps the positions of two items in the array.
     * If either index is out of bounds or they are equal, no action is taken.
     * Useful for drag-and-drop reordering interfaces.
     *
     * @param indexA - The zero-based index of the first item: a whole number, or the call is ignored and logged once
     *   per form
     * @param indexB - The zero-based index of the second item, the same
     *
     * @example
     * // Swap first and second contacts
     * const helpers = form.arrayHelpers("contacts");
     * helpers.swap(0, 1);
     *
     * @example
     * // Move item up in list
     * const moveUp = (index: number) => {
     *   if (index > 0) helpers.swap(index, index - 1);
     * };
     */
    swap: (indexA: number, indexB: number) => {
      const arrayValue = listForWrite();
      const atA = arrayValue && indexOf(indexA);
      const atB = arrayValue && indexOf(indexB);
      if (
        !arrayValue ||
        atA === undefined ||
        atB === undefined ||
        atA === atB ||
        atA < 0 ||
        atB < 0 ||
        atA >= arrayValue.length ||
        atB >= arrayValue.length
      ) {
        return;
      }
      const newArray = [...arrayValue];

      const a = newArray[atA];
      const b = newArray[atB];
      if (a === undefined || b === undefined) {
        return;
      }

      newArray[atA] = b;
      newArray[atB] = a;
      setFieldValue(field, newArray);
    },

    /**
     * Replaces an entire item at the specified index with a new value.
     * If the index is out of bounds, no action is taken.
     *
     * @param index - The zero-based index of the item to replace: a whole number, or the call is ignored and logged
     *   once per form
     * @param value - The new item value
     *
     * @example
     * // Replace a contact entirely
     * const helpers = form.arrayHelpers("contacts");
     * helpers.replace(0, { name: "John Doe", email: "john@example.com", phone: "555-0100" });
     */
    replace: (index: number, value: TItem) => {
      const arrayValue = listForWrite();
      const at = arrayValue && indexOf(index);
      if (!arrayValue || at === undefined || at < 0 || at >= arrayValue.length) return;
      const newArray = [...arrayValue];
      newArray[at] = value;
      setFieldValue(field, newArray);
    },

    /**
     * Gets props for a native text input bound to a field within an array item.
     * Provides type-safe field path autocomplete for nested fields.
     * Works with: <input type="text">, <input type="email">, <textarea>, etc.
     *
     * @param index - The zero-based index of the array item
     * @param subField - The field path within the array item (type-safe and autocompleted)
     * @returns Props object to spread onto a native input element
     *
     * @example
     * // Text input for contact name
     * helpers.values.map((_, index) => (
     *   <input type="text" {...helpers.getFieldProps(index, "name")} />
     * ))
     */
    getFieldProps: (index: number, subField: TFieldPaths) => {
      const path = pathAt(index, subField);
      return getFieldProps(path);
    },

    /**
     * Gets props for a native select element bound to a field within an array item.
     * Provides type-safe field path autocomplete for nested fields.
     * Works with: <select>
     *
     * @param index - The zero-based index of the array item
     * @param subField - The field path within the array item (type-safe and autocompleted)
     * @returns Props object to spread onto a native select element
     *
     * @example
     * // Select for contact type
     * <select {...helpers.getSelectFieldProps(index, "type")}>
     *   <option value="work">Work</option>
     *   <option value="personal">Personal</option>
     * </select>
     */
    getSelectFieldProps: (index: number, subField: TFieldPaths) => {
      const path = pathAt(index, subField);
      return getSelectFieldProps(path);
    },

    /**
     * Gets props for a native range input bound to a field within an array item.
     * Provides type-safe field path autocomplete for nested fields.
     * Works with: <input type="range">
     *
     * @param index - The zero-based index of the array item
     * @param subField - The field path within the array item (type-safe and autocompleted)
     * @returns Props object to spread onto a native range input element
     *
     * @example
     * // Range slider for priority
     * <input type="range" min={0} max={10} {...helpers.getSliderProps(index, "priority")} />
     */
    getSliderProps: (index: number, subField: TFieldPaths) => {
      const path = pathAt(index, subField);
      return getSliderProps(path);
    },

    /**
     * Gets props for a native checkbox bound to a field within an array item.
     * Provides type-safe field path autocomplete for nested fields.
     * Works with: <input type="checkbox">
     *
     * @param index - The zero-based index of the array item
     * @param subField - The field path within the array item (type-safe and autocompleted)
     * @returns Props object to spread onto a native checkbox input
     *
     * @example
     * // Checkbox for marking contact as favorite
     * <input type="checkbox" {...helpers.getCheckboxProps(index, "isFavorite")} />
     */
    getCheckboxProps: (index: number, subField: TFieldPaths) => {
      const path = pathAt(index, subField);
      return getCheckboxProps(path);
    },

    /**
     * Gets props for a native switch (checkbox styled as switch) bound to a field within an array item.
     * Provides type-safe field path autocomplete for nested fields.
     * Works with: <input type="checkbox"> (styled as switch via CSS)
     *
     * @param index - The zero-based index of the array item
     * @param subField - The field path within the array item (type-safe and autocompleted)
     * @returns Props object to spread onto a native checkbox input
     *
     * @example
     * // Switch for enabling/disabling a feature
     * <label className="switch">
     *   <input type="checkbox" {...helpers.getSwitchProps(index, "enabled")} />
     *   <span className="slider"></span>
     * </label>
     */
    getSwitchProps: (index: number, subField: TFieldPaths) => {
      const path = pathAt(index, subField);
      return getSwitchProps(path);
    },

    /**
     * Gets props for a native file input bound to a field within an array item.
     * Provides type-safe field path autocomplete for nested fields.
     * Works with: <input type="file">
     *
     * @param index - The zero-based index of the array item
     * @param subField - The field path within the array item (type-safe and autocompleted)
     * @returns Props object to spread onto a native file input
     *
     * @example
     * // File input for contact avatar
     * <input type="file" accept="image/*" {...helpers.getFileFieldProps(index, "avatar")} />
     */
    getFileFieldProps: (index: number, subField: TFieldPaths) => {
      const path = pathAt(index, subField);
      return getFileFieldProps(path);
    },

    /**
     * Gets props for a radio group option bound to a field within an array item.
     * Provides type-safe field path autocomplete for nested fields.
     * Works with: multiple <input type="radio"> elements sharing the same name
     *
     * @param index - The zero-based index of the array item
     * @param subField - The field path within the array item (type-safe and autocompleted)
     * @param optionValue - The value this radio option represents
     * @returns Props object to spread onto a native radio input
     *
     * @example
     * // Radio group for contact method preference
     * <label>
     *   <input type="radio" {...helpers.getRadioGroupOptionProps(index, "preferredMethod", "email")} />
     *   Email
     * </label>
     * <label>
     *   <input type="radio" {...helpers.getRadioGroupOptionProps(index, "preferredMethod", "phone")} />
     *   Phone
     * </label>
     */
    getRadioGroupOptionProps: (index: number, subField: TFieldPaths, optionValue: string | number) => {
      const path = pathAt(index, subField);
      return getRadioGroupOptionProps(path, optionValue);
    },

    // An item path that names no field has no error, even one the form keeps under the empty path
    getFieldError: (index: number, subField: TFieldPaths) => {
      const path = pathAt(index, subField);
      return path === '' || path === undefined ? undefined : getFieldError(path);
    },

    getFieldId: (index: number, subField: TFieldPaths, optionValue?: string | number) =>
      getFieldId(pathAt(index, subField) ?? '', optionValue),
  };
};
