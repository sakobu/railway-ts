// Every form operation on values nested deep, with initial values as deep, against the built package loaded by name
// in Node, run with a third of Node's stack (node --stack-size=300): the form's walks over values take no call frame
// for each level, so a new walk that recurses once a level fails here. The schema is pipelines' docs' category, which
// names itself; its run fails past 500 path keys with an error, as the form shows. Submit, which marks every path the
// values hold touched, runs shallower: its paths cost time with the square of the depth.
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

/** Mounts a form on values `levels` deep, runs `operation` on it, and gives the form after it. */
const run = async (levels, mode, operation) => {
  let form;
  const Probe = () => {
    form = useForm(category, { initialValues: nested(levels, 'init'), validationMode: mode });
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
};
for (const [name, [mode, operation]] of Object.entries(operations)) {
  await assert.doesNotReject(run(LEVELS, mode, operation), `${name}, ${LEVELS} levels deep`);
}

// A live write of values deeper than the schema checks shows its error at 500 keys
const live = await run(LEVELS, 'live', (form) => form.setFieldValue(deepPath(LEVELS, 'name'), 'x'));
assert.equal(live.isDirty, true);
assert.equal(live.errors[deepPath(250, '').slice(0, -1)], 'Nested too deep: 500 keys or more');

// Submit, shallower
const submitted = await run(600, 'blur', (form) => form.handleSubmit());
assert.equal(submitted.errors[deepPath(250, '').slice(0, -1)], 'Nested too deep: 500 keys or more');

console.log('deep values checks passed');
