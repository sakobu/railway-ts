import {
  bimap as optionBimap,
  filter as optionFilter,
  filterWith as optionFilterWith,
  flatMap as optionFlatMap,
  flatMapWith as optionFlatMapWith,
  some,
  tap as optionTap,
  tapWith as optionTapWith,
  unwrapOrElse as optionUnwrapOrElse,
  type Option,
} from '@railway-ts/pipelines/option';
import {
  filter,
  filterWith,
  flatMap,
  flatMapWith,
  ok,
  orElse,
  orElseWith,
  tap,
  tapErr,
  tapErrWith,
  tapWith,
  unwrapOrElse,
  type Result,
} from '@railway-ts/pipelines/result';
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

// A consumer of the built package, type-checked by `bun run test:package`. A helper given only steps and predicates
// that answer now is typed as it was; one given something async is typed as one that may answer later.
import type { MaybeAsync } from '@railway-ts/pipelines/composition';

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
// The key extractor stays optional: undefined, or a wrapper's optional one, is taken as it was
const uniqueNoKey = unique<Item>('dup', undefined);
export const uniqueUndefinedKey: Equal<typeof uniqueNoKey, Validator<Item[], Item[]>> = true;
const uniqueBy = (key?: (item: Item) => number) => unique('dup', key);
export const uniqueOptionalKey: Equal<ReturnType<typeof uniqueBy>, Validator<Item[], Item[]>> = true;
const uniqueByLater = (key?: (item: Item) => Promise<number>) => unique('dup', key);
export const uniqueOptionalKeyLater: Equal<
  ReturnType<typeof uniqueByLater>,
  MaybeAsyncValidator<Item[], Item[]>
> = true;

// @ts-expect-error a predicate that answers a string is no predicate, now or later
export const notAPredicate = refine(async (s: string) => s);

// Result and Option helpers: a callback that answers now keeps the type it had; one that may answer later gives
// Result | Promise<Result> (or Option, or the value), since the branch the callback doesn't run comes back now.
declare const r: Result<number, string>;
declare const o: Option<number>;

const flatNow = flatMap(r, (n) => ok(n + 1));
export const resultFlatMapNow: Equal<typeof flatNow, Result<number, string>> = true;
const flatLater = flatMap(r, async (n) => ok(n + 1));
export const resultFlatMapLater: Equal<typeof flatLater, MaybeAsync<Result<number, string>>> = true;
const nested = flatMap(r, (n) => filter(ok(n), async (v) => v > 0, 'not positive'));
export const resultNested: Equal<typeof nested, MaybeAsync<Result<number, string>>> = true;
const filteredNow = filter(r, (n) => n > 0, 'not positive');
export const resultFilterNow: Equal<typeof filteredNow, Result<number, string>> = true;
const filteredLater = filter(r, async (n) => n > 0, 'not positive');
export const resultFilterLater: Equal<typeof filteredLater, MaybeAsync<Result<number, string>>> = true;
const tappedNow = tap(r, (n) => console.log(n));
export const resultTapNow: Equal<typeof tappedNow, Result<number, string>> = true;
const tappedLater = tap(r, async (n) => console.log(n));
export const resultTapLater: Equal<typeof tappedLater, MaybeAsync<Result<number, string>>> = true;
const tappedErrLater = tapErr(r, async (e) => console.log(e));
export const resultTapErrLater: Equal<typeof tappedErrLater, MaybeAsync<Result<number, string>>> = true;
const recovered = orElse(r, async (e) => ok(e.length));
export const resultOrElseLater: Equal<typeof recovered, MaybeAsync<Result<number, never>>> = true;
const fallback = unwrapOrElse(r, async () => 0);
export const resultUnwrapLater: Equal<typeof fallback, MaybeAsync<number>> = true;
const stepLater = flatMapWith(async (n: number) => ok(String(n)))(r);
export const resultFlatMapWithLater: Equal<typeof stepLater, MaybeAsync<Result<string, string>>> = true;
// @ts-expect-error an Err comes back as it is, so what it gives is no Promise to call .then on
export const noThen = flatMapWith(async (n: number) => ok(n))(r).then;
const keptLater = filterWith(async (n: number) => n > 0, 'not positive')(r);
export const resultFilterWithLater: Equal<typeof keptLater, MaybeAsync<Result<number, string>>> = true;
const recoveredWith = orElseWith(async (e: string) => ok(e.length))(r);
export const resultOrElseWithLater: Equal<typeof recoveredWith, MaybeAsync<Result<number, never>>> = true;

