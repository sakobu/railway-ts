import { itemFieldsOf, type ItemField } from './refusals';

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
  RowMove,
} from './types';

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
 * @param listIndex - A list operation's index as a number, or undefined when it is no whole number: the call is then
 *   ignored, and logged once per form
 * @param writeList - Writes the field's new list, as `setFieldValue` does, with how the write moves the rows for a
 *   push, an insert, a remove and a swap, so the form moves each row's touches with it. A push or an insert is refused
 *   where the schema has no field at the list's new last index, as past a tuple's end.
 * @param getFieldProps - Function to get props for native text inputs. Each binding getter is given the field an item
 *   names, or why it names none ({@link itemFieldsOf}): one that names none reads as a missing field, and its change
 *   and blur are ignored and logged with the line for why.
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
  listIndex: (index: number) => number | undefined,
  writeList: (field: FieldPath, list: readonly unknown[], rows?: RowMove) => void,
  getFieldProps: (item: ItemField) => NativeFieldProps,
  getSelectFieldProps: (item: ItemField) => NativeSelectProps,
  getSliderProps: (item: ItemField) => NativeSliderProps,
  getCheckboxProps: (item: ItemField) => NativeCheckboxProps,
  getSwitchProps: (item: ItemField) => NativeSwitchProps,
  getFileFieldProps: (item: ItemField) => NativeFileFieldProps,
  getRadioGroupOptionProps: (item: ItemField, optionValue: string | number) => NativeRadioGroupOptionProps,
  getFieldError: (field: string) => string | undefined,
  getFieldId: (field: string, optionValue?: string | number) => string,
): ArrayHelpers<TItem, TFieldPaths> => {
  // Each item member is given the field its item names, or why it names none, the list path being judged once for all
  // of them (itemFieldsOf).
  const itemField = itemFieldsOf(field);

  /**
   * Writes `list` with `value` inserted at `at`, saying so, so the rows at and after it keep their touches and the new
   * item starts untouched. `push` inserts at the end, so even touches a list written shorter left past its end move
   * ahead of the new item.
   */
  const insertAt = (list: readonly unknown[], at: number, value: TItem): void => {
    const newArray = [...list];
    newArray.splice(at, 0, value);
    writeList(field, newArray, { kind: 'insert', at });
  };

  /** A list operation's index, judged by `listIndex`, when it is a whole number inside `list`, or else undefined. */
  const indexIn = (list: readonly unknown[], index: number): number | undefined => {
    const at = listIndex(index);
    return at !== undefined && at >= 0 && at < list.length ? at : undefined;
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
     * Adds a new item to the end of the array, untouched, as an inserted item is.
     * The form state is updated immutably and all subscribed components re-render. Where the schema has no field at the
     * new item's index, as past a tuple's end, nothing changes, and the write is reported as a write there is.
     *
     * @param value - The item to add to the array
     *
     * @example
     * // Add a new contact
     * const helpers = form.arrayHelpers("contacts");
     * helpers.push({ name: "", email: "", phone: "" });
     */
    push: (value: TItem) => {
      const list = listForWrite();
      if (list) insertAt(list, list.length, value);
    },

    /**
     * Removes an item at the specified index from the array.
     * If the index is out of bounds, no action is taken.
     * The form state is updated immutably. The removed row's touches go with it, and the rows after it keep theirs.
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
      const list = listForWrite();
      if (!list) return;
      const at = indexIn(list, index);
      if (at === undefined) return;
      const newArray = [...list];
      newArray.splice(at, 1);
      writeList(field, newArray, { kind: 'remove', at });
    },

    /**
     * Inserts an item at the specified index in the array.
     * Items at and after the index are shifted to the right, their touches with them, so the new item starts untouched.
     * If the index is out of bounds, it's clamped to valid range [0, length]. Where the schema has no field at the
     * list's new last index, as past a tuple's end, nothing changes, and the write is reported as a write there is.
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
      const list = listForWrite();
      if (!list) return;
      const at = listIndex(index);
      if (at === undefined) return;
      insertAt(list, Math.max(0, Math.min(at, list.length)), value);
    },

    /**
     * Swaps the positions of two items in the array, and their touches with them.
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
      const list = listForWrite();
      if (!list) return;
      // Both indexes are judged before either decides
      const atA = indexIn(list, indexA);
      const atB = indexIn(list, indexB);
      if (atA === undefined || atB === undefined || atA === atB) return;
      const newArray = [...list];
      const a = newArray[atA];
      const b = newArray[atB];
      if (a === undefined || b === undefined) return;
      newArray[atA] = b;
      newArray[atB] = a;
      writeList(field, newArray, { kind: 'swap', a: atA, b: atB });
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
      const list = listForWrite();
      if (!list) return;
      const at = indexIn(list, index);
      if (at === undefined) return;
      const newArray = [...list];
      newArray[at] = value;
      writeList(field, newArray);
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
    getFieldProps: (index: number, subField: TFieldPaths) => getFieldProps(itemField(index, subField)),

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
    getSelectFieldProps: (index: number, subField: TFieldPaths) => getSelectFieldProps(itemField(index, subField)),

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
    getSliderProps: (index: number, subField: TFieldPaths) => getSliderProps(itemField(index, subField)),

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
    getCheckboxProps: (index: number, subField: TFieldPaths) => getCheckboxProps(itemField(index, subField)),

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
    getSwitchProps: (index: number, subField: TFieldPaths) => getSwitchProps(itemField(index, subField)),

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
    getFileFieldProps: (index: number, subField: TFieldPaths) => getFileFieldProps(itemField(index, subField)),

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
    getRadioGroupOptionProps: (index: number, subField: TFieldPaths, optionValue: string | number) =>
      getRadioGroupOptionProps(itemField(index, subField), optionValue),

    // An item that names no field has no error, even one the form keeps under the empty path, from a field validator
    // keyed `''`
    getFieldError: (index: number, subField: TFieldPaths) => {
      const item = itemField(index, subField);
      return 'path' in item ? getFieldError(item.path) : undefined;
    },

    // An item that names no field takes the empty path as its own
    getFieldId: (index: number, subField: TFieldPaths, optionValue?: string | number) => {
      const item = itemField(index, subField);
      return getFieldId('path' in item ? item.path : '', optionValue);
    },
  };
};
