//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Part } from '@dxos/react-ui-canvas';

import { deleteAction, eraseIntent, freeIds } from './erase.ts';

describe('erasing faces', () => {
  const top: Part = { part: 'face', normal: { x: 0, y: 1, z: 0 } };
  const side: Part = {
    part: 'face',
    normal: { x: 1, y: 0, z: 0 },
    region: [
      { x: 0.5, y: 0.5, z: 0 },
      { x: 0.5, y: 0.5, z: 0.5 },
      { x: 0.5, y: 0, z: 0.5 },
    ],
  };
  const edge: Part = {
    part: 'edge',
    ends: [
      { x: 0.5, y: 0.5, z: -0.5 },
      { x: 0.5, y: 0.5, z: 0.5 },
    ],
  };
  const point: Part = { part: 'point', at: { x: 0.5, y: 0.5, z: 0.5 } };

  test('Delete removes the selected elements while none is opened', () => {
    expect(deleteAction(undefined)).toEqual({ kind: 'elements' });
  });

  test('Delete erases the faces selected of an opened element, whatever else is selected with them', () => {
    expect(deleteAction({ element: 'box', parts: [top] })).toEqual({ kind: 'erase', faces: [top] });
    expect(deleteAction({ element: 'box', parts: [edge, top, point, side] })).toEqual({
      kind: 'erase',
      faces: [top, side],
    });
  });

  test('Delete does nothing to an opened element with no face selected: the element is not removed', () => {
    expect(deleteAction({ element: 'box', parts: [edge, point] })).toEqual({ kind: 'nothing' });
    expect(deleteAction({ element: 'box', parts: [] })).toEqual({ kind: 'nothing' });
  });

  // A composite's parts drawn at twice their size, three units along x.
  const transform = { offset: { x: 3, y: 0, z: 0 }, scale: 2 };

  test('one face is one erase over the element, a whole side by its normal alone', () => {
    expect(
      eraseIntent({ ids: ['erase-1'], target: 'box', faces: [{ normal: { x: 0, y: 2, z: 0 } }], transform }),
    ).toEqual({ kind: 'erase', id: 'erase-1', target: 'box', face: { x: 0, y: 1, z: 0 } });
  });

  test('several faces are one edit, each erase over the one before, with a region where the layout has it', () => {
    const ring = [
      { x: 5, y: 2, z: 0 },
      { x: 5, y: 2, z: 1 },
      { x: 5, y: 0, z: 1 },
    ];
    expect(
      eraseIntent({
        ids: ['erase-1', 'erase-3'],
        target: 'box',
        faces: [{ normal: { x: 0, y: 1, z: 0 } }, { normal: { x: 1, y: 0, z: 0 }, ring }],
        transform,
      }),
    ).toEqual({
      kind: 'batch',
      intents: [
        { kind: 'erase', id: 'erase-1', target: 'box', face: { x: 0, y: 1, z: 0 } },
        {
          kind: 'erase',
          id: 'erase-3',
          target: 'erase-1',
          face: { x: 1, y: 0, z: 0 },
          profile: [
            { x: 1, y: 1, z: 0 },
            { x: 1, y: 1, z: 0.5 },
            { x: 1, y: 0, z: 0.5 },
          ],
        },
      ],
    });
    expect(eraseIntent({ ids: [], target: 'box', faces: [], transform })).toBeUndefined();
  });

  test('the ids a set of erasures takes are free, in order, past any taken', () => {
    expect(freeIds({ 'erase-2': {} }, 'erase', 3)).toEqual(['erase-1', 'erase-3', 'erase-4']);
    expect(freeIds({}, 'erase', 0)).toEqual([]);
  });
});
