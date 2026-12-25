//
// Copyright 2026 DXOS.org
//

// @vitest-environment happy-dom

import { renderHook } from '@testing-library/react';
import { describe, expect, test } from 'vitest';

import { useFeedModelAdapter } from './useFeedModelAdapter.ts';

type Item = { id: string; text: string };

const renderer = ({ id }: Item) => [id];

describe('useFeedModelAdapter', () => {
  test('appends each item once as a query result grows', () => {
    const first = { id: 'one', text: 'one' };
    const second = { id: 'two', text: 'two' };
    const third = { id: 'three', text: 'three' };
    const { result, rerender } = renderHook(({ objects }) => useFeedModelAdapter(renderer, objects), {
      initialProps: { objects: [first] },
    });

    // Each rerender passes a new array, as a live query does when the feed grows.
    rerender({ objects: [first, second] });
    rerender({ objects: [first, second, third] });
    expect(result.current.chunks.map((chunk) => chunk.id)).toEqual([first.id, second.id, third.id]);
  });

  test('a new snapshot with the same items adds nothing', () => {
    const first = { id: 'one', text: 'one' };
    const { result, rerender } = renderHook(({ objects }) => useFeedModelAdapter(renderer, objects), {
      initialProps: { objects: [first] },
    });

    rerender({ objects: [first] });
    expect(result.current.chunks).toHaveLength(1);
  });
  test('re-renders an item whose rendering changed, and only that one', () => {
    const textRenderer = ({ text }: Item) => [text];
    const first = { id: 'one', text: 'one' };
    const second = { id: 'two', text: 'two' };
    const { result, rerender } = renderHook(({ objects }) => useFeedModelAdapter(textRenderer, objects), {
      initialProps: { objects: [first, second] },
    });
    const updates: string[] = [];
    const updateChunk = result.current.updateChunk.bind(result.current);
    result.current.updateChunk = (chunk) => {
      updates.push(chunk.id);
      return updateChunk(chunk);
    };

    // The same id with new text, as when annotations are folded into a line already shown.
    const changed = { ...first, text: 'one, annotated' };
    rerender({ objects: [changed, second] });
    expect(updates).toEqual([first.id]);
    expect(result.current.doc.toString()).toContain('one, annotated');
  });
});
