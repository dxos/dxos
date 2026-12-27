//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { linkWithLook, nodeWithLook } from './look.ts';
import { createLink, createNode } from './shapes.ts';

const props = { z: 'a0', center: { x: 0, y: 0 }, size: { width: 64, height: 64 } };

describe('nodeWithLook', () => {
  test('a new node takes the last one’s style and overrides but keeps its own geometry and text', ({ expect }) => {
    const last = {
      ...createNode({ kind: 'rect', id: 'a', ...props }),
      label: 'Old',
      style: 'warm',
      overrides: { color: 'red', lineWidth: 4 },
    };
    const made = createNode({ kind: 'rect', id: 'b', ...props, center: { x: 100, y: 100 } });
    const looked = nodeWithLook(made, last);
    expect(looked).toMatchObject({ id: 'b', center: { x: 100, y: 100 }, style: 'warm' });
    expect(looked.overrides).toEqual({ color: 'red', lineWidth: 4 });
    expect('label' in looked && looked.label).toBeFalsy();
  });

  test('a polygon takes the last one’s sides', ({ expect }) => {
    const last = { ...createNode({ kind: 'polygon', id: 'a', ...props }), params: { sides: 8 } };
    const looked = nodeWithLook(createNode({ kind: 'polygon', id: 'b', ...props }), last);
    expect('params' in looked && looked.params).toEqual({ sides: 8 });
  });

  test('with nothing made before, the node is unchanged', ({ expect }) => {
    const made = createNode({ kind: 'rect', id: 'b', ...props });
    expect(nodeWithLook(made, undefined)).toBe(made);
  });
});

describe('linkWithLook', () => {
  test('a new link takes the last one’s overrides', ({ expect }) => {
    const ends = { source: { node: 'a' }, target: { node: 'b' } };
    const last = { ...createLink({ path: 'line', id: 'l1', z: 'a0', ...ends }), overrides: { color: 'blue' } };
    const looked = linkWithLook(createLink({ path: 'line', id: 'l2', z: 'a1', ...ends }), last);
    expect(looked).toMatchObject({ id: 'l2', overrides: { color: 'blue' } });
  });
});
