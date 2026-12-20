import { isOk, match } from '@/result';
import {
  array,
  boolean,
  formatErrors,
  lazy,
  nullable,
  number,
  object,
  optional,
  required,
  string,
  union,
  validate,
  type InferSchemaType,
  type Validator,
} from '@/schema';

// === A tree of categories ===
console.log('=== A tree of categories ===');

export type LazyCategory = { name: string; children: LazyCategory[] };

// lazy() calls its function when the schema runs or is asked what it holds, never as it is built,
// so the schema can name itself. Its type is written: TypeScript can't infer the type of a value that
// names itself in its own definition (without it, TS7022: 'category' implicitly has type 'any').
// The type is checked against the schema, not taken on trust.
const category: Validator<unknown, LazyCategory> = object({
  name: required(string()),
  children: required(array(lazy(() => category))),
});

const books = { name: 'Books', children: [{ name: 'Fiction', children: [{ name: 'Mystery', children: [] }] }] };
console.log('valid tree:', isOk(validate(books, category))); // true

const broken = { name: 'Books', children: [{ name: 'Fiction', children: [{ name: 42, children: [] }] }] };
match(validate(broken, category), {
  ok: () => console.log('passed'),
  err: (errors) => console.log('error deep in the tree:', formatErrors(errors)),
});
// { 'children[0].children[0].name': 'Must be a string' }

// === Only the field that names it typed by hand ===
console.log('\n=== Only the field that names it typed by hand ===');

// The fields that don't name the schema are written once, and their type inferred;
// only the field that names it has its type written.
const taskFields = { title: required(string()), done: required(boolean()), note: optional(string()) };
const taskBase = object(taskFields);
export type Task = InferSchemaType<typeof taskBase> & { subtasks: Task[] };

const task: Validator<unknown, Task> = object({
  ...taskFields,
  subtasks: required(array(lazy(() => task))),
});

const plan = { title: 'Release', done: false, subtasks: [{ title: 'Changelog', done: true, subtasks: [] }] };
console.log('valid plan:', isOk(validate(plan, task))); // true

// === A union of itself ===
console.log('\n=== A union of itself ===');

export type Nested = string | number | boolean | null | Nested[];

// A getter reaches a schema only from an object's field; lazy() names one anywhere, here a list's item
const nested: Validator<unknown, Nested> = union([
  string(),
  number(),
  boolean(),
  nullable(),
  array(lazy(() => nested)),
]);

console.log('valid:', validate([1, ['a', [true, null]]], nested)); // ok
console.log('invalid:', validate([1, ['a', [{}]]], nested));
// err([{ path: ['1', '1', '0'], message: 'Expected a string, a number, a boolean, null or an array' }])
