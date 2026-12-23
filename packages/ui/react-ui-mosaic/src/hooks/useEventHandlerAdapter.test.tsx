//
// Copyright 2026 DXOS.org
//

import { renderHook } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';

import { Obj } from '@dxos/echo';
import { TestSchema } from '@dxos/echo/testing';
import { type DndContainerHandler, type DndData, type DndTileData } from '@dxos/react-ui-dnd';

import { useEventHandlerAdapter } from './useEventHandlerAdapter.ts';

type Item = { id: string; object: TestSchema.Person };

const item = (id: string): Item => ({ id, object: Obj.make(TestSchema.Person, { name: id }) });

const makeHandler = (items: Item[]): DndContainerHandler<Item> =>
  renderHook(() =>
    useEventHandlerAdapter<Item, TestSchema.Person>({
      id: 'container',
      items,
      getId: ({ id }) => id,
      get: ({ object }) => object,
      make: (object) => ({ id: object.name ?? '', object }),
    }),
  ).result.current;

const tile = (id: string): DndTileData<Item> => ({
  type: 'tile',
  containerId: 'container',
  id,
  data: item(id),
  location: 1,
});

const ids = (items: Item[]) => items.map(({ id }) => id).join('');

describe('useEventHandlerAdapter', () => {
  test.each<[string, DndData, string]>([
    ['after the tile it lands on', tile('c'), 'bca'],
    ['into a gap', { type: 'placeholder', containerId: 'container', location: 1.5 }, 'bac'],
    ['at the end, on the empty space', { type: 'container', id: 'container' }, 'bca'],
  ])('moves an item %s', (_, target, expected) => {
    const items = [item('a'), item('b'), item('c')];
    expect(makeHandler(items).onDrop?.({ source: tile('a'), target })).toBe(true);
    expect(ids(items)).toBe(expected);
  });

  test('refuses a drop that resolves to no position', () => {
    const items = [item('a'), item('b')];
    expect(makeHandler(items).onDrop?.({ source: tile('a'), target: tile('unknown') })).toBe(false);
    expect(ids(items)).toBe('ab');
  });

  test('gives an item up only once the target has accepted it', async () => {
    const items = [item('a'), item('b')];
    const handler = makeHandler(items);

    const refuse = vi.fn(async () => false);
    handler.onTake?.({ source: tile('a') }, refuse);
    await vi.waitFor(() => expect(refuse).toHaveBeenCalled());
    await Promise.resolve();
    expect(ids(items)).toBe('ab');

    handler.onTake?.({ source: tile('a') }, async () => true);
    await vi.waitFor(() => expect(ids(items)).toBe('b'));
  });
});
