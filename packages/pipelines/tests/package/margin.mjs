// How far each shape of schema measured for the 500-key limit stays from running the stack out, against the built
// package loaded by name in Node, run with node --stack-size=550: the stack at which a shape that runs 1,000 keys with
// Node's full stack just passes 499. Each shape, nested as deep as the limit lets it run, 499 keys, must pass, so each
// runs about 1,000 keys or more from an empty stack with the full stack, as the limit's design asks. A sync run takes
// call frames in proportion to depth, but its first frames, before V8 compiles what it runs, are its largest, so that
// stack is measured, and is more than half of Node's 984 KB: with 492 KB a shape had to run about 1,130 keys. A union
// that took three frames a level ran 984 to 988 keys with the full stack, 493 with this one, and passes from 560 KB. A
// shape whose frames take it under about 1,000 keys with the full stack fails here.
//
// Each shape runs in a process of its own, started with this one's flags, its stack size included: a function V8 has
// run many times takes smaller frames, so a shape run after another, through the same object() and optional(), would
// pass where it fails from a fresh start.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

import * as S from '@railway-ts/pipelines/schema';

// Each shape: its schema, the value at the bottom, how a level wraps the value below it, and how many path keys a
// level takes
const shapes = {};
{
  // The docs' category schema: a list of itself at each level
  let children;
  const category = S.object({
    name: S.required(S.string()),
    get children() {
      return (children ??= S.required(S.array(category)));
    },
  });
  shapes.category = [category, { name: 'a', children: [] }, (below) => ({ name: 'a', children: [below] }), 2];
}
{
  // Plain objects
  let child;
  const objects = S.object({
    name: S.optional(S.string()),
    get child() {
      return (child ??= S.optional(objects));
    },
  });
  shapes.objects = [objects, { name: 'a' }, (below) => ({ child: below }), 1];
}
{
  // A chain of a check and the object at each level
  let child;
  const chain = S.object({
    name: S.optional(S.string()),
    get child() {
      return (child ??= S.optional(
        S.chain(
          S.refine((value) => typeof value === 'object', 'Must be an object'),
          chain,
        ),
      ));
    },
  });
  shapes.chain = [chain, { name: 'a' }, (below) => ({ child: below }), 1];
}
{
  // A union of null and the object at each level
  let child;
  const union = S.object({
    name: S.optional(S.string()),
    get child() {
      return (child ??= S.optional(S.union([S.nullable(), union])));
    },
  });
  shapes.union = [union, { name: 'a' }, (below) => ({ child: below }), 1];
}
{
  // A discriminated union whose one variant holds the object
  let child;
  const discriminated = S.object({
    name: S.optional(S.string()),
    get child() {
      return (child ??= S.optional(
        S.discriminatedUnion('t', {
          a: S.object({
            t: S.literal('a'),
            get inner() {
              return S.optional(discriminated);
            },
          }),
        }),
      ));
    },
  });
  shapes.discriminated = [discriminated, { name: 'a' }, (below) => ({ child: { t: 'a', inner: below } }), 2];
}
{
  // A tuple of the object at each level
  let child;
  const tuple = S.object({
    name: S.optional(S.string()),
    get child() {
      return (child ??= S.optional(S.tuple([tuple])));
    },
  });
  shapes.tuple = [tuple, { name: 'a' }, (below) => ({ child: [below] }), 2];
}
{
  // The docs' category schema, its list of itself named through lazy()
  const lazyCategory = S.object({
    name: S.required(S.string()),
    children: S.required(S.array(S.lazy(() => lazyCategory))),
  });
  shapes.lazyCategory = [lazyCategory, { name: 'a', children: [] }, (below) => ({ name: 'a', children: [below] }), 2];
}
{
  // A union of null and the object at each level, named through lazy()
  const lazyUnion = S.object({
    name: S.optional(S.string()),
    child: S.optional(S.lazy(() => either)),
  });
  const either = S.union([S.nullable(), lazyUnion]);
  shapes.lazyUnion = [lazyUnion, { name: 'a' }, (below) => ({ child: below }), 1];
}

const [shape] = process.argv.slice(2);
if (shape === undefined) {
  const failed = Object.keys(shapes).flatMap((each) => {
    const run = spawnSync(process.execPath, [...process.execArgv, import.meta.filename, each], { encoding: 'utf8' });
    // A signal or a spawn that failed says why, as a throw says it on stderr
    return run.status === 0 ? [] : [`${each}: ${run.stderr}${run.signal ?? run.error ?? ''}`];
  });
  assert.equal(failed.length, 0, failed.join('\n'));
  console.log('package margin checks passed');
} else {
  assert.ok(Object.hasOwn(shapes, shape), `no shape ${shape}`);
  // eslint-disable-next-line security/detect-object-injection -- a shape this file names, checked just above
  const [schema, bottom, wrap, keys] = shapes[shape];
  // As deep as the limit lets it run: the deepest combinator at a path of 499 keys or fewer
  const levels = Math.floor(499 / keys);
  let value = bottom;
  for (let i = 0; i < levels; i += 1) value = wrap(value);
  let answer;
  assert.doesNotThrow(
    () => {
      answer = schema(value);
    },
    `${shape} runs the stack out at ${levels * keys} keys with ${process.execArgv.join(' ') || "Node's full stack"}`,
  );
  assert.equal(answer.ok, true, `${shape} fails at ${levels * keys} keys`);
}
