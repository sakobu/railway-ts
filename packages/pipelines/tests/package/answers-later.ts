// A consumer of the built package, type-checked by `bun run test:package`. A helper given only steps and predicates
// that answer now is typed as it was; one given something async is typed as one that may answer later.
import {
  array,
  chain,
  minLength,
  object,
  refine,
  refineAsync,
  refineAt,
  required,
  string,
  unique,
  when,
  whenAsync,
  type AsyncValidator,
  type MaybeAsyncValidator,
  type Validator,
} from '@railway-ts/pipelines/schema';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

const syncChain = chain(string(), minLength(2));
export const chainNow: Equal<typeof syncChain, Validator<unknown, string>> = true;

// An inline step infers its input from the step before it, as before
const inlineChain = chain(
  string(),
  refine((s) => s.length > 2),
);
export const chainInline: Equal<typeof inlineChain, Validator<unknown, string>> = true;

const asyncChain = chain(
  string(),
  refineAsync<string>(async (s) => s !== 'taken'),
  minLength(2),
);
export const chainLater: Equal<typeof asyncChain, MaybeAsyncValidator<unknown, string>> = true;

const form = object({ password: required(string()), confirm: required(string()) });
const matched = chain(
  form,
  refineAt('confirm', (d) => d.password === d.confirm, 'Must match'),
);
export const refineAtInline: Equal<typeof matched, Validator<unknown, { password: string; confirm: string }>> = true;

const refinedNow = refine((s: string) => s.length > 2);
export const refineNow: Equal<typeof refinedNow, Validator<string, string>> = true;
const refinedLater = refine(async (s: string) => s.length > 2);
export const refineLater: Equal<typeof refinedLater, MaybeAsyncValidator<string, string>> = true;
const refinedAtLater = refineAt('a', async (d: { a: number }) => d.a > 0, 'positive');
export const refineAtLater: Equal<typeof refinedAtLater, MaybeAsyncValidator<{ a: number }, { a: number }>> = true;

type Contact = { byEmail: boolean; email: string };
const whenNow = when(
  (d: Contact) => d.byEmail,
  refineAt('email', (d: Contact) => d.email.includes('@'), 'Valid email required'),
);
export const whenSync: Equal<typeof whenNow, Validator<Contact, Contact>> = true;
const whenLater = when(
  async (d: Contact) => d.byEmail,
  refine((d: Contact) => d.email !== ''),
);
export const whenMaybeAsync: Equal<typeof whenLater, MaybeAsyncValidator<Contact, Contact>> = true;
const whenAsyncLater = whenAsync(
  async (d: Contact) => d.byEmail,
  refine((d: Contact) => d.email !== ''),
);
export const whenAsyncPromise: Equal<typeof whenAsyncLater, AsyncValidator<Contact, Contact>> = true;

type Item = { id: number };
const uniqueNow = unique('dup', (item: Item) => item.id);
export const uniqueKeyNow: Equal<typeof uniqueNow, Validator<Item[], Item[]>> = true;
const uniqueLater = unique('dup', async (item: Item) => item.id);
export const uniqueKeyLater: Equal<typeof uniqueLater, MaybeAsyncValidator<Item[], Item[]>> = true;
// A key whose type fits a thenable may answer later
const uniqueUnknown = unique('dup', (item: Item): unknown => item.id);
export const uniqueKeyUnknown: Equal<typeof uniqueUnknown, MaybeAsyncValidator<Item[], Item[]>> = true;
// A key typed any is read now, as any is by every helper
const uniqueAny = unique('dup', (item: Item): any => item.id);
export const uniqueKeyAny: Equal<typeof uniqueAny, Validator<Item[], Item[]>> = true;
const uniqueObject = unique('dup', (item: Item) => item);
export const uniqueKeyObject: Equal<typeof uniqueObject, Validator<Item[], Item[]>> = true;
// The item's type given: a primitive key is read now, any other key may answer later
const uniqueGiven = unique<Item>('dup', (item) => item.id);
export const uniqueGivenNow: Equal<typeof uniqueGiven, Validator<Item[], Item[]>> = true;
const uniqueGivenObject = unique<Item>('dup', (item) => item);
export const uniqueGivenLater: Equal<typeof uniqueGivenObject, MaybeAsyncValidator<Item[], Item[]>> = true;
const uniqueInline = chain(
  array(string()),
  unique('dup', (s) => s.toLowerCase()),
);
export const uniqueInChain: Equal<typeof uniqueInline, Validator<unknown, string[]>> = true;

// @ts-expect-error a predicate that answers a string is no predicate, now or later
export const notAPredicate = refine(async (s: string) => s);
