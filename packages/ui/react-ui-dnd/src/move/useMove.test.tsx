//
// Copyright 2026 DXOS.org
//

import { renderHook } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';

import { type DndContainerHandler, type DndData, type DndTileData, resolveDrop } from '../dnd/index.ts';
import { moveItems } from './move-items.ts';
import { type UseMoveOptions, useMove } from './useMove.ts';

type Item = { id: string };

const toItems = (ids: string): Item[] => [...ids].map((id) => ({ id }));

const toIds = (items: Item[]) => items.map(({ id }) => id).join('');

const getId = ({ id }: Item) => id;

const tile = (containerId: string, id: string): DndTileData<Item> => ({
  type: 'tile',
  containerId,
  id,
  data: { id },
  location: 1,
});

const makeOptions = (items: Item[], id: string, listId = id): UseMoveOptions<Item> => ({
  id,
  listId,
  ids: items.map(getId),
  canDrop: () => true,
  onMove: (move, source) => moveItems(items, { getId, move, insert: () => source.data }),
  onRelease: (id) => {
    const index = items.findIndex((item) => item.id === id);
    items.splice(index, 1);
  },
});

const makeHandler = (options: UseMoveOptions<Item>): DndContainerHandler<Item> =>
  renderHook(() => useMove(options)).result.current;

/** Lets the source hear whether the target accepted. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('useMove', () => {
  test.each<[string, DndData, string]>([
    ['after the tile it lands on', tile('list', 'c'), 'bca'],
    ['into a gap', { type: 'placeholder', containerId: 'list', location: 1.5 }, 'bac'],
    ['at the end, on the empty space', { type: 'container', id: 'list' }, 'bca'],
  ])('moves an item %s', (_, target, expected) => {
    const items = toItems('abc');
    expect(makeHandler(makeOptions(items, 'list')).onDrop?.({ source: tile('list', 'a'), target })).toBe(true);
    expect(toIds(items)).toBe(expected);
  });

  test('refuses a drop that resolves to no position', () => {
    const onMove = vi.fn(() => true);
    const handler = makeHandler({ id: 'list', listId: 'list', ids: ['a', 'b'], onMove });
    expect(handler.onDrop?.({ source: tile('list', 'a'), target: tile('list', 'unknown') })).toBe(false);
    expect(onMove).not.toHaveBeenCalled();
  });

  test('takes only its own items by default', () => {
    const handler = makeHandler({ id: 'list', listId: 'list', ids: ['a'], onMove: () => true });
    expect(handler.canDrop?.({ source: tile('list', 'a') })).toBe(true);
    expect(handler.canDrop?.({ source: tile('other', 'x') })).toBe(false);
  });

  test('gives an item up only once the target has accepted it', async () => {
    const items = toItems('ab');
    const handler = makeHandler(makeOptions(items, 'list'));

    handler.onTake?.({ source: tile('list', 'a') }, async () => false);
    await settle();
    expect(toIds(items)).toBe('ab');

    handler.onTake?.({ source: tile('list', 'a') }, async () => true);
    await settle();
    expect(toIds(items)).toBe('b');
  });

  test('keeps its items without onRelease', async () => {
    const [from, to] = [toItems('ab'), toItems('c')];
    const { onRelease: _, ...options } = makeOptions(from, 'from');
    resolveDrop(makeHandler(options), makeHandler(makeOptions(to, 'to')), tile('from', 'a'), tile('to', 'c'));
    await settle();
    expect(toIds(from)).toBe('ab');
    expect(toIds(to)).toBe('c');
  });

  test('two views of one list reorder it', async () => {
    const items = toItems('abc');
    const [first, second] = ['first', 'second'].map((id) => makeHandler(makeOptions(items, id, 'list')));
    resolveDrop(first, second, tile('first', 'a'), tile('second', 'c'));
    await settle();
    expect(toIds(items)).toBe('bca');
  });

  test.each([
    [0.5, 'abcd'],
    [1.5, 'abcd'],
    [2.5, 'bacd'],
    [3.5, 'bcad'],
    [4.5, 'bcda'],
  ])(
    'a gap at %s in another view of the list counts the item, which that view still shows',
    async (location, expected) => {
      const items = toItems('abcd');
      const [first, second] = ['first', 'second'].map((id) => makeHandler(makeOptions(items, id, 'list')));
      resolveDrop(first, second, tile('first', 'a'), { type: 'placeholder', containerId: 'second', location });
      await settle();
      expect(toIds(items)).toBe(expected);
    },
  );

  test('releases from the list the drag started in, also when the container shows another by then', async () => {
    const [first, second] = [vi.fn(), vi.fn()];
    const options = { id: 'list', listId: 'list', ids: ['a'], onMove: () => true };
    const { result, rerender } = renderHook((options: UseMoveOptions<Item>) => useMove(options), {
      initialProps: { ...options, onRelease: first },
    });
    result.current.onTake?.({ source: tile('list', 'a') }, async () => {
      rerender({ ...options, onRelease: second });
      return true;
    });
    await settle();
    expect(first).toHaveBeenCalledWith('a');
    expect(second).not.toHaveBeenCalled();
  });

  test('moves an item between two lists', async () => {
    const [from, to] = [toItems('ab'), toItems('c')];
    resolveDrop(
      makeHandler(makeOptions(from, 'from')),
      makeHandler(makeOptions(to, 'to')),
      tile('from', 'a'),
      tile('to', 'c'),
    );
    await settle();
    expect(toIds(from)).toBe('b');
    expect(toIds(to)).toBe('ca');
  });

  test('two lists that both hold the item leave it only in the target', async () => {
    const [from, to] = [toItems('ab'), toItems('acd')];
    resolveDrop(
      makeHandler(makeOptions(from, 'from')),
      makeHandler(makeOptions(to, 'to')),
      tile('from', 'a'),
      tile('to', 'c'),
    );
    await settle();
    expect(toIds(from)).toBe('b');
    expect(toIds(to)).toBe('cad');
  });

  test('keeps the item when the target can no longer place it', async () => {
    const [from, to] = [toItems('ab'), toItems('cd')];
    const target = makeHandler(makeOptions(to, 'to'));
    to.splice(1, 1);
    resolveDrop(makeHandler(makeOptions(from, 'from')), target, tile('from', 'a'), tile('to', 'c'));
    await settle();
    expect(toIds(from)).toBe('ab');
    expect(toIds(to)).toBe('c');
  });

  test('the handler is stable, and reads the latest options', () => {
    const first = vi.fn(() => true);
    const second = vi.fn(() => true);
    const { result, rerender } = renderHook((options: UseMoveOptions<Item>) => useMove(options), {
      initialProps: { id: 'list', listId: 'list', ids: ['a', 'b'], onMove: first },
    });
    const handler = result.current;
    rerender({ id: 'list', listId: 'list', ids: ['a', 'c'], onMove: second });
    expect(result.current).toBe(handler);

    const source = tile('list', 'a');
    handler.onDrop?.({ source, target: { type: 'placeholder', containerId: 'list', location: 0.5 } });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith({ id: 'a', before: 'c' }, source);
  });
});
