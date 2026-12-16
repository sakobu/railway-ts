import { describe, expect, test } from 'bun:test';

import * as S from '@railway-ts/pipelines/schema';
import { act, renderHook } from '@testing-library/react';

import { useForm } from '../../src/useForm';

/** The message pipelines gives at a path of 500 keys or more. */
const TOO_DEEP = 'Nested too deep: 500 keys or more';

/** The docs' category schema (pipelines' API.md, under object), which names itself through a getter. */
type Category = { name: string; children: Category[] };
let children: S.Validator<unknown, Category[]> | undefined;
const category: S.Validator<unknown, Category> = S.object({
  name: S.required(S.string()),
  get children(): S.Validator<unknown, Category[]> {
    return (children ??= S.required(S.array(category)));
  },
});

/** A category `levels` deep: each level holds the next in `children`. */
const nestedCategory = (levels: number): Category => {
  let value: Category = { name: 'a', children: [] };
  for (let i = 0; i < levels; i += 1) value = { name: 'a', children: [value] };
  return value;
};

/** The dot path of the category `level` levels down. */
const categoryPath = (level: number): string => Array.from({ length: level }, () => 'children.0').join('.');

describe('a value nested deep (#101)', () => {
  test('a live write of a value deeper than the schema reads gives the error at 500 keys, and throws nothing', async () => {
    const { result } = renderHook(() =>
      useForm(category, { initialValues: { name: 'a', children: [] }, validationMode: 'live' }),
    );

    act(() => result.current.setValues(nestedCategory(300)));
    await act(async () => {
      await result.current.handleSubmit();
    });

    expect(result.current.errors).toEqual({ [categoryPath(250)]: TOO_DEEP });
  });
});