const optionLater = optionFlatMap(o, async (n) => some(n + 1));
export const optionFlatMapLater: Equal<typeof optionLater, MaybeAsync<Option<number>>> = true;
const optionNow = optionFlatMap(o, (n) => some(n + 1));
export const optionFlatMapNow: Equal<typeof optionNow, Option<number>> = true;
const optionBoth = optionBimap(
  o,
  async (n) => some(String(n)),
  () => some('none'),
);
export const optionBimapLater: Equal<typeof optionBoth, MaybeAsync<Option<string>>> = true;
const optionKept = optionFilter(o, async (n) => n > 0);
export const optionFilterLater: Equal<typeof optionKept, MaybeAsync<Option<number>>> = true;
const optionTapped = optionTap(o, async (n) => console.log(n));
export const optionTapLater: Equal<typeof optionTapped, MaybeAsync<Option<number>>> = true;
const optionFallback = optionUnwrapOrElse(o, async () => 0);
export const optionUnwrapLater: Equal<typeof optionFallback, MaybeAsync<number>> = true;
const optionStep = optionFlatMapWith(async (n: number) => some(n))(o);
export const optionFlatMapWithLater: Equal<typeof optionStep, MaybeAsync<Option<number>>> = true;
const optionKeptWith = optionFilterWith(async (n: number) => n > 0)(o);
export const optionFilterWithLater: Equal<typeof optionKeptWith, MaybeAsync<Option<number>>> = true;

// A tap's type comes from what its side effect answers: a Result only when no promise fits that type, as for
// unique()'s keys. A side effect that answers with a promise only sometimes may answer later.
declare const save: (n: number) => Promise<void>;
const tapSometimes = tap(r, (n) => (n > 0 ? undefined : save(n)));
export const resultTapSometimes: Equal<typeof tapSometimes, MaybeAsync<Result<number, string>>> = true;
const tapNumber = tap(r, (n) => n * 2);
export const resultTapNumber: Equal<typeof tapNumber, Result<number, string>> = true;
const tapUnknown = tap(r, (n): unknown => n);
export const resultTapUnknown: Equal<typeof tapUnknown, MaybeAsync<Result<number, string>>> = true;
const tapAny = tap(r, (n): any => n);
export const resultTapAny: Equal<typeof tapAny, Result<number, string>> = true;
const tapErrSometimes = tapErr(r, (e) => (e === '' ? undefined : save(e.length)));
export const resultTapErrSometimes: Equal<typeof tapErrSometimes, MaybeAsync<Result<number, string>>> = true;
const tapWithSometimes = tapWith((n: number) => (n > 0 ? undefined : save(n)))(r);
export const resultTapWithSometimes: Equal<typeof tapWithSometimes, MaybeAsync<Result<number, string>>> = true;
const tapErrWithSometimes = tapErrWith((e: string) => (e === '' ? undefined : save(e.length)))(r);
export const resultTapErrWithSometimes: Equal<typeof tapErrWithSometimes, MaybeAsync<Result<number, string>>> = true;
const optionTapSometimes = optionTap(o, (n) => (n > 0 ? undefined : save(n)));
export const optionTapSometimesT: Equal<typeof optionTapSometimes, MaybeAsync<Option<number>>> = true;
const optionTapWithSometimes = optionTapWith((n: number) => (n > 0 ? undefined : save(n)))(o);
export const optionTapWithSometimesT: Equal<typeof optionTapWithSometimes, MaybeAsync<Option<number>>> = true;
// With only the value's type given, a primitive or void answer is now, and any other may be later
const givenVoid = tapWith<number>((n) => {
  console.log(n);
})(r);
export const tapGivenVoid: Equal<typeof givenVoid, Result<number, string>> = true;
const givenSometimes = tapWith<number>((n) => (n > 0 ? undefined : save(n)))(r);
export const tapGivenSometimes: Equal<typeof givenSometimes, MaybeAsync<Result<number, string>>> = true;
const givenAsync = tapWith<number>(async (n) => save(n))(r);
export const tapGivenAsync: Equal<typeof givenAsync, MaybeAsync<Result<number, string>>> = true;
const givenObject = tapWith<number>((n) => new Map([[n, n]]))(r);
export const tapGivenObject: Equal<typeof givenObject, MaybeAsync<Result<number, string>>> = true;
const givenNumber = tapWith<number>((n) => n * 2)(r);
export const tapGivenNumber: Equal<typeof givenNumber, Result<number, string>> = true;

// In generic code, where the side effect's answer is still a type parameter, a tap's answer may come later: it is a
// Result or a promise of one, so .ok doesn't compile there, and the annotation does
export function tapInGenericCode<T>(given: Result<T, string>, passOn: (value: T) => T) {
  const tapped = tap(given, passOn);
  // @ts-expect-error the side effect may answer later, so what tap gives may be a promise
  void tapped.ok;
  const annotated: Result<T, string> | Promise<Result<T, string>> = tapped;
  return annotated;
}
