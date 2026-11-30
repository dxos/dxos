//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { type Part } from '@dxos/react-ui-canvas';
import { type Scene } from '@dxos/scene';

import { reshapedParts, reshapeIntent, reshapeProblem } from './reshape.ts';

describe('a move of parts', () => {
  // A composite's parts drawn at twice their size, three units along x.
  const transform = { offset: { x: 3, y: 0, z: 0 }, scale: 2 };
  const corners = [
    { x: 5, y: 2, z: 0 },
    { x: 5, y: 2, z: 2 / 3 },
  ];

  test('the intent names the corners where the layout has them, unrounded, and the move in its units', () => {
    expect(reshapeIntent({ id: 'move-1', target: 'box', corners, delta: { x: 0, y: 0.5, z: 0 }, transform })).toEqual({
      kind: 'reshape',
      id: 'move-1',
      target: 'box',
      vertices: [
        { x: 1, y: 1, z: 0 },
        { x: 1, y: 1, z: 1 / 3 },
      ],
      by: { x: 0, y: 0.25, z: 0 },
    });
  });

  test('a move that goes nowhere, or of no corner, is no intent', () => {
    const still = { x: 0, y: 0, z: 0 };
    expect(reshapeIntent({ id: 'move-1', target: 'box', corners, delta: still, transform })).toBeUndefined();
    expect(
      reshapeIntent({ id: 'move-1', target: 'box', corners: [], delta: { x: 1, y: 0, z: 0 }, transform }),
    ).toBeUndefined();
  });

  test('the parts are selected where the move left them, in the layout the new solid is drawn in', () => {
    const parts: Part[] = [
      { part: 'edge', ends: [corners[0], corners[1]] },
      { part: 'point', at: corners[0] },
      { part: 'face', normal: { x: 1, y: 0, z: 0 } },
    ];
    expect(reshapedParts(parts, { x: 0, y: 0.5, z: 0 }, transform)).toEqual([
      {
        part: 'edge',
        ends: [
          { x: 1, y: 1.25, z: 0 },
          { x: 1, y: 1.25, z: 1 / 3 },
        ],
      },
      { part: 'point', at: { x: 1, y: 1.25, z: 0 } },
      { part: 'face', normal: { x: 1, y: 0, z: 0 } },
    ]);
  });

  test('the solid a move would write is asked about as the layout would hold it, before anything is written', () => {
    const layout: Scene.LayoutRecord = {
      id: 'root',
      dim: '3d',
      elements: { box: { id: 'box', kind: 'cube', center: { x: 0, y: 0, z: 0 }, scale: { x: 2, y: 2, z: 2 } } },
    };
    const doc: Scene.SceneDocument = { scenes: [], layouts: [layout], models: [] };
    const intent = {
      kind: 'reshape',
      id: 'move-1',
      target: 'box',
      vertices: [{ x: 1, y: 1, z: 1 }],
      by: { x: 0, y: 1, z: 0 },
    } as const;
    const asked: { id: string; op: unknown; hidden: unknown }[] = [];
    const problem = (elements: Readonly<Record<string, Scene.Element3D>>, id: string) => {
      asked.push({ id, op: elements[id]?.props?.op, hidden: elements.box?.hidden });
      return 'through';
    };
    expect(reshapeProblem(doc, layout, intent, problem)).toBe('through');
    // The solid is there to build, with its target hidden as the write would leave it, and the layout is untouched.
    expect(asked).toEqual([{ id: 'move-1', op: 'move', hidden: true }]);
    expect(Object.keys(layout.elements)).toEqual(['box']);
    // Nothing that builds solids to ask: the move is taken as sound.
    expect(reshapeProblem(doc, layout, intent, undefined)).toBeUndefined();
  });
});
