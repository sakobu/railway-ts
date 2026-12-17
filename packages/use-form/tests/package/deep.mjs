// Every form operation on values nested deep, with initial values as deep, against the built package loaded by name
// in Node, run with a third of Node's stack (node --stack-size=300): the form's walks over values take no call frame
// for each level, so a new walk that recurses once a level fails here. Two schemas that name themselves: pipelines'
// docs' category, which nests through a list at every level, and link, whose values are a chain of plain objects that
// setValues merges into and checks all the way down. category's run fails past 500 path keys with an error, as the form
// shows. A live write that replaces a deep branch with a leaf walks every path the branch held. Submit, which marks
// every path the values hold touched, runs shallower: its paths cost time with the square of the depth.
import assert from 'node:assert/strict';

import { GlobalRegistrator } from '@happy-dom/global-registrator';

GlobalRegistrator.register();
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = await import('react');
const { createRoot } = await import('react-dom/client');
const S = await import('@railway-ts/pipelines/schema');
const { useForm } = await import('@railway-ts/use-form');
console.error = () => {};

let children;
const category = S.object({
  name: S.required(S.string()),
  get children() {
    return (children ??= S.required(S.array(category)));
  },
});
const nested = (levels, leaf) => {
  let value = { name: leaf, children: [] };
  for (let i = 0; i < levels; i += 1) value = { name: 'a', children: [value] };
  return value;
};
const deepPath = (levels, rest) => `${'children.0.'.repeat(levels)}${rest}`;

let next;
const link = S.object({
  name: S.required(S.string()),
  get next() {
    return (next ??= S.optional(link));
  },
});
const chain = (levels, leaf) => {
  let value = { name: leaf };
  for (let i = 0; i < levels; i += 1) value = { name: 'a', next: value };
  return value;
};

/**
 * Mounts a form on values `levels` deep, of `category` or, with `schema` and `initial`, of another, runs `operation`
 * on it, and gives the form after it.
 */
const run = async (levels, mode, operation, schema = category, initial = nested(levels, 'init')) => {
  let form;
  const Probe = () => {
    form = useForm(schema, { initialValues: initial, validationMode: mode });
    return null;
  };
  const root = createRoot(document.createElement('div'));
  await React.act(async () => root.render(React.createElement(Probe)));
  await React.act(async () => {
    await operation(form);
  });
  const after = form;
  await React.act(async () => root.unmount());
  return after;
};

const LEVELS = 2000;
const operations = {
  'setFieldValue, blur': ['blur', (form) => form.setFieldValue(deepPath(LEVELS, 'name'), 'x')],
  'setValues, blur': ['blur', (form) => form.setValues(nested(LEVELS, 'y'))],
  'setFieldValue, live': ['live', (form) => form.setFieldValue(deepPath(LEVELS, 'name'), 'x')],
  'setValues, live': ['live', (form) => form.setValues(nested(LEVELS, 'y'))],
  setFieldTouched: ['blur', (form) => form.setFieldTouched(deepPath(LEVELS, 'name'), true)],
  resetForm: [
    'blur',
    (form) => {
      form.setFieldValue(deepPath(LEVELS, 'name'), 'x');
      form.resetForm();
    },
  ],
  'arrayHelpers push': [
    'blur',
    (form) => form.arrayHelpers(deepPath(LEVELS, 'children')).push({ name: 'n', children: [] }),
  ],
  setServerErrors: [
    'blur',
    (form) => form.setServerErrors([{ path: deepPath(LEVELS, 'name').split('.'), message: 'm' }]),
  ],
  'arrayHelpers remove': ['blur', (form) => form.arrayHelpers(deepPath(LEVELS - 1, 'children')).remove(0)],
  getFieldProps: ['blur', (form) => form.getFieldProps(deepPath(LEVELS, 'name'))],
  getFieldError: ['blur', (form) => form.getFieldError(deepPath(LEVELS, 'name'))],
  'a live write that replaces the deep branch with a leaf': ['live', (form) => form.setFieldValue('children', null)],
};
for (const [name, [mode, operation]] of Object.entries(operations)) {
  await assert.doesNotReject(run(LEVELS, mode, operation), `${name}, ${LEVELS} levels deep`);
}

// setValues of plain objects nested deep merges into the values and checks each key all the way down: a key link has
// no field for, at the bottom, is dropped. A check that ran out of stack while it asked the schema would be told
// nothing there, and keep it
const given = chain(LEVELS, 'y');
let bottom = given;
for (let i = 0; i < LEVELS; i += 1) bottom = bottom.next;
bottom.extra = 1;
let merged;
await assert.doesNotReject(async () => {
  merged = await run(LEVELS, 'blur', (form) => form.setValues(given), link, chain(LEVELS, 'init'));
}, `setValues of plain objects, ${LEVELS} levels deep`);
let leaf = merged.values;
for (let i = 0; i < LEVELS; i += 1) leaf = leaf.next;
assert.equal(leaf.name, 'y');
assert.equal(Object.hasOwn(leaf, 'extra'), false);

// A live write of values deeper than the schema checks shows its error at 500 keys
const live = await run(LEVELS, 'live', (form) => form.setFieldValue(deepPath(LEVELS, 'name'), 'x'));
assert.equal(live.isDirty, true);
assert.equal(live.errors[deepPath(250, '').slice(0, -1)], 'Nested too deep: 500 keys or more');

// Submit, shallower
const submitted = await run(600, 'blur', (form) => form.handleSubmit());
assert.equal(submitted.errors[deepPath(250, '').slice(0, -1)], 'Nested too deep: 500 keys or more');

console.log('deep values checks passed');
