//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { MAJOR_GRID } from '@dxos/scene';

import { nodeBounds } from '../utils/index.ts';
import { createVariedTree } from './trees.ts';

describe('createVariedTree', () => {
  test('every view holds 2 to 4 elements, views down to the last level and shapes there', ({ expect }) => {
    const { root, views } = createVariedTree(3);
    expect(root).toBe('A');
    for (const view of views) {
      const nodes = Object.values(view.nodes);
      expect(nodes.length).toBeGreaterThanOrEqual(2);
      expect(nodes.length).toBeLessThanOrEqual(4);
      // A's id has no dash; each level below it adds one, so the last level's views have three.
      const level = view.id.split('-').length - 1;
      expect(nodes.every((node) => (node.kind === 'view') === level < 3)).toBe(true);
      expect(Object.keys(view.links).length).toBeGreaterThanOrEqual(nodes.length - 1);
    }
  });

  test('its boxes sit on the major grid and do not overlap', ({ expect }) => {
    for (const view of createVariedTree(3).views) {
      const boxes = Object.values(view.nodes).map(nodeBounds);
      for (const box of boxes) {
        expect([box.x, box.y, box.width, box.height].every((value) => value % MAJOR_GRID === 0)).toBe(true);
      }
      boxes.forEach((box, index) =>
        boxes.slice(index + 1).forEach((other) => {
          const apart =
            box.x + box.width <= other.x ||
            other.x + other.width <= box.x ||
            box.y + box.height <= other.y ||
            other.y + other.height <= box.y;
          expect(apart).toBe(true);
        }),
      );
    }
  });

  test('each view is laid out from its id, so it is the same on every run and differs from its siblings', ({
    expect,
  }) => {
    const layout = (id: string) => {
      const view = createVariedTree(3).views.find((candidate) => candidate.id === id);
      return Object.values(view?.nodes ?? {}).map(nodeBounds);
    };
    expect(layout('A-1-1')).toEqual(layout('A-1-1'));
    expect(layout('A-1-1')).not.toEqual(layout('A-1-2'));
  });
});
