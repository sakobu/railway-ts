import { describe, expect, test } from 'bun:test';

import { isErr, ok } from '@/result';
import * as S from '@/schema';

type Node = { value: string; children: Node[] };
type Tree = { kind: 'leaf'; value: string } | { kind: 'branch'; children: Tree[] };

const nested: Node = { value: 'a', children: [{ value: 'b', children: [] }] };

describe('a schema that names itself', () => {
  test('written with a field that is a function, it builds, checks a nested value and says its fields', () => {
    const node: S.Validator<unknown, Node> = S.object({
      value: S.required(S.string()),
      children: (value: unknown, path?: string[]) => S.required(S.array(node))(value, path),
    });

    expect(node(nested)).toEqual(ok(nested));
    expect(isErr(node({ value: 'a', children: [{ value: 5, children: [] }] }))).toBe(true);

    const parts = S.partsOf(node);
    const fields = parts?.kind === 'object' ? parts.fields : undefined;
    expect(Object.keys(fields ?? {})).toEqual(['value', 'children']);
    // The field is a function of your own, so nothing is said below it
    expect(S.partsOf(fields?.['children'])).toBeUndefined();
  });

  test('written with a variant that is a function, a discriminated union builds, checks a nested value and says its variants', () => {
    const leaf = S.object({ kind: S.required(S.literal('leaf' as const)), value: S.required(S.string()) });
    const branch = S.object({
      kind: S.required(S.literal('branch' as const)),
      children: (value: unknown, path?: string[]) => S.required(S.array(tree))(value, path),
    });
    const tree: S.Validator<unknown, Tree> = S.discriminatedUnion('kind', { leaf, branch });
    const value: Tree = { kind: 'branch', children: [{ kind: 'leaf', value: 'x' }] };

    expect(tree(value)).toEqual(ok(value));

    const parts = S.partsOf(tree);
    expect(parts?.kind === 'discriminatedUnion' ? Object.keys(parts.variants) : []).toEqual(['leaf', 'branch']);
  });

  test('a getter in the record given to object() runs as the schema is built, so one that names the schema throws', () => {
    expect(() => {
      const node: S.Validator<unknown, Node> = S.object({
        value: S.required(S.string()),
        get children(): S.Validator<unknown, Node[]> {
          return S.required(S.array(node));
        },
      });
      return node;
    }).toThrow(ReferenceError);
  });

  test('a getter in the record given to discriminatedUnion() runs as the schema is built, so one that names the schema throws', () => {
    const leaf = S.object({ kind: S.required(S.literal('leaf' as const)), value: S.required(S.string()) });

    expect(() => {
      const tree: S.Validator<unknown, Tree> = S.discriminatedUnion('kind', {
        leaf,
        get branch(): S.Validator<unknown, { kind: 'branch'; children: Tree[] }> {
          return S.object({ kind: S.required(S.literal('branch' as const)), children: S.required(S.array(tree)) });
        },
      });
      return tree;
    }).toThrow(ReferenceError);
  });
});

describe('a schema reads its record each time it runs, and says what the record held when it was built', () => {
  test('a getter in the record is read once as the schema is built, and once more each time it runs', () => {
    const city = S.required(S.string());
    let reads = 0;
    const address = S.object({
      get city() {
        reads += 1;
        return city;
      },
    });

    expect(reads).toBe(1);
    const parts = S.partsOf(address);
    expect(parts?.kind === 'object' ? parts.fields['city'] : undefined).toBe(city);
    expect(reads).toBe(1);

    expect(address({ city: 'Paris' })).toEqual(ok({ city: 'Paris' }));
    expect(reads).toBe(2);
    expect(address({ city: 'Rome' })).toEqual(ok({ city: 'Rome' }));
    expect(reads).toBe(3);
  });

  test('a field added to the record after the schema was built is checked when it runs, and is not among what it says', () => {
    const record: Record<string, S.Validator<unknown, string>> = { name: S.required(S.string()) };
    const schema = S.object(record);
    record['email'] = S.required(S.string());

    expect(schema({ name: 'Ada', email: 'ada@example.com' })).toEqual(ok({ name: 'Ada', email: 'ada@example.com' }));
    expect(isErr(schema({ name: 'Ada' }))).toBe(true);

    const parts = S.partsOf(schema);
    expect(parts?.kind === 'object' ? Object.keys(parts.fields) : []).toEqual(['name']);
  });
});
