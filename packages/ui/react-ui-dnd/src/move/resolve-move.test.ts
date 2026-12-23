//
// Copyright 2026 DXOS.org
//

import { type Edge, attachClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';
import { describe, expect, test } from 'vitest';

import { type DndData, type DndTileData } from '../dnd/index.ts';
import { resolveMove } from './resolve-move.ts';

const placeholder = (location: number): DndData => ({ type: 'placeholder', containerId: 'list', location });

const container: DndData = { type: 'container', id: 'list' };

/** A tile as pragmatic reports it, with the edge nearest to the pointer. */
const tile = (id: string, edge?: Edge): DndData => {
  const data: DndTileData = { type: 'tile', containerId: 'list', id, data: { id }, location: 99 };
  if (!edge) {
    return data;
  }

  const element = document.createElement('div');
  element.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
  const [clientX, clientY] = { top: [50, 1], bottom: [50, 99], left: [1, 50], right: [99, 50] }[edge];
  const input = {
    altKey: false,
    button: 0,
    buttons: 1,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    clientX,
    clientY,
    pageX: clientX,
    pageY: clientY,
  };
  return { ...data, ...attachClosestEdge(data, { element, input, allowedEdges: [edge] }) };
};

const EMPTY: string[] = [];
const ONE = ['a'];
const FOUR = ['a', 'b', 'c', 'd'];

describe('resolveMove', () => {
  test.each<[string, string[], string, DndData | undefined, { id: string; before?: string } | undefined]>([
    // Placeholders count the list without the moved item.
    ['first gap', FOUR, 'c', placeholder(0.5), { id: 'c', before: 'a' }],
    ['gap past the moved item', FOUR, 'a', placeholder(1.5), { id: 'a', before: 'c' }],
    ['last gap', FOUR, 'a', placeholder(3.5), { id: 'a' }],
    ['gap beyond the list', FOUR, 'a', placeholder(9.5), { id: 'a' }],
    ['only gap of a list of one', ONE, 'a', placeholder(0.5), { id: 'a' }],
    ['gap before the only item, from another list', ONE, 'x', placeholder(0.5), { id: 'x', before: 'a' }],
    ['gap of an empty list', EMPTY, 'x', placeholder(0.5), { id: 'x' }],
    ['gap without a position', FOUR, 'a', placeholder(NaN), undefined],

    // Tiles.
    ['top of a lower tile', FOUR, 'a', tile('c', 'top'), { id: 'a', before: 'c' }],
    ['bottom of a lower tile', FOUR, 'a', tile('c', 'bottom'), { id: 'a', before: 'd' }],
    ['top of a higher tile', FOUR, 'd', tile('b', 'top'), { id: 'd', before: 'b' }],
    ['bottom of a higher tile', FOUR, 'd', tile('b', 'bottom'), { id: 'd', before: 'c' }],
    ['left of a tile', FOUR, 'a', tile('c', 'left'), { id: 'a', before: 'c' }],
    ['right of a tile', FOUR, 'a', tile('c', 'right'), { id: 'a', before: 'd' }],
    ['tile without an edge', FOUR, 'a', tile('c'), { id: 'a', before: 'd' }],
    ['bottom of the tile above the moved item', FOUR, 'c', tile('b', 'bottom'), { id: 'c', before: 'd' }],
    ['bottom of the last tile', FOUR, 'a', tile('d', 'bottom'), { id: 'a' }],
    ['top of the only tile, from another list', ONE, 'x', tile('a', 'top'), { id: 'x', before: 'a' }],
    ['bottom of the only tile, from another list', ONE, 'x', tile('a', 'bottom'), { id: 'x' }],
    ['unknown tile', FOUR, 'a', tile('unknown', 'top'), undefined],
    ['the moved item itself', FOUR, 'a', tile('a', 'top'), undefined],
    ['tile over an empty list', EMPTY, 'x', tile('a', 'top'), undefined],

    // The rest.
    ['container', FOUR, 'a', container, { id: 'a' }],
    ['container with one item', ONE, 'a', container, { id: 'a' }],
    ['empty container', EMPTY, 'x', container, { id: 'x' }],
    ['no target', FOUR, 'a', undefined, undefined],
  ])('%s', (_, ids, id, target, expected) => {
    expect(resolveMove({ ids, id, target })).toEqual(expected);
  });
});
