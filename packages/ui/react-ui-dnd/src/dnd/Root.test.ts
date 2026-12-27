//
// Copyright 2026 DXOS.org
//

import { describe, expect, test, vi } from 'vitest';

import { isLinking, resolveDrop } from './resolve-drop.ts';
import { type DndContainerHandler, type DndTileData } from './types.ts';

const source: DndTileData = { type: 'tile', containerId: 'c1', id: 'a', data: { id: 'a' }, location: 0 };
const target: DndTileData = { type: 'tile', containerId: 'c1', id: 'b', data: { id: 'b' }, location: 1 };

describe('resolveDrop', () => {
  test('same handler → onDrop (reorder), onTake not called', () => {
    const onDrop = vi.fn();
    const onTake = vi.fn();
    const handler: DndContainerHandler = { id: 'c1', onDrop, onTake };
    resolveDrop(handler, handler, source, target);
    expect(onDrop).toHaveBeenCalledWith({ source, target });
    expect(onTake).not.toHaveBeenCalled();
  });

  test('two views of one list → the target reorders, and the source is not asked to give the item up', () => {
    const onDrop = vi.fn();
    const onTake = vi.fn();
    resolveDrop({ id: 'c1', listId: 'list', onTake }, { id: 'c2', listId: 'list', onDrop }, source, target);
    expect(onDrop).toHaveBeenCalledWith({ source, target });
    expect(onTake).not.toHaveBeenCalled();
  });

  test('different lists → the source is asked to give the item up', () => {
    const onDrop = vi.fn();
    const onTake = vi.fn();
    resolveDrop({ id: 'c1', listId: 'list-1', onTake }, { id: 'c2', listId: 'list-2', onDrop }, source, target);
    expect(onTake).toHaveBeenCalled();
    expect(onDrop).not.toHaveBeenCalled();
  });

  test('different handlers → source.onTake then target.onDrop with transferred object', async () => {
    const transferred = { id: 'a', moved: true };
    const sourceHandler: DndContainerHandler = {
      id: 'c1',
      onTake: vi.fn(({ source: _s }, cb) => cb(transferred)),
    };
    const targetOnDrop = vi.fn();
    const targetHandler: DndContainerHandler = { id: 'c2', onDrop: targetOnDrop };
    resolveDrop(sourceHandler, targetHandler, source, target);
    await Promise.resolve();
    expect(sourceHandler.onTake).toHaveBeenCalled();
    expect(targetOnDrop).toHaveBeenCalledWith({ source: { ...source, data: transferred }, target });
  });

  test('a link → the target receives the item and the source keeps it', () => {
    const onDrop = vi.fn();
    const onTake = vi.fn();
    resolveDrop({ id: 'c1', onTake }, { id: 'c2', onDrop }, source, target, { link: true });
    expect(onDrop).toHaveBeenCalledWith({ source, target, link: true });
    expect(onTake).not.toHaveBeenCalled();
  });

  test('different handlers but source lacks onTake → no throw, target.onDrop not called', () => {
    const targetOnDrop = vi.fn();
    resolveDrop({ id: 'c1' }, { id: 'c2', onDrop: targetOnDrop }, source, target);
    expect(targetOnDrop).not.toHaveBeenCalled();
  });

  test('target without onDrop → the source is not asked to give the item up', () => {
    const onTake = vi.fn();
    resolveDrop({ id: 'c1', onTake }, { id: 'c2' }, source, target);
    expect(onTake).not.toHaveBeenCalled();
  });

  test('the source learns whether the target accepted the item', async () => {
    const accepted: boolean[] = [];
    const sourceHandler: DndContainerHandler = {
      id: 'c1',
      onTake: async (_, cb) => {
        accepted.push(await cb(source.data));
      },
    };
    resolveDrop(sourceHandler, { id: 'c2', onDrop: () => true }, source, target);
    resolveDrop(sourceHandler, { id: 'c2', onDrop: () => false }, source, target);
    await vi.waitFor(() => expect(accepted).toEqual([true, false]));
  });
});

describe('isLinking', () => {
  const held = { metaKey: true, ctrlKey: false };
  const from: DndContainerHandler = { id: 'c1', listId: 'list', allowLink: true };

  test.each<[string, DndContainerHandler, DndContainerHandler | undefined, boolean]>([
    ['another list', from, { id: 'c2' }, true],
    ['no target', from, undefined, true],
    ['the same container', from, from, false],
    ['another view of the same list', from, { id: 'c2', listId: 'list' }, false],
    [
      'the same container, which allows repeats',
      { ...from, allowRepeats: true },
      { ...from, allowRepeats: true },
      true,
    ],
    ['a source that does not allow it', { id: 'c1' }, { id: 'c2' }, false],
  ])('%s', (_, sourceHandler, targetHandler, expected) => {
    expect(isLinking(sourceHandler, targetHandler, held)).toBe(expected);
    expect(isLinking(sourceHandler, targetHandler, { metaKey: false, ctrlKey: false })).toBe(false);
  });
});
